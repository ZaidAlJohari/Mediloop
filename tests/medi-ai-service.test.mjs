import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import { loadTypeScript } from './load-typescript.mjs';
const model = await loadTypeScript(new URL('../src/features/medi-ai/chat-model.ts', import.meta.url));
const i18n = await loadTypeScript(new URL('../src/i18n/core.ts', import.meta.url));
const id = '00000000-0000-4000-8000-000000000001';
const user = '00000000-0000-4000-8000-000000000002';
const source = ts.transpileModule(readFileSync(new URL('../src/features/medi-ai/chat-service.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(results = [], options = {}) {
  const queries = [], invocations = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: options.signedOut ? null : { user: { id: options.user || user } } }, error: null }) },
    from(table) {
      const query = { table, operations: [] }; queries.push(query);
      const result = results.shift() ?? { data: null, error: null };
      const chain = new Proxy({}, { get(_, name) {
        if (name === 'then') return (resolve, reject) => Promise.resolve(result).then(resolve, reject);
        return (...args) => { query.operations.push([name, ...args]); return chain; };
      } });
      return chain;
    },
    functions: { invoke: async (...args) => { invocations.push(args); if (options.throwInvoke) throw Error('private transport detail'); return options.response; } },
  };
  const exports = {};
  vm.runInNewContext(source, { exports, AbortController, setTimeout, clearTimeout, require(name) {
    if (name === 'expo-crypto') return { randomUUID };
    if (name === '@/lib/supabase') return { getSupabase: () => client, getDataClient: () => client };
    if (name === './chat-model') return model;
    if (name === '@/i18n') return i18n;
    throw Error('Unexpected dependency');
  } });
  return { service: exports.createChatService(user), queries, invocations };
}
test('service bounds history, filters owner, orders newest first, and produces a keyset cursor', async () => {
  const rows = Array.from({ length: 31 }, (_, i) => ({ id: randomUUID(), updated_at: '2026-10-02T12:00:00.000001+00:00', title: null }));
  const { service, queries } = fixture([{ data: rows, error: null }]);
  const page = await service.conversations();
  assert.equal(page.rows.length, 30); assert.equal(page.next.id, rows[29].id);
  assert.ok(queries[0].operations.some(op => op[0] === 'eq' && op[1] === 'user_id' && op[2] === user));
  assert.ok(queries[0].operations.some(op => op[0] === 'limit' && op[1] === 31));
  assert.ok(queries[0].operations.some(op => op[0] === 'order' && op[1] === 'updated_at' && op[2].ascending === false));
});
test('service reuses a confirmed conversation after an ambiguous creation response', async () => {
  const { service, queries } = fixture([{ data: { id }, error: null }]);
  assert.equal((await service.ensureConversation(id)).id, id);
  assert.equal(queries.length, 1);
  assert.ok(!queries.flatMap(q => q.operations).some(op => op[0] === 'insert'));
});
test('conversation insert uses only chosen ID, current owner and nullable title', async () => {
  const { service, queries } = fixture([{ data: null, error: null }, { data: { id }, error: null }]);
  await service.ensureConversation(id);
  const value = queries[1].operations.find(op => op[0] === 'insert')[1];
  assert.equal(JSON.stringify(value), JSON.stringify({ id, user_id: user, title: null }));
});
test('messages are bounded and scoped to the selected conversation, without health access', async () => {
  const { service, queries } = fixture([{ data: [], error: null }]);
  await service.messages(id);
  assert.equal(queries[0].table, 'ai_messages');
  assert.ok(queries[0].operations.some(op => op[0] === 'eq' && op[1] === 'conversation_id' && op[2] === id));
  assert.ok(queries[0].operations.some(op => op[0] === 'limit' && op[1] === 31));
  assert.equal(queries.length, 1);
});
test('signed-out or switched accounts perform no queries or function invocation', async () => {
  for (const options of [{ signedOut: true }, { user: randomUUID() }]) {
    const { service, queries, invocations } = fixture([], options);
    await assert.rejects(service.ensureConversation(id));
    await assert.rejects(service.invoke({ conversation_id: id, request_id: randomUUID(), message: 'unit-test input', include_health_context: false }));
    assert.equal(queries.length, 0); assert.equal(invocations.length, 0);
  }
});
test('function error exposes only persistence states and no raw provider content', async () => {
  const { service } = fixture([], { response: { data: null, error: {}, response: {
    json: async () => ({ error: 'private detail', user_message_state: 'saved', assistant_message_state: 'not_saved' }),
  } } });
  await assert.rejects(service.invoke({ conversation_id: id, request_id: randomUUID(), message: 'unit-test input', include_health_context: false }),
    error => error.userState === 'saved' && error.assistantState === 'not_saved' && !error.message.includes('private'));
});
test('transport failure is treated as unknown persistence and never retried', async () => {
  const { service, invocations } = fixture([], { throwInvoke: true });
  await assert.rejects(service.invoke({ conversation_id: id, request_id: randomUUID(), message: 'unit-test input', include_health_context: false }),
    error => error.userState === 'unknown');
  assert.equal(invocations.length, 1);
});
test('delete requires confirmed owned row and never deletes individual messages', async () => {
  const { service, queries } = fixture([{ data: [], error: null }]);
  await assert.rejects(service.remove(id));
  assert.equal(queries[0].table, 'ai_conversations');
  assert.ok(queries[0].operations.some(op => op[0] === 'eq' && op[1] === 'user_id' && op[2] === user));
});
