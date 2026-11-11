-- M6E: apply only after local security and linked-project dry-run gates pass.
-- Bucket provisioning uses the Supabase Dashboard/Storage API, not Storage table writes.
-- PIN is an additional account access layer, not end-to-end encryption.
begin;
-- Deliberately single-use: fail rather than reuse or revoke privileges on an existing namespace.
create schema mediloop_private;
revoke all on schema mediloop_private from public, anon, authenticated;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
 if to_regprocedure('extensions.crypt(text,text)') is null or to_regprocedure('extensions.gen_salt(text,integer)') is null then
  raise exception 'pgcrypto must be available in extensions';
 end if;
 if not exists(select 1 from pg_class where oid='storage.objects'::regclass and relrowsecurity) then
  raise exception 'Storage objects RLS must be enabled';
 end if;
end $$;

create table public.appointments (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 provider text not null check (length(trim(provider)) between 1 and 120),
 specialty text not null default '' check (length(specialty)<=120), facility text not null default '' check(length(facility)<=160),
 starts_at timestamptz not null check(starts_at between '1900-01-01'::timestamptz and '2200-01-01'::timestamptz),
 address text not null default '' check(length(address)<=300), phone text not null default '' check(length(phone)<=40),
 notes text not null default '' check(length(notes)<=2000), status text not null default 'upcoming' check(status in ('upcoming','completed','cancelled')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index appointments_user_date on public.appointments(user_id,starts_at,id);
alter table public.appointments enable row level security;
alter table public.appointments force row level security;
revoke all on public.appointments from public,anon,authenticated;
grant select,delete on public.appointments to authenticated;
grant insert(id,user_id,provider,specialty,facility,starts_at,address,phone,notes,status) on public.appointments to authenticated;
grant update(provider,specialty,facility,starts_at,address,phone,notes,status) on public.appointments to authenticated;
create policy appointments_owned on public.appointments for all to authenticated using(user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')='false') with check(user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')='false');

create table mediloop_private.vault_pins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 verifier text not null check(verifier ~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$'),
 failures integer not null default 0 check(failures between 0 and 4), blocked_until timestamptz,
 changed_at timestamptz not null default now()
);
create table mediloop_private.vault_sessions (
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null, expires_at timestamptz not null,
 primary key(user_id,session_id)
);
revoke all on mediloop_private.vault_pins,mediloop_private.vault_sessions from public,anon,authenticated;
alter table mediloop_private.vault_pins enable row level security;
alter table mediloop_private.vault_pins force row level security;
alter table mediloop_private.vault_sessions enable row level security;
alter table mediloop_private.vault_sessions force row level security;

create function public.vault_is_unlocked() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false')='false' and exists(select 1 from mediloop_private.vault_sessions v
 where v.user_id=auth.uid() and exists(select 1 from auth.sessions a where a.id=v.session_id and a.user_id=v.user_id) and v.session_id=nullif(auth.jwt()->>'session_id','')::uuid and v.expires_at>now());
$$;
create function public.vault_status() returns text language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' then 'unauthenticated' when not exists(select 1 from mediloop_private.vault_pins where user_id=auth.uid()) then 'setup' else 'locked' end;
$$;
-- Failure returns (rather than exceptions) ensure throttle writes are committed.
-- Row locking serializes guesses across devices. 5 attempts => 15-minute account-wide block.
create function public.vault_pin(action text, pin text default '', replacement text default '') returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid; p mediloop_private.vault_pins; fresh boolean;
begin
 if u is null or sid is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' or not exists(select 1 from auth.sessions where id=sid and user_id=u) then return 'unauthenticated'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if action='lock' then delete from mediloop_private.vault_sessions where user_id=u and session_id=sid; return 'locked'; end if;
 if action is null or action not in ('setup','unlock','change','recover') then return 'invalid'; end if;
 if pin is null or pin !~ '^[0-9]{6,12}$' then return 'invalid'; end if;
 -- All mutations are serialized per account, including lock and recovery.
 select * into p from mediloop_private.vault_pins where user_id=u for update;
 if action='setup' then
  if p.user_id is not null then return 'locked'; end if;
  insert into mediloop_private.vault_pins(user_id,verifier) values(u,extensions.crypt(pin,extensions.gen_salt('bf',12)));
 elsif action='recover' then
  -- Requires a newly authenticated session, not merely a refreshed JWT.
  select exists(select 1 from auth.sessions where id=sid and user_id=u and created_at>now()-interval '5 minutes') into fresh;
  if not fresh then return 'reauthenticate'; end if;
  if p.user_id is null then return 'setup'; end if;
  update mediloop_private.vault_pins set verifier=extensions.crypt(pin,extensions.gen_salt('bf',12)),failures=0,blocked_until=null,changed_at=now() where user_id=u;
  delete from mediloop_private.vault_sessions where user_id=u;
 else
  if p.user_id is null then return 'setup'; end if;
  if p.blocked_until>now() then return 'throttled'; end if;
  if extensions.crypt(pin,p.verifier)<>p.verifier then
   update mediloop_private.vault_pins set failures=case when failures>=4 then 0 else failures+1 end,
    blocked_until=case when failures>=4 then now()+interval '15 minutes' else null end where user_id=u;
   return 'incorrect';
  end if;
  if action='change' then
   if replacement is null or replacement !~ '^[0-9]{6,12}$' then return 'invalid'; end if;
   update mediloop_private.vault_pins set verifier=extensions.crypt(replacement,extensions.gen_salt('bf',12)),changed_at=now() where user_id=u;
   delete from mediloop_private.vault_sessions where user_id=u;
  end if;
  update mediloop_private.vault_pins set failures=0,blocked_until=null where user_id=u;
 end if;
 insert into mediloop_private.vault_sessions(user_id,session_id,expires_at) values(u,sid,now()+interval '5 minutes')
 on conflict(user_id,session_id) do update set expires_at=excluded.expires_at;
 return 'unlocked';
