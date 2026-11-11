# M6B: Connected Health architecture

Architecture/audit only, 2026-10-03. Production baseline: 3f892988a945166b77e1329af62caeab2ac12864. No package installation, authorization, OAuth implementation, migration, secrets, deployment or commit.

## Roadmap and principal decisions

M6B Connected Health architecture -> M6C Apple Health -> M6D WHOOP -> M6E unified data/trends. Nearby is deferred; its prior document remains historical research. Health Connect is deferred.

Recommend Apple read-only, device-local V1, then WHOOP server-mediated OAuth and ingestion. Recommendations are not existing capabilities. Critical gates:
- HealthKit hides read denial; prompt completion is not proof of access.
- Client-uploaded HealthKit data is not cryptographically verified by Apple. JWT authentication or App Attest cannot prove individual measurement authenticity.
- Library peer ranges are compatible with our stack, but an actual native build must verify SDK57 compatibility.
- WHOOP's documented state-length restriction and undocumented PKCE support require confirmation before OAuth implementation.
- Apple cloud storage requires a separate consent/security decision; no implicit Supabase upload.

## Current project audit

Inspected health migrations/types/services, Health/Home UI, source labels, Profile sources, authentication, app config and tests.

health_measurements has six normalized types: weight/kg; resting_heart_rate/bpm; blood_pressure/mmHg with systolic+diastolic; blood_oxygen/%; body_temperature/Celsius; blood_glucose/mg/dL. SQL and TypeScript allow only manual source. RLS is enabled/forced; own-user SELECT and own/manual mutations, authenticated privileges only, auth.users FK with cascade deletion. Trigger preserves immutable id/user_id/source and server timestamps. Database permits five minutes clock skew; manual UI rejects future dates.

Manual plausibility/precision constraints must remain unchanged. Current RHR and blood pressure require integers; fractional imported samples cannot be silently rounded or passed through the manual validator. Imported precision rules need explicit later review.

Health service verifies user identity, uses one latest query per metric, 20-row paginated history, stable recorded_at/id ordering and an account-scoped snapshot cache. Home shares this data. Manual-only edit/delete guards are already present. Imports must invalidate caches after confirmed writes.

The actual component is SourceBadge; sourceLabel already knows Apple Health/WHOOP, but this is presentation metadata, not a connection. No dynamic ConnectionStatus service exists. Profile uses static Not connected rows. No fake source state is needed.

Expo ~57.0.26, React Native 0.86.3, React 19.2.3, Router ~57.0.24. NativeTabs and web tabs remain. No HealthKit/Nitro/expo-dev-client/AuthSession/SecureStore installed. expo-web-browser and expo-linking exist. CNG: no ios/android directories. app.json has mediloop scheme and static web export, but no bundleIdentifier/android.package, HealthKit plugin/entitlements, EAS project ID or eas.json.

Supabase uses public URL/publishable key and authenticated sessions/RLS. medi-ai uses server-only Gemini credentials. Its health context remains disabled. Existing 120 tests cover validation, services, source labels, chat/privacy and UX, not native HealthKit or live WHOOP/RLS integration.

## Apple library and build transition

Recommend @kingstinct/react-native-healthkit, pinned after a build spike. Maintainer releases currently list 16.0.0. Manifest peer ranges: React >=19, RN >=0.79, react-native-nitro-modules >=0.35. Our React/RN satisfy the ranges; SDK57 native compatibility is not yet verified. The Expo plugin is supplied; matching @react-native-healthkit/core is a dependency. Do not add clinical-health-records package.

Use healthkit.ios.ts and unavailable Android/web adapters; avoid loading native code during SSR. Check isHealthDataAvailable before authorization. No Router/native-tabs redesign.

Plugin-generated capability: com.apple.developer.healthkit. Background false; no background delivery, clinical records or watch target. NSHealthShareUsageDescription explains actual reads. Library setup documents NSHealthUpdateUsageDescription too: audit generated configuration and use truthful read-only wording if required; never request write authorization just to fix configuration.

