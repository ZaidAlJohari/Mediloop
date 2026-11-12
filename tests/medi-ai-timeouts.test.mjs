import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/features/medi-ai/chat-model.ts', import.meta.url));
const backend = await loadTypeScript(new URL('../supabase/functions/medi-ai/backend.ts', import.meta.url));

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const CONV = uuid(1), REQ = uuid(2);
const msg = (id, role, at) => ({ id, conversation_id: CONV, role, content: 'unit-test content', created_at: at });
const USER = msg(REQ, 'user', '2026-11-12T12:44:00.000001+00:00'), REPLY = msg(uuid(50), 'assistant', '2026-11-12T12:44:50.000001+00:00');
// Instant, counted sleep so the 60 s window runs in microseconds.
function timing() { const t = { slept: 0, sleep: async ms => { t.slept += ms; }, intervalMs: m.RECOVERY.intervalMs, windowMs: m.RECOVERY.windowMs }; return t; }
function fixture({ invoke, messages, t = timing() }) {
  const calls = { invoke: 0, messages: 0 }; let n = 0;
  const io = {
    uuid: () => uuid(++n),
    ensureConversation: async id => ({ id, user_id: uuid(90), title: null, created_at: '', updated_at: '' }),
    conversation: async id => ({ id, user_id: uuid(90), title: null, created_at: '', updated_at: '' }),
    title: async () => {}, remove: async () => {},
    invoke: async body => { calls.invoke++; return invoke(body); },
    messages: async () => { calls.messages++; return { rows: messages(calls.messages), next: null }; },
  };
  return { chat: m.createChat(io, undefined, t), calls, t };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
async function sendAndWait(chat) { chat.draft('Hello'); await chat.send(); for (let i = 0; i < 40 && chat.snapshot().checking; i++) await settle(); }

test('Timeout ladder: the app outlasts the function, which outlasts the Gemini call (70 s, was 45 s)', () => {
  const { overallMs, geminiMs, callMs } = backend.TIMEOUTS;
  assert.equal(geminiMs, 70000); assert.equal(overallMs, 90000); assert.equal(m.INVOKE_TIMEOUT_MS, 120000);
  assert.ok(m.INVOKE_TIMEOUT_MS > overallMs, 'app waits longer than the whole function budget');
  assert.ok(overallMs >= geminiMs + callMs, 'room for the reply to be saved after a slow Gemini answer');
  assert.ok(geminiMs > callMs);
  const fn = read('supabase/functions/medi-ai/backend.ts');
  assert.match(fn, /AbortSignal\.timeout\(TIMEOUTS\.overallMs\)/); assert.match(fn, /\}, TIMEOUTS\.geminiMs\);/);
  assert.doesNotMatch(fn, /\b45000\b/);
  assert.match(read('src/features/medi-ai/chat-service.ts'), /timeout: INVOKE_TIMEOUT_MS/);
});
test('A reply saved after the app gave up appears by itself, without a refresh and without resending', async () => {
  const { chat, calls, t } = fixture({
    invoke: async () => { throw new m.ChatFailure('saved', 'unknown'); },
    // The reply lands on the server while the app is re-checking (third read).
    messages: n => n >= 3 ? [REPLY, USER] : [USER],
  });
  await sendAndWait(chat);
  const s = chat.snapshot();
  assert.equal(s.error, null); assert.equal(s.recovery, false); assert.equal(s.checking, false); assert.equal(s.draft, '');
  assert.deepEqual(s.messages.map(x => x.id), [REQ, REPLY.id]);
  assert.ok(s.arrivingIds.includes(REPLY.id), 'the reply gets the normal arrival reveal');
  assert.equal(calls.invoke, 1, 'never resent'); assert.equal(t.slept, 3 * m.RECOVERY.intervalMs);
});
test('If no reply arrives within the window, it says so plainly and lets the user continue', async () => {
  const { chat, calls, t } = fixture({ invoke: async () => { throw new m.ChatFailure('saved', 'not_saved'); }, messages: () => [USER] });
  await sendAndWait(chat);
  const s = chat.snapshot();
  assert.equal(s.error, m.NO_REPLY_MESSAGE); assert.equal(s.checking, false); assert.equal(s.recovery, true); assert.equal(s.refreshed, true);
  assert.equal(t.slept, m.RECOVERY.windowMs); assert.equal(calls.invoke, 1);
  assert.deepEqual(s.messages.map(x => x.id), [REQ], 'the saved message is shown; no reply is invented');
  chat.continueWriting(); assert.equal(chat.snapshot().recovery, false); assert.equal(chat.snapshot().error, null);
});
test('Clear failures (nothing saved) and daily limits do not start a reply check', async () => {
  for (const failure of [new m.ChatFailure('not_saved', 'not_saved'), new m.ChatFailure('not_saved', 'not_saved', 'daily_limit_reached')]) {
    const { chat, calls } = fixture({ invoke: async () => { throw failure; }, messages: () => [] });
    await sendAndWait(chat);
    assert.equal(chat.snapshot().checking, false); assert.equal(chat.snapshot().recovery, false); assert.equal(calls.messages, 0);
  }
});
test('Leaving the chat stops the quiet re-checking', async () => {
  const pending = [];
  const t = { sleep: () => new Promise(resolve => pending.push(resolve)), intervalMs: m.RECOVERY.intervalMs, windowMs: m.RECOVERY.windowMs };
  const { chat, calls } = fixture({ t, invoke: async () => { throw new m.ChatFailure('saved', 'unknown'); }, messages: () => [USER] });
  chat.draft('Hello'); await chat.send();
  assert.equal(pending.length, 1, 'waiting before the first re-check');
  chat.dispose(); pending.shift()(); for (let i = 0; i < 10; i++) await settle();
  assert.equal(calls.messages, 0, 'no reads after leaving'); assert.equal(pending.length, 0, 'no further waits scheduled');
});
test('UI: a calm "still working" line after 15 s, and a visible check instead of "refresh manually"', () => {
  assert.equal(m.SLOW_NOTICE_MS, 15000);
  const bubble = read('src/features/medi-ai/message-bubble.tsx'), screen = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(bubble, /setTimeout\(\(\) => setSlow\(true\), SLOW_NOTICE_MS\)/); assert.match(bubble, /return \(\) => clearTimeout\(timer\)/);
  assert.match(bubble, /Still working\. Replies can take up to a minute\./);
  assert.match(screen, /\{!!state\.checking && <LoopLoader size=\{30\} label=\{tr\('Checking for the reply…'\)\}/);
  assert.doesNotMatch(read('src/features/medi-ai/chat-model.ts'), /Refresh before writing another message/);
  assert.match(m.NO_REPLY_MESSAGE, /does not count towards today’s 30 messages/);
});
