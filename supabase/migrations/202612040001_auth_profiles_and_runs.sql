create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 2 and 24),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  join_code text not null unique,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.run_players (
  run_id uuid not null references public.runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (run_id, user_id)
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_name text;
begin
  chosen_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Trainer'
  );
  insert into public.profiles (id, username)
  values (new.id, left(chosen_name, 24))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create index if not exists run_players_user_id_idx on public.run_players (user_id);

alter table public.profiles enable row level security;
alter table public.runs enable row level security;
alter table public.run_players enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
drop policy if exists "Users can create their own profile" on public.profiles;
create policy "Users can create their own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Run members can read their runs" on public.runs;
create policy "Run members can read their runs"
  on public.runs for select to authenticated
  using (
    exists (
      select 1 from public.run_players rp
      where rp.run_id = runs.id and rp.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can read their own memberships" on public.run_players;
create policy "Users can read their own memberships"
  on public.run_players for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.create_run(p_name text)
returns table (id uuid, name text, join_code text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_run public.runs%rowtype;
  clean_name text := btrim(p_name);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if clean_name is null or char_length(clean_name) < 2 or char_length(clean_name) > 60 then
    raise exception 'Run name must be between 2 and 60 characters';
  end if;

  insert into public.runs (name, join_code, created_by)
  values (clean_name, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), auth.uid())
  returning * into new_run;

  insert into public.run_players (run_id, user_id, role)
  values (new_run.id, auth.uid(), 'owner');

  return query select new_run.id, new_run.name, new_run.join_code, new_run.created_at;
end;
$$;

create or replace function public.join_run(p_join_code text)
returns table (id uuid, name text, join_code text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_run public.runs%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into target_run from public.runs r
  where r.join_code = upper(btrim(p_join_code));

  if target_run.id is null then
    raise exception 'No run found for that invite code';
  end if;

  insert into public.run_players (run_id, user_id, role)
  values (target_run.id, auth.uid(), 'member')
  on conflict (run_id, user_id) do nothing;

  return query select target_run.id, target_run.name, target_run.join_code, target_run.created_at;
end;
$$;

revoke all on function public.create_run(text) from public;
revoke all on function public.join_run(text) from public;
grant execute on function public.create_run(text) to authenticated;
grant execute on function public.join_run(text) to authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select on public.runs to authenticated;
grant select on public.run_players to authenticated;
