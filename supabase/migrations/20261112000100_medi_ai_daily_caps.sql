-- Medi AI daily caps: 30 requests per user and 1000 for the whole service per UAE calendar day
-- (Asia/Dubai, UTC+4, no DST), reset at local midnight.
--
-- Counters live in mediloop_private (not exposed through the Data API) so deleting conversations
-- or messages can never reset them. Limits are constants on the server; clients cannot pass them.
-- The medi-ai Edge Function reserves one request before calling Gemini (as the caller), and
-- releases it with the secret key if Gemini never produced a usable reply.
-- Requires mediloop_private from 20261003000200_community_vault_appointments.sql.

create table mediloop_private.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  request_count integer not null default 0 check (request_count between 0 and 30),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create table mediloop_private.ai_usage_global_daily (
  day date primary key,
  request_count integer not null default 0 check (request_count between 0 and 1000),
  updated_at timestamptz not null default now()
);
alter table mediloop_private.ai_usage_daily enable row level security;
alter table mediloop_private.ai_usage_daily force row level security;
alter table mediloop_private.ai_usage_global_daily enable row level security;
alter table mediloop_private.ai_usage_global_daily force row level security;
revoke all on mediloop_private.ai_usage_daily, mediloop_private.ai_usage_global_daily from public, anon, authenticated;

create function mediloop_private.ai_day() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Dubai')::date;
$$;
revoke all on function mediloop_private.ai_day() from public, anon, authenticated;

-- Reserve one Medi AI request for the signed-in caller. Never raises for limit outcomes, so the
-- Edge Function can map them to clear messages. Row locks serialise concurrent requests.
create function public.consume_ai_request() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  d date := mediloop_private.ai_day();
  user_used integer;
  global_used integer;
begin
  if u is null or coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'false' then
    return jsonb_build_object('allowed', false, 'reason', 'unauthenticated');
  end if;
  insert into mediloop_private.ai_usage_daily(user_id, day) values (u, d) on conflict do nothing;
  insert into mediloop_private.ai_usage_global_daily(day) values (d) on conflict do nothing;
  select request_count into user_used from mediloop_private.ai_usage_daily where user_id = u and day = d for update;
  if user_used >= 30 then
    return jsonb_build_object('allowed', false, 'reason', 'user_limit', 'day', d, 'user_limit', 30, 'user_used', user_used);
  end if;
  select request_count into global_used from mediloop_private.ai_usage_global_daily where day = d for update;
  if global_used >= 1000 then
    return jsonb_build_object('allowed', false, 'reason', 'global_limit', 'day', d, 'user_limit', 30, 'user_used', user_used);
  end if;
  update mediloop_private.ai_usage_daily set request_count = request_count + 1, updated_at = now() where user_id = u and day = d;
  update mediloop_private.ai_usage_global_daily set request_count = request_count + 1, updated_at = now() where day = d;
  return jsonb_build_object('allowed', true, 'day', d, 'user_limit', 30, 'user_used', user_used + 1);
end;
$$;
revoke all on function public.consume_ai_request() from public, anon;
grant execute on function public.consume_ai_request() to authenticated;

-- Give back a reservation for the day it was taken. Server-only (secret key / service_role):
-- a client able to call this could bypass the cap.
create function public.release_ai_request(p_user_id uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare released boolean;
begin
  if p_user_id is null or p_day is null then return false; end if;
  update mediloop_private.ai_usage_daily set request_count = request_count - 1, updated_at = now()
    where user_id = p_user_id and day = p_day and request_count > 0;
  released := found;
  if released then
    update mediloop_private.ai_usage_global_daily set request_count = request_count - 1, updated_at = now()
      where day = p_day and request_count > 0;
  end if;
  return released;
end;
$$;
revoke all on function public.release_ai_request(uuid, date) from public, anon, authenticated;
grant execute on function public.release_ai_request(uuid, date) to service_role;
