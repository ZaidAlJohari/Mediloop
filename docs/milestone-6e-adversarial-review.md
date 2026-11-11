## Current gate update: race fixed locally; stopped at CLI transport failure

This update supersedes the historical blocked-race review below. The original race test is unchanged and now passes. Security/PostgreSQL: 30/30; app tests: 200/200; typecheck, lint and actual Medi AI Deno entrypoint passed. Expo Doctor 21/21. Web export 19 routes; iOS Hermes export 1346 modules. Exports used EXPO_NO_DOTENV=1: compilation checks, not authenticated hosted acceptance. Web Metro recovered from a cache-deserialization warning by a full crawl; terminal color warnings were non-fatal.

Lifecycle: pending -> ready -> deleting -> deleted. Only owned, unlocked RPCs may change lifecycle; ready requires a Storage object. Direct DELETE schedules deletion instead of erasing ownership. Deletion marks state before Storage API removal, then server checks object absence and clears title/category/date into a scrubbed tombstone. Canonical ownership remains permanently so late authorized uploads cannot become orphans. Deleted records are excluded from the active document list, not physically erased. This intentional retention is required by the race fix; do not claim every database row is removed. Reconciliation on unlock/refresh handles up to 20 pending completions/deletions/late arrivals per pass; failures stay recoverable and visible. No automatic background worker is installed. Account deletion fails safely until a reviewed administrative cleanup/purge procedure is used. Already issued signed URLs/downloaded copies remain separate limitations.

New authenticated-only, empty-search-path SECURITY DEFINER RPCs: vault_document_transition(uuid,text), vault_cleanup_candidates(). New restrictive policies prevent direct lifecycle mutation and new uploads outside pending state. Tests additionally cover late completion after confirmed deletion, cross-user lifecycle attacks, retries, interrupted uploads, forbidden resurrection and safe account-cascade failure.

The migration no longer mutates storage.buckets or storage.objects rows. Provision medical-vault via Dashboard/Storage API: private, 10485760 bytes, application/pdf, image/jpeg, image/png. SQL only installs Storage RLS policies and reads object existence. No existing profile/health/AI/WHOOP schema changes. No remaining HIGH finding reproduced by local tests; hosted configuration and actual HTTP acceptance remain unverified.

Linked project-ref matches ollwlrqakgjntutmddcf. One attempt at npx supabase migration list --linked failed with DbConfigLoginRoleNetworkError / TransportError. No retry, dry-run, db push, bucket creation, hosted fixture upload, or deployment was performed. STOPPED at Phase 4 as requested. Smallest manual next action: run that same migration-list command in the user's working VS Code terminal and share only the migration table/error, never credentials. Only after history is confirmed may the dry-run/application gates continue.

Credential scan: 166 inventoried files, 145 text files scanned, 21 binary assets excluded, zero pattern findings. .env ignored/untracked, values not read. WHOOP backup 11/11 hashes match and preservation branch remains intact. Git whitespace check passed (existing CRLF normalization notices). Branch work/m6e-nearby-emergency; HEAD eb93a0f6435fca61b65d4a99f60ae8f62b649ba8. M6E remains uncommitted with nothing staged. No final physical/hosted acceptance or checkpoint is claimed. No cosmetic redesign in this fix; UI now distinguishes pending/deleting states and explains retained cleanup metadata.

---

Historical review/checkpoint (superseded where noted above):

# Expanded M6E adversarial migration review - 2026-10-03

**Decision: DO NOT APPROVE application to production yet.**

Scope: every statement in `supabase/migrations/20261003000200_community_vault_appointments.sql`, its caller service, and isolated PostgreSQL policy tests. Nothing was applied to hosted Supabase. No deployment, commit, schema introspection of production, credentials, or real medical records were used. Isolated fixtures exist only in an in-memory database.

## Findings and disposition

