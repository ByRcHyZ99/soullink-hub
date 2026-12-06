-- Use a unique RPC name to avoid ambiguous PostgREST overload resolution and
-- prevent older clients from silently falling back to the caller's counter.
drop function if exists public.adjust_death_count(uuid, uuid, integer);
drop function if exists public.adjust_death_count(uuid, integer);

create or replace function public.adjust_player_death_count(
  p_run_id uuid,
  p_user_id uuid,
  p_delta integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  resulting_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_delta not in (-1, 1) then
    raise exception 'Counter can only be adjusted by one';
  end if;
  if not exists (
    select 1 from public.run_players actor
    where actor.run_id = p_run_id and actor.user_id = (select auth.uid())
  ) or not exists (
    select 1 from public.run_players target
    where target.run_id = p_run_id and target.user_id = p_user_id
  ) then
    raise exception 'Both users must be members of this run';
  end if;

  insert into public.run_player_stats (run_id, user_id, dead_count)
  values (p_run_id, p_user_id, greatest(0, p_delta))
  on conflict (run_id, user_id) do update
    set dead_count = greatest(0, public.run_player_stats.dead_count + p_delta),
        updated_at = now()
  returning dead_count into resulting_count;
  return resulting_count;
end;
$$;

revoke all on function public.adjust_player_death_count(uuid, uuid, integer) from public, anon;
grant execute on function public.adjust_player_death_count(uuid, uuid, integer) to authenticated;

notify pgrst, 'reload schema';
