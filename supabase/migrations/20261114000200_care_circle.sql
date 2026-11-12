-- M8: Care Circle v1 (read-only sharing with trusted adults who have their own MediLoop account).
-- Design for safety:
-- * NO policy on any existing table is widened. appointments, health_passports and profiles stay
--   owner-only, so nothing can leak through joins or the REST API.
-- * Members read ONLY through security-definer functions that check, on every call, an active,
--   accepted, unrevoked membership with the right scope (revocation is immediate), and return a
--   fixed, minimal set of columns:
--     appointments: provider, specialty, facility, starts_at of upcoming appointments
--                   (never notes, address, phone or appointment preparation);
--     passport:     blood group (+ whether a supporting document exists), allergies,
--                   medications, conditions, emergency contacts (never notes or documents).
-- * Invites: 128-bit code returned once, only its SHA-256 stored, single use, expires (24h/7d).
-- * Scopes default to none; only the owner changes them; members can only leave.
-- * Not supported in v1: managing someone else's account, minors' accounts, write access.
-- Requires pgcrypto (20261003000200), health_passports/passport_documents (20261113000200),
-- base64url_encode (20261114000100). Rollback: see the end of this file.
begin;

create table public.care_invites (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 code_hash bytea not null unique check (length(code_hash) = 32),
 expires_at timestamptz not null,
 used_at timestamptz,
 used_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 check (expires_at > created_at and expires_at <= created_at + interval '7 days 1 minute')
);
create table public.care_members (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 scopes text[] not null default '{}' check (scopes <@ array['appointments','passport']::text[]),
 status text not null default 'active' check (status in ('active','revoked','left')),
 -- The owner must confirm who this is (name + masked email) before any scope can be enabled.
 identity_confirmed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique (owner_id, member_id),
 check (owner_id <> member_id)
);
do $$ declare t text; begin
 foreach t in array array['care_invites','care_members'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('alter table public.%I force row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
 end loop;
end $$;
-- Read access only; every change goes through the functions below. code_hash is never readable.
grant select (id, owner_id, expires_at, used_at, created_at) on public.care_invites to authenticated;
create policy care_invites_owner_read on public.care_invites for select to authenticated
 using (owner_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');
grant select (id, owner_id, member_id, scopes, status, identity_confirmed_at, created_at, updated_at) on public.care_members to authenticated;
create policy care_members_party_read on public.care_members for select to authenticated
 using ((owner_id = (select auth.uid()) or member_id = (select auth.uid())) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');

create function mediloop_private.care_caller() returns uuid language sql stable set search_path = '' as $$
 select case when coalesce(auth.jwt()->>'is_anonymous','false') = 'false' then auth.uid() end;
$$;
revoke all on function mediloop_private.care_caller() from public, anon, authenticated;
-- True only for an active membership of the caller in p_owner's circle with the scope granted.
create function mediloop_private.care_can(p_owner uuid, p_scope text) returns boolean language sql stable security definer set search_path = '' as $$
 select exists (select 1 from public.care_members m where m.owner_id = p_owner and m.member_id = mediloop_private.care_caller()
   and m.status = 'active' and p_scope = any(m.scopes));
$$;
revoke all on function mediloop_private.care_can(uuid, text) from public, anon, authenticated;

create function public.create_care_invite(p_hours integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := mediloop_private.care_caller(); code bytea; inv public.care_invites;
begin
 if u is null then return jsonb_build_object('ok', false, 'reason', 'unauthenticated'); end if;
 if p_hours is null or p_hours not in (24, 168) then return jsonb_build_object('ok', false, 'reason', 'invalid_expiry'); end if;
 if (select count(*) from public.care_invites where owner_id = u and used_at is null and expires_at > now()) >= 5 then
   return jsonb_build_object('ok', false, 'reason', 'too_many_open'); end if;
 code := extensions.gen_random_bytes(16);
 insert into public.care_invites(owner_id, code_hash, expires_at) values (u, extensions.digest(code, 'sha256'), now() + make_interval(hours => p_hours)) returning * into inv;
 return jsonb_build_object('ok', true, 'code', mediloop_private.base64url_encode(code), 'expires_at', inv.expires_at);
end; $$;

create function public.accept_care_invite(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := mediloop_private.care_caller(); code bytea; inv public.care_invites; owner_name text;
begin
 if u is null then return jsonb_build_object('ok', false, 'reason', 'unauthenticated'); end if;
 if p_code is null or p_code !~ '^[A-Za-z0-9_-]{22}$' then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
 code := decode(translate(p_code, '-_', '+/') || '==', 'base64');
 select * into inv from public.care_invites where code_hash = extensions.digest(code, 'sha256') and used_at is null and expires_at > now() for update;
 if not found then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
 if inv.owner_id = u then return jsonb_build_object('ok', false, 'reason', 'own_invite'); end if;
 update public.care_invites set used_at = now(), used_by = u where id = inv.id;
 -- Re-joining after revoke/leave starts again with no access; the owner must grant it.
 insert into public.care_members(owner_id, member_id) values (inv.owner_id, u)
  on conflict (owner_id, member_id) do update set status = 'active', scopes = '{}', identity_confirmed_at = null, updated_at = now();
 select full_name into owner_name from public.profiles where id = inv.owner_id;
 return jsonb_build_object('ok', true, 'owner_name', owner_name);
end; $$;

create function public.set_care_scopes(p_membership uuid, p_scopes text[]) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := mediloop_private.care_caller(); s text[];
begin
 select coalesce(array_agg(distinct x order by x), '{}') into s from unnest(coalesce(p_scopes, '{}')) x;
 if u is null or not (s <@ array['appointments','passport']::text[]) then return false; end if;
 -- No access can be granted before the owner has seen and confirmed the member's identity.
 update public.care_members set scopes = s, updated_at = now() where id = p_membership and owner_id = u and status = 'active'
   and (cardinality(s) = 0 or identity_confirmed_at is not null);
 return found;
end; $$;

-- Owner confirms they recognise the member (shown with name and masked email).
create function public.confirm_care_member(p_membership uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := mediloop_private.care_caller();
begin
 if u is null then return false; end if;
 update public.care_members set identity_confirmed_at = coalesce(identity_confirmed_at, now()), updated_at = now()
  where id = p_membership and owner_id = u and status = 'active';
 return found;
end; $$;

create function public.revoke_care_member(p_membership uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := mediloop_private.care_caller();
begin
 if u is null then return false; end if;
 update public.care_members set status = 'revoked', scopes = '{}', updated_at = now() where id = p_membership and owner_id = u and status = 'active';
 return found;
end; $$;

create function public.leave_care_circle(p_membership uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := mediloop_private.care_caller();
begin
 if u is null then return false; end if;
 update public.care_members set status = 'left', scopes = '{}', updated_at = now() where id = p_membership and member_id = u and status = 'active';
 return found;
end; $$;

-- "m***@gmail.com": enough for the owner to recognise who joined, without revealing the address.
create function mediloop_private.mask_email(e text) returns text language sql immutable set search_path = '' as $$
 select case when e is null or position('@' in e) < 2 then null
   else left(e, 1) || '***@' || split_part(e, '@', 2) end;
$$;
revoke all on function mediloop_private.mask_email(text) from public, anon, authenticated;
-- Names are shown only between the two people in an active membership. The owner also sees the
-- member's masked email (the invitee is told this before accepting).
create function public.care_my_members() returns table (id uuid, member_name text, member_email_masked text, identity_confirmed boolean, scopes text[], status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
 select m.id, p.full_name, mediloop_private.mask_email(u.email::text), m.identity_confirmed_at is not null, m.scopes, m.status, m.created_at
 from public.care_members m left join public.profiles p on p.id = m.member_id left join auth.users u on u.id = m.member_id
 where m.owner_id = mediloop_private.care_caller() and m.status = 'active' order by m.created_at;
$$;
create function public.care_shared_with_me() returns table (id uuid, owner_id uuid, owner_name text, scopes text[])
language sql stable security definer set search_path = '' as $$
 select m.id, m.owner_id, p.full_name, m.scopes from public.care_members m left join public.profiles p on p.id = m.owner_id
 where m.member_id = mediloop_private.care_caller() and m.status = 'active' order by m.created_at;
$$;
create function public.care_upcoming_appointments(p_owner uuid) returns table (provider text, specialty text, facility text, starts_at timestamptz)
language sql stable security definer set search_path = '' as $$
 select a.provider, a.specialty, a.facility, a.starts_at from public.appointments a
 where mediloop_private.care_can(p_owner, 'appointments') and a.user_id = p_owner and a.status = 'upcoming' and a.starts_at >= now()
 order by a.starts_at limit 20;
$$;
create function public.care_passport(p_owner uuid) returns jsonb language sql stable security definer set search_path = '' as $$
 select case when mediloop_private.care_can(p_owner, 'passport') then (
   select jsonb_build_object('blood_group', h.blood_group, 'blood_group_documented',
     exists (select 1 from public.passport_documents d where d.user_id = p_owner and d.supports = 'blood_group'),
     'allergies', h.allergies, 'medications', h.medications, 'conditions', h.conditions, 'contacts', h.contacts, 'updated_at', h.updated_at)
   from public.health_passports h where h.user_id = p_owner) end;
$$;

do $$ declare f text; begin
 foreach f in array array['create_care_invite(integer)','accept_care_invite(text)','set_care_scopes(uuid,text[])','confirm_care_member(uuid)','revoke_care_member(uuid)','leave_care_circle(uuid)',
   'care_my_members()','care_shared_with_me()','care_upcoming_appointments(uuid)','care_passport(uuid)'] loop
  execute format('revoke all on function public.%s from public, anon', f);
  execute format('grant execute on function public.%s to authenticated', f);
 end loop;
end $$;
create trigger care_members_updated before update on public.care_members for each row execute function mediloop_private.touch_updated();

commit;

-- Rollback (ends all sharing immediately):
-- begin;
-- drop function public.care_passport(uuid), public.care_upcoming_appointments(uuid), public.care_shared_with_me(), public.care_my_members(),
--   public.leave_care_circle(uuid), public.revoke_care_member(uuid), public.confirm_care_member(uuid), mediloop_private.mask_email(text), public.set_care_scopes(uuid, text[]), public.accept_care_invite(text),
--   public.create_care_invite(integer), mediloop_private.care_can(uuid, text), mediloop_private.care_caller();
-- drop table public.care_members, public.care_invites;
-- commit;
