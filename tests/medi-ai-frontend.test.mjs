import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const m = await loadTypeScript(new URL('../src/features/medi-ai/chat-model.ts', import.meta.url));
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (n, role = 'user', at = '2026-10-02T12:00:00.000001+00:00') =>
  ({ id: uuid(n), conversation_id: uuid(1), role, content: 'unit-test content', created_at: at });
function fixture(overrides = {}, existing) {
  const calls = { create: [], title: [], invoke: [], messages: [], remove: [] };
  let n = 0;
  const conversation = { id: uuid(1), user_id: uuid(90), title: null, created_at: '2026-10-02T12:00:00Z', updated_at: '2026-10-02T12:00:00Z' };
  const io = {
    uuid: () => uuid(++n),
    ensureConversation: async id => { calls.create.push(id); return { ...conversation, id }; },
    conversation: async id => ({ ...conversation, id }),
    title: async (...args) => { calls.title.push(args); },
    messages: async (...args) => { calls.messages.push(args); return { rows: [row(3, 'assistant'), row(2)], next: null }; },
    invoke: async body => { calls.invoke.push(body); },
    remove: async id => { calls.remove.push(id); },
    ...overrides,
  };
  return { chat: m.createChat(io, existing), calls, io };
}
test('titles normalize whitespace and have an honest empty fallback', () => {
  assert.equal(m.titleFromMessage('  A\n question   here  '), 'A question here');
  assert.equal(m.titleFromMessage(' \n '), 'New conversation');
  assert.equal(m.titleFromMessage('a'.repeat(54)), 'a'.repeat(54));
  assert.equal(m.titleFromMessage('a'.repeat(55)), 'a'.repeat(54) + '…');
});
test('title truncation preserves emoji and combining graphemes', () => {
  assert.equal(m.titleFromMessage('a'.repeat(53) + '👩‍⚕️more'), 'a'.repeat(53) + '…');
  assert.equal(m.titleFromMessage('a'.repeat(53) + 'e\u0301more'), 'a'.repeat(53) + '…');
  assert.equal(m.titleFromMessage('😀'.repeat(55)), '😀'.repeat(54) + '…');
});
test('input validation agrees with Unicode backend length and invalid input rules', () => {
  assert.equal(m.validMessage('😀'.repeat(32000)), true);
  for (const input of [' ', 'a'.repeat(32001), '\0', '\ud800', '\udfff']) assert.equal(m.validMessage(input), false);
});
test('opening an unsent draft creates no database row or generation request', async () => {
  const { chat, calls } = fixture(); await chat.refresh(); chat.draft('draft');
  assert.equal(calls.create.length, 0); assert.equal(calls.invoke.length, 0);
});
test('first send creates one conversation and saves the local title', async () => {
  const { chat, calls } = fixture(); chat.draft('First question'); await chat.send();
  assert.equal(calls.create.length, 1); assert.equal(calls.title[0][1], 'First question');
  assert.equal(calls.invoke[0].conversation_id, calls.create[0]);
  assert.equal(chat.snapshot().draft, '');
});
test('existing conversation is reused and each new send has a distinct request ID', async () => {
  const { chat, calls } = fixture({}, uuid(40)); await chat.refresh();
  chat.draft('One'); await chat.send(); chat.draft('Two'); await chat.send();
  assert.equal(calls.create.length, 0);
  assert.ok(calls.invoke.every(body => body.conversation_id === uuid(40) && body.include_health_context === false));
  assert.notEqual(calls.invoke[0].request_id, calls.invoke[1].request_id);
});
test('rapid repeated taps cannot create duplicate conversations or sends', async () => {
  let release; const pending = new Promise(resolve => { release = resolve; });
  const { chat, calls } = fixture({ invoke: async body => { calls.invoke.push(body); await pending; } });
  chat.draft('One'); const first = chat.send(); await chat.send(); await chat.send();
  release(); await first;
  assert.equal(calls.create.length, 1); assert.equal(calls.invoke.length, 1);
});
test('ambiguous creation retries reconcile the same ID', async () => {
  const ids = []; let attempt = 0;
  const { chat } = fixture({ ensureConversation: async id => {
    ids.push(id); if (++attempt === 1) throw new Error('lost response');
    return { id, title: null };
  } });
  chat.draft('One'); await chat.send(); await chat.send();
  assert.equal(ids.length, 2); assert.equal(ids[0], ids[1]);
});
test('title failure is nonfatal and leaves fallback title', async () => {
  const { chat, calls } = fixture({ title: async () => { throw new Error('offline'); } });
  chat.draft('One'); await chat.send();
  assert.equal(calls.invoke.length, 1); assert.equal(chat.snapshot().conversation.title, null);
});
test('persisted messages load in chronological order, preserving microseconds', async () => {
  const { chat, calls } = fixture({}, uuid(1)); await chat.refresh();
  assert.equal(calls.messages.length, 1);
  assert.deepEqual(chat.snapshot().messages.map(x => x.role), ['user', 'assistant']);
  assert.deepEqual(m.chronological([row(2, 'user', '2026-10-02T12:00:00.000001Z'),
    row(1, 'user', '2026-10-02T12:00:00Z')]).map(x => x.id), [uuid(1), uuid(2)]);
});
test('history is newest updated first with a stable ID tie-breaker', () => {
  assert.deepEqual(m.recentConversations([
    { id: uuid(1), updated_at: '2026-10-02T12:00:00Z' },
    { id: uuid(2), updated_at: '2026-10-02T12:00:00.000001Z' },
    { id: uuid(3), updated_at: '2026-10-02T12:00:00.000001Z' },
  ]).map(x => x.id), [uuid(3), uuid(2), uuid(1)]);
});
test('pagination validates untrusted cursors before interpolating a filter', () => {
  assert.match(m.cursorFilter('created_at', { id: uuid(1), at: '2026-10-02T12:00:00.123456+00:00' }), /id.lt/);
  assert.throws(() => m.cursorFilter('created_at', { id: 'bad),or(', at: 'today' }));
});
for (const status of ['saved', 'unknown']) test(status + ' failure requires refresh and explicit continuation, never resends draft', async () => {
  let sends = 0;
  const { chat } = fixture({ invoke: async () => { sends++; throw new m.ChatFailure(status, 'not_saved'); } });
  chat.draft('One'); await chat.send(); await chat.send();
  assert.equal(sends, 1); assert.equal(chat.snapshot().draft, 'One');
  assert.equal(chat.snapshot().messages.length, 0); // no fake assistant fallback
  chat.continueWriting(); assert.equal(chat.snapshot().recovery, true);
  await chat.refresh(); chat.continueWriting();
  assert.equal(chat.snapshot().recovery, false); assert.equal(chat.snapshot().draft, '');
});
test('known not-saved failure preserves an editable draft', async () => {
  const { chat } = fixture({ invoke: async () => { throw new m.ChatFailure('not_saved', 'not_saved'); } });
  chat.draft('One'); await chat.send(); chat.draft('Revised');
  assert.equal(chat.snapshot().draft, 'Revised'); assert.equal(chat.snapshot().recovery, false);
});
test('failed recovery refresh cannot unlock sending', async () => {
  const { chat } = fixture({ invoke: async () => { throw new Error('network'); },
    messages: async () => { throw new Error('offline'); } });
  chat.draft('One'); await chat.send(); await chat.refresh(); chat.continueWriting();
  assert.equal(chat.snapshot().recovery, true);
});
test('successful generation but failed reconciliation is not retried', async () => {
  const { chat, calls } = fixture({ messages: async () => { throw new Error('offline'); } });
  chat.draft('One'); await chat.send(); await chat.send();
  assert.equal(calls.invoke.length, 1); assert.equal(chat.snapshot().recovery, true);
  assert.equal(chat.snapshot().messages.length, 0); assert.match(chat.snapshot().error, /reply was saved/);
});
test('unknown/malformed failure metadata fails closed', () => {
  assert.equal(m.readFailure({ user_message_state: 'nope' }).userState, 'unknown');
  assert.equal(m.readFailure(null).assistantState, 'unknown');
});
test('success validation rejects wrong ownership correlation and enabled health context', () => {
  const body = { conversation_id: uuid(1), user_message_id: uuid(2), used_health_context: false,
    health_measurement_count: 0, assistant: { id: uuid(3), role: 'assistant', content: 'unit-test response' } };
  assert.equal(m.confirmedResponse(body, uuid(1), uuid(2)), true);
  assert.equal(m.confirmedResponse(body, uuid(4), uuid(2)), false);
  assert.equal(m.confirmedResponse({ ...body, used_health_context: true }, uuid(1), uuid(2)), false);
});
test('delete requires confirmation and removes only after confirmed success', async () => {
  const { chat, calls } = fixture({}, uuid(1));
  assert.equal(await chat.remove(false), false); assert.equal(calls.remove.length, 0);
  assert.equal(await chat.remove(true), true); assert.equal(chat.snapshot().deleted, true);
});
test('delete failure keeps the conversation and reports uncertainty', async () => {
  const { chat } = fixture({ remove: async () => { throw new Error('lost response'); } }, uuid(1));
  assert.equal(await chat.remove(true), false); assert.equal(chat.snapshot().deleted, false);
  assert.match(chat.snapshot().error, /could not be confirmed/);
});
test('loading older messages merges without duplicates in chronological order', async () => {
  let first = true;
  const { chat } = fixture({ messages: async () => {
    if (first) { first = false; return { rows: [row(4), row(3)], next: { id: uuid(3), at: row(3).created_at } }; }
    return { rows: [row(3), row(2), row(1)], next: null };
  } }, uuid(1));
  await chat.refresh(); await chat.refresh(true);
  assert.deepEqual(chat.snapshot().messages.map(x => x.id), [1, 2, 3, 4].map(uuid));
});
test('production integration has no health queries, dev controls, or sensitive logging', () => {
  const root = new URL('../', import.meta.url);
  const sources = ['chat-model.ts', 'chat-service.ts', 'chat-screen.tsx', 'conversations-screen.tsx']
    .map(file => readFileSync(new URL('src/features/medi-ai/' + file, root), 'utf8')).join('\n');
  assert.doesNotMatch(sources, /from\(['"](?:health_measurements|profiles)['"]\)|console\.(?:log|warn|error)|GEMINI_API_KEY|Test Medi AI Backend|Test Conversation Memory/);
  assert.equal(existsSync(new URL('src/features/medi-ai/dev-backend-test.tsx', root)), false);
  assert.equal(existsSync(new URL('src/features/medi-ai/dev-test-protocol.ts', root)), false);
  const service = readFileSync(new URL('src/features/medi-ai/chat-service.ts', root), 'utf8');
  assert.match(service, /limit\(PAGE_SIZE \+ 1\)/);
  assert.doesNotMatch(service, /from\('ai_messages'\)\.insert/);
});

test('two mounted screens cannot send simultaneously into one conversation', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const first = fixture({ invoke: async () => gate }, uuid(80));
  const second = fixture({}, uuid(80));
  first.chat.draft('One'); const pending = first.chat.send();
  second.chat.draft('Two'); await second.chat.send();
  assert.equal(second.calls.invoke.length, 0);
  assert.match(second.chat.snapshot().error, /still being sent/);
  release(); await pending;
});
test('leaving during conversation creation stops generation follow-up', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const { chat, calls } = fixture({ ensureConversation: async id => { await gate; return { id, title: null }; } });
  chat.draft('One'); const pending = chat.send(); chat.dispose(); release(); await pending;
  assert.equal(calls.invoke.length, 0);
});

test('daily limit keeps the draft, explains the UAE-midnight reset and does not enter recovery', async () => {
  for (const [code, pattern] of [['daily_limit_reached', /today’s 30 Medi AI messages.*midnight UAE time.*draft is still here/], ['service_daily_limit_reached', /daily limit for everyone.*midnight UAE time/]]) {
    const failure = m.readFailure({ error: code, user_message_state: 'not_saved', assistant_message_state: 'not_saved' });
    assert.equal(failure.limit, code);
    const { chat } = fixture({ invoke: async () => { throw failure; } });
    chat.activate(); chat.draft('Keep me'); await chat.send();
    const s = chat.snapshot();
    assert.match(s.error, pattern); assert.equal(s.draft, 'Keep me'); assert.equal(s.recovery, false); assert.equal(s.busy, false);
  }
  assert.equal(m.readFailure({ error: 'something_else' }).limit, null);
  assert.equal(m.readFailure({ error: 'daily_limit_reached', user_message_state: 'saved' }).userState, 'saved');
});
test('a limit code with an uncertain save still uses the safe recovery path', async () => {
  const { chat } = fixture({ invoke: async () => { throw new m.ChatFailure('unknown', 'not_saved', 'daily_limit_reached'); } });
  chat.activate(); chat.draft('Maybe saved'); await chat.send();
  assert.equal(chat.snapshot().recovery, true); assert.doesNotMatch(chat.snapshot().error, /30 Medi AI messages/);
});