| ID | Severity | Finding | Disposition |
| --- | --- | --- | --- |
| R1 | High: retention/deletion integrity | An authorized upload can finish after its pending metadata is deleted. The guard sees no completed object yet; privileged Storage completion later creates an orphan. The normal owned-metadata policy then prevents the client from finding/deleting that file. This is not an observed cross-account disclosure. | OPEN; reproduced by a deliberately failing regression. A reviewed upload/deletion lifecycle with durable cleanup ownership and completion coordination is required. Do not approve. |
| R2 | Medium: compatibility | The original PUBLIC restrictive Storage policy referenced `medical_documents`, which anon cannot select. An unrelated anonymous bucket read failed with permission denied. | FIXED: a built-in-only PUBLIC role fence plus a separate authenticated metadata/unlock fence. Regression passes without granting anon access. |
| R3 | Medium: privacy hardening | Supabase anonymous-auth accounts use the authenticated role; original policies did not explicitly exclude them. | FIXED: authenticated-anonymous JWTs cannot use appointments, unlock, or read Vault resources. Ordinary unauthenticated access was already denied. |
| R4 | Medium: migration isolation | IF NOT EXISTS on the private namespace plus revoking all tables in that namespace could alter unrelated objects if a namespace already existed. | FIXED: namespace collision now aborts; revokes target the two new tables only. Migration is deliberately single-use. |
| R5 | Low: defense in depth | PIN verifier format had no database constraint; internal trigger functions retained default EXECUTE privileges. No client hash read was demonstrated. | FIXED: bcrypt cost-12 format and failure-count bounds; explicit public/anon/authenticated EXECUTE revocation for internal trigger functions. |
| R6 | Medium: hosted compatibility gate | Current hosted roles, pgcrypto schema, Storage policies/RLS, Auth session schema, and PostgREST transaction settings have not been inspected. The local harness is not the hosted stack. | OPEN verification requirement. pgcrypto must be in extensions, migration/RPC owner must be appropriately privileged, managed schemas must be compatible, and client transaction rollback override must not be enabled. |
| R7 | Medium: account deletion workflow | Deleting auth.users cascades into documents, and the new guard rejects that deletion when completed files still exist. | Explicit operational implication: remove files via Storage API first. Auth table/functions are not altered, but do not claim account-deletion behavior is completely unaffected. Resolve R1 before treating cleanup as reliable. |
| R8 | Medium: managed Storage provisioning | The draft directly inserts a storage.buckets row. Supabase guidance treats Storage metadata as read-only and recommends Storage API operations. | OPEN approval consideration: agree on supported Dashboard/API bucket provisioning plus migration validation, or establish compatibility for this exact hosted provisioning path. Do not add unmanaged triggers/FKs to Storage to conceal R1. |

