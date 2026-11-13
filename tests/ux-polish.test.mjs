import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const ux = await loadTypeScript(new URL('../src/design/ux-model.ts', import.meta.url));
const text = await loadTypeScript(new URL('../src/features/medi-ai/chat-presentation.ts', import.meta.url));
const chat = await loadTypeScript(new URL('../src/features/medi-ai/chat-model.ts', import.meta.url));
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('five named routes keep recognizable native and web icons', () => {
  assert.deepEqual(ux.PRIMARY_TABS.map(t => [t.name, t.href, t.label]), [
    ['index', '/', 'Home'], ['health', '/health', 'Health'], ['ai', '/ai', 'Medi AI'],
    ['nearby', '/nearby', 'Nearby'], ['profile', '/profile', 'Profile'],
  ]);
  for (const tab of ux.PRIMARY_TABS) { assert.ok(tab.icon && tab.sf && tab.selectedSf && tab.md); assert.notEqual(tab.sf, tab.selectedSf); }
  assert.match(read('src/components/app-tabs.tsx'), /PRIMARY_TABS.map/);
  assert.match(read('src/components/app-tabs.web.tsx'), /PRIMARY_TABS.map/);
  assert.match(read('src/components/app-tabs.tsx'), /selected: theme.color.accent/);
});
test('reduced motion and background states suppress motion with a quiet fallback', () => {
  for (const args of [[true, true], [false, false], [true, false]]) {
    assert.deepEqual(ux.motionSettings(...args), { animate: false, duration: 0, pressedScale: 1 });
  }
  assert.equal(ux.motionSettings(false).duration, 180);
  assert.equal(ux.motionSettings(false).pressedScale, 0.985);
});
test('only manual input is available; no future source can appear connected', () => {
  assert.deepEqual(ux.HEALTH_SOURCES.filter(s => s.available).map(s => s.name), ['Manual entry']);
  assert.ok(ux.HEALTH_SOURCES.filter(s => !s.available).every(s => s.status === 'Not connected'));
  assert.doesNotMatch(read('src/design/health-sources.tsx'), /onPress|connectAsync|requestPermission/);
});
test('starter prompts are three static, non-diagnostic composer suggestions', () => {
  assert.equal(text.STARTER_PROMPTS.length, 3);
  assert.ok(text.STARTER_PROMPTS.every(p => p.label && /Ask me/.test(p.text)));
  assert.match(text.STARTER_PROMPTS[2].text, /without diagnosing/);
  assert.match(read('src/features/medi-ai/chat-screen.tsx'), /chat.draft\(tr\(prompt.text\)\)/);
});
test('copy writes the actual text verbatim and returns success only when confirmed', async () => {
  let copied;
  assert.equal(await text.copyMessage('Actual\n**text**', async value => { copied = value; return true; }), 'Copied');
  assert.equal(copied, 'Actual\n**text**');
  assert.equal(await text.copyMessage('text', async () => false), 'Copy failed. Try again.');
  assert.equal(await text.copyMessage('text', async () => { throw Error('private failure'); }), 'Copy failed. Try again.');
});
test('copy and formatting have no persistence or provider dependency', () => {
  assert.doesNotMatch(read('src/features/medi-ai/chat-presentation.ts') + read('src/features/medi-ai/message-bubble.tsx'),
    /getSupabase|functions.invoke|\.insert\(|\.update\(|\.delete\(|console\./);
});
test('safe formatter supports headings, lists, paragraphs and code without interpreting HTML', () => {
  const fence = String.fromCharCode(96).repeat(3);
  assert.deepEqual(text.messageBlocks('# Title\n\nParagraph\n\n- One\n2. Two\n' + fence + 'js\n<x>literal</x>\n' + fence).map(b => b.kind),
    ['heading', 'paragraph', 'list', 'list', 'code']);
  const html = '<script>alert(1)</script>';
  assert.equal(text.messageBlocks(html)[0].text, html);
  assert.doesNotMatch(read('src/features/medi-ai/message-bubble.tsx'), /dangerouslySetInnerHTML|WebView|Linking|eval\(/);
});
test('formatter bounds render nodes and preserves unusually line-heavy content', () => {
  const many = Array.from({ length: 500 }, (_, i) => '- ' + i).join('\n');
  assert.deepEqual(text.messageBlocks(many), [{ kind: 'paragraph', text: many }]);
});
test('Home describes working Medi AI and does not claim a connected calendar', () => {
  const source = read('src/components/home/home-dashboard.tsx');
  assert.doesNotMatch(source, /COMING LATER|AI assistance is not available|Medi AI preview/);
  assert.match(source, /Open Medi AI conversations/);
  assert.match(readFileSync(new URL('../src/features/appointments/upcoming-appointments.tsx', import.meta.url), 'utf8'), /Device calendar not connected/);
});
test('Nearby uses authenticated screen state without sample facilities', () => {
  const source = read('src/app/(tabs)/nearby.tsx');
  assert.match(source, /useDataUserId\(\)[\s\S]*NearbyContent/);
  assert.match(source, /key=\{userId\}/);
});

test('processing loop stops on blur/unmount and reduced motion; haptics are not attached to every press', () => {
  const source = read('src/design/motion.tsx');
  assert.match(source, /useFocusEffect/);
  assert.match(source, /if \(!animate\) return/);
  assert.match(source, /animation.stop\(\)/);
  assert.match(source, /isInteraction: false/);
  assert.doesNotMatch(source.slice(source.indexOf('export function MotionPressable'), source.indexOf('export function Entrance')), /Haptics/);
});
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
function setup(overrides = {}) {
  let n = 0;
  let rows = [];
  const io = {
    uuid: () => id(++n),
    conversation: async () => ({ id: id(1), title: null }),
    ensureConversation: async () => ({ id: id(1), title: null }),
    title: async () => {},
    messages: async () => ({ rows, next: null }),
    invoke: async body => { rows = [
      { id: id(99), role: 'assistant', content: 'old fixture', created_at: '2026-01-01T00:00:00Z' },
      { id: body.request_id, role: 'user', content: body.message, created_at: '2026-01-02T00:00:00Z' },
      { id: id(3), role: 'assistant', content: 'new fixture', created_at: '2026-01-02T00:00:01Z' },
    ]; },
    remove: async () => {}, ...overrides,
  };
  return chat.createChat(io);
}
test('processing starts only at invoke and stops before persisted-message reconciliation', async () => {
  let finishInvoke, finishRead;
  const generation = new Promise(resolve => { finishInvoke = resolve; });
  const readGate = new Promise(resolve => { finishRead = resolve; });
  let invoked = false;
  const c = setup({ invoke: async () => { invoked = true; await generation; },
    messages: async () => { await readGate; return { rows: [], next: null }; } });
  c.draft('Question'); const pending = c.send();
  while (!invoked) await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.snapshot().processing, true);
  assert.equal(c.snapshot().messages.length, 0);
  finishInvoke(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.snapshot().processing, false);
  assert.equal(c.snapshot().busy, true);
  finishRead(); await pending;
  assert.equal(c.snapshot().busy, false);
});
test('failure removes processing without a fabricated assistant message or replay', async () => {
  let requests = 0;
  const c = setup({ invoke: async () => { requests++; throw new chat.ChatFailure('saved', 'not_saved'); } });
  c.draft('Question'); await c.send(); await c.send();
  assert.equal(c.snapshot().processing, false);
  assert.equal(c.snapshot().messages.length, 0);
  assert.equal(c.snapshot().recovery, true);
  assert.equal(requests, 1);
});
test('only current turn enters, even when older messages were not previously loaded', async () => {
  const c = setup(); c.draft('Question'); await c.send();
  assert.deepEqual(c.snapshot().arrivingIds, [id(2), id(3)]);
  c.clearArrivals(); assert.deepEqual(c.snapshot().arrivingIds, []);
  await c.refresh(); assert.deepEqual(c.snapshot().arrivingIds, []);
  assert.equal(c.snapshot().messages.length, 3);
});
test('refreshing stored history never marks old messages for entrance', async () => {
  const c = setup(); await c.refresh();
  assert.equal(c.snapshot().processing, false);
  assert.deepEqual(c.snapshot().arrivingIds, []);
});
test('production UI binds processing to server-request state and preserves privacy/dev guards', () => {
  const source = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(source, /state.processing \? <AIProcessing/);
  assert.doesNotMatch(source, /Test Medi AI Backend|Test Conversation Memory|used_health_context:\s*true/);
  assert.match(read('src/features/medi-ai/chat-model.ts'), /include_health_context: false/);
  assert.doesNotMatch(read('src/features/medi-ai/chat-service.ts'), /from\(['"](?:health_measurements|profiles)/);
});
