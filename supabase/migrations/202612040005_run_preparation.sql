-- Phase 4: run preparation, player teams, encounters, and transition to active play.
-- Apply after the existing Supabase migrations.

create table if not exists public.run_settings (
  run_id uuid primary key references public.runs(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'active')),
  started_at timestamptz,
  rules jsonb not null default '[]'::jsonb check (jsonb_typeof(rules) = 'array'),
  updated_at timestamptz not null default now()
);

create table if not exists public.player_pokemon (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  species_id integer,
  species_name text not null check (char_length(btrim(species_name)) between 1 and 60),
  nickname text,
  level integer not null default 5 check (level between 1 and 100),
  party_slot integer check (party_slot between 1 and 6),
  status text not null default 'alive' check (status in ('alive', 'dead')),
  created_at timestamptz not null default now(),
  constraint player_pokemon_owner_per_run unique (id, run_id, user_id)
);

-- Normalize an older project table. CREATE TABLE IF NOT EXISTS does not add
-- columns when the relation already exists.
alter table public.player_pokemon
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists run_id uuid references public.runs(id) on delete cascade,
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists species_id integer,
  add column if not exists species_name text,
  add column if not exists nickname text,
  add column if not exists level integer default 5,
  add column if not exists status text default 'alive',
  add column if not exists created_at timestamptz default now(),
  add column if not exists party_slot integer;

do $$
declare
  legacy_column record;
begin
  -- Keep old Pokémon records visible. Associate legacy rows automatically
  -- only when there is an unambiguous owner or a matching user UUID column.
  for legacy_column in
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = 'player_pokemon'
      and column_name in ('player_id', 'owner_id', 'trainer_id', 'profile_id', 'run_player_id')
  loop
    execute format(
      'update public.player_pokemon pp set user_id = rp.user_id
       from public.run_players rp
       where pp.run_id = rp.run_id and pp.user_id is null
         and rp.user_id::text = to_jsonb(pp)->>%L',
      legacy_column.column_name
    );
  end loop;

  update public.player_pokemon pp
  set user_id = rp.user_id
  from public.run_players rp
  where pp.run_id = rp.run_id
    and pp.user_id is null
    and (select count(*) from public.run_players rp2 where rp2.run_id = pp.run_id) = 1;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'player_pokemon' and column_name = 'party_position'
  ) then
    update public.player_pokemon pp
    set party_slot = (to_jsonb(pp)->>'party_position')::integer
    where pp.party_slot is null
      and coalesce(to_jsonb(pp)->>'party_position', '') ~ '^[1-6]$';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'player_pokemon' and column_name = 'is_alive'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'player_pokemon'
      and column_name = 'status' and data_type in ('text', 'character varying')
  ) then
    update public.player_pokemon pp
    set status = case
      when lower(coalesce(to_jsonb(pp)->>'is_alive', 'true')) in ('true', 't', '1') then 'alive'
      else 'dead'
    end
    where pp.status is null or pp.status = 'alive';
  end if;

  -- Legacy-only required fields (e.g. species_id, party flags) are preserved
  -- but made optional so the new manual form can insert canonical columns.
  for legacy_column in
    select a.attname
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'player_pokemon'
      and a.attnum > 0 and not a.attisdropped and a.attnotnull
      and a.attname not in ('id', 'run_id', 'user_id', 'species_name', 'level', 'party_slot')
      and a.attidentity = ''
      and not exists (select 1 from pg_attrdef d where d.adrelid = c.oid and d.adnum = a.attnum)
  loop
    execute format('alter table public.player_pokemon alter column %I drop not null', legacy_column.attname);
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.player_pokemon'::regclass
      and conname = 'player_pokemon_party_slot_check'
  ) then
    alter table public.player_pokemon
      add constraint player_pokemon_party_slot_check
      check (party_slot between 1 and 6);
  end if;
end;
$$;

create unique index if not exists player_pokemon_id_unique_idx
  on public.player_pokemon (id);

create unique index if not exists player_pokemon_party_slot_unique
  on public.player_pokemon (run_id, user_id, party_slot)
  where party_slot is not null;
create index if not exists player_pokemon_run_user_idx
  on public.player_pokemon (run_id, user_id);

create table if not exists public.encounters (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  location text not null check (char_length(btrim(location)) between 1 and 100),
  species_name text,
  outcome text not null default 'pending' check (outcome in ('pending', 'caught', 'failed', 'skipped')),
  notes text,
  created_at timestamptz not null default now()
);

-- Reconcile an encounter table that may have been created by the original schema.
alter table public.encounters
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists run_id uuid references public.runs(id) on delete cascade,
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists location text,
  add column if not exists species_name text,
  add column if not exists outcome text default 'pending',
  add column if not exists notes text,
  add column if not exists created_at timestamptz default now();

do $$
declare
  legacy_column record;
