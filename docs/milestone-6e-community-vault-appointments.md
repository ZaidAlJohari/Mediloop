## Current gate update: race fixed locally; stopped at CLI transport failure

This update supersedes the historical blocked-race review below. The original race test is unchanged and now passes. Security/PostgreSQL: 30/30; app tests: 200/200; typecheck, lint and actual Medi AI Deno entrypoint passed. Expo Doctor 21/21. Web export 19 routes; iOS Hermes export 1346 modules. Exports used EXPO_NO_DOTENV=1: compilation checks, not authenticated hosted acceptance. Web Metro recovered from a cache-deserialization warning by a full crawl; terminal color warnings were non-fatal.

Lifecycle: pending -> ready -> deleting -> deleted. Only owned, unlocked RPCs may change lifecycle; ready requires a Storage object. Direct DELETE schedules deletion instead of erasing ownership. Deletion marks state before Storage API removal, then server checks object absence and clears title/category/date into a scrubbed tombstone. Canonical ownership remains permanently so late authorized uploads cannot become orphans. Deleted records are excluded from the active document list, not physically erased. This intentional retention is required by the race fix; do not claim every database row is removed. Reconciliation on unlock/refresh handles up to 20 pending completions/deletions/late arrivals per pass; failures stay recoverable and visible. No automatic background worker is installed. Account deletion fails safely until a reviewed administrative cleanup/purge procedure is used. Already issued signed URLs/downloaded copies remain separate limitations.

New authenticated-only, empty-search-path SECURITY DEFINER RPCs: vault_document_transition(uuid,text), vault_cleanup_candidates(). New restrictive policies prevent direct lifecycle mutation and new uploads outside pending state. Tests additionally cover late completion after confirmed deletion, cross-user lifecycle attacks, retries, interrupted uploads, forbidden resurrection and safe account-cascade failure.

The migration no longer mutates storage.buckets or storage.objects rows. Provision medical-vault via Dashboard/Storage API: private, 10485760 bytes, application/pdf, image/jpeg, image/png. SQL only installs Storage RLS policies and reads object existence. No existing profile/health/AI/WHOOP schema changes. No remaining HIGH finding reproduced by local tests; hosted configuration and actual HTTP acceptance remain unverified.

Linked project-ref matches ollwlrqakgjntutmddcf. One attempt at npx supabase migration list --linked failed with DbConfigLoginRoleNetworkError / TransportError. No retry, dry-run, db push, bucket creation, hosted fixture upload, or deployment was performed. STOPPED at Phase 4 as requested. Smallest manual next action: run that same migration-list command in the user's working VS Code terminal and share only the migration table/error, never credentials. Only after history is confirmed may the dry-run/application gates continue.

Credential scan: 166 inventoried files, 145 text files scanned, 21 binary assets excluded, zero pattern findings. .env ignored/untracked, values not read. WHOOP backup 11/11 hashes match and preservation branch remains intact. Git whitespace check passed (existing CRLF normalization notices). Branch work/m6e-nearby-emergency; HEAD eb93a0f6435fca61b65d4a99f60ae8f62b649ba8. M6E remains uncommitted with nothing staged. No final physical/hosted acceptance or checkpoint is claimed. No cosmetic redesign in this fix; UI now distinguishes pending/deleting states and explains retained cleanup metadata.

---

Historical review/checkpoint (superseded where noted above):

# M6E - Community, safety, Medical Vault and appointments

Status: implemented locally for review. UNCOMMITTED. No production migration, deployment or real Storage persistence acceptance has been performed. The existing Nearby work remains included. WHOOP/Apple Health remain deferred.

## Boundaries and navigation

Five primary tabs remain Home, Health, Medi AI, Nearby and Profile. Volunteer Map, Medical Vault and Appointments are authenticated secondary Stack routes. Home uses a horizontal Quick Actions row, real Upcoming appointments/calendar markers and a compact expandable UAE contacts card. Profile retains its accepted fields and adds grouped tools and Safety & Emergency. Nearby links to Volunteer Map; its existing OSM emergency discovery remains unchanged.

