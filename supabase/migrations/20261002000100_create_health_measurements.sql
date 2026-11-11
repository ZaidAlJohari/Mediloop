-- Apply once in Supabase SQL Editor, in full. No measurement data is inserted.
-- Conflicting existing objects fail the transaction rather than hiding schema drift.
begin;

create table public.health_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  metric_type text not null,
  value numeric,
  systolic numeric,
  diastolic numeric,
  unit text not null,
  source text not null default 'manual',
  recorded_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint health_measurements_source_check check (source = 'manual'),
  constraint health_measurements_metric_unit_check check (
    (metric_type = 'weight' and unit = 'kg') or
    (metric_type = 'resting_heart_rate' and unit = 'bpm') or
    (metric_type = 'blood_pressure' and unit = 'mmHg') or
    (metric_type = 'blood_oxygen' and unit = '%') or
    (metric_type = 'body_temperature' and unit = '°C') or
    (metric_type = 'blood_glucose' and unit = 'mg/dL')
  ),
  constraint health_measurements_value_shape_check check (
    (metric_type = 'blood_pressure' and value is null
      and systolic is not null and diastolic is not null) or
    (metric_type <> 'blood_pressure' and value is not null
      and systolic is null and diastolic is null)
  ),
  -- Broad manual-input plausibility bounds, NOT healthy/diagnostic ranges.
  -- Unconstrained numeric avoids automatic rounding; excess precision is rejected.
  constraint health_measurements_weight_check check (
    metric_type <> 'weight' or (value > 0 and value <= 1000 and value = trunc(value, 4))
  ),
  constraint health_measurements_resting_heart_rate_check check (
    metric_type <> 'resting_heart_rate' or
      (value >= 1 and value <= 400 and value = trunc(value))
  ),
  constraint health_measurements_systolic_check check (
    systolic is null or (systolic >= 1 and systolic <= 500 and systolic = trunc(systolic))
  ),
  constraint health_measurements_diastolic_check check (
    diastolic is null or (diastolic >= 1 and diastolic <= 350 and diastolic = trunc(diastolic))
  ),
  constraint health_measurements_oxygen_check check (
    metric_type <> 'blood_oxygen' or
      (value > 0 and value <= 100 and value = trunc(value, 4))
  ),
  constraint health_measurements_temperature_check check (
    metric_type <> 'body_temperature' or
      (value >= 10 and value <= 50 and value = trunc(value, 4))
  ),
  constraint health_measurements_glucose_check check (
    metric_type <> 'blood_glucose' or
      (value > 0 and value <= 3000 and value = trunc(value, 4))
  ),
  constraint health_measurements_recorded_at_check check (
    isfinite(recorded_at) and recorded_at >= timestamptz '0001-01-01 00:00:00+00'
  )
);

-- Stable ordering for latest-per-metric and paginated history, including tied timestamps.
create index health_measurements_metric_history_idx
  on public.health_measurements (user_id, metric_type, recorded_at desc, id desc);
create index health_measurements_history_idx
  on public.health_measurements (user_id, recorded_at desc, id desc);

create function public.guard_mediloop_health_measurement()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id
      or new.source is distinct from old.source then
      raise exception 'Measurement identity, ownership and source cannot be changed';
    end if;
    new.created_at := old.created_at;
  else
    new.created_at := now();
  end if;
  -- Small device/server clock differences are tolerated; the UI rejects future input.
  if new.recorded_at > statement_timestamp() + interval '5 minutes' then
    raise exception 'Measurement time cannot be more than five minutes in the future';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.guard_mediloop_health_measurement() from public, anon, authenticated;
create trigger health_measurements_guard
before insert or update on public.health_measurements
for each row execute function public.guard_mediloop_health_measurement();

alter table public.health_measurements enable row level security;
alter table public.health_measurements force row level security;
revoke all on table public.health_measurements from public, anon, authenticated;
grant select, insert, update, delete on table public.health_measurements to authenticated;

create policy health_measurements_select_own
on public.health_measurements for select to authenticated
using ((select auth.uid()) = user_id);

create policy health_measurements_insert_own_manual
on public.health_measurements for insert to authenticated
with check ((select auth.uid()) = user_id and source = 'manual');

create policy health_measurements_update_own_manual
on public.health_measurements for update to authenticated
using ((select auth.uid()) = user_id and source = 'manual')
with check ((select auth.uid()) = user_id and source = 'manual');

create policy health_measurements_delete_own_manual
on public.health_measurements for delete to authenticated
using ((select auth.uid()) = user_id and source = 'manual');

commit;