end; $$;
revoke all on function public.vault_pin(text,text,text),public.vault_status(),public.vault_is_unlocked() from public,anon;
grant execute on function public.vault_pin(text,text,text),public.vault_status(),public.vault_is_unlocked() to authenticated;

create table public.medical_documents (
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 120),
 category text not null check(category in ('Lab Results','Prescriptions','Imaging / Radiology','Vaccination','Doctor Reports','Discharge Documents','Insurance','Other')),
 document_date date check(document_date between '1900-01-01' and '2200-01-01'),
 upload_status text not null default 'pending' check(upload_status in ('pending','ready','deleting','deleted')),
 mime_type text not null check(mime_type in ('application/pdf','image/jpeg','image/png')),
 size_bytes bigint not null check(size_bytes between 1 and 10485760),
 object_path text not null unique,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(object_path=user_id::text||'/'||id::text||'/original.'||case mime_type when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' else 'png' end)
);
create index medical_documents_user_created on public.medical_documents(user_id,created_at desc,id);
alter table public.medical_documents enable row level security;
alter table public.medical_documents force row level security;
revoke all on public.medical_documents from public,anon,authenticated;
grant select,delete on public.medical_documents to authenticated;
grant insert(id,user_id,title,category,document_date,mime_type,size_bytes,object_path) on public.medical_documents to authenticated;
grant update(title,category,document_date) on public.medical_documents to authenticated;
create policy documents_owned_unlocked on public.medical_documents for all to authenticated
 using(user_id=(select auth.uid()) and (select public.vault_is_unlocked()))
 with check(user_id=(select auth.uid()) and (select public.vault_is_unlocked()));
create function mediloop_private.touch_updated() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end; $$;
create trigger appointments_updated before update on public.appointments for each row execute function mediloop_private.touch_updated();
create trigger documents_updated before update on public.medical_documents for each row execute function mediloop_private.touch_updated();

-- Create medical-vault through Dashboard/Storage API: private, 10485760 bytes, PDF/JPEG/PNG.
-- Policies can be installed before the bucket exists; no managed Storage rows are mutated.
-- Restrictive fences preserve this bucket's privacy even if another application policy is permissive.
create policy vault_bucket_no_client_update on storage.buckets as restrictive for update to public using(id<>'medical-vault') with check(id<>'medical-vault');
create policy vault_bucket_no_client_delete on storage.buckets as restrictive for delete to public using(id<>'medical-vault');
create policy vault_objects_no_update on storage.objects as restrictive for update to public using(bucket_id<>'medical-vault') with check(bucket_id<>'medical-vault');
-- Restrictive fence prevents unrelated permissive authenticated/anonymous policies from opening this bucket.
-- Never put private-table subqueries in a PUBLIC policy: they can break unrelated anon reads.
-- This public fence uses only built-in role/column checks. It grants no access by itself.
create policy vault_storage_client_role on storage.objects as restrictive for all to public
 using(bucket_id<>'medical-vault' or current_user='authenticated')
 with check(bucket_id<>'medical-vault' or current_user='authenticated');
