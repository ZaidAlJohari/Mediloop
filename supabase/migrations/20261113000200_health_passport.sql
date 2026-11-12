-- M7: Health Passport (storage only; no QR, no public sharing). Owner-only, FORCE RLS.
-- Every value is entered by the user. Blood group is shown as "self-reported" unless the user
-- links one of their own Vault documents as supporting it (passport_documents.supports).
-- Requires medical_documents_id_user_key from 20261113000100_appointment_preparation.sql.
-- Rollback: see the drop statements at the end of this file (commented out).
begin;

-- Validates one list of entries (array of objects with bounded text fields). Immutable and pure.
create function mediloop_private.passport_list_ok(items jsonb, kind text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare e jsonb; k text; allowed text[]; required text; limits jsonb;
begin
 if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 30 then return false; end if;
 case kind
  when 'allergies' then allowed := array['name','reaction','severity']; required := 'name'; limits := '{"name":120,"reaction":200,"severity":10}';
  when 'medications' then allowed := array['name','dose','how_often']; required := 'name'; limits := '{"name":120,"dose":120,"how_often":120}';
  when 'conditions' then allowed := array['name','note']; required := 'name'; limits := '{"name":160,"note":200}';
  when 'contacts' then allowed := array['name','relation','phone']; required := 'name'; limits := '{"name":120,"relation":60,"phone":40}';
  else return false;
 end case;
 for e in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(e) <> 'object' then return false; end if;
  for k in select jsonb_object_keys(e) loop
   if not (k = any(allowed)) or jsonb_typeof(e->k) <> 'string' or length(e->>k) > (limits->>k)::int then return false; end if;
  end loop;
  if length(trim(coalesce(e->>required, ''))) = 0 then return false; end if;
  if kind = 'allergies' and coalesce(e->>'severity', 'unknown') not in ('mild','moderate','severe','unknown') then return false; end if;
  if kind = 'contacts' and (e->>'phone' is null or e->>'phone' !~ '^\+?[0-9][0-9 ()-]{5,23}$') then return false; end if;
 end loop;
 return true;
end; $$;
revoke all on function mediloop_private.passport_list_ok(jsonb, text) from public, anon, authenticated;
-- CHECK constraints run with the writer's privileges, so signed-in users need EXECUTE. They still
-- cannot call it directly: USAGE on schema mediloop_private stays revoked (tested).
grant execute on function mediloop_private.passport_list_ok(jsonb, text) to authenticated;

create table public.health_passports (
 user_id uuid primary key references auth.users(id) on delete cascade,
 blood_group text check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
 allergies jsonb not null default '[]' check (mediloop_private.passport_list_ok(allergies, 'allergies')),
 medications jsonb not null default '[]' check (mediloop_private.passport_list_ok(medications, 'medications')),
 conditions jsonb not null default '[]' check (mediloop_private.passport_list_ok(conditions, 'conditions')),
 contacts jsonb not null default '[]' check (mediloop_private.passport_list_ok(contacts, 'contacts')),
 notes text not null default '' check (length(notes) <= 2000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Optional links to the user's own Vault documents (by id; titles stay behind the Vault PIN).
create table public.passport_documents (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 document_id uuid not null,
 supports text not null check (supports in ('blood_group','allergies','medications','conditions','general')),
 created_at timestamptz not null default now(),
 foreign key (document_id, user_id) references public.medical_documents(id, user_id) on delete cascade,
 unique (user_id, document_id, supports)
);

do $$ declare t text; begin
 foreach t in array array['health_passports','passport_documents'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('alter table public.%I force row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>''is_anonymous'',''false'') = ''false'') with check (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>''is_anonymous'',''false'') = ''false'')', t || '_owned', t);
 end loop;
end $$;
create trigger health_passports_updated before update on public.health_passports for each row execute function mediloop_private.touch_updated();

grant select, delete on public.health_passports, public.passport_documents to authenticated;
grant insert (user_id, blood_group, allergies, medications, conditions, contacts, notes) on public.health_passports to authenticated;
grant update (blood_group, allergies, medications, conditions, contacts, notes) on public.health_passports to authenticated;
grant insert (id, user_id, document_id, supports) on public.passport_documents to authenticated;

commit;

-- Rollback (deletes all passport data):
-- begin;
-- drop table public.passport_documents, public.health_passports;
-- drop function mediloop_private.passport_list_ok(jsonb, text);
-- commit;