The upload interleaving models the current upstream implementation: authorization occurs before uploading bytes, while completion uses a privileged database client. This supports the race analysis; it is not proof of the exact hosted Storage version. See [Supabase uploader](https://raw.githubusercontent.com/supabase/storage/master/src/storage/uploader.ts). Managed-schema constraints and API-only object deletion guidance: [Storage schema documentation](https://supabase.com/docs/guides/storage/schema/design).

## Statement-by-statement review

1. BEGIN/COMMIT contains all DDL. Failure aborts the transaction. No DROP, TRUNCATE, existing-row rewrite, or migration repair is present. Tables, namespace, functions, indexes, policies and bucket are deliberately not repeatable; collisions fail instead of overwriting. A rerun failure/rollback is tested. No automatic down migration exists; after real uploads, rollback requires an authorized data retention/export/deletion plan and Storage API cleanup before removing SQL metadata.
2. CREATE private schema and explicit REVOKE keep security tables outside the public API namespace. pgcrypto IF NOT EXISTS does not relocate an existing extension from another schema; verify extensions.crypt/gen_salt availability before approval. No search_path relies on a writable public schema.
3. appointments: random UUID default, nonnull auth.users FK/cascade, bounded text, nonblank provider, finite 1900-2200 instant, three statuses, server timestamps. Date range deliberately allows historical appointments. Text is untrusted data, not HTML or executable SQL. Phone is not a verified dial target. No provider booking, confirmation, notification, or messaging semantics exist.
4. Appointments index supports user/date queries. ENABLE plus FORCE RLS, explicit table revoke, column-specific INSERT/UPDATE grants, and own-user policy combine to prevent ownership/id/server-timestamp transfer. UPDATE uses both old-row ownership and new-row checks. updated_at trigger runs on every update.
5. vault_pins: FK/cascade, bcrypt-only cost-12 verifier, bounded failure counter, block time and changed time. vault_sessions: account/session composite primary key and expiry. Both FORCE RLS with no client policies; schema/table privileges revoked. No plaintext PIN, client verifier download, or client security-state writes. Trusted database administrators can inspect hashes; this is not encrypted medical storage.
6. vault_is_unlocked: stable, definer, empty search_path. Requires a non-anonymous authenticated UID, same-user server grant, matching JWT session UUID, unexpired grant and existing same-user auth.sessions row. Invalid UUID claims fail closed; only trusted Auth may sign claims. Existing-session presence is not an independent proof of all hosted Auth expiry/revocation semantics.
7. vault_status: stable, definer, empty search_path. Returns only unauthenticated/setup/locked for the caller. It intentionally reveals whether the caller has initialized a PIN, never a hash/counter/session list.
8. vault_pin: definer is needed to mutate private state, with empty search_path and qualified objects. Caller UID/session are derived from signed claims, never an RPC target-user argument. Account advisory lock and row FOR UPDATE serialize attempts; no dynamic SQL. Null actions/PINs fail closed. Lock targets this account/session. Setup cannot replace an existing verifier. Recovery requires an existing same-user session created within five minutes, not a refreshed token issue time. Change requires current PIN. Recovery/change invalidate other grants. Successful unlock lasts five minutes.
9. Wrong attempts return rather than raise, so normal PostgREST commits persist counters. Five failures block the account for fifteen minutes across sessions. A fresh-account-authentication recovery intentionally bypasses the PIN, not account authentication. Read-only transactions cannot obtain a verification oracle because FOR UPDATE precedes comparison. Client-controllable `Prefer: tx=rollback`, if enabled in hosted PostgREST, could undo counters: verify it is disabled. SQL superusers able to set claims or rollback transactions are outside the untrusted client model. No hosted rate/DoS protection was measured; bcrypt cost 12 is computationally expensive.
10. medical_documents: UUID supplied by client, FK/cascade, bounded title/date/eight categories, pending/ready enum, PDF/JPEG/PNG only, size 1..10 MiB, unique canonical path. Exact `user UUID/document UUID/original.extension` constraint prevents another user's prefix, traversal, imported filename injection or metadata references to another user's file. Client cannot update id/user/path/type/size/timestamps. Client-supplied size/MIME/status are not independently verified file facts; a malicious owner can lie about their own content. App magic-byte checks are not server antivirus/content inspection.
11. Document index, ENABLE/FORCE RLS and column grants allow only own unlocked metadata CRUD. Trigger sets updated_at. `touch_updated` is SECURITY INVOKER and cannot be invoked by clients; triggers continue working after EXECUTE revocation.
12. Bucket is private, three allowed MIME declarations and 10 MiB limit. No SELECT/public bucket grant is created. Restrictive bucket UPDATE/DELETE fences prevent ordinary client policies from making it public/removing it. Trusted database/Storage administrative authority is outside RLS restrictions. Existing project Storage RLS must remain enabled.
13. Storage role fence is restrictive and grants nothing. The authenticated fence additionally requires owned metadata and unlocked PIN grant. SELECT/INSERT/DELETE permissive policies are narrowly bucket-scoped. Restrictive UPDATE denies all client object update/upsert, including the owner, even with unrelated permissive policies. No object overwrite feature is granted. Other buckets retain their original policy behavior; the new anonymous compatibility regression passes.
14. document_delete_guard is definer only to see objects independently of caller object visibility. It uses OLD.object_path from the already RLS-authorized row; it cannot delete arbitrary files or read contents. It rejects metadata deletion while a completed object exists. It does NOT close the in-flight race R1. API file deletion must precede metadata deletion; directly deleting Storage SQL rows does not delete stored bytes.
15. Internal trigger functions have client EXECUTE revoked. Public RPC EXECUTE is revoked from PUBLIC/anon and granted to authenticated. Default/private admin privileges in the real project remain a preflight review item. Existing profiles, health_measurements, AI, WHOOP tables/functions/policies are not modified. Global Storage policy changes and the auth-user cascade implication are explicitly noted above.

## RLS and privilege matrix

All client rights require valid JWT identity. "Owner" below excludes anonymous-auth users. Privileged database owners/BYPASSRLS and trusted Storage completion are separate administrative trust boundaries; FORCE RLS does not constrain superusers/BYPASSRLS roles.

| Resource | SELECT | INSERT | UPDATE | DELETE | Who |
| --- | --- | --- | --- | --- | --- |
| appointments | own | own | own editable fields | own | Authenticated owner |
| medical_documents | own + unlocked | own canonical path + unlocked | own editable fields + unlocked | own + unlocked, guard | Authenticated owner |
| medical-vault objects | own metadata + unlocked | own metadata + unlocked | denied, including overwrite | own metadata + unlocked | Authenticated owner through Storage API |
| medical-vault bucket | no new client read grant | no new client create grant | denied | denied | Provisioning/administrative authority only |
| private vault_pins | denied | denied | denied | denied | Trusted owner through constrained RPCs |
| private vault_sessions | denied | denied | denied | denied | Trusted owner through constrained RPCs |

Anonymous users receive none of these private data rights. UUID knowledge does not grant access. A valid shared/stolen signed URL is a bearer capability: path-only attacks fail, but possession of an unexpired signed URL permits its intended retrieval. The app requests 60 seconds; the SQL migration does not enforce a maximum signed URL lifetime against a malicious already-unlocked owner. Signed links/downloaded copies are not revoked by the PIN lock.

## Functions and EXECUTE

| Function | Definer | Client EXECUTE | Purpose |
| --- | --- | --- | --- |
| public.vault_is_unlocked() | yes | authenticated only | Boolean caller grant |
| public.vault_status() | yes | authenticated only | Caller setup state |
| public.vault_pin(text,text,text) | yes | authenticated only | Caller PIN setup/unlock/change/recover/lock |
| mediloop_private.touch_updated() | no | none | Timestamp trigger |
| mediloop_private.document_delete_guard() | yes | none | Existing-file deletion guard |

All five set an empty search_path. No anonymous RPC execution, target-user parameters, dynamic SQL or content logging. Trigger execution is not direct RPC access. Server/owner administrative privileges remain trusted, never shipped to Expo.

## PIN/privacy boundaries

Bcrypt embeds a generated random salt in each verifier. Only this verifier is stored, not a recoverable PIN. RPC returns small states; clients cannot read hash, counters, block timestamp or session grants. PIN is sent over the authenticated HTTPS request and briefly exists in app/server memory; prohibit request-body/SQL-parameter logging operationally. A private bucket plus PIN gate is access control, not end-to-end/file encryption or hardware-backed key protection.

App clears sensitive view state on blur/background and locks on inactivity. Network lock is best effort; an offline/backgrounded app cannot prove immediate server revocation. Server grant expiry is five minutes; UI locks earlier. Viewer caches and already downloaded files remain outside the Vault. Hosted session deletion/revocation timing needs live validation. Recent-account-login recovery deliberately lets control of the account reset the PIN; this is not a second independent authentication factor.

Data classification (none intentionally public):
- medical_documents: title/category/document_date/MIME/size/path/status and timestamps are medical document metadata; user/id link it to a person. Bucket bytes may contain highly sensitive medical records.
- vault_pins: user_id, salted verifier, failures, blocked_until and changed_at are authentication/security information.
- vault_sessions: user_id, session_id and expires_at are security/session information.
- appointments: provider, specialty, facility, starts_at, address, phone, notes and status are appointment information that can itself reveal medical care; IDs/user/timestamps are associated personal metadata. Treat all as private medical-adjacent data, not a public calendar.

## Attack results and validation

24 isolated PostgreSQL/security tests: **23 pass, 1 fails (R1)**. Nine tests were added to the prior 15. Storage harness now models unique(bucket_id,name). It models roles/Auth/Storage inputs and uses actual PostgreSQL RLS/pgcrypto, but does not emulate hosted HTTP, object bytes, or all managed-schema internals. Test fixtures are never production data.

- B knows A's user UUID, document UUID and full path: SELECT, UPDATE, DELETE, overwrite/upsert, create-in-A-prefix and metadata path/owner spoofing all denied/zero rows.
- B cannot read/change A's vault metadata, private verifier/state, counters, grants or appointments; cannot insert appointments owned by A. Supplying A's session with B's identity cannot recover/unlock A. JWT forgery is not assumed possible.
- anon cannot access Vault metadata/security/appointments/RPCs or Vault Storage, even under an extra broad public Storage policy. Supabase anonymous-auth accounts are also denied. Unrelated anonymous bucket reads still work.
- Concurrent upload/delete interleaving leaves one orphan: failing test retained, not skipped or weakened. No race-free deletion claim.
- Complete app suite: **193/193 passed**. TypeScript and lint passed. These green checks do not override the security blocker.
- No remote query, migration application, deployment or commit. Expo Doctor/builds were not rerun for this SQL/test/document-only review; previous 21/21 and export results are historical, not fresh hosted verification.

## Next commands: future approval only

Do NOT run db push now. First resolve R1 and provisioning/preflight concerns and rerun all 24 SQL tests successfully. Obtain approval for that exact revised migration.

Then, from this repository, without relinking:

```powershell
Get-Content supabase/.temp/project-ref
npx supabase migration list --linked
npx supabase db push --linked --dry-run
```

Confirm project ref is `ollwlrqakgjntutmddcf` and dry-run lists ONLY the reviewed pending migration. Stop if any older/WHOOP/unrelated migration is pending, remote history differs, or preflight assumptions are not met. Do not use --include-all, db reset, migration repair, or print connection secrets.

Only after that exact result and final approval:

```powershell
npx supabase db push --linked
npx supabase migration list --linked
```

These are conditional future commands, NOT authorization or a recommendation to apply this blocked draft. CLI push applies all pending migrations; it is not a filename-targeted command. Follow with actual two-account/anon Storage HTTP acceptance, PIN recovery/throttle/session tests and upload/delete-race tests before real medical-document use. See [CLI migration/push reference](https://supabase.com/docs/reference/cli/supabase-db-push).

## Final local scan and Git state

Credential-pattern scan: 166 tracked/unignored files inventoried; 145 text files scanned, 21 binary assets excluded, zero credential-pattern findings. .env is ignored/untracked and was not read. .env.example is a template, not an actual .env secret file. Pattern scans are not proof that arbitrary secrets cannot exist.

Branch work/m6e-nearby-emergency; HEAD eb93a0f6435fca61b65d4a99f60ae8f62b649ba8. Working tree remains intentionally dirty: 12 previously tracked modified M6E files plus untracked expanded-M6E files and this review. Nothing staged. This review changed only the draft migration, two test files, the expanded-M6E checkpoint document and this new report. No app/backend implementation edits in this review. Git diff --check passed with CRLF-aware whitespace handling; Git emits existing LF/CRLF normalization notices. No commit.
