-- Normalize legacy run player roles and align the check constraint with the
-- values used by create_run() and join_run(). Safe to apply more than once.

alter table public.run_players
  drop constraint if exists run_players_role_check;

-- The run creator is the authoritative owner. Every other membership is a
-- regular member, regardless of legacy role names such as host/player.
update public.run_players rp
set role = case
  when r.created_by = rp.user_id then 'owner'
  else 'member'
end
from public.runs r
where r.id = rp.run_id
  and rp.role is distinct from case
    when r.created_by = rp.user_id then 'owner'
    else 'member'
  end;

alter table public.run_players
  add constraint run_players_role_check
  check (role in ('owner', 'member'));

notify pgrst, 'reload schema';
