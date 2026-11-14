-- Health Readiness Check responses (survey on the marketing website mediloopuae.netlify.app/#check,
-- inserted through the REST API with the publishable key). FORCE RLS.
-- * anon and authenticated may only INSERT, and only these columns: name, email, lang, answers, score,
--   consent. No SELECT/UPDATE/DELETE through the API, so nobody can read responses back (the client
--   inserts with return=minimal).
-- * A BEFORE INSERT trigger normalises name/email, validates the answers against the six questions and
--   RECOMPUTES the score from them (the client's score is never trusted), and rate-limits:
--   max 5 responses per email per 24 hours, and max 500 responses per hour overall.
-- * The readiness-email Edge Function (service_role) works only through the service_role-only
--   functions below: readiness_pending, readiness_mark_emailed, readiness_followups_due,
--   readiness_mark_followup, readiness_unsubscribe, readiness_cleanup.
-- * Emails (only with consent, never after unsubscribe): one result email for every score, then a short
--   follow-up sequence per address: day 3, day 10, then at most one a month for 6 months (8 follow-ups).
--   sequence_step = follow-ups sent so far; next_email_at = when the next one is due (null = none).
-- * Retention: rows older than 12 months are deleted by readiness_cleanup() (called on each daily run).
-- Points must match the readiness-email function (tests/readiness-check.test.mjs checks both).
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
 unsubscribed boolean not null default false,
 sequence_step smallint not null default 0 check (sequence_step between 0 and 8),
 next_email_at timestamptz
);
create index readiness_responses_email on public.readiness_responses(email, created_at desc);
create index readiness_responses_pending on public.readiness_responses(created_at) where emailed_at is null and not unsubscribed;
create index readiness_responses_created on public.readiness_responses(created_at);
create index readiness_responses_followup on public.readiness_responses(next_email_at) where next_email_at is not null and not unsubscribed;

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
  and sequence_step = 0
  and next_email_at is null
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

-- Result email: the latest not-yet-emailed response per address (any score), with consent, from the
-- last 14 days (older failures stop being retried), and not unsubscribed since.
create function public.readiness_pending(p_limit integer) returns table (id uuid, name text, email text, lang text, answers jsonb, score integer)
language sql stable security definer set search_path = '' as $$
 select p.id, p.name, p.email, p.lang, p.answers, p.score from (
  select distinct on (r.email) r.* from public.readiness_responses r
  where r.emailed_at is null and r.consent and not r.unsubscribed and r.created_at > now() - interval '14 days'
  order by r.email, r.created_at desc
 ) p
 where not exists (select 1 from public.readiness_responses u where u.email = p.email and u.unsubscribed and u.created_at >= p.created_at)
 order by p.created_at
 limit least(greatest(coalesce(p_limit, 0), 0), 200);
$$;
-- After a successful result email: marks that response and any older pending ones for the same address,
-- starts its follow-up sequence (first one due in 3 days) and stops any older sequence for the address.
-- Due times are 2 hours early so they land on the right daily 20:00 run.
create function public.readiness_mark_emailed(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.readiness_responses;
begin
 select * into r from public.readiness_responses where id = p_id;
 if not found then return false; end if;
 update public.readiness_responses set emailed_at = now() where email = r.email and emailed_at is null and created_at <= r.created_at;
 update public.readiness_responses set next_email_at = null where email = r.email and id <> r.id and next_email_at is not null;
 update public.readiness_responses set sequence_step = 0, next_email_at = case when unsubscribed then null else now() + interval '3 days' - interval '2 hours' end
  where id = r.id;
 return true;
end; $$;
-- Follow-ups due now: `step` is the follow-up to send (1 = day 3, 2 = day 10, 3-8 = monthly tips).
-- Skips addresses that unsubscribed since, and addresses with a newer result email still to send.
create function public.readiness_followups_due(p_limit integer) returns table (id uuid, name text, email text, lang text, answers jsonb, score integer, step integer)
language sql stable security definer set search_path = '' as $$
 select r.id, r.name, r.email, r.lang, r.answers, r.score, r.sequence_step + 1
 from public.readiness_responses r
 where r.next_email_at is not null and r.next_email_at <= now() and r.consent and not r.unsubscribed
  and r.emailed_at is not null and r.sequence_step < 8
  and not exists (select 1 from public.readiness_responses u where u.email = r.email and u.unsubscribed and u.created_at >= r.created_at)
  and not exists (select 1 from public.readiness_responses n where n.email = r.email and n.created_at > r.created_at
                  and n.emailed_at is null and n.created_at > now() - interval '14 days')
 order by r.next_email_at
 limit least(greatest(coalesce(p_limit, 0), 0), 200);
$$;
-- After a successful follow-up: records the step and schedules the next one
-- (day 10 after the result email, then 30 days after each send; none after step 8).
create function public.readiness_mark_followup(p_id uuid, p_step integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
 update public.readiness_responses set sequence_step = p_step,
  next_email_at = case when p_step >= 8 then null
                       when p_step = 1 then emailed_at + interval '10 days' - interval '2 hours'
                       else now() + interval '30 days' - interval '2 hours' end
  where id = p_id and sequence_step = p_step - 1 and next_email_at is not null and p_step between 1 and 8;
 return found;
end; $$;
-- Unsubscribe link (signed token checked in the Edge Function): stops emails to that address.
create function public.readiness_unsubscribe(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare e text;
begin
 select email into e from public.readiness_responses where id = p_id;
 if not found then return false; end if;
 update public.readiness_responses set unsubscribed = true, next_email_at = null where email = e;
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
revoke all on function public.readiness_pending(integer), public.readiness_mark_emailed(uuid), public.readiness_followups_due(integer),
 public.readiness_mark_followup(uuid, integer), public.readiness_unsubscribe(uuid), public.readiness_cleanup() from public, anon, authenticated;
grant execute on function public.readiness_pending(integer), public.readiness_mark_emailed(uuid), public.readiness_followups_due(integer),
 public.readiness_mark_followup(uuid, integer), public.readiness_unsubscribe(uuid), public.readiness_cleanup() to service_role;

commit;

-- Rollback (deletes every Readiness Check response):
-- begin;
-- drop function public.readiness_pending(integer), public.readiness_mark_emailed(uuid), public.readiness_followups_due(integer),
--  public.readiness_mark_followup(uuid, integer), public.readiness_unsubscribe(uuid), public.readiness_cleanup();
-- drop table public.readiness_responses;
-- drop function mediloop_private.readiness_before_insert(), mediloop_private.readiness_points();
-- commit;