Later workflow, NOT executed:
1. Owner chooses permanent reverse-DNS iOS bundle ID/Android package and Expo/EAS project ownership.
2. For EAS physical-iPhone builds from Windows: paid Apple Developer Program membership, team signing access, HealthKit-enabled App ID, registered device and provisioning.
3. npx expo install expo-dev-client @kingstinct/react-native-healthkit react-native-nitro-modules; review/pin versions. Expo resolver does not certify third-party compatibility.
4. Configure plugin/permission strings and eas.json development profile: developmentClient:true, distribution:internal, ios.simulator:false.
5. npx eas-cli@latest login; npx eas-cli@latest build:configure; npx eas-cli@latest device:create. Only after build authorization: npx eas-cli@latest build --platform ios --profile development.
6. EAS runs prebuild for this CNG project. Do not hand-edit or commit generated native directories. Install signed build, enable iPhone Developer Mode if required; npx expo start --dev-client.
7. JS-only changes use Metro/Fast Refresh; native dependency/config changes require rebuild. New devices may require re-sign/rebuild. Web development/export stays unchanged.
8. First verify all M1-M6A flows in the development build before HealthKit reads. Expo Go cannot test HealthKit; simulator compilation is not real-device acceptance.

References: [maintainer setup](https://github.com/kingstinct/react-native-healthkit), [releases](https://github.com/kingstinct/react-native-healthkit/releases), [manifest](https://raw.githubusercontent.com/kingstinct/react-native-healthkit/master/packages/react-native-healthkit/package.json), [SDK57](https://docs.expo.dev/versions/v57.0.0/), [development builds](https://docs.expo.dev/develop/development-builds/introduction/), [internal distribution](https://docs.expo.dev/build/internal-distribution/).

## Initial Apple read set

Let users select the existing display types before requesting native access; never request every supported type.

| Display | HealthKit identifier | Mapping |
| --- | --- | --- |
| Weight | bodyMass | kg |
| Resting HR | restingHeartRate | count/min; preserve source precision |
| Oxygen | oxygenSaturation | percent using explicit unit conversion |
| Temperature | bodyTemperature | Celsius, not wrist/basal/skin temperature |
| Glucose | bloodGlucose | mg/dL through compatible HealthKit units |
| Blood pressure | bloodPressureSystolic, bloodPressureDiastolic | mmHg from a genuine bloodPressure correlation |

Authorize blood pressure constituent quantities; do not treat the correlation as an independently grantable permission. Never pair unrelated samples by matching timestamps.

Defer instantaneous heartRate (not RHR), height (no silent Profile overwrite), steps, active energy, sleep and workouts until matching displays/interval models exist. No writes, clinical records or workout routes.

Apple Health is the repository, not necessarily the originating sensor. Retain sourceRevision/source, optional non-identifying device model and user-entered metadata. Label Apple Health, optionally via the original app. Only label Apple Watch when supported by metadata. Third-party/manual Health app entries remain honest sources. No assumptions about sensors or data availability on every device.

[Quantity types](https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier), [blood pressure](https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/bloodpressuresystolic), [sourceRevision](https://developer.apple.com/documentation/healthkit/hkobject/sourcerevision).

## Apple authorization, states and sync

Connect -> explanation/type selection -> OS authorization -> bounded read -> truthful state. No launch-time requests.

HealthKit does not reveal read denial. authorizationStatus cannot prove read permission. An empty response may mean absent data or denied access. Do not probe hidden data or display All permissions granted.

Store authorization_completed separately from actual read evidence:
- NOT CONNECTED: local integration disabled.
- CONNECTING: actual authorization in progress.
- NEEDS ATTENTION / No readable data: completed prompt, no accessible records; denial remains unknown.
- CONNECTED: enabled plus actual readable samples; wording Access confirmed for available data, with timestamp.
- SYNCING: actual query work.
- SYNCED: selected pages completed, genuine count/time; partial reads explicitly partial.
- DISCONNECTED: MediLoop reads stopped, not a claim that OS access was revoked.
Past evidence does not prove ongoing permission. Manage permissions provides supported Health app instructions, not undocumented deep links. Local Disconnect clears state, ignores late results and stops reads without deleting HealthKit originals. Reconnect is explicit.

V1: on-demand 30-day bounded projection in memory; HealthKit remains durable source. No raw sample upload or AsyncStorage health cache. Page per type, bound records/time and show partial coverage. Key by sample UUID+metric, correlation UUID for BP; apply additions/deleted IDs idempotently, advance per-type anchor only after batch application. Never share anchors across predicates/accounts/devices. Restart rebuilds bounded data; repeated sync replaces keys rather than appending. Empty pages do not prove deletion. Bounded rebuild can replace local display, never delete manual/cloud rows.

Keep source start/end, original ID/source, units and read time. No manual overwrite. No background observer initially. Locked device/unavailable data is retryable. Logout clears records/anchors. Another MediLoop account on the same phone must explicitly enable Apple Health: OS permissions belong to the app/device, not a Supabase account.

[Apple read privacy](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data), [authorization status](https://developer.apple.com/documentation/healthkit/hkauthorizationstatus), [anchored queries](https://developer.apple.com/documentation/healthkit/hkanchoredobjectquery).

## HealthKit privacy and cloud gate

Apple requires express permission for third-party disclosure and health/fitness purpose; review rules restrict advertising/data mining and app storage of personal health information in iCloud. OS read consent is not cloud-upload consent. No health values in analytics, ads, logs, Gemini or model training.

Later cloud sync, if approved, needs separate informed consent, minimal fields, hosting/access/backup review, retention and deletion policy, and applicable privacy compliance. RLS/encryption alone do not establish compliance. Any future app-owned persistent health cache must be protected and excluded from inappropriate cloud/device backup. V1 avoids that cache entirely.

[Apple privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy), [App Review 5.1.3](https://developer.apple.com/app-store/review/guidelines/#health-and-health-research).

## WHOOP current API and scopes

Ordinary user OAuth authorization-code flow, not Trusted Partner client-credentials APIs:
- Authorization: https://api.prod.whoop.com/oauth/oauth2/auth
- Token exchange/refresh: https://api.prod.whoop.com/oauth/oauth2/token
- Base: https://api.prod.whoop.com/developer/v2
- GET /cycle, /cycle/{cycleId}; /recovery, /cycle/{cycleId}/recovery
- GET /activity/sleep, /activity/sleep/{sleepId}
- GET /activity/workout, /activity/workout/{workoutId}
- GET /user/measurement/body, /user/profile/basic
- DELETE /user/access for revocation.

Collections: limit up to 25, start/end and nextToken; response next_token drives subsequent pages. The pagination tutorial still shows v1 examples: use the v2 reference. Default app limits are 100 requests/minute and 10,000/day; respect headers/429, not per-user assumptions.

Current tiers: Sandbox 10 members, Build 100, Growth 1,000, Scale 5,000, Production unlimited. Expansion is sequential with review/usage conditions. Real-member testing, accurate contacts/privacy URL and API terms compliance precede review.

Initial M6D scopes: offline, read:profile, read:recovery, read:cycles, read:sleep. Profile scope binds genuine WHOOP user identity; do not retain returned name/email unnecessarily or overwrite MediLoop Profile. Add read:workout only when workouts display is implemented; defer read:body_measurement until its separate display exists.

[API reference](https://developer.whoop.com/api/), [OAuth](https://developer.whoop.com/docs/developing/oauth/), [pagination](https://developer.whoop.com/docs/developing/pagination/), [rate limits](https://developer.whoop.com/docs/developing/rate-limiting/), [approval tiers](https://developer.whoop.com/docs/developing/app-approval/).

## WHOOP data design

Use typed provider records rather than forcing new concepts into six scalar metrics:
- whoop_cycles: cycle ID, interval/timezone, score_state, strain, average/max HR when available.
- whoop_recoveries: cycle/sleep IDs, provider update time, recovery, HRV RMSSD milliseconds, RHR; optional oxygen/skin-temperature under correct semantics.
- whoop_sleeps: UUID, interval, cycle, nap flag, performance, stage durations and no-data duration.
- whoop_workouts later: UUID, sport/interval, strain, average/max HR and only displayed optional fields.
- whoop_body_snapshot later: current height/weight/max HR, fetched_at. No event timestamp is provided by that endpoint; never manufacture a new weight measurement at each poll.

Pending/unscored/calibrating data is not zero. Sleep duration uses supplied sleep-stage totals, distinct from time in bed/awake/no data. Skin temperature is not generic body_temperature. Continuous HR is not promised. Cycles do not necessarily match calendar days; any daily summaries are explicit projections, not a date-only unique source table.

Optional generic WHOOP RHR projection must retain recovery/cycle identity and interval/end-time semantics. Initially keep summaries distinct; M6E decides comparable snapshot use. No invented measurement dates or accuracy rankings.

[WHOOP data](https://developer.whoop.com/api/), [support/continuous HR limitation](https://developer.whoop.com/docs/developing/support/).

## WHOOP OAuth flow and secrets

Proposed functions: whoop-oauth-start, whoop-oauth-callback, whoop-oauth-complete, whoop-sync, whoop-disconnect; optional whoop-webhook later.

Server settings:
- WHOOP_CLIENT_ID
- WHOOP_CLIENT_SECRET
- WHOOP_REDIRECT_URI (fixed non-secret config)
- WHOOP_TOKEN_ENCRYPTION_KEY if proposed application-layer token encryption is selected.
Existing SUPABASE_URL and modern publishable/secret key maps stay server-side where appropriate. No EXPO_PUBLIC WHOOP secret, legacy-key fallback or client admin access.

Flow:
1. Authenticated explicit Connect creates an expiring, single-use transaction bound to Supabase user/session, scopes, fixed return target and hash of an independently generated client-held completion verifier.
2. System browser/auth session opens WHOOP consent using existing expo-web-browser. No app-owned WHOOP password form.
3. WHOOP returns code/state to registered HTTPS callback, proposed https://ollwlrqakgjntutmddcf.supabase.co/functions/v1/whoop-oauth-callback. This browser endpoint cannot require a Supabase bearer header; instead enforce state/expiry/single-use/provider validation. Never take owner ID from callback parameters.
4. Server exchanges code with secret and exact redirect URI, obtains WHOOP identity, and stages encrypted tokens. Audit infrastructure callback query logging; do not log codes or callback URLs. Responses no-store/no-referrer.
5. Return only an opaque completion handle to fixed mediloop://integrations/whoop in development builds. Production prefers verified universal/app links under an owner-controlled domain; web uses a fixed HTTPS app route. No arbitrary return URL.
6. App submits handle with original completion verifier and authenticated session. Server atomically claims/enables only for the initiating user. Deep-link interception alone cannot claim tokens. Expired/cancelled staging is purged.
7. Fetch safe status, then start actual sync. Never trust a success flag in a deep link.

OAuth gate: WHOOP's docs say state must be eight characters and do not document PKCE. Confirm current supported state length/PKCE in a controlled M6D spike or with WHOOP. Prefer >=128-bit state if supported. If eight characters are enforced, require reviewed browser-bound server transactions with independent >=256-bit secure HttpOnly SameSite cookie, short TTL, strict rate limits and app completion proof. Do not ship eight-character state as the sole CSRF defense. Use S256 only if support is confirmed; it does not replace state or server client authentication.

## Token storage, rotation and disconnect

Propose private, non-PostgREST-exposed credential tables: encrypted access+refresh tokens, unique nonce, key version, owner/connection/provider identity, scopes, expires_at and rotation version. No anon/authenticated grants or client decrypt RPC. Use platform authenticated encryption with owner/connection-bound associated data; key in Edge secrets, never beside ciphertext. Server-only narrow RPCs have fixed search_path and explicitly restricted EXECUTE. Safe connection metadata contains no tokens. Supabase Vault is an alternative but decrypted views/grants still require review.

Refresh uses expires_in and a shared DB lease/lock per connection, not isolate memory. WHOOP rotates tokens and invalidates previous credentials; replace access+refresh atomically. A provider-success/database-failure gap may require reconnect; never endlessly replay the old refresh token. No token/body/error logging.

Disconnect first disables the connection and increments its generation. Pending jobs/import transactions check that generation before writing. Attempt DELETE /user/access, destroy credentials, stop synchronization. If revocation fails, report local disconnect/provider revocation unconfirmed and explain removal through WHOOP. No silent continued sync. Purging imported health rows is a separate explicit choice; it never removes Manual or original HealthKit records.

[WHOOP OAuth/rotation](https://developer.whoop.com/docs/developing/oauth/), [Supabase auth](https://supabase.com/docs/guides/functions/auth), [Vault](https://supabase.com/docs/guides/database/vault).

## WHOOP synchronization and webhooks

Sync now first: initial 30-day window, 25/page, bounded pages/time per invocation with resumable progress. Advance completed watermark only after page transactions commit. Re-fetch recent overlap for revised scores; offer explicit older-range refresh. Upsert by provider ID/update version, not fetch time. Validate bounded response size, units, finite values and intervals; no zero-filled fallbacks.

Optional v2 webhooks later: supported sleep/workout/recovery updates/deletions, not an assumed cycle event. Check X-WHOOP-Signature and X-WHOOP-Signature-Timestamp: base64 HMAC-SHA256(timestamp+raw body, client secret), constant-time comparison, freshness/replay protection and deduplication. Resolve actual owner from WHOOP account mapping. Fetch updated records server-to-server; notifications are not trusted measurement payloads. Ignore disabled connections/stale generations. Process explicit deletes; missing records from a partial page are not deletion evidence.

Background jobs require persistent queue/leases and rate-aware retry, not reliance on Edge process lifetime. Callback/webhook protocol verification is separate from user-JWT endpoints.

[WHOOP webhooks](https://developer.whoop.com/docs/developing/webhooks/).

## Proposed migrations: design only

A. Source-aware scalar rows, only when cloud ingestion is approved:
- Extend allowed sources deliberately; keep manual the only client-writable source.
- Proposed source_record_id, source_account_id/connection reference, source app/revision, optional non-identifying device model, source_recorded_end_at, provider_updated_at, synced_at, provenance_kind.
- Manual rows require external IDs null. Imported ownership/source/identity/external IDs immutable.
- Unique (user_id, source, source_account_id, source_record_id, metric_type); reconnect identity cannot depend only on a newly created connection UUID. Apple sample UUID must not be duplicated merely because it appears on another device.
- Existing manual bounds/precision unchanged. Separate imported precision rules require reviewed migration, not silent rounding.
- Preserve normalized units, FK cascade, indexes, forced RLS and manual-only client mutation policies.

B. connected_sources:
- Owner-readable/server-mutated status, provider account, scopes, consent version, safe errors, last attempt/success, generation.
- Apple enablement/read evidence stays device-local initially, not a global permission flag.

C. Private WHOOP token/OAuth/sync state:
- Ciphertext, leases, transaction hashes/expiry/completion proof, pagination and webhook deduplication.
- Private schema outside Data API; revoke public/anon/authenticated privileges.
- Narrow server operations; never token-bearing realtime/public views.
- Import transaction checks verified owner, provider account and current enabled generation. Elevated keys bypass RLS, so server checks remain mandatory.

D. WHOOP cycle/recovery/sleep/workout tables:
- Owner FK/cascade, provider identities/unique indexes, provider timestamps/score states, intervals/timezones, allowlisted typed values.
- Forced RLS with own-user SELECT; trusted server writes only.
- User removal through authenticated server operation with clear scope, never manual/HealthKit original deletion.

No SQL is written/applied. Review each migration before remote application; add real adversarial RLS tests for spoofed imports, cross-owner access, token access, upsert replay and disconnected sync.

## Source spoofing and unified behavior

WHOOP values come only from authenticated server-to-provider fetches. Client requests synchronization, never supplies measurements/source/account identity. Server binds provider user and assigns whoop.

Apple V1 has no cloud insert path. The native adapter assigns local apple_health only to HealthKit query output; generic forms stay Manual. This prevents direct database source forgery.

Future Apple cloud ingestion cannot establish authenticity just by moving inserts to an Edge Function. JWT, consent, validation, IDs and connection checks enforce access/shape. App Attest with one-time challenges/body binding can reduce unauthorized-client abuse but cannot attest individual samples or truth of third-party entries. Label future provenance device-reported HealthKit. If cryptographically proven measurement origin is mandatory, keep Apple cloud ingestion disabled.

Home: latest comparable actual event time descending; source-qualified stable ID tie-break, not accuracy ranking. Source/timestamp always shown. Optional explicit source preference filters records, never overwrites. WHOOP interval summaries remain separate until approved comparable projections.

History: All/Manual/Apple Health/WHOOP filters, preserve distinct source IDs. Equal values/times are not proof of duplication. WHOOP mirrored through Apple Health remains Apple Health via WHOOP; no automatic cross-provider merge. M6E trends default to a selected source/compatible sampling method, with gaps and mixed-source limitations visible.

Imported records are read-only in manual editor. Source removal/tombstones belong to integration controls. Last sync is not event time. No silent conversion of imported rows into Manual.

[App Attest](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Connected source UX and platform fallback

Connection status and sync status are separate: an offline sync error does not automatically mean authorization was revoked. WHOOP CONNECTED requires server token exchange, identity verification and stored connection; SYNCED requires actual import completion. Invalid refresh/revoked scopes -> NEEDS ATTENTION.

Apple card: availability, actual read evidence/uncertainty, selected types (not asserted granted types), last successful read, Sync now, Manage permissions instructions and local Disconnect. WHOOP: safe account label, status/scopes, last sync, Sync now and Disconnect. Existing Not connected displays remain until real implementation.

Web/Android show Apple Health available on iPhone with no broken Connect action. Device-local Apple data is absent there, explicitly. Future separately consented cloud history could be read-only without implying native access. WHOOP browser/server flow is cross-platform with fixed platform return targets. Health Connect stays unimplemented.

No Apple/WHOOP data enters Gemini, prompts or chat history. include_health_context remains false. No raw provider JSON warehouse; IDs/connection metadata are personal data too and require retention/deletion policy.

## Threat review and acceptance tests

| Threat | Control / limitation |
| --- | --- |
| Client secret/token leakage | Server-only secrets, encrypted private rows, restricted RPCs, no sensitive logs |
| OAuth CSRF/replay | User/session-bound single-use expiring state, fixed redirect, completion verifier; state/PKCE gate |
| Redirect/deep-link abuse | No tokens/code in app link; proof-bound completion; verified production links |
| Source spoofing | Manual-only direct writes, WHOOP server fetch; Apple local-first with provenance limitation |
| Duplicates | Provider identity uniqueness, atomic upsert, reconnect/replay tests |
| Cross-user access | RLS plus explicit server owner/account checks, logout clears device state |
| Excess permissions | Selected display types only, no writes/background/all-types request |
| Cloud/analytics/AI leakage | Apple local-only default, separate upload consent, no health logs/Gemini |
| Revoked/disconnected imports | Disable/generation checks at commit, stop jobs, revoke/destroy tokens |
| Refresh-token races | Shared lease, atomic rotation and safe uncertain-result recovery |
| Malformed responses | Bounded payload/pages, typed units/finite values, no invented defaults |
| False success | Actual WHOOP exchange/import; Apple read evidence with unknown-denial semantics |

Future tests cover denied/partial/empty HealthKit reads, locked device, repeated sync/deleted anchors; forged imported-source writes and cross-user RLS; stale/replayed OAuth state, malicious redirect, expired/rotated token, refresh races, webhook forgery/replay, disconnect races, partial/unscored data and cross-source duplication. Test fixtures never become production wearable readings. Physical acceptance uses genuine consenting accounts.

## Implementation sequence and owner preparation

M6C-A: choose identifiers/EAS ownership, Apple membership/signing, register iPhone; development-build compatibility spike, preserve all accepted app behavior.
M6C-B: explanation/type selection, native authorization, bounded read-only local data and honest states.
M6C-C: idempotent local projection, deletion/account clearing and physical acceptance. No cloud migration necessary.
M6D-A: WHOOP app/callback/privacy setup, resolve state/PKCE gate, review encrypted token storage and migrations.
M6D-B: independently test OAuth/disconnect/refresh, then import recovery/cycles/sleep. Add workouts/body scopes only with corresponding displays.
M6D-C: rate limits/retries, optional webhooks, genuine acceptance and tier expansion when needed.
M6E: source comparability/selection and unified projections/trends. Apple cloud sync remains separately approved, not implicit scope.

Owner eventually configures: Expo/EAS project, permanent app IDs, Apple Developer team/signing and device registration; real HealthKit data/types for testing; privacy/support URLs; WHOOP developer app and consenting test account; exact redirects; server credentials/encryption key entered manually; reviewed migration approval. Never send passwords/tokens/keys to the assistant. Nothing is configured now.

## Verification

Final verification: all 120 existing tests passed; TypeScript passed; lint passed; Expo Doctor 21/21 passed. Credential-pattern scan: 124 tracked/unignored files, zero findings. .env is ignored/untracked. Git review confirms only this new architecture document and the prior uncommitted Nearby research document (now marked deferred) are present. No production code, dependencies, backend/schema/RLS, permission requests, secrets, build, deployment or commit changes.

## Implementation order update

Owner decision after M6C.1 preparation: WHOOP backend/OAuth foundation is next (M6D.1). Apple Health and its native build are deferred; the development-build preparation remains available. Nearby is deferred. Distribution and a possible free web deployment follow core feature completion. The earlier ordering and audit above describe the architecture checkpoint, not the current installed dependency state.
