-- Per-player run death counters, visible to all members and only adjustable
-- by the authenticated player who owns the counter.
create table if not exists public.run_player_stats (
  run_id uuid not null,
  user_id uuid not null,
  dead_count integer not null default 0 check (dead_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (run_id, user_id),
  foreign key (run_id, user_id)
    references public.run_players (run_id, user_id) on delete cascade
);

alter table public.run_player_stats enable row level security;
revoke all on public.run_player_stats from public, anon;
grant select on public.run_player_stats to authenticated;

drop policy if exists "Members can read player death counters" on public.run_player_stats;
create policy "Members can read player death counters"
  on public.run_player_stats for select to authenticated
  using (soullink_private.is_run_member(run_id));

create or replace function public.adjust_death_count(p_run_id uuid, p_delta integer)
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
    select 1 from public.run_players rp
    where rp.run_id = p_run_id and rp.user_id = (select auth.uid())
  ) then
    raise exception 'You are not a member of this run';
  end if;

  insert into public.run_player_stats (run_id, user_id, dead_count)
  values (p_run_id, (select auth.uid()), greatest(0, p_delta))
  on conflict (run_id, user_id) do update
    set dead_count = greatest(0, public.run_player_stats.dead_count + p_delta),
        updated_at = now()
  returning dead_count into resulting_count;
  return resulting_count;
end;
$$;

revoke all on function public.adjust_death_count(uuid, integer) from public, anon;
grant execute on function public.adjust_death_count(uuid, integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public' and tablename = 'run_player_stats'
     ) then
    alter publication supabase_realtime add table public.run_player_stats;
  end if;
end;
$$;

notify pgrst, 'reload schema';
