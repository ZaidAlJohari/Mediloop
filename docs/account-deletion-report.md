# In-app account deletion: report (branch `work/account-deletion`)

Date: 13 Nov 2026. Branched from `main` at `d1eef51` (SDK 58).
Local only: **nothing was applied to the hosted database, no function was deployed, and no web or
EAS build or deploy was run.** The branch is not pushed.

Status per CLAUDE.md: **implemented and tested locally.** It is not deployed, not iPhone-accepted
and not production-ready until the hosted steps below are run and a throwaway account is deleted
end to end.

## What it does
**Profile → Privacy / Account → Delete account** (below Sign Out, red):
1. **Step 1, what you lose.** The screen lists everything that is deleted: profile, readings,
   appointments and preparation notes, Medi AI conversations, Health Passport and share links,
   Care Circle connections, and every Vault file. It says the deletion **cannot be undone**,
   that device reminders go too, and that signing out is the alternative.
2. **Step 2, type DELETE.** The final button stays disabled until DELETE is typed (spaces and letter
   case are ignored).
3. **Delete.** The app calls the `delete-account` Edge Function.
   - **On success:** a "Your account has been deleted" screen. OK signs out locally, which also clears
     reminders, and removes the per-account setup flag and voice consent from the device. Theme and
     language stay, because they are device settings. You land on Welcome.
   - **On failure:** a specific message (rate limited, session expired, partly deleted, not available
     yet, or no connection). You stay on step 2 and can retry or cancel.

## Server side
**Edge Function `supabase/functions/delete-account`** (`verify_jwt = false`, as medi-ai; registered
in `supabase/config.toml`). In order:
1. **Check the request.** Only POST with `Authorization: Bearer <user JWT>` and exactly
   `{"confirm":"DELETE"}` (1 KB at most) is accepted.
2. **Identify the caller.** It calls `/auth/v1/user` with the publishable key and the caller's JWT,
   and refuses anonymous users. No user id is ever taken from the request body.
3. **Count an attempt.** It calls `reserve_account_deletion()` as the caller: 3 attempts per user per
   hour.
4. **Purge the Vault records.** It reads the recorded Vault paths, then calls
   `account_deletion_purge_vault_records(user)` with the secret key. This also blocks any new upload,
   because the Storage insert policy needs a row.
5. **Delete the Vault files.** It lists `medical-vault/<user id>/…` (paged, 8 folders at a time) and
   deletes in batches of 100. Only paths inside the caller's own folder are ever touched. It then
   lists the folder again and requires it to be empty.
6. **Delete the account.** `DELETE /auth/v1/admin/users/<id>` (hard delete). ON DELETE CASCADE removes
   every row the account owns. If any earlier step fails, the account is **not** deleted and the user
   can retry.

Secrets stay on the server, nothing is logged, and errors are generic codes. The response is
`{"deleted":true,"files_deleted":n}`.

**Migration `20261116000100_account_deletion.sql`:**
- `mediloop_private.account_deletion_attempts`: FORCE RLS, no client access, cascades with the user.
- `public.reserve_account_deletion()`: runs as the caller; `authenticated` can execute it, `anon`
  cannot.
- `public.account_deletion_purge_vault_records(uuid)`: **service_role only**.
- `document_delete_guard` (Vault): the same as before, plus one bypass. The bypass applies only
  inside the purge function, for that user and that transaction.

**Why the guard needed a change (found during testing):** the Vault keeps `medical_documents` rows as
ownership tombstones. Its guard raises "Vault ownership cleanup required before account deletion" when
the `auth.users` cascade reaches it, so deleting any user who ever used the Vault failed. The migration
comment asked for "a reviewed administrative cleanup procedure"; this is it. Ordinary deletes still
only mark a document "deleting" (tested).

## Legal pages (EN + AR)
- `public/privacy.html` §8 has a new "Deleting your account" paragraph: Profile → Delete account,
  what is deleted, that it can't be undone, device reminders, and that routine host backups expire.
- `public/privacy.html` §9 now says you can delete in Profile. Email remains for copies of your data,
  or if you can't sign in.
- `public/terms.html` §10 says the same.
- **Please review** the backup sentence, "Copies in our hosting provider's routine backups disappear
  when those backups expire." It is general, and I couldn't confirm your plan's backup retention.

## Tests (all passed)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors (12 warnings, unchanged from `main`; the new files are clean) |
| `node --test tests/*.test.mjs` | ✅ 325/325 (12 new) |
| `node --test tests/*-database-check.mjs` | ✅ 75/75 (3 new) |
| `npx expo-doctor` | ✅ 20/20 |
| `npx expo export --platform web` / `ios` | ✅ |

- **`tests/account-deletion-function.test.mjs`** (handler, against a fake Auth, PostgREST and Storage):
  - order: rate limit, then purge, then files, then verify empty, then delete the user;
  - only the caller's JWT identifies them;
  - the user JWT is never sent with the secret key;
  - 401, 400, 413 and 415 cases, and anonymous users, delete nothing;
  - 429 deletes nothing;
  - if the purge, file deletion or the empty check fails, the account is kept;
  - paging when the server caps pages, and batches of at most 100;
  - a missing bucket means there are no files, and an already-deleted user counts as done;
  - another user's files are never touched, and path traversal is refused;
  - missing configuration fails closed, there are no secrets in responses, and nothing is logged.
