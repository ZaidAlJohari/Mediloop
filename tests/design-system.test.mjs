import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const model = await loadTypeScript(new URL('../src/features/home/dashboard-model.ts', import.meta.url));
const chat = await loadTypeScript(new URL('../src/features/medi-ai/chat-presentation.ts', import.meta.url));

// tokens.ts imports react-native's Platform; evaluate it with a tiny stub.
const tokenSource = ts.transpileModule(read('src/design/tokens.ts').replace(/import \{ Platform \} from 'react-native';/, 'const Platform = { select: o => o.default };'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { theme } = await import('data:text/javascript;base64,' + Buffer.from(tokenSource).toString('base64'));
const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('Text tokens meet WCAG AA (4.5:1) on every surface they are used on', () => {
  const c = theme.color;
  for (const fg of [c.text, c.muted, c.accent, c.mintInk, c.error]) for (const bg of [c.background, c.surface, c.elevated])
    assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)}`);
  for (const fg of [c.text, c.accent, c.muted]) assert.ok(contrast(fg, c.accentSurface) >= 4.5, `${fg} on accentSurface`);
  assert.ok(contrast(c.onAccent, c.ink) >= 4.5 && contrast(c.onAccent, c.accent) >= 4.5);
  assert.ok(contrast(c.error, c.errorSurface) >= 4.5);
  for (const [name, m] of Object.entries(theme.metric)) assert.ok(contrast(m.accent, m.surface) >= 4.5 && contrast(m.accent, c.surface) >= 4.5, name);
});
test('Palette comes from the logo and avoids the generic purple AI look', () => {
  assert.equal(theme.brand.navy, '#13294B'); assert.equal(theme.brand.mint, '#6CCBBA'); assert.equal(theme.brand.sky, '#4C97CF');
  const hue = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (!d) return null; const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  const all = JSON.stringify(theme).match(/#[0-9A-Fa-f]{6}/g);
  for (const hex of all) { const h = hue(hex); assert.ok(h === null || h < 255 || h > 330, `${hex} is purple/violet (${h})`); }
  assert.doesNotMatch(read('src/components/home/home-dashboard.tsx'), /violet|sparkle|✨|cpu/);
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
  assert.match(read('src/features/appointments/upcoming-appointments.tsx'), />Upcoming</);
});
test('Medi AI contextual entry can only prefill fixed generic text, never appointment data', () => {
  assert.equal(chat.starterText('visit'), chat.STARTER_PROMPTS[1].text); assert.equal(chat.starterText('nope'), null); assert.equal(chat.starterText(['visit']), null);
  const home = read('src/components/home/home-dashboard.tsx');
  assert.match(home, /params: \{ starter: 'visit' \}/); assert.doesNotMatch(home, /starter: .*provider|starter: .*facility|notes/);
  const screen = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(screen, /conversationId \? null : starterText\(starter\)/);
});
test('Loop motif respects Reduce Motion and is the shared loader', () => {
  const loop = read('src/design/loop.tsx');
  assert.match(loop, /if \(!animate\) return/); assert.match(loop, /animation\.stop\(\)/); assert.match(loop, /isInteraction: false/);
  assert.match(read('src/design/primitives.tsx'), /LoopLoader/); assert.match(read('src/components/auth/auth-ui.tsx'), /LoopLoader/);
});
