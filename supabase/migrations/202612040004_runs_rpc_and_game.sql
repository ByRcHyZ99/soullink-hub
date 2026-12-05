-- Repair run creation and listing without evaluating recursive table policies
-- in browser queries. This is safe to run after migrations 001-003.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'runs' and column_name = 'game'
  ) then
    alter table public.runs add column game text not null default 'Pokémon Platin';
  end if;
end;
$$;

alter table public.runs add column if not exists join_code text;

do $$
declare
  existing_run record;
  candidate_code text;
begin
  for existing_run in
    select r.id
    from public.runs r
    where r.join_code is null or btrim(r.join_code) = ''
       or r.join_code in (
         select duplicate_codes.join_code
         from public.runs duplicate_codes
         where duplicate_codes.join_code is not null
         group by duplicate_codes.join_code
         having count(*) > 1
       )
    order by r.id
  loop
    loop
      candidate_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
      exit when not exists (select 1 from public.runs r where r.join_code = candidate_code);
    end loop;
    update public.runs set join_code = candidate_code where id = existing_run.id;
  end loop;
end;
$$;

alter table public.runs alter column join_code set not null;
create unique index if not exists runs_join_code_unique_idx on public.runs (join_code);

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
    select 1 from public.run_players rp
    where rp.run_id = p_run_id and rp.user_id = (select auth.uid())
  );
$$;

revoke all on function soullink_private.is_run_member(uuid) from public, anon;
grant execute on function soullink_private.is_run_member(uuid) to authenticated;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and tablename in ('runs', 'run_players')
  loop
    execute format('drop policy %I on %I.%I', existing_policy.policyname,
      existing_policy.schemaname, existing_policy.tablename);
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

drop function if exists public.create_run(text);
drop function if exists public.create_run(text, text);
create function public.create_run(p_name text, p_game text)
returns table (id uuid, name text, game text, join_code text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_run public.runs%rowtype;
  clean_name text := nullif(btrim(p_name), '');
  clean_game text := nullif(btrim(p_game), '');
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if clean_name is null or char_length(clean_name) < 2 or char_length(clean_name) > 60 then
    raise exception 'Run name must be between 2 and 60 characters';
  end if;
  if clean_game is null or char_length(clean_game) < 2 or char_length(clean_game) > 60 then
    raise exception 'Game must be between 2 and 60 characters';
  end if;

  insert into public.runs (name, game, join_code, created_by)
  values (clean_name, clean_game,
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), auth.uid())
  returning * into new_run;

  insert into public.run_players (run_id, user_id, role)
  values (new_run.id, auth.uid(), 'owner');

  return query select new_run.id, new_run.name, new_run.game, new_run.join_code, new_run.created_at;
end;
$$;

revoke all on function public.create_run(text, text) from public, anon;
grant execute on function public.create_run(text, text) to authenticated;

create or replace function public.get_my_runs()
returns table (id uuid, name text, game text, join_code text, created_at timestamptz, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name, r.game, r.join_code, r.created_at, rp.role
  from public.run_players rp
  join public.runs r on r.id = rp.run_id
  where rp.user_id = (select auth.uid())
  order by rp.joined_at desc;
$$;

revoke all on function public.get_my_runs() from public, anon;
grant execute on function public.get_my_runs() to authenticated;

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
  where rp.run_id = p_run_id and soullink_private.is_run_member(p_run_id)
  order by rp.joined_at asc;
$$;

revoke all on function public.get_run_members(uuid) from public, anon;
grant execute on function public.get_run_members(uuid) to authenticated;

notify pgrst, 'reload schema';