- **`tests/account-deletion-database-check.mjs`** (PGlite, every migration applied):
  - the rate limit: per caller, 3 per hour, refuses anonymous and anon callers, table unreadable;
  - every foreign key to `auth.users` cascades, except `care_invites.used_by`, which is set to null;
  - deleting the user is blocked until the purge has run;
  - clients can't call the purge;
  - after the purge and deletion, **no row in any table** references the user, the other user's
    data is unchanged, and their used invite survives with `used_by` set to null.
- **`tests/account-deletion.test.mjs`:** confirmation matching, mapping responses to messages, the
  client request (`{confirm:"DELETE"}` only), the Profile wiring and both steps, and the legal pages
  in both languages.
- **Real browser** (local web build, headless Chrome, every Supabase request answered locally):
  - Profile → Delete account → step 1 text → Continue.
  - The final button stays disabled until "DELETE" is complete.
  - The request is exactly `{"confirm":"DELETE"}` with the user JWT.
  - "Deleted" screen → OK → `/welcome`, with the session and setup flag gone from storage.
  - The 429 path shows "Too many attempts." and stays on step 2.
  - No console errors.

## Not tested yet (be honest about these)
- **Never run against hosted Supabase.** One thing in particular must be confirmed: the secret-key
  calls to **Storage** and the **Auth admin API** send only `apikey: sb_secret_…`, which is the same
  pattern that `passport-view` already uses successfully for PostgREST.
  - If the hosted test returns `storage_cleanup_failed` or `account_delete_failed` with 401/403 in the
    function logs, add `Authorization: Bearer <secret>` to `asServer` in `handler.ts`.
- **Not on an iPhone** (the dialog, the keyboard, VoiceOver).
- **The Arabic copy** needs native-speaker review, like the rest of the app.

## Hosted session: exact commands, in order (ask Zaid before each step that changes something)
Run from `~/Desktop/MediLoop` after merging `work/account-deletion` into `main`.

**1. Check state** (read-only):
```
npx supabase@latest migration list --remote
npx supabase@latest db push --dry-run --remote
#   expect 20261116000100_account_deletion.sql (and 20261115000100_volunteer_campaigns.sql if that one was never applied)
```
**2. Apply the migration:**
```
npx supabase@latest db push --remote --yes
```
**3. Verify** (read-only):
```
npx supabase@latest db query --remote --read-only "select has_function_privilege('authenticated','public.reserve_account_deletion()','execute') as user_reserve, has_function_privilege('anon','public.reserve_account_deletion()','execute') as anon_reserve, has_function_privilege('service_role','public.account_deletion_purge_vault_records(uuid)','execute') as service_purge, has_function_privilege('authenticated','public.account_deletion_purge_vault_records(uuid)','execute') as user_purge, has_function_privilege('anon','public.account_deletion_purge_vault_records(uuid)','execute') as anon_purge;"
#   expect true, false, true, false, false
npx supabase@latest db query --remote --read-only "select relforcerowsecurity from pg_class where oid = 'mediloop_private.account_deletion_attempts'::regclass;"   # true
npx supabase@latest db query --remote --read-only "select position('vault_purge_user' in prosrc) > 0 as guard_updated from pg_proc where proname = 'document_delete_guard';"   # true
```
**4. Deploy the function:**
```
npx supabase@latest functions deploy delete-account --use-api --yes
npx supabase@latest functions list        # delete-account ACTIVE, verify_jwt false
curl -s -X POST https://ollwlrqakgjntutmddcf.supabase.co/functions/v1/delete-account -H 'content-type: application/json' -d '{"confirm":"DELETE"}'
#   expect {"error":"unauthorized"} (HTTP 401): no session, nothing deleted
```
**5. Acceptance with a THROWAWAY account** (never your real one):
1. On a web preview (step 6) or the iPhone, register a new test account.
2. Add a reading and an appointment, upload one Vault PDF, create a Passport share link, and join a
   Care Circle with your second test account.
3. Note its user id: Supabase Dashboard → Authentication → Users.
4. In the app, go to Profile → Delete account → Continue → type DELETE → Delete my account
   permanently. You should see "Your account has been deleted"; OK should go to Welcome.
5. Verify, replacing `<id>` with the user id (read-only):
```
npx supabase@latest db query --remote --read-only "select (select count(*) from auth.users where id = '<id>') as auth_user, (select count(*) from storage.objects where bucket_id = 'medical-vault' and name like '<id>/%') as vault_files, (select count(*) from public.profiles where id = '<id>') as profile, (select count(*) from public.medical_documents where user_id = '<id>') as vault_rows, (select count(*) from public.health_measurements where user_id = '<id>') as readings, (select count(*) from public.passport_shares where user_id = '<id>') as shares, (select count(*) from public.care_members where owner_id = '<id>' or member_id = '<id>') as care;"
#   expect all 0
```
   6. Sign in again with the deleted email and password. It should fail with invalid credentials.

**6. Web** (preview first, promote only after step 5 passes; the legal pages now promise in-app deletion):
```
rm -rf dist && npx expo export --platform web
npx eas-cli@latest deploy                                  # preview URL mediloop--<id>.expo.app
npx eas-cli@latest deploy:alias --prod --id <id>           # after acceptance
```
**7. iPhone** (App Store review needs this in the native build):
```
npx eas-cli@latest build --profile development --platform ios
```

### Rollback
- **Function:** `npx supabase@latest functions delete delete-account`. The app then shows "In-app
  account deletion is not available yet. Email …".
- **Migration:** run the commented block at the end of `20261116000100_account_deletion.sql` in the SQL
  Editor. It restores the original Vault guard exactly and drops both functions and the table.
  The migration history still lists the version; no `migration repair` without Zaid.
- **Web:** `deploy:alias --prod --id <previous id>`. Note the current production id before step 6.