begin
  for legacy_column in
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = 'encounters'
      and column_name in ('player_id', 'owner_id', 'trainer_id', 'profile_id', 'run_player_id')
  loop
    execute format(
      'update public.encounters e set user_id = rp.user_id
       from public.run_players rp
       where e.run_id = rp.run_id and e.user_id is null
         and rp.user_id::text = to_jsonb(e)->>%L',
      legacy_column.column_name
    );
  end loop;

  update public.encounters e
  set user_id = rp.user_id
  from public.run_players rp
  where e.run_id = rp.run_id
    and e.user_id is null
    and (select count(*) from public.run_players rp2 where rp2.run_id = e.run_id) = 1;

  for legacy_column in
    select a.attname
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'encounters'
      and a.attnum > 0 and not a.attisdropped and a.attnotnull
      and a.attname not in ('id', 'run_id', 'user_id', 'location')
      and a.attidentity = ''
      and not exists (select 1 from pg_attrdef d where d.adrelid = c.oid and d.adnum = a.attnum)
  loop
    execute format('alter table public.encounters alter column %I drop not null', legacy_column.attname);
  end loop;
end;
$$;

create unique index if not exists encounters_id_unique_idx
  on public.encounters (id);

create index if not exists encounters_run_created_idx
  on public.encounters (run_id, created_at desc);

create or replace function soullink_private.is_run_owner(p_run_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.run_players rp
    where rp.run_id = p_run_id and rp.user_id = (select auth.uid()) and rp.role = 'owner'
  );
$$;

revoke all on function soullink_private.is_run_owner(uuid) from public, anon;
grant execute on function soullink_private.is_run_owner(uuid) to authenticated;

alter table public.run_settings enable row level security;
alter table public.player_pokemon enable row level security;
alter table public.encounters enable row level security;

-- Remove policies left by the legacy schema so their permissions cannot
-- broaden the new member/owner rules or trigger recursive evaluation.
do $$
declare
  old_policy record;
begin
  for old_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('run_settings', 'player_pokemon', 'encounters')
  loop
    execute format('drop policy %I on %I.%I',
      old_policy.policyname, old_policy.schemaname, old_policy.tablename);
  end loop;
end;
$$;

drop policy if exists "Members can read run settings" on public.run_settings;
create policy "Members can read run settings"
  on public.run_settings for select to authenticated
  using (soullink_private.is_run_member(run_id));

drop policy if exists "Owners can create run settings" on public.run_settings;
create policy "Owners can create run settings"
  on public.run_settings for insert to authenticated
  with check (soullink_private.is_run_owner(run_id));

drop policy if exists "Owners can update run settings" on public.run_settings;
create policy "Owners can update run settings"
  on public.run_settings for update to authenticated
  using (soullink_private.is_run_owner(run_id))
  with check (soullink_private.is_run_owner(run_id));

drop policy if exists "Members can read run Pokemon" on public.player_pokemon;
create policy "Members can read run Pokemon"
  on public.player_pokemon for select to authenticated
  using (soullink_private.is_run_member(run_id));

drop policy if exists "Members can add their own Pokemon" on public.player_pokemon;
create policy "Members can add their own Pokemon"
  on public.player_pokemon for insert to authenticated
  with check (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id));

drop policy if exists "Members can update their own Pokemon" on public.player_pokemon;
create policy "Members can update their own Pokemon"
  on public.player_pokemon for update to authenticated
  using (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id))
  with check (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id));

drop policy if exists "Members can delete their own Pokemon" on public.player_pokemon;
create policy "Members can delete their own Pokemon"
  on public.player_pokemon for delete to authenticated
  using (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id));

drop policy if exists "Members can read run encounters" on public.encounters;
create policy "Members can read run encounters"
  on public.encounters for select to authenticated
  using (soullink_private.is_run_member(run_id));

drop policy if exists "Members can add their own encounters" on public.encounters;
create policy "Members can add their own encounters"
  on public.encounters for insert to authenticated
  with check (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id));

drop policy if exists "Members can update their own encounters" on public.encounters;
create policy "Members can update their own encounters"
  on public.encounters for update to authenticated
  using (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id))
  with check (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id));

drop policy if exists "Members can delete their own encounters" on public.encounters;
create policy "Members can delete their own encounters"
  on public.encounters for delete to authenticated
  using (user_id = (select auth.uid()) and soullink_private.is_run_member(run_id));

revoke all on public.run_settings, public.player_pokemon, public.encounters from public, anon;
grant select, insert, update, delete on public.run_settings, public.player_pokemon, public.encounters to authenticated;

create or replace function public.start_run(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not soullink_private.is_run_owner(p_run_id) then
    raise exception 'Only the run owner can start this run';
  end if;

  insert into public.run_settings (run_id, status, started_at)
  values (p_run_id, 'active', now())
  on conflict (run_id) do update
    set status = 'active',
        started_at = coalesce(public.run_settings.started_at, excluded.started_at),
        updated_at = now();
end;
$$;

revoke all on function public.start_run(uuid) from public, anon;
grant execute on function public.start_run(uuid) to authenticated;

notify pgrst, 'reload schema';

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'player_pokemon'
    ) then
      alter publication supabase_realtime add table public.player_pokemon;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'encounters'
    ) then
      alter publication supabase_realtime add table public.encounters;
    end if;
  end if;
end;
$$;

