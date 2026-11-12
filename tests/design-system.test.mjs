import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const model = await loadTypeScript(new URL('../src/features/home/dashboard-model.ts', import.meta.url));
const chat = await loadTypeScript(new URL('../src/features/medi-ai/chat-presentation.ts', import.meta.url));

const { themes } = await loadTypeScript(new URL('../src/design/tokens.ts', import.meta.url));
const { loopGeometry, cometDash, loopEase } = await loadTypeScript(new URL('../src/design/loop-path.ts', import.meta.url));
const themeModel = await loadTypeScript(new URL('../src/design/theme-model.ts', import.meta.url));
const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

for (const scheme of ['light', 'dark']) test(`${scheme} theme: text tokens meet WCAG AA (4.5:1) on every surface they are used on`, () => {
  const theme = themes[scheme], c = theme.color;
  assert.equal(theme.scheme, scheme);
  for (const fg of [c.text, c.muted, c.accent, c.mintInk, c.error]) for (const bg of [c.background, c.surface, c.elevated])
    assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)}`);
  for (const fg of [c.text, c.accent, c.muted]) assert.ok(contrast(fg, c.accentSurface) >= 4.5, `${fg} on accentSurface`);
  assert.ok(contrast(c.mintInk, c.mintSurface) >= 4.5, 'mintInk on mintSurface');
  assert.ok(contrast(c.onAccent, c.ink) >= 4.5 && contrast(c.onAccent, c.accent) >= 4.5, 'text on primary fills');
  assert.ok(contrast(c.error, c.errorSurface) >= 4.5);
  assert.ok(contrast(c.wordmark, c.background) >= 4.5 && contrast(c.wordmark, c.surface) >= 4.5, 'wordmark');
  assert.ok(contrast(c.loopInk, c.background) >= 3, 'Loop wordmark (large text, 3:1)');
  for (const stop of theme.brand.band) assert.ok(contrast(theme.brand.onBand, stop) >= 4.5, `white on ribbon band stop ${stop} = ${contrast(theme.brand.onBand, stop).toFixed(2)}`);
  for (const [name, m] of Object.entries(theme.metric)) assert.ok(contrast(m.accent, m.surface) >= 4.5 && contrast(m.accent, c.surface) >= 4.5, `${scheme} ${name}`);
});
test('Both themes share every token key, so no screen can miss a colour in one theme', () => {
  const keys = o => Object.keys(o).sort();
  assert.deepEqual(keys(themes.light.color), keys(themes.dark.color));
  assert.deepEqual(keys(themes.light.metric), keys(themes.dark.metric));
  assert.ok(themes.dark.color.background < '#10', 'dark background is near-black like the logo-on-black file');
});
test('Theme preference: System by default, Light/Dark persisted on device, tokens resolved at render time', () => {
  assert.equal(themeModel.parsePreference(null), 'light'); assert.equal(themeModel.parsePreference('nonsense'), 'light'); assert.equal(themeModel.parsePreference('system'), 'system'); assert.equal(themeModel.DEFAULT_THEME_PREFERENCE, 'light');
  assert.equal(themeModel.parsePreference('dark'), 'dark'); assert.equal(themeModel.parsePreference('light'), 'light');
  assert.equal(themeModel.resolveScheme('system', 'dark'), 'dark'); assert.equal(themeModel.resolveScheme('system', null), 'light');
  assert.equal(themeModel.resolveScheme('light', 'dark'), 'light'); assert.equal(themeModel.resolveScheme('dark', 'light'), 'dark');
  const provider = read('src/design/theme.tsx');
  assert.match(provider, /try \{[\s\S]*AsyncStorage\.getItem[\s\S]*\} catch/); assert.match(provider, /AsyncStorage\.setItem\(.*\)\.catch/);
  assert.match(provider, /<StatusBar style=\{scheme === 'dark' \? 'light' : 'dark'\}/); assert.match(provider, /Appearance\.setColorScheme/);
  assert.equal(JSON.parse(read('app.json')).expo.userInterfaceStyle, 'automatic');
  assert.match(read('src/components/profile/profile-editor.tsx'), /<AppearanceSetting \/>/);
  // No component may import a static palette: everything goes through useTheme()/makeStyles().
  const files = execSync("grep -rlE \"from '(@/design|\\.)/tokens'\" src || true", { encoding: 'utf8' }).split('\n').filter(f => f && f !== 'src/design/theme.tsx');
  for (const f of files) assert.doesNotMatch(read(f), /import \{[^}]*\b(theme|themes)\b[^}]*\} from '(@\/design|\.)\/tokens'/, f + ' imports a static palette');
  assert.doesNotMatch(execSync('grep -rn "StyleSheet.create" src || true', { encoding: 'utf8' }).replace(/.*src\/(design\/theme|components\/(themed-|ui\/|hint-row|web-badge|animated-icon)).*\n?/g, ''), /StyleSheet\.create\(\{[^)]*t\.color/);
});
test('Your day uses only saved records, says plainly when data is missing, and never repeats values', () => {
  const now = new Date(2026, 10, 12, 9, 0);
  const none = model.daySummary({ now, appointments: [], appointmentsPhase: 'ready', history: [] });
  assert.deepEqual(none.map(l => l.text), ['No upcoming appointments saved.', 'No readings recorded yet.']);
  const appt = (h, d = 12, provider = 'Dr Test') => ({ provider, facility: 'Clinic', starts_at: new Date(2026, 10, d, h, 30).toISOString() });
  const today = model.daySummary({ now, appointments: [appt(15), appt(11, 12, 'Dr Early')], appointmentsPhase: 'ready', history: null });
  assert.equal(today.length, 1); assert.match(today[0].text, /^2 appointments today\. The first is at 11:30/);
  assert.doesNotMatch(today[0].text, /Dr|Clinic/);
  assert.match(model.daySummary({ now, appointments: [appt(15)], appointmentsPhase: 'ready', history: null })[0].text, /^One appointment today, at 3:30/);
  const later = model.daySummary({ now, appointments: [appt(10, 13)], appointmentsPhase: 'ready', history: null });
  assert.equal(later[0].text, 'Nothing booked today. Your next appointment is tomorrow.');
  const past = model.daySummary({ now, appointments: [appt(8)], appointmentsPhase: 'ready', history: null });
  assert.equal(past[0].text, 'No upcoming appointments saved.');
  assert.equal(model.daySummary({ now, appointments: [], appointmentsPhase: 'error', history: null })[0].text, 'Your appointments could not load right now.');
  const bp = { id: '1', metric_type: 'blood_pressure', systolic: 120, diastolic: 80, value: null, unit: 'mmHg', recorded_at: new Date(2026, 10, 10, 8).toISOString(), source: 'manual' };
  const r = model.daySummary({ now, appointments: [], appointmentsPhase: 'ready', history: [bp] });
  assert.match(r[1].text, /^No readings today\. Your last one was on /);
  const t2 = model.daySummary({ now, appointments: [], appointmentsPhase: 'ready', history: [{ ...bp, recorded_at: new Date(2026, 10, 12, 7).toISOString() }] });
  assert.equal(t2[1].text, 'You recorded one reading today.');
  for (const line of [...r, ...t2]) assert.doesNotMatch(line.text, /120|mmHg/);
  assert.equal(model.nextAppointment([appt(8), appt(10, 14)], now).starts_at, appt(10, 14).starts_at);
  assert.equal(model.nextAppointment([], now), null);
});
test('Home shows each thing once: Upcoming under the greeting, no Recent activity, one Emergency entry', () => {
  const home = read('src/components/home/home-dashboard.tsx');
  assert.ok(home.indexOf('<UpcomingAppointments') < home.indexOf('Your day'), 'Upcoming sits directly under the greeting');
  assert.doesNotMatch(home, /Recent activity|recentActivity/);
  assert.doesNotMatch(home, /title="Emergency"/);
  assert.match(home, /<EmergencyContacts \/>/);
  assert.match(read('src/features/appointments/upcoming-appointments.tsx'), />\{tr\('Upcoming'\)\}</);
});
test('Medi AI contextual entry can only prefill fixed generic text, never appointment data', () => {
  assert.equal(chat.starterText('visit'), chat.STARTER_PROMPTS[1].text); assert.equal(chat.starterText('nope'), null); assert.equal(chat.starterText(['visit']), null);
  const home = read('src/components/home/home-dashboard.tsx');
  assert.match(home, /params: \{ starter: 'visit' \}/); assert.doesNotMatch(home, /starter: .*provider|starter: .*facility|notes/);
  const screen = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(screen, /if \(starterUsed\.current \|\| conversationId\) return;/);
});
test('Loop loader: Reanimated on the UI thread along the real SVG path, Reduce Motion and cleanup', () => {
  const loop = read('src/design/loop.tsx');
  assert.match(loop, /from 'react-native-reanimated'/); assert.match(loop, /useAnimatedProps/); assert.match(loop, /from 'react-native-svg'/);
  assert.match(loop, /if \(!animate\) \{ cancelAnimation\(progress\)/); assert.match(loop, /return \(\) => cancelAnimation\(progress\)/);
  assert.match(loop, /LinearGradient/); assert.doesNotMatch(loop, /Animated\.modulo|translateX/);
  assert.match(read('src/design/primitives.tsx'), /LoopLoader/); assert.match(read('src/components/auth/auth-ui.tsx'), /LoopLoader/);
});
test('Loop path is closed, its dash period equals its length, and the easing wraps without a jump', () => {
  const path = loopGeometry(120, 0.46, 6);
  assert.match(path.d, /^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+Z$/);
  const pts = [...path.d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(m => [+m[1], +m[2]]);
  assert.deepEqual(pts[0], pts.at(-1), 'starts and ends at the crossing');
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  assert.ok(Math.abs(len - path.length) < 1e-6);
  for (const [x, y] of pts) assert.ok(x >= 6 - 1e-9 && x <= 114 + 1e-9 && y >= 6 - 1e-9 && y <= path.height - 6 + 1e-9, 'stays inside padding');
  const a = cometDash(path.length, 30, 0), b = cometDash(path.length, 30, 1);
  assert.equal(a.dasharray[0] + a.dasharray[1], path.length); assert.equal(((a.offset - b.offset) % path.length + path.length) % path.length, 0);
  assert.equal(loopEase(0), 0); assert.ok(Math.abs(loopEase(1) - 1) < 1e-12);
  const slope = t => (loopEase(t + 1e-6) - loopEase(t)) / 1e-6;
  assert.ok(Math.abs(slope(0) - slope(1 - 1e-6)) < 1e-3, 'same speed either side of the wrap');
  for (let t = 0; t < 1; t += 0.01) assert.ok(slope(t) > 0.5, 'never stops or reverses');
});
test('Opening animation: once per launch, ≤1.8 s, skippable, Reduce Motion, continues the native splash, never gates sign-in', () => {
  const intro = read('src/design/intro.tsx'), layout = read('src/app/_layout.tsx'), app = JSON.parse(read('app.json')).expo;
  const total = +intro.match(/INTRO_TOTAL_MS = (\d+)/)[1], still = +intro.match(/INTRO_STATIC_MS = (\d+)/)[1];
  assert.ok(total <= 1800, `intro is ${total} ms`); assert.ok(still >= 200 && still <= 400);
  const delays = [...intro.matchAll(/withDelay\((\d+), withTiming\([^,]+, \{ duration: (\d+)/g)].map(m => +m[1] + +m[2]);
  assert.ok(delays.length >= 3 && Math.max(...delays) <= total, 'every timed step ends within the total');
  assert.match(intro, /let shownThisLaunch = false/); assert.match(intro, /useState\(\(\) => !shownThisLaunch\)/);
  assert.match(intro, /accessibilityLabel=\{tr\('Skip'\)\}/); assert.match(intro, /StyleSheet\.absoluteFill\} onPress=\{finish\}/);
  assert.match(intro, /isReduceMotionEnabled/); assert.match(intro, /still \? 'static' : 'animate'/);
  assert.match(intro, /setTimeout\(hideSplash, 2500\)/, 'the native splash can never get stuck');
  const splash = app.plugins.find(p => Array.isArray(p) && p[0] === 'expo-splash-screen')[1];
  assert.equal(+intro.match(/INTRO_MARK_WIDTH = (\d+)/)[1], splash.imageWidth); assert.equal(splash.backgroundColor, '#13294B');
  assert.match(intro, /backgroundColor: brand\.navy/);
  assert.match(layout, /SplashScreen\.preventAutoHideAsync\(\)\.catch/);
  assert.match(layout, /<AuthProvider><RootNavigator \/>(?:<SetupGate \/>)?<NotificationRouter \/><\/AuthProvider><OpeningIntro \/>/, 'the app mounts underneath, the intro only overlays it');
});
test('One date/time formatter everywhere: "9 Nov 2026, 7:00 AM", no seconds', async () => {
  const f = await loadTypeScript(new URL('../src/lib/format-date.ts', import.meta.url));
  assert.equal(f.formatDateTime(new Date(2026, 10, 9, 7, 0, 42)), '9 Nov 2026, 7:00 AM');
  assert.equal(f.formatDateTime(new Date(2026, 10, 9, 0, 5)), '9 Nov 2026, 12:05 AM');
  assert.equal(f.formatDateTime(new Date(2026, 10, 9, 12, 30)), '9 Nov 2026, 12:30 PM');
  assert.equal(f.formatDateTime(new Date(2026, 10, 9, 19, 7)), '9 Nov 2026, 7:07 PM');
  assert.equal(f.formatDate('2026-11-09'), '9 Nov 2026', 'date-only values are calendar dates, not shifted by time zone');
  assert.equal(f.formatDate('2026-11-10T21:21:39Z', { utc: true }), '10 Nov 2026');
  assert.equal(f.formatTime(new Date(2026, 0, 1, 23, 59)), '11:59 PM');
  assert.equal(f.formatDayMonth(new Date(2026, 10, 12)), 'Thursday, 12 Nov'); assert.equal(f.formatWeekday(new Date(2026, 10, 12), true), 'Thu');
  assert.equal(f.formatDateTime('not a date'), f.UNKNOWN_DATE); assert.equal(f.formatDate('2026-02-30'), f.UNKNOWN_DATE);
  const stray = execSync('grep -rnE "toLocale(Date|Time)?String\\(|Intl\\.DateTimeFormat" src || true', { encoding: 'utf8' })
    .split('\n').filter(l => l && !/count\.toLocaleString|MAX_MESSAGE\.toLocaleString/.test(l));
  assert.deepEqual(stray, [], 'every date goes through src/lib/format-date.ts');
});
test('Icons: weight is a scale, internal links use arrow-right, one icon per feature everywhere', async () => {
  const ux = await loadTypeScript(new URL('../src/design/ux-model.ts', import.meta.url));
  assert.equal(ux.METRIC_ICONS.weight, 'scale'); assert.match(read('src/design/primitives.tsx'), /scale: 'scale-bathroom'/);
  assert.match(read('src/design/primitives.tsx'), /\{action\}<\/Text><Icon name="arrow-right"/);
  assert.equal(execSync('grep -rn "arrow-up-right\\|anchor" src || true', { encoding: 'utf8' }), '');
  const tabIcons = Object.fromEntries(ux.PRIMARY_TABS.map(tab => [tab.name, tab.icon]));
  assert.deepEqual(tabIcons, { index: ux.FEATURE_ICONS.home, health: ux.FEATURE_ICONS.health, ai: ux.FEATURE_ICONS.mediAI, nearby: ux.FEATURE_ICONS.nearby, profile: ux.FEATURE_ICONS.profile });
  assert.equal(new Set(Object.values(ux.FEATURE_ICONS)).size, Object.keys(ux.FEATURE_ICONS).length, 'no two features share an icon');
  // Feature icons are never typed as literals in screens, so they can't drift apart.
  const literals = execSync(`grep -rnE "(icon|name)=\\\\{?['\\"](${['shield', 'lock', 'calendar', 'map-pin', 'message-circle', 'users', 'eye-off', 'grid'].join('|')})['\\"]" src || true`, { encoding: 'utf8' });
  assert.equal(literals, '');
  assert.doesNotMatch(read('src/features/community/feature-page.tsx'), /icon="grid"/);
});
test('Web DOM safety: no accessible prop on <Svg>, no bare `{value && <…>}` that can render "" inside a View', () => {
  const files = execSync('grep -rlE "\\.tsx$" src --include=*.tsx 2>/dev/null || find src -name "*.tsx"', { encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.tsx'));
  for (const f of files) {
    const source = read(f);
    assert.doesNotMatch(source, /<Svg[^>]*\baccessible=/, f + ': react-native-svg passes accessible to the DOM');
    const bare = source.match(/\{[a-zA-Z_][a-zA-Z_.?]* ?&& ?</g);
    assert.equal(bare, null, `${f}: use {!!value && <…>} so an empty string is never rendered (${bare})`);
  }
});
