# Milestone 3: implementation and acceptance

Status: owner-confirmed iPhone and web acceptance PASSED; final checkpoint authorized.
The owner confirmed the revised health_measurements migration was applied successfully.
Do not apply it again. No additional database migration is required for this implementation.

## Implemented scope

- Six latest readings from Supabase, independently queried so history pagination cannot hide a metric.
- Honest empty/loading/error states; real values, canonical units, local recorded time and source.
- Manual add/edit with the approved metric bounds and precise local date/time validation.
- Blood pressure is always systolic/diastolic; heart rate and pressure require integers.
- Decimal comma is accepted as a decimal separator, without rounding, grouping or exponent notation.
- UI rejects future timestamps without the database's five-minute clock tolerance.
- Edits preserve the original timestamp exactly when the displayed date/time is unchanged.
- History uses 20-row pages and descending recorded_at/id keyset ordering.
- Delete requires inline confirmation on both native and web.
- Every mutation must be confirmed by Supabase and then latest/history are fetched again.
- If a write succeeds but refresh fails, the UI says it was saved and asks for Refresh.
- If a write cannot be confirmed, input stays; refresh before retrying because a lost
  response does not prove the server rejected an insert. No automatic write retry is added.
- No health data cache, seeded readings, Home dashboard changes, new dependencies or integrations.

## Security and failure handling

The service verifies getUser() matches the mounted account before any request.
Insert ownership comes from that verified identity; metric/unit/source are allowlisted.
Forms cannot set id/user_id/source. Edit/delete filter identity, owner and manual source.
RLS and database triggers remain the final enforcement boundary.
Account changes remount Health state. Request generations discard stale results.
Concurrent actions are locked. Network requests have timeouts compatible with React Native.
No backend messages, credentials or health values are logged.

Pure tests use isolated validation fixtures only: no Supabase client, accounts, network,
or persistent measurements. They are not displayed by the app.
Client filtering and unit tests do NOT prove cross-account RLS isolation.

## Automated verification

- Typecheck and lint.
- 23 tests: existing authentication/Profile tests plus 10 health validation/format/cursor tests.
- Expo Doctor: 21/21.
- Web: welcome, auth form validation, five protected deep links; no browser errors/warnings.
- iOS JavaScript bundle compiles through Metro.
- Regenerated route types contain no outside-app routes; no current Metro route warnings.
- Anonymous live health table request denied. This does not prove authenticated CRUD/RLS.
- No authenticated browser session was available to automation; authenticated CRUD,
  tab navigation and Profile regression were subsequently confirmed passed by the owner.

## Physical iPhone acceptance

Use the running Metro server on port 8082 via Expo Go, on the same network.

1. Sign in with your existing account. Open all five tabs repeatedly. Verify Profile
   still loads/saves and Home remains unchanged.
2. If the account has no health records, open Health: six cards say No measurement yet;
   history is empty. Loading/fetch failures must not masquerade as empty data.
3. Add one actual reading of EACH type: weight, resting heart rate, blood pressure,
   blood oxygen, temperature and glucose. Use your real recorded times/values.
   Never invent readings just to populate the production account.
4. Check units, value precision, both pressure components, local date/time and Source: Manual.
   After each successful save, the corresponding latest card and history must refresh.
5. If you have multiple real readings of a metric, add an older one: it belongs in
   history but must not replace a newer latest card. History is newest first.
   With more than 20 existing real records, Load more should show older records without repeats.
6. Reload Expo Go: saved readings/history persist.
7. Edit a manual record's values and recorded time. Confirm success and persistence
   after Refresh/reload; newest-card ordering changes when the edited time requires it.
   Metric type, ownership and source cannot be edited.
8. Tap Delete then Keep Measurement: nothing changes. Confirm deletion of a record
   you intend to remove: history updates and latest falls back to the preceding reading,
   or the honest empty state if none remains.
9. Without saving fictitious records, test blank fields, letters, excess precision,
   fractional pulse/pressure, zero/out-of-bounds values, missing pressure component,
   impossible date and malformed time. Expect neutral input errors and preserved entries.
10. Enter tomorrow or a time one minute ahead: Save must reject it, even though SQL
    allows a five-minute clock-skew margin. Cancel invalid drafts.
11. With the app already loaded, turn off network access. Refresh must show failure.
    Attempt a save/edit: no success claim, draft stays and retry is possible.
    Attempt deletion of a record you intend to remove: failure is not shown as success.
    Reconnect, Refresh first, inspect actual state, then retry only if necessary.
12. Log out and sign back into the same account: records persist and Profile still works.
    No previous account's readings should flash on screen during another account's login.

## Short web acceptance

1. Sign in and open all five tabs; Profile load/save still works.
2. Health shows empty or actual data; add/edit/delete with real readings and confirmation.
3. Verify newest cards, descending history, source/units/local time and page loading.
4. Test invalid/future input and browser offline mode; draft survives failed save.
5. Reload, log out and back in: records persist; logged-out health URL stays protected.

## Cross-account RLS acceptance (second account required)

Use two accounts you own; never share their tokens or passwords.
A: note the id of an existing measurement you own.
B: in B's authenticated API session, attempt SELECT, UPDATE and DELETE against A's
known measurement id, and INSERT with user_id set to A. SELECT must return no A rows;
UPDATE/DELETE must affect none; INSERT must be denied.
Return to A and verify its record is unchanged. Also confirm B can manage its own
manual measurements. Do not use the SQL Editor's administrator role or service-role
credentials as evidence of client RLS behavior.

The owner authorized the final Milestone 3 checkpoint after successful acceptance;
no Milestone 4 work.

## Final checkpoint security review

The owner confirmed all six real measurement types, latest/history behavior, CRUD,
validation, future timestamp rejection, offline failure behavior, reload/logout/login
persistence, Profile and five-tab navigation on iPhone/web, and corresponding live rows.

Reviewed the migration and service: ENABLE/FORCE RLS, authenticated-only CRUD grants,
owner SELECT, own/manual INSERT/UPDATE/DELETE, UPDATE USING and WITH CHECK,
immutable identity/owner/source, and the auth.users foreign key with cascade deletion.
No service-role client or anonymous grant was introduced.

Automated cross-account RLS testing is NOT implemented or claimed. The current project
has no Supabase local test configuration, pgTAP suite, or database test connection;
psql, Docker and Supabase CLI are not available on PATH. Adding a database test runtime
or obtaining additional credentials would exceed this checkpoint's scope.
The existing two-account manual checklist above remains applicable. The owner's
second-account statement was conditional, so it is not recorded as a confirmed result.
Unit tests validate client input/transformation only; they are not database RLS tests.
