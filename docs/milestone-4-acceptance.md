# Milestone 4: visual acceptance checkpoint

Status: revised physical iPhone acceptance PASSED per owner confirmation. Final M4 checkpoint authorized.

## Files and scope
- src/design/tokens.ts: dark colors, typography sizes, spacing, radii and content width.
- src/design/primitives.tsx: cards, pressable cards, buttons, icon buttons, section
  headers, status chips, source badges, empty/loading states, MediLoop mark/header.
  Feather is the existing installed icon family. No emoji or new dependencies.
- src/components/home/home-dashboard.tsx: header/greeting, quick actions, six-metric
  snapshot, first-reading onboarding, Medi AI preview, seven real dates, recent
  health activity and Manual Entry availability.
- src/features/home/dashboard-model.ts and use-dashboard.ts: presentation logic,
  focus loading, real local clock and profile/health error states.
- src/features/health/snapshot-cache.ts and health-service.ts: shared bounded snapshot
  access with 30-second memory cache, request deduplication, account isolation and
  invalidation before/after writes (including uncertain failures).
- Home route now renders the account-keyed dashboard. Health screen/form accept a
  consumed Add Reading navigation intent, including an optional metric selection.
- Existing native/web tab implementations use the shared palette; routes unchanged.
- tests/dashboard.test.mjs covers greetings, source labels, scalar/pressure formatting,
  empty states, recent selection, calendar boundaries and cache behavior.

## Data flow and performance
Home calls the existing M3 service once per dashboard load, not from each card.
That service uses six one-row latest queries plus the bounded 21-row history query
(20 displayed in Health); Home selects only the three most recent rows.
This preserves latest-per-metric accuracy even with a large history of one metric.
Home reuses a fresh shared snapshot on focus; Refresh forces a fresh load.
Concurrent snapshot requests share a promise. Profile is fetched once per focus so
a saved name is reflected on returning Home; its wait is limited to 20 seconds.
The cache retains one account only, in memory, and is cleared on dashboard unmount.
Account changes remount the dashboard. Blurred/unmounted request results are ignored.
Date/greeting update locally each minute while focused, without network polling.
No tables, migrations, integrations, event records, AI outputs or seeds were added.

## Interaction and accessibility
Existing Expo Router native tabs and web tabs remain in place. Press feedback is
immediate opacity; no decorative motion or new animation/haptics package was added.
Static loading surfaces reserve space and existing data stays visible during refresh.
No new animated motion requires a reduced-motion override.
Controls have text/accessibility labels and 44-48px minimum targets.
Cards use one column for narrow screens/large text, two on phones, three on wide web.
Dates scroll horizontally within their own strip. Long greetings wrap.
The reusable header supports a separate Back button plus the MediLoop Home control.
Calendar is explicitly coming later; there is no dead clickable Calendar action.
Medi AI navigates only to its existing honest placeholder.

## Verification and limits
- Typecheck, lint, 33 unit tests, Expo Doctor.
- Logged-out browser/auth route checks and iOS bundle compilation.
- Isolated actual-component empty-state renders inspected at 390px and 1200px,
  with no horizontal page overflow. These previews had no account or measurement
  data and were not authenticated integration tests.
- .env remains ignored/untracked; no credentials or production fake data introduced.
- Authenticated Home/profile/Health navigation and CRUD regression need owner
  acceptance. No automated RLS claim is made.

## Short iPhone acceptance checklist
1. Open all five tabs. Home greeting uses your real name (or neutral greeting if blank).
   Check typography, contrast, long text, larger accessibility text and smooth scrolling.
2. Compare Home's six latest readings with Health: values, pressure pair, units, source
   at card top and recorded timestamps. Empty metrics should offer Add Reading.
3. Tap a metric's Add Reading or the main action: the existing Health form opens with
   the correct metric. Cancel, repeat, then save a real reading.
4. Return Home after adding/editing/deleting: snapshot and three recent records match
   Supabase/Health. Profile name changes appear after returning Home.
5. Check Medi AI opens its honest placeholder; Upcoming shows today and real dates,
   no invented appointments, and Manual Entry is the only available source shown.
6. Refresh offline: show an understandable failure, not fabricated empty readings.
   Reconnect and retry. Log out/in and verify no other account's content appears.

Repeat navigation/Add Reading and Home refresh at narrow and desktop web widths.
Do not commit M4 or begin M5 until the owner provides further instructions.

## Mobile layout revision after owner feedback

Root cause identified in the saved layout: metricCard used height: '100%' inside
an auto-height wrapper in a wrapping grid within a vertical ScrollView. Its height
depended on a parent that was itself sized by the card. This is not a valid intrinsic
height contract on native Yoga; the browser-only preview did not expose the stretch.
Medi AI/Upcoming also had percentage heights and flex: 1 column wrappers.

Fix: six metrics are grouped into explicit horizontal rows (one/two/three columns).
Cards are direct row children, with flex: 1 allocating WIDTH and alignItems: stretch
equalizing HEIGHT to the row's tallest intrinsic child. There is no percentage height,
fixed/max-height workaround, or hidden content. All rows size from their content.
Removed the supporting column flex wrappers and percentage heights entirely.
The date strip explicitly has zero flex growth. Scroll content uses automatic native
inset adjustment plus safe-area bottom padding; no guessed tab-bar height is imposed.

Revised order:
1. Header/greeting
2. Compact Upcoming
3. Quick Actions
4. Health Snapshot
5. Medi AI
6. Recent Health Activity
7. Data Sources/footer

Visual changes: smaller header gaps and 28pt scalable greeting; compact 70pt-minimum
real-date tiles; dark metric cards with mint/coral/cyan/blue/amber/violet icon tiles
and subtle borders. These colors distinguish categories, never medical status.
Medi AI uses a navy/violet surface, accent edge and grouped identity, with explicit
unavailable messaging. Source remains at the top of populated cards.

Revision verification: typecheck/lint pass; 33 tests pass; Expo Doctor 21/21.
Isolated web component geometry at 320, 390 and 1200px: six empty cards measured 163px,
equal heights within rows, no horizontal page overflow. iOS manifest launch bundle
compiled with the revised row code. These checks are NOT a physical Yoga/iPhone run.
The prior browser-only preview was insufficient to establish native layout correctness.

Please retest actual iPhone populated cards, large text, natural scroll ending,
bottom-tab clearance, revised section order, and Add Reading/CRUD/Home refresh.
No backend/data-access changes were made in this revision. No commit or M5 work.

## Final acceptance and checkpoint

The owner confirmed the revised physical iPhone layout: compact metric cards,
natural scroll ending, all sections reachable, Upcoming before Quick Actions,
visual accents and Medi AI appearance, bottom-tab clearance and Add Reading navigation.
Final verification passed: typecheck, lint, all 33 tests and Expo Doctor 21/21.
The checkpoint includes only M4 changes; no backend tables, integrations, seeded
health/event/AI data or credentials were added. Numeric fixtures remain offline tests.
Milestone 5 has not begun.
