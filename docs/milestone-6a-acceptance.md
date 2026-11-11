# M6A — UX polish and Medi AI chat

Status: M6A and final Profile refinement physical-iPhone acceptance passed and approved by the owner. Closed with the Complete app-wide UX polish checkpoint. No deployment. Starting checkpoint: 134f347476df13421d408642cfc82b3de048cb17.

## Audit before changes

- Home: real snapshot/activity/navigation already worked. Its Medi AI card still said “COMING LATER” / “AI assistance is not available yet.” Calendar was explicitly future functionality.
- Health: real six-metric CRUD/history with manual source labels; plain cards, inconsistent action styling and few icons.
- Medi AI: real persisted conversations and failure recovery; no copy action, starter prompts, response formatting or dedicated processing animation.
- Nearby: a bare location-not-connected sentence; no actual discovery or permission request.
- Profile: real editing/logout, but one continuous form without source/privacy/account organization.
- Welcome/auth: working protected routes and forms; duplicated button colors/styles and little input focus feedback.
- Native/web tabs: five correct routes but labels only.
- Design: M4 navy/mint tokens, Feather icons and intrinsic-height cards already available. Reanimated was installed, but current production flows did not use the legacy unused Expo icon animation components. Clipboard and haptics packages were absent.
- Intentional unavailable states remain: Nearby discovery, calendar events, Apple Health, WHOOP and Health Connect. Medi AI database health context remains disabled. None is simulated.

## Implementation

- One shared five-tab metadata definition. SF Symbols with outlined/filled variants on iOS, Material symbols on Android, Feather icons on web; muted inactive/mint active colors. Native tab navigation is retained without custom tab animations.
- Shared native Animated press response (90ms, scale 0.985), short 180ms message fade/6px entrance and native stack fade. Layout does not animate height. No new animation dependency.
- MotionProvider observes OS reduced-motion changes and foreground/background state. Quiet initial fallback, no scaling/translation or looping dots under reduced motion. Processing loops stop on screen blur, background, unmount, success or failure.
- Expo Clipboard 57.0.2 copies the original assistant message only after an explicit press, with honest success/failure feedback. Copy never writes to the database.
- Expo Haptics 57.0.3 provides best-effort feedback only after confirmed chat send/deletion, health save/deletion, and profile save; no per-tab or per-keystroke vibration. It is skipped on web, in background, or under reduced motion.
- Medi AI uses server-request state for the three-dot processing indicator. No fabricated words or responses. Only the newly sent turn receives entrance metadata; persisted/older history does not replay.
- Sending and keyboard layout changes follow the latest content only when the reader remains near the bottom; scrolling upward preserves their intent. The existing latest-message shortcut remains.
- Starter chips only populate the composer. They never automatically send or create a conversation.
- Bounded plain-Text formatting handles paragraphs, headings, lists, bold, inline code and code blocks. HTML is never interpreted, links/media are not loaded, and very line-heavy replies fall back to one Text block.
- History cards inherit subtle shared press feedback while preserving real titles, dates, pagination and confirmed deletion.
- Home keeps section order, snapshot/history data and manual sources; updates the functioning Medi AI entry, adds section icons and explicitly labels calendar as disconnected.
- Health adds shared metric icons/accents, MANUAL source badges, clear empty cards and consistent add/edit/delete controls. Validation, units, history and persistence logic are unchanged.
- Profile gains personal information, health sources, privacy and account sections. Future integrations are fixed “Not connected” informational rows without connect actions.
- Nearby now has a consistent map-pin header and honest unavailable-state card. No entities, distances, location requests or discovery calls.
- Auth/welcome reuse the MediLoop mark and shared buttons. Inputs have visible focus borders; loading buttons retain readable labels.

## Accessibility and performance

- 48px primary actions, labeled icon buttons, radio-group semantics, selected/disabled/busy states, readable text and restrained contrast.
- Reduced motion is observed live; state is understandable without animation.
- Message bubbles are memoized. Animated values are stable and use the native driver for opacity/transform on native platforms.
- Loops, subscriptions and entrance timers have cleanup; loops also stop when unfocused/backgrounded. Animation tasks do not block list virtualization.
- No percentage-height cards inside vertical scrolling content. Existing bounded conversation/message queries remain unchanged.
- Owner confirmed physical acceptance of M6A and approved the final Profile refinements.

