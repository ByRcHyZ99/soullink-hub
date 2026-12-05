-- Allow a run owner to permanently close and delete their run.
-- Run members cannot call this for runs they do not own.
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

revoke all on function public.delete_run(uuid) from public, anon;
grant execute on function public.delete_run(uuid) to authenticated;
notify pgrst, 'reload schema';
