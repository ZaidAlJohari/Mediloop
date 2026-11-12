# MediLoop design direction

Status: first pass, implemented on branch `work/overnight-renovation` (Nov 2026). Checked in a web build
with headless Chrome only. **Not yet checked on iPhone.**

## The idea in one line

A calm, editorial health notebook, not a glowing AI dashboard. Paper (or night), navy ink and one signature
gesture: the loop from the logo.

## Why this direction

MediLoop asks people to trust it with readings, appointments and documents. The usual "AI app" look
(dark backgrounds, neon gradients, purple, sparkles, a chat box as the home screen) signals novelty,
not care. We want the app to feel like a well-kept personal record that a clinician would take
seriously and a parent would be comfortable using.

## Colour (from the logo), light and dark

All colours were sampled from the brand files in `assets/brand/`, not invented. There are two themes:
**Light** is the logo on white (paper and navy ink), and **Dark** is the logo on black (near-black ground,
navy surfaces, sky-to-mint ribbon accents, white "Medi" and teal "Loop" wordmark).

| Role | Token | Light | Dark |
|---|---|---|---|
| Background | `color.background` | `#F6F4EF` warm paper | `#05090F` near-black |
| Cards | `color.surface` | `#FFFFFF` | `#0E1A2B` navy |
| Secondary fill | `color.elevated` | `#EEF1F4` | `#15253B` |
| Hairline | `color.border` | `#E3E0D8` | `#22364F` |
| Text | `color.text` | `#13294B` navy ink | `#F2F6FA` |
| Secondary text | `color.muted` | `#55657A` | `#A3B4C6` |
| Primary button fill | `color.ink` | `#13294B` (white text) | `#8DC6EF` light sky (navy text) |
| Links, selection | `color.accent` | `#1F5F99` | `#7CC4F0` |
| Mint text | `color.mintInk` | `#1C6B5E` | `#7EE0C9` |
| Wordmark "Medi" / "Loop" | `color.wordmark` / `color.loopInk` | navy / `#3F8395` | white / `#4E95AE` |

Decorative brand colours are the same in both themes: `brand.sky` `#4C97CF`, `brand.mist` `#7ABFCE`,
`brand.mint` `#6CCBBA` (loops, dots, rules; never used for text).

Rules:
- **No violet or purple anywhere.** The old `main` tokens had violet for Medi AI; it is gone in both themes,
  and a test fails if a purple hue appears in any token.
- Text colours meet WCAG AA (4.5:1) on every surface they're used on, **in both themes**.
  `tests/design-system.test.mjs` checks this automatically, plus the metric colours and text on primary fills.
- Metric colours (weight, heart rate…) are muted inks on pale tints in light, and soft tints on deep tints in
  dark, so a reading never looks like an alarm.

### How theming works
- `src/design/tokens.ts` holds both palettes (`themes.light`, `themes.dark`) with identical keys (tested).
- `src/design/theme.tsx`: `ThemeProvider` at the root, `useTheme()` for inline colours, and
  `makeStyles(t => ({...}))`, which creates each screen's styles once per theme and caches them. **Tokens are
  resolved at render time**: no component imports a static palette (tested).
- Setting: **Profile → Appearance → System / Light / Dark**. Default is System. It's stored on the device with
  AsyncStorage (read and write wrapped in try/catch; a failure just leaves System), never synced to the server.
- `app.json` `userInterfaceStyle` is `"automatic"`. An explicit Light or Dark choice is also applied natively
  with `Appearance.setColorScheme`, so the iOS tab bar, keyboard and alerts follow it. The status bar
  (`expo-status-bar`), the native tab bar colours, the root background (`expo-system-ui`) and the maps'
  `userInterfaceStyle` all follow the active theme.
- The splash stays navy in both themes; it works on either.

## Typography

- **System font only** (San Francisco on iOS, Roboto on Android, the system UI font on web), as on `main`.
  The Georgia/Noto Serif display face from the first pass was removed on Zaid's call (Nov 2026).
- Hierarchy comes from size and weight, not a second family: display 36/800 (greeting, welcome headline),
  title 30/700 (page titles), heading 19–21/700, reading values 28/700, body 15/400, caption 12.
- Tight negative letter-spacing on large sizes (−0.9 at 36, −0.7 at 30) keeps headings compact.
- Eyebrows: 11 pt, bold, letter-spaced, in uppercase accent blue (e.g. the date above the greeting).
- The system font gives the best legibility at small sizes and the best Arabic fallback later.

## The loop: our signature

The infinity ribbon is the one recurring gesture:
- **`LoopLoader`** (`src/design/loop.tsx`): a sky→mint gradient "comet" travels the real figure-eight path
  over a faint track. It's drawn with `react-native-svg` and animated by Reanimated on the UI thread: one
  shared value drives the dash offset of five stacked strokes (a bright round head and progressively
  thinner, fainter tails), so the trail is one continuous tapered ribbon of light with no dots to jump
  between. The dash period equals the path length and the easing (`loopEase`) matches position and speed
  at the wrap, so the loop never jumps; speed eases gently (slower through the crossing) but never stops.
  Geometry is in `src/design/loop-path.ts` (unit-tested). With Reduce Motion on, or with the app in the
  background, it shows the still gradient ribbon; the animation is cancelled on unmount.
