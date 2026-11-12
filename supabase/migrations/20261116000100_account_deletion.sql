-- In-app account deletion: rate limit and Vault purge procedure for the delete-account Edge Function.
-- * The function verifies the caller's JWT, then reserves an attempt here AS THE CALLER (this
--   function reads auth.uid(); it never takes a user id as a parameter).
-- * At most 3 attempts per user per hour, so a stolen session cannot hammer Storage or Auth.
--   An attempt is counted before any data is touched; a failed attempt can be retried.
-- * The counter row references auth.users ON DELETE CASCADE, so it disappears with the account.
-- * Vault metadata is the one exception to plain cascading: medical_documents rows are kept as
--   ownership tombstones, and document_delete_guard refuses the auth.users cascade ("Vault ownership
--   cleanup required before account deletion"). This migration adds that reviewed administrative
--   procedure: account_deletion_purge_vault_records(user), service_role only, which deletes ONE
--   user's Vault rows by setting a transaction-local flag the guard recognises for that user only.
--   The Edge Function calls it before deleting Storage objects (it also blocks new uploads, whose
--   Storage policy needs a row), verifies the Vault folder is empty, then deletes the auth user.
-- * Everything else is removed by the existing ON DELETE CASCADE foreign keys on auth.users
--   (profiles, measurements, conversations/messages, appointments + preparation, Vault PIN and
--   sessions, Health Passport + documents + share links, Care Circle invites/memberships,
--   Medi AI usage). care_invites.used_by is SET NULL on the inviter's side.
-- Requires mediloop_private (20261003000200). Rollback: see the end of this file.
begin;

create table mediloop_private.account_deletion_attempts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 window_start timestamptz not null default now(),
 attempts integer not null default 0 check (attempts between 0 and 3)
);
alter table mediloop_private.account_deletion_attempts enable row level security;
alter table mediloop_private.account_deletion_attempts force row level security;
revoke all on mediloop_private.account_deletion_attempts from public, anon, authenticated;

-- Never raises for limit outcomes, so the Edge Function can map them to a clear message.
create function public.reserve_account_deletion() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); used integer;
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'false' then
  return jsonb_build_object('allowed', false, 'reason', 'unauthenticated');
 end if;
 insert into mediloop_private.account_deletion_attempts as a(user_id) values (u)
  on conflict (user_id) do update set
   attempts = case when a.window_start < now() - interval '1 hour' then 0 else a.attempts end,
   window_start = case when a.window_start < now() - interval '1 hour' then now() else a.window_start end
  returning a.attempts into used;
 if used >= 3 then return jsonb_build_object('allowed', false, 'reason', 'rate_limited'); end if;
 update mediloop_private.account_deletion_attempts set attempts = attempts + 1 where user_id = u;
 return jsonb_build_object('allowed', true, 'remaining', 2 - used);
end; $$;
revoke all on function public.reserve_account_deletion() from public, anon;
grant execute on function public.reserve_account_deletion() to authenticated;

-- Same guard as 20261003000200, plus one bypass: inside account_deletion_purge_vault_records for
-- exactly that user. Clients cannot set this flag (PostgREST exposes no way to run set_config), and
-- the flag is transaction-local. Ordinary deletes keep the tombstone behaviour.
create or replace function mediloop_private.document_delete_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if current_setting('mediloop.vault_purge_user', true) = old.user_id::text then
  return old;
 end if;
 if not exists(select 1 from auth.users where id=old.user_id) then
  raise exception 'Vault ownership cleanup required before account deletion';
 end if;
 if old.upload_status<>'deleted' then
  update public.medical_documents set upload_status='deleting' where id=old.id;
 end if;
 return null;
end; $$;
revoke all on function mediloop_private.document_delete_guard() from public,anon,authenticated;

-- Deletes every Vault metadata row of one user (passport_documents and appointment_bring_items
-- linked to them cascade). Called only by the delete-account Edge Function with the secret key,
-- after it has verified the caller's JWT for this user id. Returns the number of rows removed.
create function public.account_deletion_purge_vault_records(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
 if p_user is null then return 0; end if;
 perform set_config('mediloop.vault_purge_user', p_user::text, true);
 delete from public.medical_documents where user_id = p_user;
 get diagnostics n = row_count;
 perform set_config('mediloop.vault_purge_user', '', true);
 return n;
end; $$;
revoke all on function public.account_deletion_purge_vault_records(uuid) from public, anon, authenticated;
grant execute on function public.account_deletion_purge_vault_records(uuid) to service_role;

commit;

-- Rollback (the Edge Function then answers "unavailable" and deletes nothing):
-- begin;
-- drop function public.account_deletion_purge_vault_records(uuid);
-- create or replace function mediloop_private.document_delete_guard() returns trigger language plpgsql security definer set search_path='' as $$
-- begin
--  if not exists(select 1 from auth.users where id=old.user_id) then
--   raise exception 'Vault ownership cleanup required before account deletion';
--  end if;
--  if old.upload_status<>'deleted' then
--   update public.medical_documents set upload_status='deleting' where id=old.id;
--  end if;
--  return null;
-- end; $$;
-- drop function public.reserve_account_deletion();
-- drop table mediloop_private.account_deletion_attempts;
-- commit;
