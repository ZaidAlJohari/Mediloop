-- M8: Health Passport share links (QR). Owner-only, FORCE RLS.
-- * A share is created only by its owner through create_passport_share(): the token is 128 bits from
--   gen_random_bytes, returned ONCE, and only its SHA-256 digest is stored (no one can read it back).
-- * Public viewing goes through passport_view(), executable by service_role only (called by the
--   passport-view Edge Function). It returns ONLY the sections the owner selected, for an unexpired,
--   unrevoked token, counts the view, and rate-limits per token and per hashed IP.
-- * Lookup is an equality match on the token's SHA-256 digest (unique index); timing of that compare
--   reveals nothing about the token itself. Every failure returns the same generic answer.
-- * Rate-limit rows hold only a salted IP hash (hashed in the Edge Function) and are deleted within
--   the hour; no raw IP is ever stored.
-- Requires pgcrypto in schema extensions (20261003000200) and health_passports (20261113000200).
-- Rollback: see the end of this file.
begin;

create table public.passport_shares (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 token_hash bytea not null unique check (length(token_hash) = 32),
 sections text[] not null check (cardinality(sections) between 1 and 7
   and sections <@ array['identity','blood_group','allergies','medications','conditions','contacts','notes']::text[]),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 view_count integer not null default 0 check (view_count >= 0),
 last_viewed_at timestamptz,
 check (expires_at > created_at and expires_at <= created_at + interval '7 days 1 minute')
);
create index passport_shares_owner on public.passport_shares(user_id, created_at desc);
alter table public.passport_shares enable row level security;
alter table public.passport_shares force row level security;
revoke all on public.passport_shares from public, anon, authenticated;
-- token_hash is deliberately NOT readable by anyone through the API.
grant select (id, user_id, sections, expires_at, revoked_at, created_at, view_count, last_viewed_at) on public.passport_shares to authenticated;
grant update (revoked_at) on public.passport_shares to authenticated;
grant delete on public.passport_shares to authenticated;
create policy passport_shares_owned on public.passport_shares for all to authenticated
 using (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false')
 with check (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');

-- Owners may only revoke (null -> now). A revoked link can never be revived.
create function mediloop_private.passport_share_revoke_only() returns trigger language plpgsql set search_path = '' as $$
begin
 if old.revoked_at is not null then raise exception 'share already revoked'; end if;
 if new.revoked_at is null then raise exception 'only revocation is allowed'; end if;
 new.revoked_at := least(new.revoked_at, now());
 return new;
end; $$;
create trigger passport_share_revoke_only before update of revoked_at on public.passport_shares
 for each row execute function mediloop_private.passport_share_revoke_only();

create table mediloop_private.passport_view_limits (
 bucket text primary key, window_start timestamptz not null, hits integer not null default 0
);
alter table mediloop_private.passport_view_limits enable row level security;
alter table mediloop_private.passport_view_limits force row level security;
revoke all on mediloop_private.passport_view_limits from public, anon, authenticated;

create function mediloop_private.base64url_encode(b bytea) returns text language sql immutable set search_path = '' as $$
 select rtrim(translate(encode(b, 'base64'), '+/', '-_'), '=');
$$;

create function public.create_passport_share(p_sections text[], p_hours integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); token bytea; s text[]; share public.passport_shares;
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'false' then return jsonb_build_object('ok', false, 'reason', 'unauthenticated'); end if;
 if p_hours is null or p_hours not in (1, 24, 168) then return jsonb_build_object('ok', false, 'reason', 'invalid_expiry'); end if;
 select coalesce(array_agg(distinct x order by x), '{}') into s from unnest(coalesce(p_sections, '{}')) x;
 if cardinality(s) = 0 or not (s <@ array['identity','blood_group','allergies','medications','conditions','contacts','notes']::text[]) then
   return jsonb_build_object('ok', false, 'reason', 'invalid_sections'); end if;
 if not exists (select 1 from public.health_passports where user_id = u) then return jsonb_build_object('ok', false, 'reason', 'no_passport'); end if;
 if (select count(*) from public.passport_shares where user_id = u and revoked_at is null and expires_at > now()) >= 10 then
   return jsonb_build_object('ok', false, 'reason', 'too_many_active'); end if;
 token := extensions.gen_random_bytes(16);
 insert into public.passport_shares(user_id, token_hash, sections, expires_at)
   values (u, extensions.digest(token, 'sha256'), s, now() + make_interval(hours => p_hours)) returning * into share;
 return jsonb_build_object('ok', true, 'id', share.id, 'token', mediloop_private.base64url_encode(token), 'expires_at', share.expires_at, 'sections', to_jsonb(share.sections));
end; $$;
revoke all on function public.create_passport_share(text[], integer) from public, anon;
grant execute on function public.create_passport_share(text[], integer) to authenticated;

create function public.passport_view(p_token text, p_ip_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare token bytea; h bytea; share public.passport_shares; p public.health_passports; prof record; result jsonb := '{}'; b text; hits integer;
begin
 delete from mediloop_private.passport_view_limits where window_start < now() - interval '1 hour';
 -- Per hashed IP: 30 lookups per 10 minutes, counted before the token is even checked.
 if p_ip_hash is not null and p_ip_hash ~ '^[0-9a-f]{64}$' then
  b := 'ip:' || p_ip_hash;
  insert into mediloop_private.passport_view_limits as l(bucket, window_start, hits) values (b, now(), 1)
   on conflict (bucket) do update set hits = case when l.window_start < now() - interval '10 minutes' then 1 else l.hits + 1 end,
    window_start = case when l.window_start < now() - interval '10 minutes' then now() else l.window_start end
   returning l.hits into hits;
  if hits > 30 then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
 end if;
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{22}$' then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
 token := decode(translate(p_token, '-_', '+/') || '==', 'base64');
 if length(token) <> 16 then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
 h := extensions.digest(token, 'sha256');
 -- Per token: 20 views per 10 minutes (bucket is the digest, never the token).
 b := 'tok:' || encode(h, 'hex');
 insert into mediloop_private.passport_view_limits as l(bucket, window_start, hits) values (b, now(), 1)
  on conflict (bucket) do update set hits = case when l.window_start < now() - interval '10 minutes' then 1 else l.hits + 1 end,
   window_start = case when l.window_start < now() - interval '10 minutes' then now() else l.window_start end
  returning l.hits into hits;
 if hits > 20 then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
 select * into share from public.passport_shares where token_hash = h and revoked_at is null and expires_at > now();
 if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
 select * into p from public.health_passports where user_id = share.user_id;
 if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
 update public.passport_shares set view_count = view_count + 1, last_viewed_at = now() where id = share.id;
 if 'identity' = any(share.sections) then
  select full_name, date_of_birth into prof from public.profiles where id = share.user_id;
  result := result || jsonb_build_object('name', prof.full_name, 'date_of_birth', prof.date_of_birth);
 end if;
 if 'blood_group' = any(share.sections) then
  result := result || jsonb_build_object('blood_group', p.blood_group, 'blood_group_documented',
    exists (select 1 from public.passport_documents d where d.user_id = share.user_id and d.supports = 'blood_group'));
 end if;
 if 'allergies' = any(share.sections) then result := result || jsonb_build_object('allergies', p.allergies); end if;
 if 'medications' = any(share.sections) then result := result || jsonb_build_object('medications', p.medications); end if;
 if 'conditions' = any(share.sections) then result := result || jsonb_build_object('conditions', p.conditions); end if;
 if 'contacts' = any(share.sections) then result := result || jsonb_build_object('contacts', p.contacts); end if;
 if 'notes' = any(share.sections) then result := result || jsonb_build_object('notes', p.notes); end if;
 return jsonb_build_object('ok', true, 'passport', result, 'sections', to_jsonb(share.sections), 'expires_at', share.expires_at, 'updated_at', p.updated_at);
end; $$;
revoke all on function public.passport_view(text, text) from public, anon, authenticated;
grant execute on function public.passport_view(text, text) to service_role;

commit;

-- Rollback (removes all share links; already-scanned links stop working immediately):
-- begin;
-- drop function public.passport_view(text, text), public.create_passport_share(text[], integer), mediloop_private.base64url_encode(bytea);
-- drop table public.passport_shares, mediloop_private.passport_view_limits;
-- drop function mediloop_private.passport_share_revoke_only();
-- commit;
