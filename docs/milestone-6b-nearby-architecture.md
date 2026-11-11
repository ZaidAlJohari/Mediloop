# Deferred: real Nearby healthcare architecture

Roadmap update: Nearby is deferred. M6B now covers Connected Health; see milestone-6b-connected-health-architecture.md. This is historical research, not authorization to implement Nearby.

Original audit: Phase 1 research/audit only, 2026-10-03. Baseline: 3f892988a945166b77e1329af62caeab2ac12864. No application changes, location requests, provider calls, secrets, schema changes, deployment, or commit.

## Decision

Recommend Google Places API (New), accessed only through an authenticated Supabase Edge Function named nearby-healthcare. Use a list first. Google supplies a documented healthcare taxonomy and bounded nearby search; regional completeness and data correctness still need real-device/provider acceptance. Listings are discovery information, not verified clinical capability.

Two explicit constraints require resolution before production:
- Emergency is excluded: the reviewed taxonomy does not establish emergency-department capability.
- The requested Apple Maps handoff conflicts with a conservative reading of Google's non-Google-map restriction. Do not assume external handoff is exempt. Use Google Maps directions for Google-derived destinations unless Google confirms permission under the applicable agreement. If Apple Maps is mandatory, revisit provider selection first.

This is an architecture recommendation, not authorization to enable paid services or deploy.

## Project audit and reuse

- Expo ~57.0.26, React Native 0.86.3, React 19.2.3, Expo Router ~57.0.24; npm/package-lock, no bun.lock.
- NativeTabs on native and Expo Router custom tabs on web already provide Home, Health, Medi AI, Nearby, Profile. Protected routes are controlled by the existing AuthProvider.
- Nearby currently renders an honest informational card only; no locations, calls, distances, permissions, or discovery service.
- No expo-location, embedded maps package, location configuration, or native ios/android directories. CNG configuration lives in app.json. iOS has icon configuration; Android has adaptive icons and predictive-back setting; web uses static export.
- Existing expo-linking ~57.0.11 can open validated external links. Reuse M6A PageHeader, Card, Button, Icon, Chip, MotionPressable, safe-area patterns, loading/error presentations, and reduced-motion handling. Keep real data operations outside src/app.
- Client Supabase initialization uses only EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, with native AsyncStorage session persistence and lazy initialization for web SSR.
- medi-ai uses an injectable server handler and a small Deno entrypoint. It verifies the bearer user with Supabase Auth using the modern publishable key map; elevated keys are specific to its assistant writes. Reuse its testable design and safe-error conventions, not its elevated authority or 90-second AI timeout.
- No health/profile/AI queries are needed for Nearby. Connected Sources, Apple Health, WHOOP, and Gemini remain separate and unchanged.
- .env and supabase/.temp are ignored. No secret values were read for this audit.

## Provider taxonomy

Exact initial allowlist from Google's current Table A:

| App category | includedTypes |
| --- | --- |
| Hospitals | hospital, general_hospital |
| Clinics & doctors | medical_clinic, medical_center, doctor |
| Pharmacies | pharmacy |
| All | Union of the six types above |

Use includedTypes rather than only primary types to retain establishments with multiple classifications. A doctor listing is not necessarily a clinic; label each card using returned types without inventing credentials. medical_lab, dentist, dental_clinic, physiotherapist, and drugstore are supported but outside the initial scope. Do not equate drugstore with pharmacy. Generic health/establishment response types are not an unrestricted search filter.

Do not add emergency_room, emergency_department, or urgent_care as guessed Google filters. No Emergency chip, badges inferred from names, or claims that every hospital has an emergency department. Generic guidance: contact your local emergency services.

