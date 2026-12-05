-- Owners can delete an unstarted lobby even after members have joined.
-- Members can leave an unstarted lobby.

create or replace function public.delete_run(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.run_players rp
    where rp.run_id = p_run_id
      and rp.user_id = (select auth.uid())
      and rp.role = 'owner'
  ) then
    raise exception 'Only the run owner can close this run';
  end if;

  if exists (
    select 1 from public.run_settings rs
    where rs.run_id = p_run_id and rs.status = 'active'
  ) then
    raise exception 'Active runs cannot be deleted from the lobby';
  end if;

  delete from public.runs where id = p_run_id;
  if not found then
    raise exception 'Run not found';
  end if;
end;
$$;

create or replace function public.leave_run(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_role text;
  current_status text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select rp.role into current_role
  from public.run_players rp
  where rp.run_id = p_run_id and rp.user_id = (select auth.uid())
  for update;

  if current_role is null then
    raise exception 'You are not a member of this run';
  end if;
  if current_role = 'owner' then
    raise exception 'The host cannot leave; delete the run or transfer ownership first';
  end if;

  select rs.status into current_status
  from public.run_settings rs where rs.run_id = p_run_id;

  if current_status = 'active' then
    raise exception 'Active runs cannot be left from the lobby';
  end if;

  delete from public.player_pokemon pp where pp.run_id = p_run_id and pp.user_id = (select auth.uid());
  delete from public.encounters e where e.run_id = p_run_id and e.user_id = (select auth.uid());

  delete from public.run_players rp
  where rp.run_id = p_run_id and rp.user_id = (select auth.uid());
end;
$$;

revoke all on function public.delete_run(uuid) from public, anon;
revoke all on function public.leave_run(uuid) from public, anon;
grant execute on function public.delete_run(uuid) to authenticated;
grant execute on function public.leave_run(uuid) to authenticated;

-- Memberships are already available through get_run_members(); let run members
-- receive Realtime membership events without recursive policy evaluation.
drop policy if exists "Members can read memberships in their runs" on public.run_players;
create policy "Members can read memberships in their runs"
  on public.run_players for select to authenticated
  using (soullink_private.is_run_member(run_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public' and tablename = 'run_players'
     ) then
    alter publication supabase_realtime add table public.run_players;
  end if;
end;
$$;

notify pgrst, 'reload schema';
