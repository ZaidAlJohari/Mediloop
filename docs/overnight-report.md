# Overnight report: branch `work/overnight-renovation`

Date: 12 Nov 2026 (night). Branched from `main` at `7db54b6`. **Nothing was pushed, deployed, or applied to
the hosted Supabase project.** `main` is untouched.

Status words below follow CLAUDE.md: *implemented* → *tested* (local automated checks) → *physically accepted
(iPhone)* → *deployed* → *production-ready*. Everything here is **implemented and tested locally only**.

## Commits

| Commit | What changed |
|---|---|
| `a45f0bf` | Your logo files in `assets/brand/` (CLAUDE.md was already committed on `main` as `7db54b6`). |
| `5544f31` | **Step 0.** `npx expo install --fix` brought 11 Expo packages up to their SDK 57 patch versions. `@electric-sql/pglite` added as a devDependency, and the SQL/RLS check now imports it directly. |
| `30433f1` | **Nearby, offline UAE snapshot.** See below. |
| `bab4c1f` | **Brand assets.** Icon, Android adaptive icon, splash and favicon generated from your mark. `sharp` added as a devDependency. |
| `8fc2806` | **Redesign**, first pass: tokens, loop motif, welcome/login, Home "your day", tab bar, consistent loaders. Plus `docs/design-direction.md` and screenshots. |
| `cffbecd` | **Medi AI daily caps**: migration, Edge Function, app message and tests. **Not applied or deployed.** |

### 1. Step 0
- `expo-doctor`: went from 20/21 to **21/21**.
- The SQL/RLS check (`tests/community-database-check.mjs`) passes **30/30** on this Mac.

### 2. Nearby: offline UAE snapshot
- **Why:** at 02:00 on 12 Nov, overpass-api.de, overpass.kumi.systems and overpass.private.coffee all timed out
  after 15 s, and maps.mail.ru returned 504. A proxy can't fix that when every mirror is down.
- **How it works now:** Nearby searches a bundled OpenStreetMap snapshot **on the phone**. Your location is no
  longer sent to any search service. The map provider still loads the map tiles.
- **Data:**
  - Source: Geofabrik `gcc-states` extract, OSM data timestamp **2026-11-10 21:21 UTC**. The MD5 checksum was
    verified.
  - Size: **2,195 places**, **337 KB** raw (**71 KB** gzipped).
  - Breakdown: 1,223 pharmacies, 581 clinics, 326 hospitals, 58 doctors, and 7 tagged with `healthcare=*` only.
    40 are tagged `emergency=yes`. 1,967 have a name.
  - Loading: on web it's a separate 354 KB chunk that loads only when Nearby opens. On iOS it's inside the
    bundle (3.6 → 3.8 MB).
- **Same rules as before:** it reuses `normalize()`, so classification, explicit-only emergency evidence,
  dedup, the 600-object budget and the 200-place cap are all unchanged.
- **Search speed:** 0.3–10 ms on this Mac.
- **What the screen says:**
  - "© OpenStreetMap contributors, ODbL", which links to the OSM copyright page.
  - "Directory data as of 10 Nov 2026."
  - The "Try alternate data service" button is gone.
  - The limit message now says what's true: "Showing the 200 closest places…" (central Abu Dhabi hits 200
    even at 5 km).
  - Outside the UAE you get "Nearby covers the UAE for now", not an empty result.
- **Rebuild:** `node scripts/build-nearby-snapshot.mjs <file.osm.pbf>`. It's a dependency-free PBF reader that
  takes about 16 s.
- **Licence:** the snapshot is an ODbL derived database. See `src/features/nearby/data/README.md`.
- **Limits:**
  - The outline is an approximate UAE polygon, so some border towns are included (e.g. Al Buraimi beside Al Ain).
  - OSM coverage is incomplete (no match for "Fujairah Hospital" by that name).
  - The data updates only when we re-run the script and ship.
- The live Overpass client and its tests are still in the code but unused.

### 3. Brand
- **Script:** `scripts/build-brand-assets.mjs` keys the mark out of `mediloop-mark-on-black.png` with a soft
  luminance key. The ribbon is never darker than a max channel of about 80, so it stays fully opaque, and the
  anti-aliased edges are lifted back to ribbon colour. I checked it on paper and on navy, and there's no fringe.
  - The two source PNGs are *not* pixel-aligned, so a two-image matte wasn't possible.
