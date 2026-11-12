# M7 report: branch `work/m7-features`

Date: 12 Nov 2026. Branched from `main` at `9808dc5` (the version live on mediloop.expo.app).
**Nothing was pushed, deployed or applied to the hosted Supabase project. No migration has been run.**
Status per CLAUDE.md: everything below is **implemented and tested locally**. None of it has been accepted on an
iPhone, deployed, or confirmed production-ready.

## Commits

| Commit | Step | What changed |
|---|---|---|
| `aacd0b5` | 0. Nearby cleanup | See "Step 0 finding". The unused live Overpass client is removed: `ENDPOINTS`, `buildQuery` and `createNearbyService`, plus their tests. The shared rules stay: validation, `normalize()` (classification, explicit-only emergency evidence, dedup, caps) and the snapshot search. The web bundle now has **0** Overpass URLs (checked by grepping the export). A test fails if a network client or endpoint comes back. |
| `9c36788` | 1. Medi AI polish | **Waiting** uses the loop loader, tied to the real pending request. **Reveal:** a reply that has already arrived fades in block by block, with the stagger capped at 0.56 s and switched off with Reduce Motion. It's visual only; the text is never typed out or changed. **Reading cards:** full-width cards with ruled headings, bullet and number markers, and a "General information, not a diagnosis." footer on every reply, plus a compact Copy button. **Follow-ups:** three generic chips (Explain more simply / Questions for my doctor / Summarise the key points). A tap only fills an empty draft, and nothing is sent. No backend change, no purple or sparkles, no voice input. |
| `6af4d54` | 2. Appointment Preparation | Migration `20261113000100_appointment_preparation.sql`, 10 SQL tests, the prep screen, and progress shown on Home's Upcoming and in Appointments. Details below. |
| `2bfec9f` | 3. Health Passport | Migration `20261113000200_health_passport.sql`, 7 SQL tests, the passport card and editor, a shared Vault picker, and entry points on Home and Profile. Details below. |
| `699a03d` | Report | This file and the screenshots. |
| *(polish commit)* | Passport polish | The card header is the brand ribbon gradient (navy `#13294B` → sky `#1F5F99` → mint `#22766A`) with white text and a thin bright sky→mint line, identical in light and dark. The logo's raw sky and mint are too light for white text (3.2:1 and 1.9:1), so each stop is deepened; white passes 5.4–14.5:1 and the contrast test checks every stop. Medications now use a pill icon (MaterialCommunityIcons `pill`) in the Passport and in prep's visit conclusion. `m7-passport*.png` were re-taken. |

### Step 0 finding (Nearby)
No runtime path could call Overpass. `use-nearby.ts` has used `createSnapshotService()` only since 12 Nov.
`createNearbyService`, `ENDPOINTS` and `buildQuery` were referenced only by each other and by tests. The URLs
were in the live bundle only because they were exported from the same module as the code the app does use.

### Step 2: Appointment Preparation
- **Before the visit**
  - *Symptoms:* 14 neutral, everyday words in alphabetical order, so nothing is ranked. The user ticks them,
    plus "When did it start?" and free text. The copy says MediLoop doesn't suggest or interpret symptoms, and
    a test bans diagnostic words.
  - *Questions:* the user's own list: add, edit, reorder (up/down), delete.
  - *Documents to bring:* free-text items, with quick-add for ID card, Insurance card and List of current
    medicines, plus Medical Vault documents. Each item has a "packed" tick.
- **"Help me draft questions"** opens an editable preview showing the exact text. The user's own questions
  are included only if they tick "Include my questions above". Symptoms, notes, documents and appointment
  details are never included. "Open in Medi AI" passes the text through a one-shot, in-memory hand-off: no
  URL, no storage, a 2-minute expiry, and it only fills the draft of a new chat. **Nothing is sent
  automatically.**
- **Vault links** store the document id only. Titles appear only after the user enters their Vault PIN
  inside the picker. The PIN is checked on the server, and the Vault is locked again on "Done", on Cancel
  and when the screen closes. Documents are never sent to Medi AI.
- **After the visit:** what the doctor said, recommendations, medications mentioned and a follow-up date.
  "Create a follow-up appointment" adds an appointment to the user's own list after a confirmation. It does
  not book anything.
- **Progress:** "3 questions · 2 documents · 2 symptoms noted" on Home's Upcoming and on every appointment
  card, each with a **Prepare** button.