## Files

Added:
- src/design/ux-model.ts
- src/design/motion.tsx
- src/design/health-sources.tsx
- src/features/medi-ai/chat-presentation.ts
- src/features/medi-ai/message-bubble.tsx
- tests/ux-polish.test.mjs
- docs/milestone-6a-acceptance.md

Changed:
- package.json / package-lock.json (only Clipboard and Haptics added)
- src/app/_layout.tsx
- src/app/welcome.tsx
- src/app/(tabs)/nearby.tsx
- src/components/app-tabs.tsx / app-tabs.web.tsx
- src/components/auth/auth-form.tsx / auth-ui.tsx
- src/components/health/health-screen.tsx / measurement-form.tsx
- src/components/home/home-dashboard.tsx
- src/components/profile/profile-editor.tsx
- src/design/primitives.tsx
- src/features/medi-ai/chat-model.ts (presentation state only)
- src/features/medi-ai/chat-screen.tsx

Removed: none. All M1–M5 tests retained.

## Verification

- TypeScript and lint: passed.
- Complete suite: 120 passed (98 retained + 16 UX tests + 6 Profile refinement tests).
- Deno check of actual Edge entrypoint: passed.
- Expo Doctor: 21/21 passed.
- Web export and iOS Hermes bundle compilation: passed.
- Isolated browser layout previews: Home, Health, Profile, Nearby, welcome and chat at 390px, formatted long reply at 320px; no horizontal overflow. These use empty, isolated test states with no account/backend access, not live acceptance.
- Backend, migrations, RLS, service/auth/health/profile data modules and AI invocation contract unchanged. No health context is fetched/enabled.
- Credential-pattern scan: 122 tracked/unignored files, zero findings. .env remains ignored and untracked; .env.example remains placeholder-only. No credentials or real user data loaded into previews. Generated output stays in ignored .expo/.
- The initial web export recovered from a Metro cache deserialize warning. A sequential clean-cache export passed without that error; only terminal color-environment warnings remained.
- npm audit reports 16 advisories (12 moderate, 4 high) in unchanged dependencies; none reported for Clipboard or Haptics. Existing dependency versions were not changed or force-upgraded as part of UX polish.
- Git diff review: only intended UX/presentation, two Expo dependencies, tests and this document. Verified M6A changes included in the closing checkpoint; no deployment.

## Exact physical-iPhone acceptance checklist

1. Restart Expo and reload the app in Expo Go so both installed Expo modules are included in the JS bundle. Confirm no red screen or Metro route warnings.
2. Verify all five tabs show the correct icons/labels, muted inactive and mint active states; switch repeatedly and confirm native behavior remains smooth.
3. Inspect welcome/login/register/session restore/logout. Check button press feedback, busy labels, focused fields and keyboard clearance.
4. Home: preserve Upcoming above Quick Actions, all six snapshot cards, Recent Activity and Data Sources. Check no stretching or forced extra scroll height. The Medi AI card must open real conversations and no longer say “coming later.” Calendar must remain disconnected with no fake events.
5. Health: add all six metric types, edit a real test reading, cancel deletion, confirm deletion. Verify values, units, MANUAL source labels, ordering, persistence and existing invalid/future-input rejection.
6. Profile: save/reload details; inspect Personal information, Health Sources, Privacy and Account. External sources must all say Not connected and provide no simulated Connect action.
7. Nearby: verify polished unavailable wording, no healthcare entities/distances, and no location permission prompt.
8. Medi AI: New Chat -> Back creates no empty conversation. Tap each starter chip: it fills the composer without sending; use Send explicitly.
9. Send a harmless question and tap rapidly. Verify one real request, disabled/busy send control, real processing indicator and actual persisted reply. Dots must disappear on success or failure.
10. Verify new-turn entrances are subtle; reopen/reload saved history and load earlier messages without old messages replaying entrance animations.
11. Ask a harmless question requesting a heading and bullet list. Confirm readable response formatting and long-text wrapping. Tap Copy response, paste into a temporary note or the unsent composer, and verify the original response text; copying must not create a message.
12. Confirm ORCHID multi-turn memory in the same conversation, titles, reopened/reloaded history and delete/cancel behavior. Privacy still says connected health records are not shared.
13. While waiting for a response, scroll well upward in existing history. The arriving response should not pull you away; use Go to latest messages to return. Near the bottom, the new reply should become visible naturally.
14. Open/dismiss the keyboard repeatedly with multiline text. Check composer clearance, scroll stability, long titles and larger system text. Enable VoiceOver and inspect icon-button labels, selected tabs and processing state.
15. Enable iPhone Reduce Motion, return to the app and repeat navigation/send/press actions. No custom scaling/translation or looping processing dots; static waiting information remains. Restore the setting and confirm restrained motion returns.
16. Background the app or leave the chat while processing; return and refresh if necessary. No offscreen animation should be required for persistence.
17. Test offline failure with a harmless draft. Restore connectivity and follow the existing refresh/Write another message recovery; no fake reply or automatic duplicate resend.
18. Check restrained success haptics when supported; ordinary taps/typing must not vibrate. Haptics may be suppressed by device/system settings.
19. Repeat navigation, prompts, copy, chat persistence, narrow layouts, profile/health controls and reduced-motion preference on web. Report errors before requesting a commit.

