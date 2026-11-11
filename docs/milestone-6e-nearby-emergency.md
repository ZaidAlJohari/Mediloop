# M6E - Nearby care, emergency discovery, design consistency

Scope note: this guide records the original Nearby slice. The expanded uncommitted M6E scope, pending Vault/appointment migration and combined acceptance are documented in milestone-6e-community-vault-appointments.md.

Status: locally implemented; physical iPhone acceptance required. No application commit, deployment, database change, WHOOP secret, Apple Health implementation or paid Places integration.

## WHOOP preservation and branch boundary

Started from `eb93a0f6435fca61b65d4a99f60ae8f62b649ba8` (Prepare development build foundation). All eleven uncommitted WHOOP files were copied byte-for-byte into ignored `.expo/preserved-whoop-m6d1`, with SHA-256 manifest. A named include-untracked Git stash was created and anchored with local branch `preserve/m6d1-whoop-wip` pointing at `79ff813a687097d3832c5502253f180768b539a0`. Every Git snapshot file was compared with the original (allowing Git's CRLF normalization); backup bytes were hash-verified. The branch protects the stash object from expiry even if the stash list changes.

This preservation branch points to a stash snapshot, not a normal implementation commit. Its third parent holds the untracked files. Do not simply check it out and expect those files in the worktree. Current Nearby work is isolated on `work/m6e-nearby-emergency`, which was verified clean at eb93a0f before implementation. WHOOP files, functions, tests and proposed migration are absent from this branch's application tree. Existing committed architecture documentation remains available unchanged.

Future safe restore, without touching Nearby: first verify the sibling path and branch below do not exist, then use:

```powershell
git worktree add -b work/m6d1-resume ..\MediLoop-whoop eb93a0f6435fca61b65d4a99f60ae8f62b649ba8
git -C ..\MediLoop-whoop stash apply preserve/m6d1-whoop-wip
```

Do not drop the snapshot or delete the byte backup until restored work is reviewed. The original .env remains ignored and untouched; it was not stashed or copied.

## Dependencies and platforms

Installed with `expo install`: expo-location ~57.0.20, react-native-maps 1.27.2; @types/geojson 7946.0.16 is a transitive dependency. Expo SDK57 documentation lists both runtime modules as included in Expo Go. No expo-maps, HealthKit, new backend or Google Places dependency.

Native maps use the platform default: Apple Maps on iPhone, Google basemap on Android through react-native-maps. This is not Google Places healthcare data. No Google key or billing setup was added. Expo Go supplies native support; an eventual standalone Android build needs separately reviewed map-provider configuration. iOS defaults to Apple Maps. Web resolves to the list plus an explicit external OpenStreetMap map action, without importing native map code or auto-loading a third-party map iframe.

References: [SDK57 Location](https://docs.expo.dev/versions/v57.0.0/sdk/location/), [SDK57 react-native-maps](https://docs.expo.dev/versions/v57.0.0/sdk/map-view/), [MapView API](https://github.com/react-native-maps/react-native-maps/blob/master/docs/mapview.md).

## OSM/Overpass architecture

Direct public HTTPS POST to overpass-api.de. A user can explicitly choose overpass.kumi.systems after a failure; there is no automatic retry/failover loop. No Supabase proxy or storage. Query fragments are internal allowlists, not user text. Coordinates must be finite and within geographic bounds; radius must be 5, 10 or 20 km. Search defaults to 5 km.

Queried node/way/relation tags:

- amenity=hospital, clinic, doctors, pharmacy
- healthcare=hospital, clinic, doctor, pharmacy

Broad healthcare=yes is excluded. Conflicting recognized classifications, invalid coordinates, explicit private/no access and disused/abandoned records are excluded. Ways/relations use Overpass centers, which may not represent an entrance. Query output includes body/center data with an object limit; irrelevant payload fields are discarded.

A successful area search covers all four categories. Category changes and name/type filtering run locally with no network request. A radius change, explicit refresh or explicit new location action can query again. Map panning does not query or change the search origin. No remote autocomplete/geocoding.

Bounds: Overpass server timeout 15 seconds, query memory budget 8 MiB, client abort deadline 20 seconds, response bound 2 MB when streaming is available, 600 parsed objects plus one limit sentinel, 200 displayed places, 80 native markers (including a selected place). Native fetch implementations may buffer the body before exposing text; a text-length cap and server/output limits remain in force. A limit warning prevents results being presented as a complete directory.

Identical in-flight searches share a promise. Cache: at most three results, two-minute TTL, in memory only. No persistence. A five-second minimum interval applies to distinct network requests; overloaded endpoints receive at least 60 seconds of backoff, honoring numeric Retry-After up to five minutes. Leaving Nearby, signing out/unmounting, app backgrounding or hiding the web tab clears results/origin/cache and aborts requests. Late location/network completions are fenced out. Returning after external navigation requires an explicit new search.

Public Overpass is suitable for current development/small testing, not an unlimited production SLA. Scaling needs a reviewed quota/cache/proxy or self-hosted/provider arrangement with explicit location-retention controls, not aggressive public-instance retries. [Overpass shared-resource guidance](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html), [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API).

## Normalization and emergency integrity

The internal place model retains OSM type/ID aliases, optional actual name/address/contact/hours, validated coordinates, category, locally calculated Haversine distance, emergency evidence and relevant source tags. Missing fields stay null. Unnamed facilities use an explicitly unnamed category label. No ratings, reviews, wait times, availability, schedules or fabricated readings exist.

Deduplication first uses exact type/ID. Conservative cross-type duplicate merging requires equal name/category, centers under 30 m apart, identical contact/address/hours and identical emergency classification. Different evidence is never transferred or merged into an emergency badge. Possible ambiguous duplicates remain separate instead of silently merging distinct facilities.

Emergency evidence is tri-state. Only emergency=yes on a recognized hospital, clinic or doctors object yields the badge/filter. emergency=no remains explicit no; absent/unrecognized values remain unknown. A pharmacy emergency-hours tag does not establish emergency medical care and is excluded from that filter. Hospital category, size, name or proximity never imply emergency capability. UI wording is **Emergency tagged in OSM**, not certified/currently available. Community tags can be stale or wrong. Unknown is not treated as no, and an empty emergency search does not prove there is no care. [OSM emergency=yes](https://wiki.openstreetmap.org/wiki/Tag:emergency%3Dyes), [Healthcare tags](https://wiki.openstreetmap.org/wiki/Key:healthcare).

Distances are approximate straight-line distances from the one-time search origin, not driving distance or travel time. Results are distance-sorted within the returned subset; bounded results are not a guarantee of finding every nearest facility. Opening hours are displayed as untrusted plain source text with a check-with-facility note. No opening-hours parser or open-now claim.

## Permission and privacy

Only the explicit Use my location button requests foreground permission, then one Balanced-accuracy fix. No initial request, watch, background task, location history, profile write, database write, analytics, logs or AI transfer. Category/Emergency navigation before consent does not trigger location. Handle denied, services disabled, unavailable, timeout, approximate accuracy and missing web geolocation with safe states/recovery. Device settings are offered where applicable; web explains browser settings and requires HTTPS/localhost.

Config introspection confirmed only NSLocationWhenInUseUsageDescription on iOS and no UIBackgroundModes. Always/motion usage strings are disabled. Android requests coarse/fine location, with explicit manifest removal directives for background location, location foreground service and activity-recognition permissions. No native directories generated. Expo Go's host permission wording may differ; the configured MediLoop copy takes effect in a future native build.

A privacy explanation appears before the location button: the search area is transmitted to the selected public Overpass operator and the native basemap provider. It is not stored by MediLoop or sent to Gemini. Public services/providers may retain network requests according to their own policies; in-memory-only applies to MediLoop, not a promise about third parties. Requests omit app credentials. Query coordinates are rounded to five decimal places but are still sensitive location data, not anonymized data.

OSM strings render as Text, never markup. Control/bidi characters are removed. External websites require HTTP(S), no credentials, control/space/backslash injection, localhost/private/IP host targets. Phone values must normalize to an optional plus and 7-15 digits; ambiguous multi-number/extension strings are omitted. Calls require an explicit tap. Directions include only destination coordinates and open Apple Maps on iOS or a browser mapping URL elsewhere; MediLoop does not provide navigation or dispatch.

Visible linked credit: OpenStreetMap contributors / ODbL. Native map attribution remains intact. Source links open the actual OSM object. [OSM license/attribution](https://www.openstreetmap.org/copyright).

## UI and consistency audit

Nearby: shared header, calm Emergency Hub, explicit location action/status, radius controls, category chips, local text filter, 280-point native map, recenter/hide controls, selected-facility card and virtualized distance-sorted list. Marker and list selection synchronize; selecting a list item focuses the map. Selected details move into the header; the remaining list retains distance order. Native module loading/render failure or map-readiness timeout falls back to the usable list and external map. A native crash or basemap tile outage cannot be fully proven by JS tests; physical acceptance is required.

Emergency guidance is location-neutral. No country number is hardcoded, and no call is made automatically. Home Quick Actions gains a restrained shield-icon Emergency shortcut after the existing actions; Home section order/data is unchanged. EmergencyHub is a separate component suitable for a future explicit private Emergency Card action; no personal medical information, invented contacts or new medical database feature is exposed now.

Audited Welcome/auth, Home, Health, Medi AI, Nearby and Profile. Limited corrections: shared auth/form tokens and input radius, consistent Health/Profile horizontal spacing, shared loading/error/accent colors, and the common Medi AI PageHeader. Existing keyboard/form validation, sex handling, manual Health CRUD, chat behavior, five tab icons, motion and reduced-motion controls remain. No wholesale screen redesign.

Touch targets are 44-48 points minimum; chips have radio selection semantics, emergency state has text/icon evidence, and all map facilities have accessible list alternatives. Long facility text wraps; action rows wrap on narrow screens. No marker animation loop or automatic map-movement fetch. Reduced motion suppresses animated recenter/list scrolling.

## Verification and acceptance

Regression suite adds permission/state, allowlisted queries, invalid coordinates/radius, real-tag normalization, missing fields, distance ordering, conservative dedup, explicit emergency evidence, safe URLs/tel, local filtering, request dedup/cache expiry, clearing/late results, timeout/backoff, web/native fallback boundaries and AI/source isolation. Fixtures exist only in tests; there is no production fallback facility array.

Real public-data smoke tests used a public London city-center point, not the user's location. The first returned the safe unavailable state; the single alternate attempt returned HTTP 429. These tests did NOT establish a successful live facility search. No further public-instance retry loop was run. Actual network availability and coverage must be verified on the iPhone. Do not interpret fixture tests or successful bundle exports as proof of live Overpass/map behavior.

Dependency audit reported 31 advisories (11 moderate, 20 high). react-native-maps is flagged through the existing React Native/Metro dependency chain, including the braces nested-pattern issue. npm's suggested fixes downgrade Expo/React Native outside SDK57 compatibility, so they were not applied. Review compatible upstream fixes before broader distribution; a clean credential scan is not a dependency-security clearance.

### Physical iPhone checklist

1. Run `npm start` and open MediLoop in Expo Go. Confirm all five tabs, sign-in/session behavior, Home, manual Health CRUD, Profile save, and Medi AI still work.
2. Open Nearby before touching Use my location. Confirm there is no permission prompt, map/location estimate, automatic search or invented facility list. Tap Home > Emergency and confirm Nearby selects Emergency care without requesting location.
3. Tap Use my location. Verify the foreground-only OS prompt, locating state, then loading state. Test denial and Open settings recovery. With Location Services off, verify the disabled-services message. Expo Go's host permission copy may differ from the future standalone app's copy.
4. Grant approximate location where supported. Confirm the accuracy message is honest. On a successful real search, compare several returned names/positions with their View OSM source links. Missing names/address/contact details must remain missing/explicitly unnamed.
5. Check that the real native map appears, pans/zooms, and stays within its 280-point frame. Map panning must not fetch again. Tap a marker: the selected card/pin should match. Tap a list card: map selection/focus should match. Recenter should return to the one-time search origin without requesting location again.
6. Switch All/Hospitals/Clinics/Doctors/Pharmacies and type a name. These filter fetched results locally. Choose 10 km then 20 km explicitly; respect cooldowns. Verify approximate straight-line units and increasing distance order within the returned subset.
7. Tap Find emergency-tagged care. Confirm every badge's OSM source explicitly has emergency=yes on the supported medical category. Ordinary hospitals must not receive inferred badges. If none are returned, verify the honest empty message and neutral emergency guidance. Do not make test calls to emergency services.
8. Test Directions to a real facility. Verify the external map destination. Test Website and, only if appropriate, opening a facility's phone dialer without completing an unnecessary call. No Call/Website button should appear for missing/invalid data. Return to MediLoop: results/location clear after backgrounding as designed; explicitly search again.
9. Enable airplane mode or interrupt connectivity. Verify safe failure, no fabricated results, Retry, and manual alternate-service action when applicable. On overload, honor backoff. Hide the native map and confirm the list remains usable; native map failure must not erase results.
10. Test long facility names, large accessibility text, VoiceOver chip selections/actions, narrow-screen action wrapping, keyboard dismissal, scrolling to the final card/footer and bottom-tab clearance. Enable Reduce Motion and check selection/recenter remains calm.
11. Switch tabs or background/foreground the app. Confirm Nearby does not retain location/history or silently re-query. Logout/login must not expose another session's Nearby results.
12. On web (`npm run web`, localhost or HTTPS), test explicit browser location, denial/unavailability, local filters, external OpenStreetMap fallback, links and usable list. There must be no missing-native-map crash. Actual user authentication is required; no test account bypass was added.

No commit until physical acceptance. No WHOOP deployment/secrets, Apple Health, Nearby backend deployment, or web hosting in this phase.

### Final local verification (2026-10-03)

- TypeScript: passed (`tsc --noEmit`).
- ESLint: passed, no warnings.
- Complete tests: 158 passed, zero failed/skipped; 38 Nearby tests.
- Deno: actual `supabase/functions/medi-ai/index.js` check passed; backend unchanged.
- Expo Doctor: 21/21 passed after one retry for a transient TLS transport failure.
- Final web export: passed, 16 static routes, `.expo/m6e-web-check`.
- Final iOS JS/Hermes export: passed, 1303 modules, `.expo/m6e-ios-check`. This is not a signed native build or proof of native map rendering.
- Credential pattern scan: 140 tracked/unignored files, zero matches. `.env` remains ignored and untracked; no values read or printed.
- Preservation recheck: all 11 WHOOP backup SHA-256 hashes and Git snapshot contents verified.
- Git diff whitespace check passed. Backend/Supabase and core Health/chat data services unchanged. HEAD remains eb93a0f on work/m6e-nearby-emergency; no commit created.
- Build output contained expected empty-cache notices from `--clear` and terminal color-environment warnings; no route or compilation errors.

Changed files: app.json, package.json/package-lock.json, Nearby route, twelve isolated src/features/nearby files, shared auth/form styling, Health/Profile styling, Home Quick Actions, Medi AI conversation header, tests/nearby.test.mjs, tests/ux-polish.test.mjs and this guide. No WHOOP implementation is included in the active diff.

Remaining acceptance: successful live Overpass results and native map interaction on physical iPhone, plus authenticated web runtime. Public endpoint failures and dependency advisories described above remain material limitations; local checks do not establish those runtime results.