- **Opening animation** (`src/design/intro.tsx`), on iPhone and Android only: its first frame is identical to
  the native splash (navy `#13294B`, the mark centred at 200 px), so the splash hides underneath it with no
  flash. The real logo dims to a ghost while a sky→mint ribbon draws itself along the figure-eight, then the
  logo resolves, "MediLoop" fades in, and the overlay fades away: **1.75 s** in total. A tap anywhere or the
  **Skip** button ends it at once. It shows once per app launch, and the app (including sign-in) loads
  underneath the whole time. With Reduce Motion or a screen reader on, it shows the still logo for 300 ms
  instead. If anything fails, the native splash is hidden after 2.5 s regardless. It's off on web, where
  there's no native splash and each page reload would replay it.
- **`LoopProgress`**: a slim sky track with a mint end-cap. Only for factual counts (it's planned for the
  Medi AI daily allowance), **never for health "goals"** we haven't agreed with a clinician.
- **Small details**: mint loop dots mark appointment days in the week strip and the active web tab, and the
  "Your day" brief has a mint rule down its edge.
- **Pull-to-refresh** uses the native control tinted sky and mint, plus the loop loader in the content while
  refreshing. iOS doesn't allow a custom native refresh spinner without a third-party library.

## Home: "your day", not a dashboard

Home reads top to bottom like a morning note, and **each thing appears once**:
1. Date eyebrow and bold greeting ("Good morning, Zaid.").
2. **Upcoming**: the week strip and your next saved appointments, directly under the greeting (as on `main`).
3. **Your day**: one or two sentences from `daySummary()` (`src/features/home/dashboard-model.ts`) with
   counts and times only, e.g. "One appointment today, at 10:30 AM." and "No readings today. Your last one was
   yesterday." It never repeats a provider name or a reading value, because those are listed in Upcoming and
   Latest measures. Missing data is said plainly. This is unit-tested.
4. **Medi AI in context**: if an appointment is coming up, the card asks "Questions for your next visit?" and
   offers *Draft questions*. That opens a new chat with a fixed, generic starter in the draft box. The
   appointment details are **not** sent to Medi AI, and nothing is sent until the user taps Send. With no
   appointment, the card offers help with "a term on a report you don't recognise".
5. Shortcuts (Add reading, Nearby care, Medical Vault, Appointments).
6. **Latest measures**: the only place on Home where reading values appear.
7. **UAE emergency contacts**: the single Emergency entry on Home (the duplicate shortcut was removed).
8. Data sources. "Recent activity" was removed from Home; the full history lives in Health.

## Components

- Buttons are pill-shaped. Primary is navy ink with white text, secondary is white with a hairline border,
  and destructive is a pale red tint with red text.
- Cards are white on paper with a warm 1 px hairline and no shadows.
- `PageHeader` is an editorial masthead: a small icon followed by a hairline rule, then a bold title and a
  plain-language subtitle. Every screen that uses it picked up the new style automatically.
- The brand mark in the app is the real logo image (`assets/images/mediloop-mark.png`, generated from the
  brand files), with a two-tone "MediLoop" wordmark set in text.

## Icons and dates

- **One icon per feature, everywhere** (`FEATURE_ICONS` in `src/design/ux-model.ts`): Home `home`, Health
  `heart`, Medi AI `message-circle`, Nearby `map-pin`, Profile `user`, Medical Vault `lock`, Appointments
  `calendar`, Emergency `shield`, Volunteer `users`, Privacy `eye-off`. Tabs, shortcuts, page headers and
  buttons all read from that map; a test fails if a screen types one of these icons as a literal, or if two
  features share one. (Privacy notes used to use the shield, which now means Emergency only; the medical
  disclaimer in a chat uses `info`.)
- Weight uses a bathroom-scale icon (MaterialCommunityIcons `scale-bathroom`, exposed as `scale`), not
  Feather's anchor.
- Links that stay in the app ("Refresh", "View history") use `arrow-right`. Links that leave the app use
  `external-link`.
- **One date/time formatter** (`src/lib/format-date.ts`): "9 Nov 2026, 7:00 AM", "9 Nov 2026", "7:00 AM",
  "Thursday, 12 Nov". There are no seconds, and fixed English names so every device shows the same thing.
  Date-only values such as a document date are treated as calendar dates, so the time zone doesn't shift
  them. A test fails if any screen calls `toLocale…String` for a date.

## Writing voice

Warm, plain and honest. "Start your timeline" rather than "Build your health picture". We say what the app
does not do: "MediLoop does not interpret them.", "It does not see your appointment.", "General
information, not a diagnosis."

## Not done yet / next

- Check on iPhone (the native tab bar uses iOS 26 glass, and its tint and contrast need checking on a device).
- Arabic and right-to-left layout: the tokens and type are ready, but the copy isn't translated.
- Deeper per-screen layout work on Health, Vault, Appointments and Medi AI. They currently pick up the new
  look through the shared tokens and components only.
- A vector (SVG) master of the logo, for sharper icons.

Screenshots (web build, 500 px wide, labelled SAMPLE data): `docs/screenshots/`.
