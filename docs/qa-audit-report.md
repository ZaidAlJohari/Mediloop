# QA audit report (branch `work/qa-audit`)

Date: 13 Nov 2026 (overnight, autonomous). Branched from `work/medi-ai-v2` at `946ff9b` (Medi AI v2 with
its polish). **Nothing was deployed or merged, no hosted Supabase change was made, and `.env` was not
read.** Both branches are pushed to `origin` as a backup.

Status per CLAUDE.md: the fixes below are **implemented and tested** (unit tests and a real browser on
the web build). None of them is iPhone-accepted or deployed.

## Summary
- **4 real bugs found and fixed**, each with a regression test. 3 of them were also re-checked in a
  real browser; the date fix depends on the time of day and is covered by a test pinned to UAE time.
- **All 12 lint warnings cleaned.** One of them was a small real cost: a chart recalculated its points on
  every render.
- **Browser sweep:** every screen in EN/AR × light/dark × 375 px / 1280 px (144 page loads), plus every
  screen at 320 px (EN/AR), plus the main forms and dialogs opened. Result: **0 console errors, 0
  horizontal overflow, 0 clipped text, 0 WCAG contrast failures.**
- **Code review:** no crashes, unhandled promise rejections or security problems found. All external
  links are validated, and there are no secrets in the client.

## Bugs fixed

| # | Where | Impact | Fix | Test |
|---|---|---|---|---|
| 1 | Profile and profile setup: date-of-birth check (`profile-validation.ts`) | "Today" was the **UTC** date (`toISOString().slice(0, 10)`). In the UAE (UTC+4), between 00:00 and 04:00 that is still yesterday, so a date of birth equal to today's local date was rejected as "in the future" | `localToday()` builds the device-local calendar date | `profile-validation.test.mjs`: Node pinned to `Asia/Dubai` at 01:30 local; also shows the old rule gave the previous day |
| 2 | Appointment prep → "Documents to bring" and the follow-up form (`prep-screen.tsx`) | `run()` caught errors and always resolved, so after a **failed** save the typed item was cleared (lost) and the follow-up form closed | `run()` resolves `true` only on success; both callers check it | `m7-prep.test.mjs`. Browser: with the save failing, "SAMPLE insurance card" stays in the field |
| 3 | Appointment prep "Saved." notice | Passed through a default parameter without `tr()`, so it showed **in English for Arabic users** | `tr('Saved.')` and an Arabic entry (تم الحفظ.) | `m8-i18n.test.mjs`. Browser (AR): shows "تم الحفظ.", no English |
| 4 | Register → "Check your inbox…" confirmation (`auth-form.tsx`) | Set into state as a raw string, so it showed **in English for Arabic users** | `tr()` and an Arabic translation | `m8-i18n.test.mjs` also checks the whole app for English sentences set straight into state. Browser (AR): Arabic notice, no English |

**Lint (12 → 0):**
- `trend-chart`: the sample data is memoised, because it was rebuilt every render.
- `appointments-screen`: `load()` now lists `userId` in its dependencies.
- Removed unused imports: `View` (welcome), and `Icon` and `EmirateId` (volunteer).
- Merged duplicate imports: profile-editor, passport-screen, public-passport.
- Removed an unused `eslint-disable` (volunteer-map).

## Checked and found correct (no change)
- **Unhandled promises:** every `.then` chain either has a `.catch` or calls a function that cannot
  reject (reminders, profile, Leaflet loading, campaigns, the setup flag).
- **Double submits:**
  - Sign-in and register use a ref guard; appointments use a guard ref; Medi AI has its own
    duplicate-send protection.
  - Account deletion: pressing Enter while the request runs does **not** send a second request
    (checked in the browser: 1 request, and the success screen stays).
- **Dates:**
  - Measurements compare exact instants.
  - Volunteer "today" already uses UAE time.
  - Date-only strings display as calendar dates.
- **Stale data:** Home and Health reload whenever their screen gains focus, and saves and deletes clear
  the short-lived health cache.
