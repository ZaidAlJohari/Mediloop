-- Health Readiness Check (public /check) responses. FORCE RLS.
-- * anon and authenticated may only INSERT, and only these columns: name, email, lang, answers, score,
--   consent. No SELECT/UPDATE/DELETE through the API, so nobody can read responses back (the client
--   inserts with return=minimal).
-- * A BEFORE INSERT trigger normalises name/email, validates the answers against the six questions and
--   RECOMPUTES the score from them (the client's score is never trusted), and rate-limits:
--   max 5 responses per email per 24 hours, and max 500 responses per hour overall.
-- * The readiness-email Edge Function (service_role) works only through the service_role-only
--   functions below: readiness_pending, readiness_mark_emailed, readiness_unsubscribe, readiness_cleanup.
-- * Retention: rows older than 12 months are deleted by readiness_cleanup() (called on each daily run).
-- Points must match src/features/readiness/readiness-model.ts and the readiness-email function
-- (tests/readiness-check.test.mjs checks all three).
-- Rollback: see the end of this file.
begin;

create table public.readiness_responses (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 name text not null check (char_length(name) between 1 and 80 and name = btrim(name) and name !~ '[[:cntrl:]]'),
 email text not null check (char_length(email) <= 254 and email = lower(btrim(email)) and email ~ '^[^[:space:][:cntrl:]@]+@[^[:space:][:cntrl:]@]+\.[^[:space:][:cntrl:]@]+$'),
 lang text not null default 'en' check (lang in ('en', 'ar')),
 answers jsonb not null check (jsonb_typeof(answers) = 'object'),
 score integer not null check (score between 0 and 100),
 consent boolean not null check (consent),
 emailed_at timestamptz,
 unsubscribed boolean not null default false
);
create index readiness_responses_email on public.readiness_responses(email, created_at desc);
create index readiness_responses_pending on public.readiness_responses(created_at) where emailed_at is null and not unsubscribed;
create index readiness_responses_created on public.readiness_responses(created_at);

alter table public.readiness_responses enable row level security;
alter table public.readiness_responses force row level security;
revoke all on public.readiness_responses from public, anon, authenticated;
grant insert (name, email, lang, answers, score, consent) on public.readiness_responses to anon, authenticated;
create policy readiness_insert_only on public.readiness_responses for insert to anon, authenticated
 with check (
  consent = true
  and score between 0 and 100
  and char_length(name) between 1 and 80
  and char_length(email) <= 254
  and email ~ '^[^[:space:][:cntrl:]@]+@[^[:space:][:cntrl:]@]+\.[^[:space:][:cntrl:]@]+$'
  and emailed_at is null
  and unsubscribed = false
 );

-- Question id -> option id -> points (max 2 each, 12 in total).
create function mediloop_private.readiness_points() returns jsonb language sql immutable set search_path = '' as $$
 select '{"blood_group":{"sure":2,"think":1,"no":0},
          "medications":{"yes":2,"some":1,"no":0,"none":2},
          "lab_results":{"one_place":2,"scattered":1,"unknown":0},
          "questions":{"always":2,"sometimes":1,"never":0},
          "emergency_info":{"yes":2,"maybe":1,"no":0},
          "checkup":{"recent":2,"few_years":1,"long_ago":0}}'::jsonb;
$$;
revoke all on function mediloop_private.readiness_points() from public, anon, authenticated;

create function mediloop_private.readiness_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := mediloop_private.readiness_points(); k text; points integer := 0;
begin
 new.name := btrim(coalesce(new.name, ''));
 new.email := lower(btrim(coalesce(new.email, '')));
 new.created_at := now();
 if jsonb_typeof(new.answers) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(new.answers)) <> (select count(*) from jsonb_object_keys(m)) then
  raise exception 'readiness_invalid_answers' using errcode = '22023';
 end if;
 for k in select jsonb_object_keys(m) loop
  if jsonb_typeof(new.answers -> k) is distinct from 'string' or not ((m -> k) ? (new.answers ->> k)) then
   raise exception 'readiness_invalid_answers' using errcode = '22023';
  end if;
  points := points + ((m -> k) ->> (new.answers ->> k))::integer;
 end loop;
 new.score := round(points * 100.0 / 12)::integer;
 -- Rate limits. The advisory lock serialises concurrent inserts for the same address.
 perform pg_advisory_xact_lock(hashtext('readiness:' || new.email));
 if (select count(*) from public.readiness_responses where email = new.email and created_at > now() - interval '24 hours') >= 5
    or (select count(*) from public.readiness_responses where created_at > now() - interval '1 hour') >= 500 then
  raise exception 'readiness_rate_limited' using errcode = 'P0001';
 end if;
 return new;
end; $$;
revoke all on function mediloop_private.readiness_before_insert() from public, anon, authenticated;
create trigger readiness_before_insert before insert on public.readiness_responses
 for each row execute function mediloop_private.readiness_before_insert();

-- Daily email: the latest not-yet-emailed response per address, with consent, score below 70,
-- from the last 14 days (older failures stop being retried), and not unsubscribed since.
create function public.readiness_pending(p_limit integer) returns table (id uuid, name text, email text, lang text, answers jsonb, score integer)
language sql stable security definer set search_path = '' as $$
 select p.id, p.name, p.email, p.lang, p.answers, p.score from (
  select distinct on (r.email) r.* from public.readiness_responses r
  where r.emailed_at is null and r.consent and not r.unsubscribed and r.created_at > now() - interval '14 days'
  order by r.email, r.created_at desc
 ) p
 where p.score < 70
  and not exists (select 1 from public.readiness_responses u where u.email = p.email and u.unsubscribed and u.created_at >= p.created_at)
 order by p.created_at
 limit least(greatest(coalesce(p_limit, 0), 0), 200);
$$;
-- After a successful send: marks that response and any older pending ones for the same address.
create function public.readiness_mark_emailed(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.readiness_responses;
begin
 select * into r from public.readiness_responses where id = p_id;
 if not found then return false; end if;
 update public.readiness_responses set emailed_at = now() where email = r.email and emailed_at is null and created_at <= r.created_at;
 return true;
end; $$;
-- Unsubscribe link (signed token checked in the Edge Function): stops emails to that address.
create function public.readiness_unsubscribe(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare e text;
begin
 select email into e from public.readiness_responses where id = p_id;
 if not found then return false; end if;
 update public.readiness_responses set unsubscribed = true where email = e;
 return true;
end; $$;
-- Retention: responses are kept for 12 months.
create function public.readiness_cleanup() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
 delete from public.readiness_responses where created_at < now() - interval '12 months';
 get diagnostics n = row_count;
 return n;
end; $$;
revoke all on function public.readiness_pending(integer), public.readiness_mark_emailed(uuid), public.readiness_unsubscribe(uuid), public.readiness_cleanup()
 from public, anon, authenticated;
grant execute on function public.readiness_pending(integer), public.readiness_mark_emailed(uuid), public.readiness_unsubscribe(uuid), public.readiness_cleanup()
 to service_role;

commit;

-- Rollback (deletes every Readiness Check response):
-- begin;
-- drop function public.readiness_pending(integer), public.readiness_mark_emailed(uuid), public.readiness_unsubscribe(uuid), public.readiness_cleanup();
-- drop table public.readiness_responses;
-- drop function mediloop_private.readiness_before_insert(), mediloop_private.readiness_points();
-- commit;