create policy vault_storage_fence on storage.objects as restrictive for all to authenticated
 using(bucket_id<>'medical-vault' or ((select auth.uid()) is not null and (select public.vault_is_unlocked()) and exists(
 select 1 from public.medical_documents d where d.object_path=name and d.user_id=(select auth.uid()))))
 with check(bucket_id<>'medical-vault' or ((select auth.uid()) is not null and (select public.vault_is_unlocked()) and exists(
 select 1 from public.medical_documents d where d.object_path=name and d.user_id=(select auth.uid()))));
create policy vault_read on storage.objects for select to authenticated using(bucket_id='medical-vault' and (select public.vault_is_unlocked()) and exists(select 1 from public.medical_documents d where d.object_path=name and d.user_id=(select auth.uid())));
create policy vault_insert on storage.objects for insert to authenticated with check(bucket_id='medical-vault' and (select public.vault_is_unlocked()) and exists(select 1 from public.medical_documents d where d.object_path=name and d.user_id=(select auth.uid())));
create policy vault_delete on storage.objects for delete to authenticated using(bucket_id='medical-vault' and (select public.vault_is_unlocked()) and exists(select 1 from public.medical_documents d where d.object_path=name and d.user_id=(select auth.uid())));
-- Lifecycle RPCs retain canonical ownership forever for late authorized upload completion.
-- Deleted rows are scrubbed tombstones, hidden from the normal document list.
create policy documents_active_update on public.medical_documents as restrictive for update to authenticated
 using(upload_status in ('pending','ready')) with check(upload_status in ('pending','ready'));
create policy vault_objects_pending_insert on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'medical-vault' or exists(select 1 from public.medical_documents d
 where d.object_path=name and d.user_id=(select auth.uid()) and d.upload_status='pending'));

create function public.vault_document_transition(document_id uuid, action text) returns text
language plpgsql security definer set search_path='' as $$
declare d public.medical_documents; present boolean;
begin
 if not public.vault_is_unlocked() then return 'locked'; end if;
 select * into d from public.medical_documents where id=document_id and user_id=auth.uid() for update;
 if not found then return 'not_found'; end if;
 if action='delete' then
  if d.upload_status<>'deleted' then update public.medical_documents set upload_status='deleting' where id=d.id; end if;
  return case when d.upload_status='deleted' then 'deleted' else 'deleting' end;
 end if;
 select exists(select 1 from storage.objects where bucket_id='medical-vault' and name=d.object_path) into present;
 if action='finalize' then
  if d.upload_status<>'pending' then return d.upload_status; end if;
  if not present then return 'pending'; end if;
  update public.medical_documents set upload_status='ready' where id=d.id;
  return 'ready';
 elsif action='confirm_deleted' then
  if d.upload_status not in ('deleting','deleted') then return 'invalid'; end if;
  if present then return 'deleting'; end if;
  -- Never remove the ownership row. A previously authorized upload may still arrive.
  update public.medical_documents set upload_status='deleted',title='Deleted document',category='Other',document_date=null where id=d.id;
  return 'deleted';
 end if;
 return 'invalid';
end; $$;

-- Only records needing work, not all historical tombstones. Bounded; repeated refresh drains work.
create function public.vault_cleanup_candidates() returns table(id uuid,object_path text,upload_status text)
language sql stable security definer set search_path='' as $$
 select d.id,d.object_path,d.upload_status from public.medical_documents d
 where d.user_id=auth.uid() and public.vault_is_unlocked() and
 (d.upload_status='deleting' or (d.upload_status in ('pending','deleted') and exists(
 select 1 from storage.objects o where o.bucket_id='medical-vault' and o.name=d.object_path)))
 order by d.updated_at,d.id limit 20;
$$;
revoke all on function public.vault_document_transition(uuid,text),public.vault_cleanup_candidates() from public,anon;
grant execute on function public.vault_document_transition(uuid,text),public.vault_cleanup_candidates() to authenticated;

-- Direct DELETE is also safe: schedule cleanup, never erase ownership during an upload.
-- Account deletion must use a reviewed administrative cleanup procedure; do not silently
-- suppress its CASCADE and leave a dangling user reference.
create function mediloop_private.document_delete_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=old.user_id) then
  raise exception 'Vault ownership cleanup required before account deletion';
 end if;
 if old.upload_status<>'deleted' then
  update public.medical_documents set upload_status='deleting' where id=old.id;
 end if;
 return null;
end; $$;
create trigger document_delete_guard before delete on public.medical_documents for each row execute function mediloop_private.document_delete_guard();
revoke all on function mediloop_private.touch_updated(),mediloop_private.document_delete_guard() from public,anon,authenticated;
commit;
