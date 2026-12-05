-- Live DS overlay: persist canonical Pokédex IDs and stream team changes live.
alter table public.player_pokemon
  add column if not exists species_id integer;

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
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'run_settings'
    ) then
      alter publication supabase_realtime add table public.run_settings;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';