- **Links and security:**
  - Websites are opened only over `https:` (no credentials, no control characters).
  - `tel:` links keep only digits and `+`.
  - Notification links are limited to app routes.
  - Legal-page links all resolve.
  - The client holds only the publishable key and logs nothing in production.
- **Copy:** the "verified" and "secure" wording found is honest ("not verified by MediLoop or a
  clinician", "encrypted in transit (HTTPS)", "No system is perfectly secure").
- **Keyboard:** every screen with a text field is either inside a `KeyboardAvoidingView` / scroll view
  (FeaturePage, Health, Profile, auth pages, Medi AI) or uses a dialog that avoids the keyboard.

## Found but not fixed, and why
1. **Unused Expo template files** are imported nowhere:
   - components: `themed-text`, `themed-view`, `ui/collapsible`, `animated-icon*`, `external-link`,
     `hint-row`, `web-badge`;
   - `src/hooks/*` and `src/constants/theme.ts`.

   CLAUDE.md requires asking before deleting files, so I left them. Safe to delete together with the
   test allow-lists that mention them.
2. **`src/features/community/data/uae-volunteer-places.json` changed on disk during the night (06:04),
   and not by this session.** It was regenerated with a real OpenStreetMap snapshot dated 11 Nov
   (`scripts/build-volunteer-places.mjs`).
   - I left it **uncommitted** so you can decide.
   - One entry looks like vandalised OSM data: *"Royal Spa near blood bank monkey cookies"*, tagged as
     a pharmacy. Filter or review it before committing.
3. **Reminder text keeps the language it was scheduled in.** If you switch EN↔AR, existing reminders
   stay in the old language until they are rescheduled. Low impact; fixing it would mean rescheduling on
   every language change.
4. **The Passport, sharing and Care Circle `run()` helpers have no re-entry guard.** They rely on the
   button being disabled. On web the button is disabled before a second click can land, because React
   re-renders immediately after a click. Not reproducible, so left as is (low risk).
5. **Legal pages are bilingual static pages.** They don't follow the in-app language or theme. This is by
   design and not a bug.
6. **Production website is still the old build.** In-app account deletion, Medi AI v2 and these fixes are
   not on mediloop.expo.app until you approve a web deploy.

## Method (so it can be repeated)
- **Code review** of every feature folder for crashes, missing `.catch`, races, double submits, dates and
  timezones, untranslated strings, unsafe URLs, secrets, logging and overclaiming copy.
- **Browser:** the exported web build in headless Chrome. Every `*.supabase.co` request was answered by
  an in-memory fake with SAMPLE data, so nothing reached the hosted project.
  - Automated per page: console errors and exceptions, horizontal overflow, clipped text, WCAG contrast
    (4.5:1, or 3:1 for large text) against the actual background, and English left in Arabic.
  - The detectors were themselves tested with planted faults.
  - Also opened: Add Reading, Add Appointment, Create share link → Create link, Care invite, Delete
    account steps 1–2, Medi AI History, and Prep. Arabic dark screenshots were reviewed by eye.
- **Final checks, all passing:**

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors, **0 warnings** |
| `node --test tests/*.test.mjs` | ✅ 344/344 |
| SQL tests (`tests/*-database-check.mjs`) | ✅ 75/75 |
| `npx expo-doctor` | ✅ 20/20 |
| `npx expo export --platform web` / `ios` | ✅ |

## Still needs an iPhone test
- **Medi AI v2:**
  - the keyboard on iOS: the composer above both the tab bar and the keyboard, and the list never hidden;
  - the return key sends;
  - long-press shows Copy;
  - the History sheet with the keyboard open;
  - VoiceOver hears "Medi AI is replying" once;
  - pull-to-refresh.
- **Keyboard over inputs** in Appointments, Prep, Passport, Care code entry and the Vault PIN. These were
  checked in code only, since a browser has no on-screen keyboard.
- **Date pickers** (wheels) after fix 1, around midnight UAE time.
- **Reminders and voice input:** these need the native build (and voice needs a development build).
- **Arabic copy review** by a native speaker, including the new strings: Medi AI statuses, account
  deletion, and these fixes.
