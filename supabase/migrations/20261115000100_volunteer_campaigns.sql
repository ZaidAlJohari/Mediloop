-- Volunteer campaigns entered by the MediLoop team from official announcements (Volunteers.ae,
-- Emirates Red Crescent, Dubai Cares, health authorities…). Signed-in users can only READ current
-- campaigns; nobody can write through the API. The team adds rows in the Supabase Dashboard
-- (Table Editor, which uses the service role). Every row must link to its official source, and a
-- campaign disappears automatically after its end date (UAE time).
-- Rollback: begin; drop table public.volunteer_campaigns; commit;
begin;

create table public.volunteer_campaigns (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(btrim(title)) between 3 and 160),
 organisation text not null check (char_length(btrim(organisation)) between 2 and 120),
 category text not null check (category in ('blood_donation','community','environment','education','health_awareness','elderly','emergency_official','other')),
 emirate text not null check (emirate in ('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah')),
 venue text check (venue is null or char_length(venue) <= 200),
 latitude double precision check (latitude is null or latitude between 22 and 27),
 longitude double precision check (longitude is null or longitude between 51 and 57),
 starts_on date not null,
 ends_on date not null,
 source_url text not null check (char_length(source_url) <= 500 and source_url ~ '^https://[^[:space:]]+$'),
 verified_on date not null default current_date,
 created_at timestamptz not null default now(),
 check (ends_on >= starts_on),
 check ((latitude is null) = (longitude is null))
);
create index volunteer_campaigns_current on public.volunteer_campaigns (ends_on, starts_on);
alter table public.volunteer_campaigns enable row level security;
alter table public.volunteer_campaigns force row level security;
revoke all on public.volunteer_campaigns from public, anon, authenticated;
grant select on public.volunteer_campaigns to authenticated;
create policy volunteer_campaigns_read_current on public.volunteer_campaigns for select to authenticated
 using (ends_on >= (now() at time zone 'Asia/Dubai')::date and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');

commit;
