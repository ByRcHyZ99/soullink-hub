-- Repair existing runs tables that predate the join_code column.
-- CREATE TABLE IF NOT EXISTS in the first migration does not add missing
-- columns to a table that already existed.

alter table public.runs
  add column if not exists join_code text;

do $$
declare
  existing_run record;
  candidate_code text;
begin
  for existing_run in
    select r.id
    from public.runs r
    where r.join_code is null
       or btrim(r.join_code) = ''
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
      exit when not exists (
        select 1 from public.runs r where r.join_code = candidate_code
      );
    end loop;

    update public.runs
    set join_code = candidate_code
    where id = existing_run.id;
  end loop;
end;
$$;

alter table public.runs
  alter column join_code set not null;

create unique index if not exists runs_join_code_unique_idx
  on public.runs (join_code);

notify pgrst, 'reload schema';