- **Database** (owner-only, FORCE RLS, column-level grants, M6E style)
  - Tables: `appointment_prep`, `appointment_questions`, `appointment_bring_items`.
  - **Ownership is enforced in SQL by composite foreign keys** `(appointment_id, user_id)` and
    `(document_id, user_id)`. Foreign-key checks ignore RLS, so a user can never attach preparation to, or
    link, another user's appointment or document, even if they know its UUID. Tested.
  - Deleting an appointment deletes its preparation (cascade, tested). A deleted follow-up is unlinked
    without losing the notes.
  - Two unique constraints are added on existing tables, `appointments(id, user_id)` and
    `medical_documents(id, user_id)`. They're always satisfied, because `id` is already the primary key.

### Step 3: Health Passport
- **Fields:** blood group, allergies with severity, current medications (dose "as written on the label"),
  conditions, emergency contacts (name, relation, phone) and notes. All are entered by the owner.
- **Blood group** reads **"Self-reported"** unless the owner links a Vault document as supporting it. Other
  documents can be linked as supporting allergies, medications, conditions or general.
- **Passport card:** large blood group, red badge for a *severe* allergy, tap-to-call that asks for
  confirmation first, the owner's name and date of birth from their own profile, and "Entered by the owner.
  Not verified by MediLoop or a clinician."
  - Ready for Arabic: logical flex layout only (no left/right), and all labels are in one `PASSPORT_TEXT`
    object. Tested.
- **No QR and no public link.** There's only a disabled **"Share (coming soon)"** button.
- **Entry points:** a Home shortcut and Profile → Your tools. The feature has one icon (`book`) everywhere.
- **Database**
  - Tables: `health_passports` (one row per user; each list is a JSON array checked element by element by
    `mediloop_private.passport_list_ok`) and `passport_documents` (composite-key Vault links).
  - Users get EXECUTE on that validator, because Postgres runs CHECK constraints with the writer's
    privileges. They still can't call it directly, because the schema stays closed. Tested.

### Works against the current hosted database (before Friday)
- If the new tables are missing, Appointment Prep and Passport show a calm **"Not available yet"** card, and
  the progress lines are hidden.
  - Unit-tested with a fake database returning PostgREST `PGRST205`.
- Also **checked against the real hosted project**, through a temporary web screen that was deleted
  afterwards, using anonymous read-only requests:
  - All five new tables returned 404.
  - `prep.load` → unavailable, `prep.counts` → `null`, `passport.load` → unavailable.
  - The Passport screen rendered "Not available yet".
  - No console errors.

## Check results (final)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors, 0 warnings |
| `node --test tests/*.test.mjs` | ✅ **249/249** (232 before M7; 7 live-Overpass tests were removed with the code, and 24 were added) |
| SQL checks (PGlite): `community-database-check`, `medi-ai-quota-database-check`, `m7-prep-database-check`, `m7-passport-database-check` | ✅ **53/53** (36 + 10 + 7) |
| `npx expo export --platform web` / `--platform ios` | ✅ / ✅ Hermes bytecode |

Run the SQL checks with:
`node --test tests/community-database-check.mjs tests/medi-ai-quota-database-check.mjs tests/m7-prep-database-check.mjs tests/m7-passport-database-check.mjs`

Note: a new route only type-checks after Expo regenerates `.expo/types`. Run `npx expo start` once and stop
it, if `tsc` complains about `/appointment-prep` or `/health-passport`.

## Screenshots (`docs/screenshots/`, all labelled SAMPLE data, light and dark)
Web build, 390 pt wide at 2×, rendered from a temporary preview screen that was deleted before committing:
- `m7-chat.png` / `m7-chat-dark.png`: reply card, footer, Copy, follow-up chips, loop typing indicator.
- `m7-prep.png` / `m7-prep-dark.png`: Upcoming with progress, Symptoms, Questions, Documents to bring.
- `m7-after.png` / `m7-after-dark.png`: Visit conclusion with a follow-up date.
- `m7-passport.png` / `m7-passport-dark.png`: the Passport card.
- `m7-unavailable.png` / `m7-unavailable-dark.png`: the "Not available yet" state.

## Not tested (be honest about these)
- **Nothing on an iPhone or Android.** The Reanimated block reveal, the chips and the new screens have only
  been seen in a web build.
- **No signed-in session.** Saving prep, reordering questions, linking a real Vault document, creating a
  follow-up and saving a Passport have never run against a real database with a real user. They're covered
  only by PGlite SQL tests and unit tests with a fake client.
- The migrations have **never run on hosted Postgres 17** (PGlite only). That covers `on delete set null
  (column)` (Postgres 15+), the constraint additions on existing tables, and PostgREST picking up the new
  tables afterwards.
- The Vault picker's unlock → choose → lock flow on a real account.
- Arabic and right-to-left: the layout is prepared, but nothing has been translated or viewed in RTL.
- `tel:` dialling from the Passport card on a device.
- Medi AI follow-up chips with a real reply, against the deployed function.

---