Source: [official place types](https://developers.google.com/maps/documentation/places/web-service/place-types).

## Location and permission flow

Proposed implementation uses SDK-compatible expo-location, installed later with npx expo install expo-location. Foreground, one-shot acquisition only; no watchPositionAsync, background task, location history, or permission request on mount/tab entry.

1. Nearby initially explains: your current area is sent through MediLoop to Google to find healthcare; MediLoop does not save a location history. An explicit Find nearby healthcare action begins the flow.
2. Read foreground permission; request it only after that action if permitted to ask. Test actual granted/status, never infer permission from a completed promise.
3. Denied with canAskAgain: explain and offer explicit retry. Blocked: offer system Settings on native; browser site-permission instructions on web. Returning from settings requires a fresh permission check.
4. Check native location services; disabled services show a distinct instruction rather than an endless spinner.
5. Acquire one position with Balanced accuracy. Keep reported accuracy and timestamp locally. Approximate permission is accepted with approximate-area/distance wording, not forced precision.
6. Proposed 15-second acquisition deadline. A wrapper timeout does not cancel the underlying native promise: invalidate its generation and ignore late results, blur/logout/unmount completions. Do not start another native acquisition while one remains outstanding. Never use stale completion to trigger a provider call.
7. Validate finite latitude/longitude before invoking the backend. Unknown accuracy stays unknown; do not promise a 100-meter fix just because Balanced was requested. If uncertainty exceeds the search radius, explain the limitation and offer explicit retry or wider search, without automatic extra requests.
8. On native configure only foreground usage wording and verify generated permissions in a development build. No background location modes, always permission, or foreground tracking service. Expo Go can exercise supported foreground APIs but cannot validate standalone permission text.
9. Web runs only in a secure context (HTTPS or trusted localhost), after a user gesture; no geolocation access during static rendering. Browser permission denial, position unavailable, and timeout are separate states. Do not assume native Settings or service-status APIs translate to browsers.

References: [Expo Location SDK 57](https://docs.expo.dev/versions/v57.0.0/sdk/location/), [browser geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition).

## Privacy boundary

Device -> HTTPS authenticated nearby-healthcare -> HTTPS Google Places -> normalized response -> current Nearby view.

Coordinates pass through the function because the provider key must remain server-side. Google receives the search center, radius, category and server network metadata, not the user's Supabase JWT, identity, profile, measurements, or chat. Supabase necessarily processes authentication and transient request coordinates; do not claim that infrastructure providers never process location.

No coordinates in URLs, logs, analytics, crash breadcrumbs, profile fields, tables, local storage, AsyncStorage, or Gemini prompts. POST body only. Return Cache-Control: no-store. Disable request/response-body capture in observability. Keep only short-lived screen state; clear on logout/account change and expire on background. Privacy policy must describe Google processing and applicable retention independently of MediLoop's no-history design.

## Edge authentication and request contract

Proposed POST /functions/v1/nearby-healthcare:

~~~ts
type NearbyRequest = {
  latitude: number;
  longitude: number;
  category: 'all' | 'hospitals' | 'clinics' | 'pharmacies';
  radius_meters?: 1000 | 5000 | 10000 | 25000; // default 5000
};
~~~

No caller user_id, provider types, field mask, API URL, origin URL, arbitrary result limit, or secret accepted. Reject unknown keys and wrong primitive types. Latitude [-90,90], longitude [-180,180], both finite; do not reject valid zero coordinates.

Keep current project's explicit user-verification pattern: validate bearer credentials with /auth/v1/user using SUPABASE_URL and a deliberately selected key from SUPABASE_PUBLISHABLE_KEYS. Reject missing/invalid user before provider access. A publishable API key alone is not user authentication. No admin client or SUPABASE_SECRET_KEYS is required by Nearby. Configure gateway auth deliberately and retain handler user verification even if verify_jwt is enabled. Do not change medi-ai.

The current recommended @supabase/server auth:'user' wrapper is also supported; adopting it later should be isolated to this function with tests, not a forced refactor of the accepted AI backend. See [Supabase auth](https://supabase.com/docs/guides/functions/auth), [header semantics](https://supabase.com/docs/guides/functions/auth-headers), [runtime variables](https://supabase.com/docs/guides/functions/secrets).

Implementation limits proposed: JSON request <=2 KiB, Google response <=256 KiB, one Google call per accepted search, 8-second provider timeout, 15-second total server deadline including authentication. Cancel fetch on deadline/disconnect; no automatic upstream retry. CORS allowlists known web origins, with explicit development origins and OPTIONS support; native requests need no Origin. CORS is not authentication.

## Search and response model

Initial radius 5 km, choices 1/5/10/25 km, hard maximum 25 km. Fixed maximum 20 results; no pagination or claim of exhaustive coverage. One selected-category query, not parallel queries per category. Use DISTANCE ranking, deduplicate by place ID. Never silently expand radius or convert an empty result into an error.

[Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search) supports POST searchNearby, a required field mask, a circle up to 50 km and 1-20 results. Our limits are intentionally narrower.

Pro field mask:
places.id,places.displayName,places.types,places.primaryType,places.location,places.formattedAddress,places.businessStatus,places.googleMapsUri,places.attributions

Proposed normalized contract (types only, not sample listings):

~~~ts
type NearbyPlace = {
  id: string;
  name: string;
  types: string[];
  primary_type: string | null;
  latitude: number;
  longitude: number;
  address: string | null;
  business_status: string | null;
  maps_uri: string | null;
  attributions: { provider: string; provider_uri: string | null }[];
};
type NearbyResponse = {
  provider: 'google_places';
  fetched_at: string; // server response timestamp
  radius_meters: number;
  limit: 20;
  places: NearbyPlace[];
};
~~~

Drop records missing valid identity/name/coordinates; no placeholder identities or invented values. Missing optional properties become null/empty arrays. If all supplied records are malformed, return provider_invalid_response rather than a misleading no-results state. Preserve required attribution; do not silently drop legally required metadata to fit a bound.

Client computes distance_meters using Haversine from the real search center and returned coordinates; sort ascending with stable ID tie-break. Display rounded approximate straight-line distance, never travel distance/time. Do not send the center back in the response. Label the area Near your current location or Approximate area; do not invent a city or add reverse-geocoding cost. Known closed businesses get truthful closed status, not open_now=false inferred from a missing field.

Optional richer fields: rating, userRatingCount, currentOpeningHours.openNow, internationalPhoneNumber, websiteUri are all available from Nearby Search at Enterprise pricing, not inherently Details-only. Pro v1 omits them. If approved later, either use one Enterprise search mask for all cards or an explicit on-demand selected-place Details request; never N+1 background enrichment. Null hours/rating/phone stay unknown. No reviews, photos, AI summaries or emergency capabilities requested. [Field availability/SKUs](https://developers.google.com/maps/documentation/places/web-service/data-fields).

## List, maps, and external actions

Reuse compact M6A controls: category chips, area/accuracy indicator, radius choice, manual refresh, loading/empty/error states and real result cards. Show provider attribution clearly. No embedded map dependency initially. Search this area only becomes relevant if a separately approved map experience exists.

Directions for Google-derived records: encoded Google Maps HTTPS URL with api=1, destination and destination_place_id, no origin coordinates. Open externally through expo-linking; browser fallback, safe failure feedback. No API key required for Maps URLs and no in-app navigation claim. See [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) and [Expo Linking](https://docs.expo.dev/versions/v57.0.0/sdk/linking/).

Apple Maps supports destination links via daddr with optional dirflg, but technical support does not resolve provider licensing. Google's service terms section 14.2 prohibits using Places content with a non-Google map. Our conservative design defers Apple Maps handoff pending written clarification/applicable terms review. Do not silently substitute Apple Maps beneath Google results. If Apple Maps is non-negotiable, evaluate an independently licensed POI provider before implementation. [Apple map links](https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html), [service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms).

Call/Website appear only if their richer fields are later enabled and present. Phone: validate international number, strip harmless formatting, construct tel: from digits and leading plus only; reject control characters and dial codes. Website: parse http/https, reject credentials/control characters, show destination host; never fetch it server-side. Unsupported dialer/browser produces honest feedback, not a simulated action.

## Terms, caching, and cost

Billing must be enabled even if usage remains under a free cap. Current global list (USD per 1,000 requests, first paid tier): Nearby Pro $32 with 5,000 monthly free requests; Nearby Enterprise $35 with 1,000 free; Place Details Enterprise $20 with 1,000 free. Region/account agreements may differ. Requested highest-tier fields determine billing; smaller result count does not make a request free. Check actual console prices before enabling billing. [Pricing](https://developers.google.com/maps/billing-and-pricing/pricing), [billing rules](https://developers.google.com/maps/documentation/places/web-service/usage-and-billing).

Google prohibits general Places caching outside permitted exceptions. Place IDs are exempt; service terms allow limited coordinate caching, not an unrestricted five-minute cache of whole results. Therefore no server cache, persistent result cache, category cache, or prefetch in v1. Retain only the currently displayed response as transient UI state during active use, not a reusable content cache; expire/clear within five minutes or on background/logout. Returning to a tab does not automatically issue a request: after expiry show Find nearby again. Confirm even this display-state retention against the applicable agreement before launch. No stale opening-hours claim.

Single in-flight search, explicit refresh, client 10-second cooldown, and no tab-focus requests reduce normal costs. No monitoring movement. If a fresh explicit fix differs by >500 m (and beyond accuracy uncertainty), offer Search current area rather than auto-querying. Category changes use the last unexpired fix, request only the selected category, and discard superseded responses.

Use API quotas and budget alerts (alerts are not spending caps). Proposed testing ceiling: 10 provider requests/minute and 100/day if those quota dimensions are available in this project's console; otherwise enforce the daily ceiling through a shared limiter or keep testing tightly controlled. A production shared per-user limiter should target 6/minute and 100/day, counting attempts before fetch. An in-memory Edge isolate map cannot enforce global quotas across instances. Current project has no shared limiter. Before public launch, approve managed Redis/KV or another shared gateway; store only an opaque user key/counters/TTL, never coordinates. No new infrastructure or schema is created in this phase. If no reliable shared limiter is available, do not claim production abuse protection is complete. Supabase's [rate-limit example](https://supabase.com/docs/guides/functions/examples/rate-limiting) illustrates shared Redis.

[Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) also require accessible terms/privacy documents and appropriate Google Maps attribution plus returned third-party attribution. No Google content on an embedded Apple map. EEA billing addresses have separate terms; billing jurisdiction must be confirmed.

## API key handling and manual setup

Required custom server secret: GOOGLE_PLACES_API_KEY. Never EXPO_PUBLIC, app.json, repository .env, screenshots, prompts, or client headers. Do not reuse GEMINI_API_KEY. Existing Supabase session handles client authentication.

Before implementation/live testing, the owner should:
1. Confirm Google Places billing jurisdiction, accept the applicable terms, and resolve whether Google Maps directions are acceptable instead of Apple Maps. If not, pause provider adoption.
2. Select/create a dedicated Google Cloud project, link billing, enable Places API (New) only for this integration. No Maps SDK, Routes, Geocoding or other API is required for list v1.
3. Create a dedicated server credential restricted to Places API (New). Server REST calls need server restrictions, not iOS bundle/Android package/referrer restrictions. Apply IP restrictions only if actual stable Edge egress is verified; do not whitelist a guessed Supabase/database IP. Dynamic egress may require a controlled proxy/static-egress design or explicit acceptance of API-only restriction plus server secrecy and quotas.
4. Set conservative quota limits, billing alerts and an operational disable/rotation procedure; approve the Pro-only field budget.
5. When implementation is approved, add the key manually to the existing Supabase project as GOOGLE_PLACES_API_KEY. Do not provide it to Codex or put it locally. No key is required for this architecture checkpoint.
6. Provide public app Terms/Privacy URLs covering location/Google processing and attribution. Confirm production web origins for CORS.
7. Before public rollout, select/approve shared rate limiting. No migration is proposed.
8. Later test foreground permission wording in a development build and secure web deployment. No permission/configuration changes are made now.

References: [Google setup](https://developers.google.com/maps/documentation/places/web-service/get-api-key), [key security guidance](https://developers.google.com/maps/api-security-best-practices). Static egress availability for this Supabase project is not verified.

## Error and empty states

| State | Behavior |
| --- | --- |
| Permission not requested | Explanation + explicit Find action |
| Denied / blocked | Retry only if askable; Settings/site instructions otherwise |
| Services disabled | Enable location instructions, no provider call |
| Obtaining location | Bounded spinner; timeout and retry, ignore late fixes |
| Approximate / unavailable | Accuracy notice / retry; no invented coordinates |
| Searching | One pending request; prevent repeated taps |
| Empty | No matching healthcare found in selected radius; explicit category/radius choice |
| Offline | Connection unavailable; manual retry, no fake success |
| Unauthorized | Sign in again; no provider call |
| Rate limited | Safe retry guidance, bounded Retry-After |
| Configuration missing | Nearby is not configured; contact app owner |
| Provider unavailable / timeout / invalid response | Safe generic error; no raw upstream payload |
| Expired prior display | Clear result and offer refresh; never present stale data as current |

Server errors: { error: { code } }, using unauthorized (401), invalid_request (400), payload_too_large (413), rate_limited (429), configuration_missing (503), provider_unavailable (502), provider_timeout (504), provider_invalid_response (502). Never map an upstream Google credential error to a user's authentication failure. Log only coarse code/status/timing if needed, with no request bodies, URLs containing location, raw error objects, tokens, or provider response bodies.

## Threat review

- Unauthenticated/expired callers: independently verify user JWT before any paid request; reject API-key-only calls.
- Radius/types/limits/mask injection: fixed enum-to-provider mapping, bounded preset radius, fixed count/mask/host; strict numeric types reject NaN, infinity, strings, out-of-range coordinates.
- Flooding/cost: no retries/fan-out, request size limits, deadlines, quota caps, client guard plus shared server limiter required before public release. CORS and client cooldown alone are insufficient.
- Key leakage: header-based provider credential from server secret; no raw error reflection, credential logging, or redirects carrying provider credentials.
- Location leakage: no app persistence or logging; audit infrastructure body capture and retention; user identity never forwarded to Google.
- Malicious strings: length/shape validation, native Text rendering only, no HTML/Markdown execution or remote image loads. Labels do not confer medical endorsement.
- URL injection/SSRF: fixed Google upstream endpoint, no client-controlled fetch URL, redirect rejection; construct maps links from validated values; website/tel scheme validation; never execute arbitrary schemes.
- Account crossover/stale responses: account-scoped transient state, clear on logout, generation tokens and cancellation; no late response applied to a newer search/account.
- Provider accuracy: no completeness, emergency readiness, phone, rating, opening-hours or travel-time fabrication. Data absence stays absence.
- RLS: no table access or new policies. No elevated Supabase authority needed.

## Implementation phases and gates

1. This audit/documentation checkpoint only.
2. Resolve provider/maps terms, field budget, API key restriction and shared limiter decisions. Implement isolated validation/provider adapter/auth handler with synthetic unit fixtures clearly confined to tests; no sample production listings.
3. Implement foreground location adapter and honest permission/error states, then list UI using shared M6A components. No AI or health-source coupling.
4. Run local checks and controlled real-location/provider tests only after explicit permission/deployment authorization. Test denial, blocked/services-off, approximate position, offline, timeout, costs/quotas, malformed requests, cross-platform links, attribution, and account clearing.
5. Physical iPhone/web acceptance; Android where available; commit only when separately authorized. Embedded maps, richer details, and Emergency remain separate decisions.

## Verification

Final local verification: TypeScript passed; lint passed; all 120 existing tests passed; Expo Doctor 21/21 passed. Credential-pattern scan covered 123 tracked/unignored files with zero findings. .env remains ignored and untracked. Git review confirms this architecture document is the only change; application/backend/schema/dependencies are unchanged. No location request, deployment, or commit.