## SDK references consulted

- [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/)
- [Native tabs, SDK-specific examples](https://docs.expo.dev/router/advanced/native-tabs/)
- [Clipboard](https://docs.expo.dev/versions/v57.0.0/sdk/clipboard/)
- [Haptics](https://docs.expo.dev/versions/v57.0.0/sdk/haptics/)
- [React Native 0.86 Animated](https://reactnative.dev/docs/0.86/animated)
- [AccessibilityInfo](https://reactnative.dev/docs/0.86/accessibilityinfo)

## Final Profile refinements

- Presentation only: Personal (name, ISO date of birth, sex), Body (height/weight with separate units), Medical information (blood type), Connected health sources, and Privacy / Account.
- Two-option Male/Female radio selector. The existing database enum and validation still accept legacy intersex and null. No default is injected. A legacy value leaves both controls unselected with a preservation notice; saving unrelated edits preserves it. Only an explicit Male/Female selection replaces it.
- Optional blank values remain blank. Existing bounds, precision, date validation, and authenticated profile save/load service are unchanged.
- Compact divider-separated form groups, responsive body inputs, focus border, decimal keyboards, Done editing dismissal, scroll-to-dismiss, iOS keyboard avoidance, safe-area spacing, Save Changes/loading and restrained saved feedback.
- Apple Health and WHOOP remain Not connected. Health Connect is shown on Android/web and hidden on iOS. No connection actions or syncing are implemented.
- Added src/features/profile/profile-presentation.ts and tests/profile-presentation.test.mjs. Updated Profile editor, optional unit presentation in shared FormField, and HealthSources.
- Regression tests cover the two UI choices, safe legacy recognition, unchanged legacy round-trip, explicit replacement, verified-owner service save/load of every field, and honest source metadata.
- Isolated Profile browser previews passed at 320px and 390px without horizontal overflow. The owner approved final Profile physical acceptance.
- No backend, database/schema, RLS, accepted validation, or persistence-service changes. Included in the M6A closing checkpoint; no deployment.

### Focused iPhone acceptance checklist (owner approved)

1. Open Profile; inspect Personal, Body, Medical information, sources, and account layout.
2. Verify only Male/Female are selectable. If the account has a legacy value, save another field without choosing sex and confirm it remains preserved after reload.
3. Edit real profile details, use decimal keyboards and Done editing/scroll dismissal, save, and reopen to verify every field persists. Check invalid dates/values still show errors.
4. Confirm Apple Health/WHOOP say Not connected, Health Connect is absent on iPhone, and Sign Out remains reachable above the tab bar.
5. Briefly check all five tabs, Medi AI chat/copy/prompts, and Reduce Motion for regressions.
