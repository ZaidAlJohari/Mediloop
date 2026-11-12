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

## Colour (from the logo)

All colours were sampled from `assets/brand/mediloop-logo-on-white.png`, not invented.

| Role | Token | Hex | Source |
|---|---|---|---|
| Ink, primary buttons, text | `color.text`, `color.ink` | `#13294B` | "Medi" wordmark |
| Paper background | `color.background` | `#F6F4EF` | warm off-white, so screens feel like paper, not glass |
| Links, selection | `color.accent` | `#1F5F99` | ribbon blue, darkened to pass WCAG AA |
| Decorative sky | `brand.sky` | `#4C97CF` | ribbon highlight (loops, dots, progress) |
| Decorative mint | `brand.mint` | `#6CCBBA` | ribbon tip (the "you are here" dot, the Your day rule) |
| Mint text | `color.mintInk` | `#1C6B5E` | mint, darkened for text |
| "Loop" teal | `brand.loopInk` | `#3F8395` | wordmark |

Rules:
- Text colours meet WCAG AA (4.5:1) on every surface they're used on. `tests/design-system.test.mjs` checks this
  automatically, and also fails if a purple or violet hue gets into the tokens.
- Sky and mint are **decorative only** (loops, dots, rules). Never use them for text.
- Metric colours (weight, heart rate…) are muted inks on pale tints, so a reading never looks like an alarm.
- The UI is light-only for now (`userInterfaceStyle: "light"`). A dark theme needs tokens resolved at render
  time, which is a separate piece of work.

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
- **`LoopLoader`** (`src/design/loop.tsx`): small dots travel the figure-eight. Used for session start,
  measures, Medi AI conversations, Nearby search, Health and Profile loading, and the in-content refresh on
  Home. It uses the core Animated API with the native driver (no SVG dependency). It stops on unmount and
  shows a still dot when Reduce Motion is on or the app is in the background.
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

## Writing voice

Warm, plain and honest. "Start your timeline" rather than "Build your health picture". We say what the app
does not do: "MediLoop does not interpret them.", "It does not see your appointment.", "General
information, not a diagnosis."

## Not done yet / next

- Check on iPhone (the native tab bar uses iOS 26 glass, and its tint and contrast need checking on a device).
- Arabic and right-to-left layout: the tokens and type are ready, but the copy isn't translated.
- Dark theme.
- Deeper per-screen layout work on Health, Vault, Appointments and Medi AI. They currently pick up the new
  look through the shared tokens and components only.
- A vector (SVG) master of the logo, for sharper icons.

Screenshots (web build, 500 px wide, labelled SAMPLE data): `docs/screenshots/`.
