# M8 report: branch `work/m8`

Date: 14 Nov 2026. Branched from `main` at `c901c13` (the build live on mediloop.expo.app).
Autonomous run. **Nothing was applied to the hosted database, no function was deployed, no web or EAS deploy or
build was run, and `main` was not touched.** `work/m8` was pushed to `origin` after each commit as a backup.
Status per CLAUDE.md: everything here is **implemented and tested locally**. None of it is iPhone-accepted,
deployed, or production-ready.

> **Update, 12 Nov 2026 (supervised hosted session):** both migrations are applied, both functions are deployed,
> and web build `d39ff11` is live on https://mediloop.expo.app. Zaid accepted it on the web preview.
> Native features are still **not iPhone-accepted**. See
> [Hosted session log](#hosted-session-log-12-nov-2026) at the end of this report.

## Commits

| Commit | Feature |
|---|---|
| `c37a89f` | **1. Arabic + English with full RTL** |
| `1b897f7` | **2. Health trend charts** |
| `ab3514b` | **3. Local appointment reminders** |
| `ebda1cc` | **4. Medi AI voice input** |
| `e3620cf` | **5. Health Passport share links with QR** (migration and function *not* deployed) |
| `fc75886` | **6. Care Circle v1** (migration *not* applied) |
| `628716e` | Chart label fix found during the screenshot review, screenshots, and this report |
| `4a9227c` | Review fix 1: Care Circle owner sees the member's name and masked email, and must confirm before sharing |
| `7c06bb1` | Review fix 2: share token moved to the URL fragment (`/p#<token>`) |
| `f577ac5` | Review fix 3: `passport-view` trusts only the platform IP header (`cf-connecting-ip`) |
| `b611048` | Review fix 4: chart axis text in the system font; chart screenshots re-taken |
| `6a98ae9` | Review fix 5: Arabic "الجواز الصحي" everywhere; Home and Share screenshots re-taken |
| `a335984` | Review fix 6 (npm audit listing) and report update |
| `794d383` | Lockfile only: `shell-quote` 1.10.0 → 1.12.0 (critical advisory GHSA-pqg4-j6r4-53mv) |
| `d5a7535` | Bug found in hosted testing: share links use the current MediLoop origin on web (preview or production) |
| `d39ff11` | Bug found in hosted testing: `/` redirected to `/p`; the share screen is now declared last |

## Check results (final)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors, 0 warnings |
| `node --test tests/*.test.mjs` | ✅ **292/292** (256 before M8) |
| `node --test tests/*-database-check.mjs` (PGlite) | ✅ **68/68** (53 before M8: +8 share links, +7 Care Circle) |
| `npx expo export --platform web` / `--platform ios` | ✅ / ✅ Hermes bytecode |
| `npx expo-doctor` | ✅ 21/21 (after `expo install --fix` patch updates in step 4) |

New dependencies, all installed with `npx expo install`:
- `expo-localization ~57.0.2`
- `expo-notifications ~57.0.25`
- `expo-speech-recognition ~57.1.1` (the library's SDK 57 release line, Oct 2026)
- `react-native-qrcode-svg ^6.3.54` (pure JavaScript on top of `react-native-svg`)

### npm audit: production dependencies (review fix 6)
`npm audit --omit=dev` reports 7 advisories (1 critical, 3 high, 3 moderate). `npm audit fix` was **not** run.

| Package (path) | Severity | Affects the running app? | Patch within SDK 57? |
|---|---|---|---|
| `decode-uri-component@0.2.2` ← `query-string@7.1.3` ← `expo-router@57.0.31` (GHSA-qr28-fpjm-wq7f, GHSA-vcc3-ghjq-m6fr) | **High** (+ moderate) | **Yes.** Expo Router parses URLs and deep links on the client. A crafted, very long percent-encoded URL can freeze the page or app that opens it. Impact: a denial of service for whoever opens the link; no data exposure. | **No.** `expo-router@57.0.31` is the newest SDK 57 release and still uses `query-string ^7.1.3`. The fix is `expo-router@58.0.31` (SDK 58). Forcing `decode-uri-component@0.5.1` isn't safe: it's ESM-only and `query-string@7` uses `require`. |
| `query-string`, `expo-router` | High | Same chain as above (listed separately by npm) | Same: SDK 58 |
| `shell-quote@1.10.0` ← `react-devtools-core@6.1.5` ← `react-native` (GHSA-pqg4-j6r4-53mv) | Critical | **No.** React DevTools and the editor launcher run only in development, and are not in production bundles. | **Fixed:** lockfile-only update to `1.12.0`, with no Expo package changed. The critical advisory is gone; 6 remain (3 high, 3 moderate). |
| `minimatch@10/11` ← `@expo/fingerprint`, `@expo/config-plugins` (GHSA-g3hv-75wg-m249) | Moderate | **No.** Build-time tooling (prebuild and fingerprinting), not in the app. | npm only suggests a *downgrade* to `expo@52` (ignore). It goes away with Expo's own updates. |
| `expo`, `@expo/fingerprint` | Moderate | No (same `minimatch` chain) | As above |

**Recommendation:**
- Treat the `decode-uri-component` DoS as a known issue until the SDK 58 upgrade.
- Optionally refresh the lockfile for `shell-quote` (a development-only package) in a separate, reviewed
  change.

## 1. Arabic + English (`c37a89f`)

**How it works**
- A typed dictionary, `src/i18n/ar.ts`, has about 910 entries. The keys are the English source text and the
  values are Modern Standard Arabic.
- `tr('…', params)` is type-checked, so **`tsc` fails if any key lacks Arabic**.
- An AST test fails on any hard-coded UI text: JSX text, user-facing props, or rendered literals and templates.
  It caught three real leftovers during the run, all fixed.
- A second test checks that every value shown from a constant table (tabs, categories, Nearby errors,
  symptoms…) has an Arabic entry.

**Stored values stay English.** Vault categories, appointment statuses, symptom names and quick-add items are
stored in English and translated only when shown, so existing data and SQL checks are unchanged.

**Language setting:** Profile → Language: System / English / العربية.
- Stored with AsyncStorage, wrapped in try/catch, defaulting to System.
- System follows the phone's first preferred language.

**RTL**
- A root `direction` style flips the app's own layout immediately.
- On web, `<html dir lang>` is set too.
- On iPhone and Android, `I18nManager.forceRTL` handles the native chrome (tab bar, back gesture). That only
  takes effect after the app restarts, and Profile says so.
- All left/right styles are now start/end (tested).
- Direction-implying icons (arrows, chevrons, log-out) mirror.
- The chart time axis runs right to left in Arabic.

**Numbers and dates**
- Inserted values (phone numbers, measurements, names) are wrapped in Unicode isolates, so `+971 50 …` and
  `120 / 80 mmHg` never reverse inside Arabic sentences.
- Arabic dates use Gregorian month names, ص/م for AM/PM, and Western digits. **Decision:** Western digits
  (0–9) rather than Arabic-Indic, because they're common in UAE apps and unambiguous for phone numbers and
  readings.
- Plural-sensitive counts use neutral "label: N" phrasing in Arabic (e.g. "الأسئلة: 3"), which is correct for
  any number.

**Medi AI language**
- The app sends the UI language as `?lang=ar|en` on the function URL. **Decision:** not in the request body,
  because the deployed function rejects unknown body keys and would break every message before the
  redeploy. A custom header would also fail its CORS preflight.
- The function adds an Arabic reply instruction that keeps every safety rule and the
  "معلومات عامة وليست تشخيصاً" note. **Prepared, not deployed.**

> **Naming (review fix 5):** the Health Passport is called **«الجواز الصحي»** everywhere in Arabic, including inflected forms (جوازك الصحي، جواز صحي مُشارَك). A test keeps «جواز السفر» out.

> **⚠ The whole Arabic file needs native-speaker review** before public release, ideally by someone with medical
> vocabulary. The disclaimers were written to match the English caution exactly.

## 2. Health charts (`1b897f7`)

- **Charts:** a react-native-svg chart per measurement on the Health tab, under "Trends". Blood pressure is
  two lines (systolic and diastolic).
- **Ranges and reading values:** 7d / 30d / 90d / All. Tap or drag (hover on web) to see a value and time.
  There's a spoken summary for screen readers. The fade-in is off with Reduce Motion.
- **Real values only**
  - The curve is a monotone cubic that passes **exactly through every reading and never overshoots**. A test
    samples every segment to check this.
  - No normal ranges, targets or interpretation are drawn.
  - With fewer than 2 readings, a friendly empty state is shown instead.
- **Bounded queries:**
  - per metric and range: the 500 most recent readings, with a note if truncated;
  - Home: 30 days, up to 300 readings, feeding small **sparklines** on the Latest measures cards.
- **Sleep and Activity:** disabled cards reading "Connect Apple Health to see this", labelled Coming soon.
  No data is shown.

## 3. Appointment reminders (`ab3514b`)

- **Where:** on each appointment's **Prepare** screen.
- **Options:** Off (the default), 1 day before, 2 hours before, or custom (5 minutes to 14 days). There's
  also an optional "prepare for your visit" reminder that opens Appointment Prep.
- **Permission:** requested only after the user turns a reminder on and reads why ("created on this phone only;
  nothing is sent to a server").
- **Lock-screen text:** generic, "MediLoop: appointment reminder". The provider name appears only if the user
  turns that on. Notifications **never** include symptoms, notes or documents (tested).
- **Keeping reminders correct**
  - Reconciled every time Appointments loads: edits reschedule; deleted, cancelled, completed or past
    appointments cancel.
  - **Both** sign-out paths cancel all reminders and clear their settings. The adversarial review found the
    second path missing, and it's fixed.
- **Tapping a notification** opens only allowlisted in-app routes.
- **Web:** the feature is hidden with an explanation.
- **Local only:** no push token, no server, no config plugin. **Needs a development build (or SDK 58) to test
  on iPhone.**

## 4. Voice input (`ebda1cc`)

- **Library:** `expo-speech-recognition` 57.1.x, maintained, with an SDK 57 release line.
- **On-device first:** on-device recognition is preferred. If the phone can't do it for the language (e.g.
  Arabic not installed), it falls back to the platform service.
- **Draft only:** the mic sits in the Medi AI composer, and the transcript goes **into the draft only**. The
  user edits it and taps Send.
- **No audio kept or sent:** no `recordingOptions`, so audio is never written to a file, and **no audio goes
  to Medi AI or Gemini**.
- **Consent before first use (EN/AR)** says where speech is processed: on the phone; Apple's or Google's
  speech service; or, on web, the browser's own service, "some browsers send the audio".
- **Language:** recognition follows the UI language (ar-AE or en-US).
- **Web:** uses the browser Speech API through the same library, with the same consent, and is hidden where
  unavailable.
- **Not tested on a device:** it needs a development build.

## 5. Health Passport QR sharing (`e3620cf`), security-critical

**Migration `20261114000100_passport_shares.sql`**
- `passport_shares`: owner-only, FORCE RLS.
  - `token_hash` isn't readable through the API.
  - Owners can only *revoke*; a revoked link can't be revived (trigger).
  - At most 10 active links per owner.
- `create_passport_share()` returns a **128-bit token once** and stores only its SHA-256.
- `passport_view()` is **service_role only**. It returns **only the selected sections** for a valid,
  unexpired, unrevoked token, and counts the view.
- **Rate limits:** 30 requests per 10 minutes per hashed IP (counted before the token is checked), and 20
  views per 10 minutes per token. Limit rows hold only hashes and are deleted within the hour.
- Lookup is an equality match on the token's hash, so timing reveals nothing about the token. Every failure
  gives the same generic answer.

**Edge Function `passport-view`** (`verify_jwt = false`, because viewers are signed out)
- Accepts only `POST {"token"}`. Anything else gets a generic 404, or 429 when rate-limited.
- The raw IP is **never sent or stored**: only a salted, daily-rotating SHA-256.
- Headers: `no-store`, `noindex`, `no-referrer`.
- **Refuses to run without its secrets.**

**Owner screen** (Health Passport → Share)
- Choose sections. Default: blood group, allergies, medications, conditions, emergency contacts.
  **Decision:** "Name and date of birth" and Notes are separate and **off** by default.
- Expiry: 1 hour, 24 hours or 7 days.
- A big on-device QR code, black on white so it scans in dark mode too, plus copy and share.
- The link is shown only once. The active-links list shows expiry, view count and Revoke.

**Public page `/p#<token>`** (token in the URL fragment, review fix 2)
- Works signed out, with no app chrome, and is noindex and no-referrer.
- Says "Shared by the owner · expires …" and gives the self-reported / not-verified notice.
- Shows **only shared sections**, never "None recorded" for something not shared. It's bilingual and works in
  both themes.

**Tests:** 8 SQL, 5 function and 4 client tests.

**Token location (review fix 2):** links are now `https://mediloop.expo.app/p#<token>`.
- Browsers never send a fragment to a server and never put it in Referer, so the token can't reach hosting or
  CDN logs, paths or query strings.
- The static `/p` page reads `location.hash` in the browser and sends the token only in the POST body to
  `passport-view`, which logs nothing. The old `/p/[token]` route was removed.
- **Checked in a real browser:** 0 request URLs or Referers contained the token; it appeared only in the POST
  body.
- Before the function is deployed, the hosted gateway's 404 has no CORS headers, so the browser can't tell it
  from a network error. The page says honestly that sharing "may not be available yet, or the connection
  dropped".

**Client IP (review fix 3):** only the platform-set `cf-connecting-ip` is trusted, and it must look like an IP
address. `x-forwarded-for` and `x-real-ip` are ignored, because a caller could set them to dodge the per-IP
limit. Without the header, the request is limited per token only, and no IP hash is sent.

## 6. Care Circle v1 (`fc75886`), security-critical

**Migration `20261114000200_care_circle.sql`**
- Tables:
  - `care_invites`: 128-bit code, hash only, single use, 24 hours or 7 days, at most 5 open.
  - `care_members`: scopes default none; status active, revoked or left.
- **No policy on any existing table is widened** (tested), so appointments, passports and profiles can't leak
  through joins or the REST API.
- Members read **only** through security-definer functions that check an active membership plus the scope on
  **every call**, so revocation is immediate. They return minimal columns:
  - **appointments:** provider, specialty, facility and time of upcoming appointments only;
  - **passport:** no notes and no documents.
- **Decision:** names are shown only between the two people in an active membership.
- **Identity check (review fix 1):**
  - `care_my_members` also returns the member's **masked email** (e.g. `m***@gmail.com`, via
    `mediloop_private.mask_email`); the full address is never returned, and members never see the owner's
    email.
  - `set_care_scopes` **refuses any scope until the owner has confirmed** the person with
    `confirm_care_member()` ("Yes, I know this person").
  - Re-joining resets the confirmation.
  - The join section tells the invitee in advance that their name and masked email will be shown to the
    owner.

**UI** (Profile → Your tools → Care Circle)
- Invite by code; per-person "Upcoming appointments" and "Health Passport" toggles (read-only); remove.
- "Shared with me", clearly labelled "{name}'s information · read-only"; join with a code; leave.
- It states that it's for adults with their own account, with no managing of other people's or children's
  accounts in v1.

**Tests:** 7 SQL tests covering identity (masking, the confirmation gate, owner-only confirm, reset on re-join), non-members, revoked members, per-view scopes, invite reuse and expiry,
self-invites, impersonation, and leaks through tables.

## Works against the current hosted database
Every new feature checks for missing tables or functions (PostgREST `PGRST205` / `PGRST202` / 404) and shows a
calm "Not available yet":
- Share manager and public share page: the function returns 404 → "Shared Health Passports are not available
  yet".
- Care Circle.
- Prep and Passport, as in M7.

Charts, reminders, voice and i18n need no new backend. Each case is unit-tested with a fake database.

## Adversarial review: findings and fixes

| Feature | Finding | Action |
|---|---|---|
| i18n | 3 strings were missed by the codemod (concatenations) | Fixed; an AST test now prevents regressions |
| i18n | Chart date labels drawn as SVG text broke Arabic shaping at the edges | Moved to normal text under the chart |
| i18n | The deployed Medi AI function rejects unknown body keys | Language goes in `?lang=` instead |
| i18n | On web, the first paint is English before switching to Arabic (static pre-rendering) | **Open**, cosmetic |
| Charts | Web hover position is approximate over a dot | **Open**; tap and drag are exact |
| Charts | Diastolic and systolic lines were too similar in dark mode | Diastolic line is now mint |
| Reminders | The forced sign-out path (invalid session) didn't clear reminders | Fixed and tested |
| Reminders | Notification taps could deep-link anywhere | Allowlist of in-app routes |
| Voice | Audio could be persisted if `recordingOptions` was set | Never set; test forbids it |
| Sharing | The token would be readable through the API | `token_hash` not granted; only a hash stored |
| Sharing | Guessing tokens; repeated scraping | 128-bit tokens; per-IP limit before lookup; per-token limit; generic errors |
| Sharing | Raw IPs in the database | Salted, daily-rotating hash; rows deleted within the hour |
| Sharing | The public page showed unshared sections as "None recorded" | `PassportCard only=` leaves them out |
| Care | Widening existing RLS would leak columns through joins | Not widened; minimal-column functions only |
| Care | Re-joining after removal could restore old access | Rejoining resets scopes to none (tested) |
| Care | A member can see the owner's internal user ID | **Accepted**: it's needed to call the views and reveals nothing by itself |
| Care | The owner couldn't tell who accepted an invite (a forwarded code could let a stranger in) | Fixed (review fix 1): name + masked email, and confirmation before any scope |
| Sharing | Token in the URL path could appear in hosting logs | Fixed (review fix 2): token in the `#fragment`, POST body only |
| Sharing | The per-IP limit trusted spoofable `x-forwarded-for` / `x-real-ip` | Fixed (review fix 3): `cf-connecting-ip` only |
| Charts | Axis numbers were drawn as SVG text in a different font | Fixed (review fix 4): normal Text in the system font |

## Screenshots (`docs/screenshots/m8-*`)
Web build, 390 pt at 2×. Arabic via the browser locale. **SAMPLE-labelled data** came from a temporary
preview screen, deleted before committing.
- `m8-welcome-{en,ar}-{light,dark}.png`: real Welcome screen.
- `m8-home-{en,ar}-{light,dark}.png`: Home with sparklines and Upcoming.
- `m8-charts-{en,ar}-{light,dark}.png`: weight and blood-pressure charts (time axis mirrored in Arabic; axis numbers in the system font, re-taken after review fix 4).
- `m8-share-{en,ar}-{light,dark}.png`: QR code (a SAMPLE link, not a real share) and a shared Passport card.

Not screenshotted: the Care Circle and reminder screens (both need a signed-in session; reminders need a
phone).

## Not tested (be honest about these)
- **Nothing ran on an iPhone or Android.** These need a **new development build**, because there are three new
  native modules:
  - reminders (permission prompt, delivery, lock-screen text, tap routing);
  - voice (on-device or platform recognition, Arabic);
  - the native RTL restart, the native tab bar in Arabic, and the iOS Settings language list.
- **No signed-in session:** charts against real data, share creation, the public page against the deployed
  function, Care Circle between two real accounts.
- **Migrations and the passport-view function** have only run in PGlite and unit tests, never on hosted
  Postgres 17 or the Edge runtime.
- **The `/p#<token>` page on EAS Hosting** hasn't been checked on a real preview URL with the deployed function.
- **The Arabic copy hasn't been reviewed by a native speaker.**

---

## Supervised hosted session: commands in order
Run from `~/Desktop/MediLoop` on the reviewed branch (or on `main` after you merge `work/m8`). Stop if any
result differs.

**1. Merge** (local; push when you're ready):
```
git checkout main && git merge --ff-only work/m8 && git log --oneline -1
```
**2. Check state** (read-only):
```
npx supabase@latest migration list --remote
#   expect 7 applied (…20261113000200) and LOCAL ONLY: 20261114000100, 20261114000200
npx supabase@latest db push --dry-run --remote
#   expect exactly those two files, in that order
npx supabase@latest db query --remote --read-only "select rolbypassrls from pg_roles where rolname = 'postgres';"   # expect true
```
**3. Apply both migrations:**
```
npx supabase@latest db push --remote --yes
```
**4. Verify** (read-only):
```
npx supabase@latest db query --remote --read-only "select relname, relforcerowsecurity from pg_class where relname in ('passport_shares','care_invites','care_members');"   # 3 rows, true
npx supabase@latest db query --remote --read-only "select has_function_privilege('anon','public.passport_view(text,text)','execute') as anon_view, has_function_privilege('authenticated','public.passport_view(text,text)','execute') as user_view, has_function_privilege('service_role','public.passport_view(text,text)','execute') as service_view;"   # false, false, true
npx supabase@latest db query --remote --read-only "select has_column_privilege('authenticated','public.passport_shares','token_hash','select') as token_readable, has_column_privilege('authenticated','public.care_invites','code_hash','select') as code_readable;"   # false, false
npx supabase@latest db query --remote --read-only "select proname from pg_proc where proname in ('create_passport_share','passport_view','create_care_invite','accept_care_invite','care_passport','care_upcoming_appointments') order by 1;"   # 6 rows
```
**5. Set the IP-hash salt.** Run this in **your** terminal so the value is never printed anywhere:
```
npx supabase@latest secrets set PASSPORT_VIEW_SALT=$(openssl rand -hex 32)
```
**6. Deploy the functions:**
```
npx supabase@latest functions deploy passport-view --use-api --yes
npx supabase@latest functions deploy medi-ai --use-api --yes      # adds the Arabic reply instruction (?lang=ar)
npx supabase@latest functions list                                 # both ACTIVE, verify_jwt false
curl -s -X POST https://ollwlrqakgjntutmddcf.supabase.co/functions/v1/passport-view -H 'content-type: application/json' -d '{"token":"AAAAAAAAAAAAAAAAAAAAAA"}'
#   expect {"error":"not_found"}
```
**7. Web preview, then promote the exact preview:**
```
rm -rf dist && npx expo export --platform web
npx eas-cli@latest deploy                      # note the deployment id from the URL (mediloop--<id>.expo.app)
#   on your iPhone: switch Profile > Language to العربية; create a share link and open it signed out (link is /p#…);
#   charts; Care Circle with a second account
npx eas-cli@latest deploy:alias --prod --id <id>
```
**8. iPhone development build** (needed for reminders, voice and native RTL):
```
npx eas-cli@latest build --profile development --platform ios
```

### Rollback notes
- **passport-view function:** `npx supabase@latest functions delete passport-view`. The public page then shows
  "not available yet".
- **medi-ai function:** redeploy from `c901c13` (version 9 behaviour) with a git worktree, as in the M7 report.
  `?lang` is ignored by older versions, so there's no client impact.
- **20261114000200 Care Circle** (ends all sharing immediately): run the commented `drop` block at the end of
  the migration file in the SQL Editor. The app shows "not available yet".
- **20261114000100 share links:** first delete the `passport-view` function. Then run the commented `drop`
  block at the end of the migration file. Every existing link stops working.
- **Migration history:** after a rollback, the history still lists the version. Decide together how to record
  it. No `migration repair` without you.
- **Web:** promote the previous deployment with `deploy:alias --prod --id <previous id>`.

---

## Hosted session log (12 Nov 2026)
This session was supervised step by step. Zaid approved each step that changed the hosted project before it ran.
Times are UTC.

### Git
- `work/m8` was fast-forwarded into `main` three times: at `794d383`, then `d5a7535`, then `d39ff11`.
- `main` and `work/m8` are pushed to `origin`. There was no force-push.

### Database (project `ollwlrqakgjntutmddcf`, Postgres 17)
- **Before:** `migration list --remote` showed 7 applied. `db push --dry-run` listed exactly
  `20261114000100_passport_shares.sql` and `20261114000200_care_circle.sql`. `rolbypassrls` for postgres was true.
- **Applied:** `db push --remote --yes` ran 17:54:56–17:55:03. Both migrations applied, each in a single transaction.
- **Verified** (read-only):

| Check | Result |
|---|---|
| FORCE RLS on `passport_shares`, `care_invites`, `care_members` | true ×3 |
| Who can run `passport_view`: anon / authenticated / service_role | false / false / true |
| `token_hash` / `code_hash` selectable by authenticated | false / false |
| The 6 new functions | all present |
| `migration list --remote` | all 9 match locally and on the hosted project |

### Secrets
- Zaid set `PASSPORT_VIEW_SALT` in his own terminal. Only the secret names were listed to confirm it; the value
  was never printed.

### Edge Functions
- Deployed with `functions deploy --use-api --yes`:

| Function | Version | Deployed | `verify_jwt` | Note |
|---|---|---|---|---|
| `passport-view` | v1 (new) | 17:59:38 | false | Public share page; checks are in the handler and SQL |
| `medi-ai` | v11 | 17:59:41 | false | Arabic replies via `?lang=ar`; sign-in still checked in the handler |

- **Smoke tests:**
  - `passport-view` with an unknown token → `{"error":"not_found"}` (404).
  - `passport-view` with a malformed token → the same answer.
  - `medi-ai` without signing in → 401 `unauthorized`.

### Web (EAS Hosting)

| Preview | Commit | Outcome |
|---|---|---|
| `mediloop--5dnybt38hy` | `794d383` | Bugs 1 and 2 below found here |
| `mediloop--0z80839t9s` | `d5a7535` | Bug 1 fixed; bug 2 still present |
| `mediloop--06jzti71cd` | `d39ff11` | Zaid tested and accepted it; **promoted to production** |

- Zaid's test on `06jzti71cd` covered:
  - QR share and revoke;
  - Care Circle invite, confirm, scope and remove (two accounts);
  - Arabic;
  - charts.
- Promoted with `npx eas-cli@latest deploy:alias --prod --id 06jzti71cd`.
- **Production check** (headless Chrome, real network, signed out, fresh profile):

| Page | Result |
|---|---|
| `/` | lands on `/welcome` |
| `/p` | loads the share page ("This link is not valid" with no token, as designed) |
| `/welcome` | loads |
| All three | 0 console errors or exceptions, 0 failed requests; bundle `entry-5157b318…`, the same as the preview |

- `/care-circle` returns HTTP 200.

### Bugs found in hosted testing, and fixes
1. **Share links created on a preview pointed at production** (`SHARE_ORIGIN` was hard-coded). Production had
   no `/p` route yet, so those links showed "Unmatched Route".
   - **Fix (`d5a7535`):** on web the link uses `window.location.origin`, but only when it is exactly
     `https://mediloop.expo.app` or `https://mediloop--<id>.expo.app`.
   - The iPhone app, localhost and any other host keep the production address.
   - Tested with 3 accepted and 12 rejected addresses.
2. **Opening `/` sent every visitor to `/p` ("This link is not valid") instead of `/welcome` or Home.**
   - `<Stack.Screen name="p" />` was declared before the `Stack.Protected` groups, so it was the first available
     screen.
   - This also explains the earlier "not valid" reports. The logs showed no sign-in and no share creation, because
     visitors never got past `/p`.
   - **Fix (`d39ff11`):** the `p` screen is now declared after both protected groups.
   - **Test:** the test reads the root Stack in order and checks where `/` lands: `welcome` signed out,
     `(tabs)` signed in, never `p`. It fails on the old layout.
   - **Real-browser check on the preview:** Chrome with all Supabase requests answered locally (a fake user stands
     in for signed-in). The four cases were `/` and `/p#<token>`, each signed out and signed in.

### Status now (per CLAUDE.md)
- **Deployed:** both migrations, `passport-view` v1, `medi-ai` v11, and web `d39ff11` on mediloop.expo.app.
- **Accepted on the web preview by Zaid:** sharing (QR, revoke), Care Circle, Arabic, charts.
- **Not yet:**
  - iPhone acceptance. It needs a new development build for reminders, voice and native RTL (step 8 above).
  - Native-speaker review of the Arabic copy.
  - The open items listed in the review table.
  - Privacy policy and terms, which must come before sharing publicly.
- **Web rollback:** promote the previous production deployment with
  `npx eas-cli@latest deploy:alias --prod --id <id>`. Find the id on the Expo dashboard under Hosting →
  Deployments. It wasn't recorded during this session.