## Friday: supervised database session, in order

Run these from `~/Desktop/MediLoop`. Stop at any step whose result isn't exactly as described.

**1. Get the code you're deploying onto `main`.** This is local only; push when you're ready.
```
cd ~/Desktop/MediLoop
git checkout main
git merge --ff-only work/m7-features
git log --oneline -1          # expect the M7 report commit
```

**2. Log in and link** (opens the browser).
```
npx supabase@latest login
npx supabase@latest link --project-ref ollwlrqakgjntutmddcf
```

**3. See what's applied.**
```
npx supabase@latest migration list
```
Expect **remote** to have exactly 20261001000100, 20261002000100, 20261002000200 and 20261003000200. Expect
**local only** to be:
- `20261112000100_medi_ai_daily_caps`
- `20261113000100_appointment_preparation`
- `20261113000200_health_passport`

If anything else differs, stop.

**4. Dry run.**
```
npx supabase@latest db push --dry-run
```
Expect exactly those three files, in that order.

**5. Check `rolbypassrls` *before* applying anything** (Dashboard → SQL Editor):
```sql
select rolname, rolbypassrls from pg_roles where rolname = 'postgres';   -- expect true
```
If it's `false`, **stop**. The caps (and the existing Vault) rely on `security definer` functions owned by
`postgres` reading FORCE-RLS tables.

**6. Apply the three migrations.**
```
npx supabase@latest db push
```
`db push` applies the pending files one at a time in timestamp order and stops at the first failure.
Migrations that already succeeded stay applied. Applying them one by one any other way would need
`migration repair`, which CLAUDE.md forbids. So verify each one straight afterwards in the SQL Editor:

```sql
-- 6a. caps (20261112000100)
select proname from pg_proc where proname in ('consume_ai_request','release_ai_request');      -- 2 rows
-- 6b. appointment preparation (20261113000100)
select relname, relforcerowsecurity from pg_class
 where relname in ('appointment_prep','appointment_questions','appointment_bring_items');      -- 3 rows, all true
-- 6c. health passport (20261113000200)
select relname, relforcerowsecurity from pg_class
 where relname in ('health_passports','passport_documents');                                   -- 2 rows, all true
select has_function_privilege('authenticated','mediloop_private.passport_list_ok(jsonb,text)','execute'); -- true
select has_schema_privilege('authenticated','mediloop_private','usage');                       -- false
```
Then reload the website once. Prep and Passport should now load instead of showing "Not available yet".

**7. Deploy the Medi AI function** (only after 6a succeeded).
```
npx supabase@latest functions deploy medi-ai
```
Smoke test: send one Medi AI message from the app, then check the counter in the SQL Editor:
```sql
select * from mediloop_private.ai_usage_daily order by updated_at desc limit 5;
```

**8. Web deploy** (preview first).
```
rm -rf dist
npx expo export --platform web
npx eas-cli@latest deploy            # check the preview URL on your iPhone
npx eas-cli@latest deploy --prod     # then production
```

### Rollback notes (one per migration, newest first)
Run rollbacks in the SQL Editor, and only during the same session if something is wrong. **Each one deletes
the data in those tables.**

- **20261113000200 health passport:** first redeploy the web build from `9808dc5` (step 8 on that commit) so
  nobody uses the screen. Then:
  ```sql
  begin; drop table public.passport_documents, public.health_passports;
  drop function mediloop_private.passport_list_ok(jsonb, text); commit;
  ```
  The app falls back to "Not available yet" by itself.
- **20261113000100 appointment preparation:** this needs the passport rollback first, because the passport
  tables depend on `medical_documents_id_user_key`.
  ```sql
  begin; drop table public.appointment_bring_items, public.appointment_questions, public.appointment_prep;
  alter table public.medical_documents drop constraint medical_documents_id_user_key;
  alter table public.appointments drop constraint appointments_id_user_key; commit;
  ```
- **20261112000100 Medi AI caps:** **first redeploy the previous Edge Function**. The new one fails closed
  (503) without the RPC.
  ```
  git worktree add ../mediloop-prev-fn 8fc2806
  cd ../mediloop-prev-fn && npx supabase@latest functions deploy medi-ai --project-ref ollwlrqakgjntutmddcf
  cd ~/Desktop/MediLoop && git worktree remove ../mediloop-prev-fn
  ```
  ```sql
  begin; drop function public.release_ai_request(uuid, date), public.consume_ai_request();
  drop table mediloop_private.ai_usage_global_daily, mediloop_private.ai_usage_daily;
  drop function mediloop_private.ai_day(); commit;
  ```
- After any rollback, the migration history still lists the version as applied. Tell me and we'll decide
  together how to record it. I won't use `migration repair` without you.
