-- Run owner can always delete the run; members can leave whether it is a lobby
-- or active. Deletion remains restricted to the owner and cascades run data.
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

notify pgrst, 'reload schema';
