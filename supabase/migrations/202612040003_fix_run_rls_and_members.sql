-- Keep the membership check out of the public API schema. The helper is
-- SECURITY DEFINER so the runs policy can check membership without recursively
-- evaluating the run_players policy.
create schema if not exists soullink_private;
revoke all on schema soullink_private from public, anon;
grant usage on schema soullink_private to authenticated;

create or replace function soullink_private.is_run_member(p_run_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.run_players rp
    where rp.run_id = p_run_id
      and rp.user_id = (select auth.uid())
  );
$$;

revoke all on function soullink_private.is_run_member(uuid) from public, anon;
grant execute on function soullink_private.is_run_member(uuid) to authenticated;

-- Remove legacy policies too: older policies may have different names and
-- recursively query run_players. Writes continue through the SECURITY DEFINER
-- create_run/join_run RPCs, while direct client writes stay denied by RLS.
do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('runs', 'run_players')
  loop
    execute format(
      'drop policy %I on %I.%I',
      existing_policy.policyname,
      existing_policy.schemaname,
      existing_policy.tablename
    );
  end loop;
end;
$$;

create policy "Run members can read their runs"
  on public.runs for select to authenticated
  using (soullink_private.is_run_member(id));

create policy "Users can read their own memberships"
  on public.run_players for select to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete on public.runs, public.run_players from anon, authenticated;
grant select on public.runs, public.run_players to authenticated;

create or replace function public.get_run_members(p_run_id uuid)
returns table (user_id uuid, username text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select rp.user_id, coalesce(p.username, 'Trainer'), rp.role, rp.joined_at
  from public.run_players rp
  left join public.profiles p on p.id = rp.user_id
  where rp.run_id = p_run_id
    and soullink_private.is_run_member(p_run_id)
  order by rp.joined_at asc;
$$;

revoke all on function public.get_run_members(uuid) from public, anon;
grant execute on function public.get_run_members(uuid) to authenticated;

notify pgrst, 'reload schema';
