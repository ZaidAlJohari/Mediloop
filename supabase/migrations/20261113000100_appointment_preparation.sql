-- M7: Smart Appointment Preparation. Owner-only, FORCE RLS, same style as M6E.
-- Everything here is user-entered: MediLoop never suggests, ranks or interprets symptoms.
-- Ownership is enforced by composite foreign keys (id, user_id): a row can only point at an
-- appointment or Vault document that belongs to the same user. Foreign-key checks ignore RLS,
-- so a known UUID of someone else's appointment/document can never be linked.
-- Deleting an appointment deletes its preparation (ON DELETE CASCADE).
-- Rollback: see the drop statements at the end of this file (commented out).
begin;

-- Targets for the composite ownership keys (both id columns are already primary keys).
alter table public.appointments add constraint appointments_id_user_key unique (id, user_id);
alter table public.medical_documents add constraint medical_documents_id_user_key unique (id, user_id);

-- One preparation record per appointment: ticked symptoms, notes, and the after-visit conclusion.
create table public.appointment_prep (
 appointment_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 symptoms text[] not null default '{}' check (cardinality(symptoms) <= 40 and coalesce(length(array_to_string(symptoms, '')), 0) <= 2400),
 symptom_onset text not null default '' check (length(symptom_onset) <= 120),
 symptom_notes text not null default '' check (length(symptom_notes) <= 2000),
 visit_summary text not null default '' check (length(visit_summary) <= 4000),
 recommendations text not null default '' check (length(recommendations) <= 4000),
 medications_noted text not null default '' check (length(medications_noted) <= 2000),
 follow_up_on date check (follow_up_on between '1900-01-01' and '2200-01-01'),
 follow_up_appointment_id uuid,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key (appointment_id, user_id) references public.appointments(id, user_id) on delete cascade,
 foreign key (follow_up_appointment_id, user_id) references public.appointments(id, user_id) on delete set null (follow_up_appointment_id),
 check (follow_up_appointment_id is null or follow_up_appointment_id <> appointment_id)
);

-- The user's own questions for the doctor, in their order.
create table public.appointment_questions (
 id uuid primary key default gen_random_uuid(),
 appointment_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 position integer not null check (position between 0 and 999),
 body text not null check (length(trim(body)) between 1 and 500),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key (appointment_id, user_id) references public.appointments(id, user_id) on delete cascade
);
create index appointment_questions_appt on public.appointment_questions(appointment_id, position);

-- Things to bring: either a free-text item ("ID card") or a link to one of the user's own
-- Vault documents (by id only; titles stay behind the Vault PIN), each with a packed tick.
create table public.appointment_bring_items (
 id uuid primary key default gen_random_uuid(),
 appointment_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 position integer not null check (position between 0 and 999),
 label text check (label is null or length(trim(label)) between 1 and 120),
 document_id uuid,
 packed boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check ((label is null) <> (document_id is null)),
 foreign key (appointment_id, user_id) references public.appointments(id, user_id) on delete cascade,
 foreign key (document_id, user_id) references public.medical_documents(id, user_id) on delete cascade,
 unique (appointment_id, document_id)
);
create index appointment_bring_items_appt on public.appointment_bring_items(appointment_id, position);

do $$ declare t text; begin
 foreach t in array array['appointment_prep','appointment_questions','appointment_bring_items'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('alter table public.%I force row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>''is_anonymous'',''false'') = ''false'') with check (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>''is_anonymous'',''false'') = ''false'')', t || '_owned', t);
  execute format('create trigger %I before update on public.%I for each row execute function mediloop_private.touch_updated()', t || '_updated', t);
 end loop;
end $$;

grant select, delete on public.appointment_prep, public.appointment_questions, public.appointment_bring_items to authenticated;
grant insert (appointment_id, user_id, symptoms, symptom_onset, symptom_notes, visit_summary, recommendations, medications_noted, follow_up_on, follow_up_appointment_id)
 on public.appointment_prep to authenticated;
grant update (symptoms, symptom_onset, symptom_notes, visit_summary, recommendations, medications_noted, follow_up_on, follow_up_appointment_id)
 on public.appointment_prep to authenticated;
grant insert (id, appointment_id, user_id, position, body) on public.appointment_questions to authenticated;
grant update (position, body) on public.appointment_questions to authenticated;
grant insert (id, appointment_id, user_id, position, label, document_id, packed) on public.appointment_bring_items to authenticated;
grant update (position, label, packed) on public.appointment_bring_items to authenticated;

commit;

-- Rollback (only if nothing depends on it yet; this deletes all preparation data):
-- begin;
-- drop table public.appointment_bring_items, public.appointment_questions, public.appointment_prep;
-- alter table public.medical_documents drop constraint medical_documents_id_user_key;
-- alter table public.appointments drop constraint appointments_id_user_key;
-- commit;