- **iOS icon:** `icon.png`, 1024 px, opaque, mark on a navy radial gradient. `ios.icon` now points to it. The
  old `assets/expo.icon` folder is unused but **not deleted**.
- **Android:** transparent foreground inside the 66 dp safe circle, navy background, white monochrome layer.
- **Splash:** transparent mark, 600 px source shown at width 200, on `#13294B`.
- **Favicon:** 48 px and 192 px, on a rounded navy tile.
- **`app.json` colours:** `#13294B` everywhere.
- **⚠ Quality limit:** the sources are 1080 px rasters and the ribbon is only about 712 px wide, so the 1024 px
  icon is a slight upscale. It looks clean at phone sizes. For crisp App Store artwork, please get an
  **SVG or PDF** of the mark and re-run the script.

### 4. Redesign (first pass)
Full rationale is in `docs/design-direction.md`. In short:
- **Palette:** light "paper and navy ink", sampled from your logo. No purple, no sparkles. A test fails if a
  purple hue gets into the tokens, and another checks every text colour against WCAG AA.
- **Type:** serif display (Georgia, or serif on Android, so there's no download), system sans for UI.
- **Loop motif** (`src/design/loop.tsx`):
  - `LoopLoader`: dots travel the figure-eight. It replaces the spinners on session start, Home, Health,
    Profile, Medi AI and Nearby, and it respects Reduce Motion.
  - `LoopProgress`: for factual counts only.
  - Loop dots on the week strip and web tabs.
- **Welcome and login:** real logo, serif headline, and only claims the app actually delivers. There's a "not
  medical advice / call 998 for an ambulance" note.
- **Home is "your day":** a serif greeting, then a *Your day* brief. Its sentences are built only from saved
  appointments and readings, and missing data is said plainly. This is unit-tested.
- **Medi AI in context:** before an appointment, Home offers *Draft questions*. That opens a chat with a fixed,
  generic starter in the draft box. **Appointment details are not sent to Medi AI**, and nothing is sent until
  you tap Send.
- **Other screens** (Health, Vault, Appointments, Medi AI, Profile, Nearby) change through the shared tokens and
  components only. They haven't had their own layout work yet.
- `userInterfaceStyle` is now `light`, because the UI is light-only. Without that, dark mode would put white
  status bar text on paper.
- **Screenshots:** `docs/screenshots/`. They were taken with headless Chrome against a web build at 500 px
  wide (Chrome's minimum headless width). Home was shown through a **temporary preview route with SAMPLE
  data**, which was removed before committing. In that preview "Checking your appointments…" never resolves,
  because no one was signed in.

### 5. Medi AI caps (local only)
- **Migration:** `supabase/migrations/20261112000100_medi_ai_daily_caps.sql`.
  - Counters live in `mediloop_private` (no client access), so deleting chats doesn't reset them.
  - The day is Asia/Dubai, so the reset is at UAE midnight.
  - Limits of 30 per user and 1,000 service-wide are server constants.
  - `consume_ai_request()` is for signed-in, non-anonymous callers only. `release_ai_request(user, day)` is
    service_role only.
- **Edge Function** (`backend.ts`):
  - Reserves one request as the caller, after the ownership check and before any write or Gemini call.
  - Returns 429 `daily_limit_reached` or `service_daily_limit_reached`.
  - **Fails closed** with 503 if the quota RPC breaks.
  - Refunds with the secret key whenever Gemini gave no usable reply: provider error or 429, timeout,
    malformed or oversized output, or a duplicate request.
  - No refund after a usable reply, even if saving it then fails, because the Gemini call was spent.
- **App:**
  - Shows "You have used today's 30 Medi AI messages. They reset at midnight UAE time. Your draft is still here."
  - Shows a separate message when the service-wide limit is reached.
  - No recovery lock, because nothing was saved.
- **Not done:** a "messages left today" indicator. `LoopProgress` is ready for it, but the API doesn't return
  usage yet.

## Round 2 (12 Nov, morning): Zaid's six follow-ups

Same rules: committed on this branch only. Nothing was pushed or deployed, and hosted Supabase was not touched.

| Commit | What changed |
|---|---|
| `8f549a9` | **1. Font.** The Georgia / Noto Serif display font is gone everywhere. It's the system font again, as on `main`. The hierarchy now comes from size and weight (36/800, 30/700, 21/700, 28/700 for readings). |
| `d711c89` | **2. Home.** *Upcoming* (renamed back from "This week") sits directly under the greeting. *Your day* now gives counts and times only, so a reading value appears only in *Latest measures*. *Recent activity* is removed from Home (the history is in Health). The Emergency shortcut is gone, so the UAE Emergency Contacts card is the single Emergency entry, and it now also links to Nearby's emergency-department view so nothing was lost. |
| `18586cb` | **3. Light and Dark themes.** Dark matches `mediloop-mark-on-black.png`: near-black `#05090F`, navy cards, sky/mint accents, white "Medi". There's no violet in either theme. *Profile → Appearance: System / Light / Dark* is stored on the device (AsyncStorage, try/catch, default System). Tokens are resolved at render time through `useTheme()` / `makeStyles()`, and every screen was converted. The status bar, native tab bar, root background and maps follow the theme. `app.json` `userInterfaceStyle` is `automatic`. The WCAG AA test covers both themes. |
| `789d9ee` | **4. Loop loader rebuilt.** A sky→mint gradient comet travels the real figure-eight path. It uses react-native-svg (added with `npx expo install`; needed for the path, the gradient and the dash animation) and Reanimated on the UI thread. One shared value drives five stacked strokes, so there are no dots and no jumps: the dash period equals the path length, and the easing slows through the crossing but never stops or skips. Reduce Motion or a backgrounded app shows the still ribbon, and the animation is cancelled on unmount. |
| `23901c8` | **5. Opening animation.** Its first frame is identical to the native splash. The ribbon then draws itself, resolves into the logo, "MediLoop" fades in, and it fades out. It takes 1.75 s in total. A tap anywhere or **Skip** ends it immediately. It shows once per launch, and sign-in loads underneath the whole time. With Reduce Motion or a screen reader on, it shows the still logo for 300 ms. A 2.5 s safety net always hides the native splash. It's **iOS and Android only**, because the web has no native splash and every reload would replay it. |
| `d1db8d0` | **6. Icons and dates.** Weight uses a bathroom-scale icon instead of the anchor. Internal links ("Refresh") use `arrow-right`, and external links use `external-link`. There's one formatter, `src/lib/format-date.ts`, giving "9 Nov 2026, 7:00 AM" with no seconds, used on every screen. There's one icon per feature (`FEATURE_ICONS`): the Vault, Appointments and Volunteer pages no longer use a generic grid, and privacy notes no longer borrow Emergency's shield. Tests enforce all of this. |
| *(this commit)* | Screenshots and this report. |

**Screenshots** (`docs/screenshots/`). Web build, 390 pt wide at 2×, light and dark chosen through the browser's
colour-scheme setting.
- `welcome.png`, `welcome-dark.png`
- `home.png`, `home-dark.png`, `upcoming.png`, `upcoming-dark.png`: from a temporary preview screen with
  labelled **SAMPLE** data. It was deleted before this commit and never committed.
- `loop-loader-frames.png`: real-time frames about 140 ms apart, light on top, dark below.
- `opening-animation-frames.png`: frames 150 ms apart, rendered on web through the preview, because the intro
  itself is native-only.
- `login.png`, `home-empty.png`, `parts.png` are **stale** from the first pass (serif type). I didn't delete
  them; say if you want them removed.

**Still needs an iPhone check (none of this has run on a device):**
- Dark mode on the native tab bar (iOS 26 glass), the status bar and the keyboard, and switching between
  System, Light and Dark while the app is open.
- The Appearance setting surviving an app restart.
- The opening animation: whether the hand-off from the native splash is truly seamless (the mark's
  position and size must match), how smooth it is on device, Skip and tap-to-skip, and the Reduce Motion
  path. **Android 12+ draws its own splash (icon in a circle)**, so the first frame won't match exactly
  there.
- How smooth the loader is on device (Reanimated/SVG at 60 fps), and that it stops in the background.
- The weight scale icon (MaterialCommunityIcons font) loading in the build.
- Signed-in Home with real data in both themes.
- **react-native-svg is a new native module**, so the dev build must be rebuilt (step 4 below). It's also in
  Expo Go.

## Check results (first pass, at `cffbecd`)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors, 0 warnings |
| `node --test tests/*.test.mjs` | ✅ **224/224** (was 200; 24 new tests) |
| `node --test tests/community-database-check.mjs tests/medi-ai-quota-database-check.mjs` | ✅ **36/36** (30 existing + 6 new; PGlite in memory) |
| `npx expo-doctor` | ✅ 21/21 |
| `npx expo export --platform web` | ✅ |
| `npx expo export --platform ios` | ✅ Hermes bytecode (`.hbc`) |

New dev-only dependencies: `@electric-sql/pglite`, `sharp`. No new runtime dependencies.

## Check results (round 2, final, at the screenshots commit)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors, 0 warnings |
| `node --test tests/*.test.mjs` | ✅ **231/231** |
| SQL checks (PGlite) | ✅ **36/36** |
| `npx expo-doctor` | ✅ 21/21 (after adding react-native-svg) |
| `npx expo export --platform web` / `--platform ios` | ✅ / ✅ Hermes bytecode |

## Not verified (be honest about these in the demo)
- **Nothing was tested on an iPhone.** The new icon and splash need a new native build, because Expo Go always
  shows its own icon. The native tab bar (iOS 26 glass) colours and contrast still need checking on a device.
- No signed-in screens were checked in a real session: Home with real appointments, the "Draft questions"
  flow, and Health, Vault and Medi AI in the new style.
- The caps have never run against hosted Postgres or the deployed Edge Function. One assumption to confirm:
  the private tables use FORCE RLS with no policies, exactly like the existing vault tables. That only works if
  the `postgres` role (owner of the `security definer` functions) has BYPASSRLS on the hosted project. The
  vault depends on the same assumption, and its signed-in acceptance is also still pending. The check is below.
- **Android was not built or viewed.**
- Lint still prints npm's `unrs-resolver` allowScripts warning during installs. Lint itself works.

## Commands for you (in this order)

**0. Look at the branch**
```
cd ~/Desktop/MediLoop
git checkout work/overnight-renovation
git log --oneline main..HEAD
npx expo start --dev-client      # or: npm start (Expo Go; icon/splash won't change there)
```

**1. Supabase: apply the caps migration *before* deploying the function.** If the function goes first, every
Medi AI request will fail with "quota_unavailable".
```
npx supabase@latest login
npx supabase@latest link --project-ref ollwlrqakgjntutmddcf
npx supabase@latest migration list
#   expect: remote has 20261001000100, 20261002000100, 20261002000200, 20261003000200
#           and 20261112000100 is LOCAL ONLY. If anything else differs, stop and tell me.
npx supabase@latest db push --dry-run
#   expect: exactly one file: 20261112000100_medi_ai_daily_caps.sql
npx supabase@latest db push
```
Then run this in the Dashboard → SQL Editor:
```sql
select rolbypassrls from pg_roles where rolname = 'postgres';            -- expect: true
select proname from pg_proc where proname in ('consume_ai_request','release_ai_request');  -- expect 2 rows
```

**2. Deploy the Edge Function** (`verify_jwt = false` comes from `supabase/config.toml`, as before)
```
npx supabase@latest functions deploy medi-ai
```
Smoke test: send one Medi AI message from the app (it should reply). Then in the SQL Editor:
```sql
select * from mediloop_private.ai_usage_daily order by updated_at desc limit 5;
```

**3. Web** (EAS Hosting, mediloop.expo.app). This publishes the redesign and offline Nearby to the public site.
```
npx expo export --platform web
npx eas-cli@latest deploy            # preview URL first; check it on your iPhone
npx eas-cli@latest deploy --prod     # only after you're happy
```

**4. iPhone build** (to see the new icon, splash and opening animation, and to accept the redesign; required
again because react-native-svg was added)
```
npx eas-cli@latest build --profile development --platform ios
```

**5. Merge** when you've accepted it (I didn't push):
```
git checkout main && git merge --ff-only work/overnight-renovation
```

## Suggested next steps
1. iPhone acceptance of the redesign, Nearby and Medi AI caps, then the M6E items still pending (Vault bucket,
   two-account test).
2. Get a vector logo, re-run `node scripts/build-brand-assets.mjs`, and rebuild.
3. Second design pass on Health, Vault, Appointments and Medi AI layouts, plus a "messages left today" indicator.
4. Update the CLAUDE.md "Checks" and "Current state" sections (new test counts, offline Nearby, caps pending
   deploy).
