-- Pending manual application in the Supabase SQL Editor.
-- Run once, as one transaction. Existing conflicting objects cause a rollback.
begin;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  date_of_birth date,
  sex text,
  height_cm numeric(5,2),
  weight_kg numeric(6,2),
  blood_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_full_name_check
    check (full_name is null or (full_name = btrim(full_name) and char_length(full_name) between 1 and 160)),
  constraint profiles_date_of_birth_check
    check (date_of_birth is null or (date_of_birth >= date '0001-01-01' and date_of_birth <= current_date)),
  constraint profiles_sex_check
    check (sex is null or sex in ('female', 'male', 'intersex')),
  constraint profiles_height_check
    check (height_cm is null or (height_cm > 0 and height_cm <= 300)),
  constraint profiles_weight_check
    check (weight_kg is null or (weight_kg > 0 and weight_kg <= 1000)),
  constraint profiles_blood_type_check
    check (blood_type is null or blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'))
);

-- Client-supplied timestamps cannot replace server-managed timestamps.
-- Identity is immutable, including through an upsert.
create function public.set_mediloop_profile_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then
      raise exception 'Profile identity cannot be changed';
    end if;
    new.created_at := old.created_at;
  else
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_mediloop_profile_timestamps() from public, anon, authenticated;

create trigger profiles_set_timestamps
before insert or update on public.profiles
for each row execute function public.set_mediloop_profile_timestamps();

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

revoke all on table public.profiles from public, anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;

create policy profiles_select_own
on public.profiles for select to authenticated
using ((select auth.uid()) = id);

create policy profiles_insert_own
on public.profiles for insert to authenticated
with check ((select auth.uid()) = id);

create policy profiles_update_own
on public.profiles for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

-- No public access, DELETE grant, signup trigger, backfill, or invented profile values.
commit;