WHOOP preservation is unchanged: preserve/m6d1-whoop-wip points to stash snapshot 79ff813a687097d3832c5502253f180768b539a0; eleven byte backups and manifest live in ignored .expo/preserved-whoop-m6d1. Current branch is work/m6e-nearby-emergency, based on eb93a0f6435fca61b65d4a99f60ae8f62b649ba8. Never merge the deferred WHOOP files into this milestone. The existing ignored PostgreSQL test dependency is reused read-only; no preserved WHOOP source is edited.

## Volunteer Map and provenance

The reviewed official platform is [Volunteers.ae](https://www.volunteers.ae/en). Its [terms](https://www.volunteers.ae/uploads/volunteer_terms_eng.pdf) identify Emirates Foundation as platform operator. No reliable supported public opportunity API/feed was established. Consequently this version links to the platform; it does not scrape or claim to list verified live opportunities, eligibility, dates or vacancies.

An explicit Explore clearly labeled demo action enables one local illustrative community opportunity and native map. Header, card and marker say SAMPLE/DEMO; the fictional organization is MediLoop fictional demonstration. Coordinates are an illustrative position, not an event venue. No date, signup action, real organization impersonation or registration claim. Category filters affect the demo only. Web has an honest sample/list fallback. No user location is requested or persisted by Volunteer Map. The map provider receives only the illustrative region.

Safety copy explicitly prohibits self-deployment to floods, fires, disaster zones and rescue scenes, and directs users to organized authorized opportunities. Blood donation screening/eligibility belongs to the official provider; no personalized eligibility decision is made.

Provenance vocabulary is specific: OFFICIAL SOURCE for the reviewed source platform, SAMPLE / DEMO for examples, USER UPLOAD for private documents, YOUR APPOINTMENT RECORD for user-entered appointments, and existing MANUAL/OSM/Not connected labels. No global certified/licensed claim or independently certified facility claim.

## UAE emergency contacts

[UAE Government: Handling emergencies](https://u.ae/en/information-and-services/justice-safety-and-the-law/handling-emergencies) supplies Police 999, Ambulance 998, Fire / Civil Defence 997, Coastguard 996, and Find/Search and Rescue 995. Source reviewed 2026-10-03.

The component explicitly says UAE ONLY. Home and Profile share the same compact expandable card. Selecting a number reveals a confirmation and cancel action; only confirmation constructs an allowlisted tel: URL. Nothing automatically dials. Outside the UAE, use local emergency services. Existing generic Medi AI/Nearby instructions do not acquire a country assumption.

## Medical Vault architecture

One review-only migration creates public.medical_documents, private PIN/session tables, the private medical-vault Storage bucket, policies and narrowly scoped PIN RPCs. All runtime operations use the existing authenticated Supabase client. No new service keys, Edge Functions, secrets or remote deployment.

Object paths are user UUID/document UUID/original.pdf|jpg|png. Imported names are never used in object paths or stored as metadata. Documents have a user-supplied title, category, optional date, media type, byte size, timestamps and pending/ready upload status. List/search/filter uses only the current user's returned metadata. List is bounded to the most recent 200 documents; full pagination is a future extension.

Supported: PDF, JPEG/JPG and PNG; 10 MiB maximum. Import uses SDK57 expo-document-picker, expo-image-picker and expo-file-system. Native picker files are read as ArrayBuffer; web uses the selected browser File. Extension, MIME when available, actual byte length and basic magic signature must agree. The private bucket also enforces MIME allowlist and size. Signature checks are not antivirus or deep PDF validation. No OCR, content classification, AI, analytics or content logging.

Native imports may temporarily exist in the system/picker cache. The implementation attempts to delete its picked cache file after reading/upload/failure; it does not erase originals. Crash/OS interruption can leave a temporary copy until the cache is purged. No durable local medical-file archive or offline access is claimed. Browser selected files remain browser-managed. Account-backed Storage, not transient URIs, is the intended persistence layer.

### Failure handling

Create pending metadata before uploading. Only after Storage upload succeeds is the row marked ready. A timeout/partial failure never fabricates success or silently removes uncertain state. Pending rows explain that completion was not confirmed and can be opened to inspect, or explicitly deleted before re-upload. Stable UUIDs prevent an automatic replay into another row. No client overwrite/upsert of medical file objects. The [current Supabase uploader](https://github.com/supabase/storage/blob/master/src/storage/uploader.ts) checks insert permission for non-upsert uploads, then completes storage metadata with privileged server authority. An upload already authorized/in flight can finish after local locking; the UI ignores late results and reconciliation remains necessary. Hosted concurrency/partial-failure behavior remains an acceptance requirement.

Deletion removes the Storage object through Storage API first, then metadata. File-removal failure retains metadata for retry. A database trigger prohibits deleting metadata while the object remains. If file deletion succeeds but metadata deletion fails, the record remains retryable. These are compensating operations, not a cross-service transaction. Account deletion with documents requires a separate owner/admin Storage cleanup workflow before deleting auth.users; this milestone does not add account deletion.

Viewing uses a 60-second signed private URL after current-account policy checks. Confirmation explains that a browser/viewer may retain a downloaded copy outside the Vault. Links are not displayed/logged or stored in application state. An already-issued link can remain usable until expiry after locking; downloaded copies cannot be revoked by the PIN. No permanent public URL is created. Native/browser PDF viewing capability must be verified on device.

## PIN threat model and recovery

PIN is an additional server-enforced application access layer, not end-to-end encryption or a substitute for account/device security. Six to twelve digits; create+confirm, unlock, manual lock, change with current PIN, and account-backed forgot-PIN recovery.

The server stores only a randomly salted pgcrypto bcrypt verifier (cost 12), never plaintext. Private schema usage/table privileges are revoked from public/anon/authenticated. PINs exist transiently in screen memory and HTTPS RPC parameters, are cleared after submission/lock, and are never logged by app code. No PIN or local unlock key is saved in AsyncStorage/localStorage/SecureStore on either platform. Online access is required. Database administrators remain trusted; production logging configuration must not capture RPC bodies or bind parameters containing PINs.

PIN checks use an account-scoped advisory lock and row locking. Five failed checks cause a 15-minute account-wide block, including attempts from another session. Failures return safe status values so throttle updates commit rather than being rolled back by exceptions. Null/invalid arguments cannot bypass proof. Setting/changing/recovering uses a fresh salt.

A successful proof grants only the authenticated auth.sessions ID five minutes of server access. RLS requires ownership AND a current unexpired grant AND a still-existing Auth session. The client hides/clears metadata and PINs on leaving/unmounting/logout, backgrounding or web tab hide, two-minute inactivity, and a conservative 290-second absolute deadline. Lock attempts revoke the server grant. If offline or killed, remote revocation cannot be guaranteed immediately; the five-minute server deadline remains the upper bound for that grant. Signed URLs have their separate 60-second limit. A compromised authenticated runtime/account is outside the PIN's protection; the account can recover the PIN.

Forgot PIN directs the user through existing account sign-out/sign-in and back to Vault > Forgot PIN within five minutes. Recovery RPC verifies auth.sessions.created_at, not JWT iat, so refreshing an old token cannot satisfy recent authentication. It replaces the PIN and revokes other Vault grants without deleting files. No passwords/tokens are requested through Codex or stored by this feature. Existing application sign-in handles the account credential.

System picker presentation is not treated as iOS inactive-state backgrounding; actual background/tab-hide locks. If the OS backgrounds the app during selection, the Vault locks immediately. A returned picker handle can wait in memory for up to five minutes while the user unlocks; bytes are not read or uploaded while locked. After unlocking, the draft returns for review and a separate Upload selected document action. Picker cancellation preserves the draft when no lock occurred. Selection is released on expiry, replacement, manual lock or leaving the screen. This interaction requires physical acceptance, particularly Android/system document providers. No background uploads are promised.

## Storage and RLS review

- Appointments and medical_documents: enabled/forced RLS; own-user rows only; no anonymous table access.
- Vault metadata adds unlock requirement. User/id/path/media/size/created_at are not client-updatable; updated_at is server-managed.
- PIN/session tables: enabled/forced RLS, private schema and no client table privileges. Security-definer RPCs use empty search_path and explicitly qualified objects. Only authenticated can execute the public access RPCs.
- Bucket created private with MIME/size restrictions; UUID paths are not an authorization mechanism.
- Storage SELECT/INSERT/DELETE require exact owned metadata/path and current unlock. No medical-object UPDATE allowed.
- Restrictive fences prevent unrelated permissive object policies granting cross-account access/replacement and prevent ordinary clients changing/deleting the private bucket.
- Service/admin authority remains capable of maintenance; no such authority is shipped to Expo. Storage's managed schema is not redesigned.
- Real hosted bucket settings, Storage API behavior and cross-account tests remain mandatory before accepting persistence/security against production.

## Appointments

User-owned Supabase records store provider, optional specialty/facility/address/phone/notes, timestamp and Upcoming/Completed/Cancelled status. Dates are entered in current device local time and stored as timestamptz. Views classify future upcoming records separately from past/completed/cancelled. Editor supports add/edit; cancellation and deletion require confirmation. Cancellation changes the MediLoop record only, never a provider booking.

Home queries current-account upcoming appointments in chronological order and marks actual dates in the compact calendar; missing/unavailable data is not replaced by samples. Home shows the next two from up to 30 upcoming records. Manager is bounded to the most recent 500 records. No automatic device-calendar integration, doctor-booking claim, fake messaging or sample appointment was added. Valid user-supplied phone enables external Call; it is not independently verified as a provider's contact. No SMS capability is guessed.

Reminder scheduling is deferred: UI explicitly says reminders are not scheduled. No notification dependency, permission prompt or implied delivery. The real appointment timestamps/statuses and stable IDs provide the data foundation for a separately reviewed opt-in scheduling adapter.

## Design and accessibility

Shared secondary page header, 24-point padding, dark/mint tokens, compact category chips, 44+ touch targets, screen-reader roles/selection labels, keyboard-safe forms, safe areas, existing motion/reduced-motion controls. Home uses horizontal quick actions instead of a large grid. Existing Health CRUD, Profile validation/legacy sex handling, five tabs, AI chat and disabled AI health context remain intact. Vault and appointment text is literal, not interpreted markup. This is a code/static audit; physical visual and accessibility acceptance is still required.

## Exact Supabase actions needed - AFTER approval only

1. Review supabase/migrations/20261003000200_community_vault_appointments.sql. Do not apply preserved/deferred WHOOP migration files. No production command was run in this phase.
2. Review existing Storage policies and confirm the hosted project supports pgcrypto in extensions, Auth session IDs, and enabled RLS on storage.objects/storage.buckets. Migration should be executed by the normal trusted migration owner with security-definer/BYPASSRLS capability, not an app user. If medical-vault or these tables already exist, stop and reconcile; do not replace/drop user data.
3. After explicit approval, apply ONLY this migration to linked ollwlrqakgjntutmddcf through the approved migration workflow. Do not bulk-push unrelated pending migrations. The migration creates the bucket; do not create a public bucket manually.
4. Verify private bucket, 10 MiB limit and the three MIME types; inspect table/function grants and Storage policies. No new environment variables/secrets or Edge Function deployment are needed.
5. With two real test accounts, run the acceptance tests below against real Storage/Auth. Keep keys/tokens out of screenshots/logs. Use a harmless user-owned test file. No genuine measurements or existing documents should be deleted.
6. A signed native build is not produced here. Expo Go iPhone testing remains the intended next native step; native permission-copy/config changes take effect in the future app binary.

## Verification strategy and limitations

App/domain tests cover validation, MIME/signature/size limits, safe error mapping, upload/delete partial failures, dates/statuses/calendar keys, emergency confirmation, provenance/demo isolation and existing regressions. PostgreSQL tests use the actual draft migration and pgcrypto in the existing ignored PGlite engine, with minimal local Auth/Storage schema fixtures and authenticated/anonymous roles. They exercise actual RLS, grants, constraints, PIN throttling/recovery and policy interactions. They do not execute Supabase's hosted Auth/Storage HTTP implementation, upload bytes to a real bucket, or establish production persistence.

Run app checks: npx tsc --noEmit; npx expo lint; node --test tests/*.test.mjs.
Run SQL checks: node --test tests/community-database-check.mjs. Uses existing .expo/whoop-sql-check/node_modules/@electric-sql/pglite; on a fresh checkout install PGlite in that ignored tooling folder before running. It is not an app/runtime dependency and never connects to Supabase.

Public Overpass was unavailable/rate-limited in the earlier Nearby smoke checks. Native map and live facility coverage remain unaccepted. Existing dependency audit has 31 advisories (11 moderate, 20 high); no incompatible Expo/RN downgrades were applied. Signature checks do not scan malware. Signed links/external viewers and transient picker-cache limitations are described above. Offline Vault unlock is intentionally unavailable.

## Physical acceptance checklist

Before migration approval: existing five tabs, Nearby and Volunteer Map/demo, UAE contacts UI, navigation and honest unavailable states can be reviewed. Do not claim Vault/appointment persistence from those screens alone.

After the specific migration is approved and applied:

1. Sign in on iPhone Expo Go. Recheck all five tabs, Profile save/legacy values, six manual Health metrics, Medi AI single/multi-turn persistence and unchanged privacy copy.
2. Home: Quick Actions scroll without layout stretching; Upcoming stays above actions; Vault/appointments/nearby/AI routes work. Profile tools and Safety expand cleanly. Test large text, VoiceOver, reduced motion, keyboard scrolling and Back.
3. Volunteer Map: initial official link works; no location prompt or live cards invented. Explicit demo enables unmistakable SAMPLE cards/pin. Filters and web fallback work. No application action or disaster self-deployment instruction.
4. UAE contacts on Home/Profile: verify all five labels/numbers and source link. Select then cancel a call. Do not actually call emergency services for testing. Confirmation must be the only path to the dialer.
5. Vault: create and confirm a PIN; mismatch rejected. Lock, incorrect PIN, unlock. Five failed attempts block subsequent correct attempts for 15 minutes. No PIN visible in plaintext or logs.
6. Add a harmless PDF, JPEG and PNG (under 10 MiB), custom titles/categories/dates. Inspect metadata, open with explicit viewer confirmation, rename/reclassify, filter/search. Reject unsupported/oversized and mismatched files. Cancel the picker without discarding an unlocked draft; choose a file, verify it is not uploaded until Upload selected document is pressed. If the picker backgrounds the app, unlock and review the waiting selection, then explicitly upload. Verify real rows AND private Storage objects.
7. Leave/reopen, restart app, logout/login: PIN required and the same real files/metadata remain. Background, hide browser tab, manual lock, two-minute inactivity and five-minute maximum access all lock. Verify no late request redisplays locked data.
8. Change PIN; old PIN fails. Forgot PIN with an old session is rejected; sign out/in and reset within five minutes, retaining files. Test failure/offline states without fabricated success.
9. Delete cancel preserves a document. Confirm delete removes both real object and row. Interrupt an upload/delete: inspect pending/retryable state; no silent success or inaccessible orphan created by premature metadata deletion.
10. Account B must see neither A's metadata nor files even with A's known UUID path through normal authenticated requests. Locked and anonymous access denied. Previously issued signed URL may remain usable for its stated 60 seconds; this is expected and must not be misreported as immediate revocation.
11. Appointments: add real records with date/time, edit, complete, cancel (confirmation), delete (confirmation/cancel). Restart/logout/login persistence. Confirm Home/date markers update after return, closed/past records disappear from Upcoming, and account B cannot access A's records.
12. Appointment phone opens only a plausible supplied number; no provider booking/message/reminder claim. No sample appointments appear in history, Home or AI.
13. Re-run the detailed Nearby acceptance checklist in milestone-6e-nearby-emergency.md: real OSM results, map/list synchronization, explicit emergency evidence, permissions, offline/overload and clearing location.
14. Web: authenticated file picker/upload/view and metadata persistence, PIN/recovery/tab-hide locking, appointments/calendar and all secondary routes. Popup/viewer and permission behaviors must be verified in the actual browser.

Stop at review/acceptance. No commit, production migration, deployment, WHOOP continuation or Apple Health implementation is authorized by this document.

## Final local results (2026-10-03)

- Typecheck and lint: passed, no lint warnings.
- Native permission introspection: iOS photo-library and foreground-location descriptions only (plus existing local-network permission); no background modes, camera or microphone. Android background-location/activity permissions and camera/audio are removed.
- App/domain/service regression tests: 193 passed, zero failed/skipped.
- Isolated PostgreSQL/RLS/pgcrypto/Storage-policy tests: 15 passed, zero failed/skipped. Total: 208.
- Deno actual medi-ai entrypoint: passed. No Edge Function edits/deployment.
- Expo Doctor: 21/21 passed.
- Final web export: 19 routes passed (.expo/m6e-expanded-web).
- Final iOS JS/Hermes export: 1346 modules passed (.expo/m6e-expanded-ios). No signed native build.
- Final exports passed with terminal color-environment warnings. The final iOS run also recovered from a Metro cache deserialization warning by doing a full crawl; no route or compilation failure resulted.
- Credential-pattern scan: 165 tracked/unignored files, zero matches. .env remains ignored/untracked, values not inspected.
- WHOOP preservation: all 11 files match byte-backup hashes and the preserved Git snapshot.
- Diff whitespace review passed. Existing backend functions/config, Health CRUD and Medi AI privacy/generation data paths are unchanged.
- Added SDK-compatible import dependencies: expo-document-picker ~57.0.3, expo-file-system ~57.0.7, expo-image-picker ~57.0.20.
- Working tree intentionally uncommitted on work/m6e-nearby-emergency; HEAD remains eb93a0f. Nothing staged, committed, deployed or applied remotely.


### Complete changed-file inventory

- app.json
- package-lock.json
- package.json
- src/app/(tabs)/nearby.tsx
- src/app/_layout.tsx
- src/components/auth/auth-ui.tsx
- src/components/health/health-screen.tsx
- src/components/home/home-dashboard.tsx
- src/components/profile/profile-editor.tsx
- src/features/medi-ai/conversations-screen.tsx
- src/types/database.ts
- tests/ux-polish.test.mjs
- docs/milestone-6e-community-vault-appointments.md
- docs/milestone-6e-nearby-emergency.md
- src/app/appointments.tsx
- src/app/medical-vault.tsx
- src/app/volunteer.tsx
- src/components/safety/emergency-contacts.tsx
- src/features/appointments/appointment-model.ts
- src/features/appointments/appointment-service.ts
- src/features/appointments/appointments-screen.tsx
- src/features/appointments/upcoming-appointments.tsx
- src/features/community/choice-chips.tsx
- src/features/community/community-model.ts
- src/features/community/feature-page.tsx
- src/features/community/volunteer-demo-map.native.tsx
- src/features/community/volunteer-demo-map.tsx
- src/features/community/volunteer-screen.tsx
- src/features/nearby/emergency-hub.tsx
- src/features/nearby/nearby-data.ts
- src/features/nearby/nearby-location.ts
- src/features/nearby/nearby-map-fallback.tsx
- src/features/nearby/nearby-map-types.ts
- src/features/nearby/nearby-map-view.tsx
- src/features/nearby/nearby-map.native.tsx
- src/features/nearby/nearby-map.tsx
- src/features/nearby/nearby-screen.tsx
- src/features/nearby/nearby-state.ts
- src/features/nearby/place-card.tsx
- src/features/nearby/use-nearby.ts
- src/features/vault/pending-import.ts
- src/features/vault/picked-file.native.ts
- src/features/vault/picked-file.ts
- src/features/vault/vault-model.ts
- src/features/vault/vault-screen.tsx
- src/features/vault/vault-service.ts
- supabase/migrations/20261003000200_community_vault_appointments.sql
- tests/community-database-check.mjs
- tests/community-vault-appointments.test.mjs
- tests/nearby.test.mjs
- tests/vault-service.test.mjs

## Final adversarial gate (supersedes earlier ready-for-review totals)

DO NOT APPROVE remote application yet. See `docs/milestone-6e-adversarial-review.md` for the full statement/policy review, fixes, privacy boundaries and conditional future commands.

Current isolated PostgreSQL/security result: 24 tests, 23 passed, 1 FAILED. The failing regression proves that deletion during an already-authorized upload can leave an orphaned private file. It is intentionally not skipped. Full app suite: 193/193 passed; typecheck and lint passed. No migration, deployment or commit was performed. Earlier 208-pass totals describe the pre-adversarial checkpoint and do not mean this approval gate has passed.
