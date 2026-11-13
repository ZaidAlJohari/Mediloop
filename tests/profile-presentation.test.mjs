import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { loadTypeScript } from './load-typescript.mjs';
const presentation = await loadTypeScript(new URL('../src/features/profile/profile-presentation.ts', import.meta.url));
const validation = await loadTypeScript(new URL('../src/features/profile/profile-validation.ts', import.meta.url));
const errors = await loadTypeScript(new URL('../src/features/profile/profile-errors.ts', import.meta.url));
const i18n = await loadTypeScript(new URL('../src/i18n/core.ts', import.meta.url));
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('production Profile offers exactly Male and Female without a default rewrite', () => {
  assert.deepEqual(presentation.PROFILE_SEX_OPTIONS, [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]);
  const ui = read('src/components/profile/profile-editor.tsx');
  assert.match(ui, /value={draft.sex} options={PROFILE_SEX_OPTIONS}/);
  assert.doesNotMatch(ui, /options={SEX_OPTIONS}|edit\('sex',\s*'male'\)/);
});
test('legacy sex is identified safely; blank and current selections need no legacy notice', () => {
  assert.equal(presentation.hasLegacySex('intersex'), true);
  assert.equal(presentation.hasLegacySex('unexpected'), true);
  for (const value of ['', 'male', 'female']) assert.equal(presentation.hasLegacySex(value), false);
});
const fields = { full_name: 'Fixture', date_of_birth: '2000-02-29', sex: 'intersex', height_cm: 170.25, weight_kg: 65.5, blood_type: 'AB+' };
test('editing another field preserves legacy sex and every other profile field', () => {
  const draft = validation.profileToDraft(fields);
  draft.full_name = 'Edited fixture';
  assert.deepEqual(validation.validateProfile(draft).fields, { ...fields, full_name: 'Edited fixture' });
});
test('only explicit selection replaces a legacy sex value', () => {
  for (const option of presentation.PROFILE_SEX_OPTIONS) {
    const draft = validation.profileToDraft(fields);
    draft.sex = option.value;
    assert.deepEqual(validation.validateProfile(draft).fields, { ...fields, sex: option.value });
  }
});
test('profile service saves all fields under verified identity and reloads server result', async () => {
  let row;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'verified-owner' } }, error: null }) },
    from(table) {
      assert.equal(table, 'profiles');
      return {
        upsert(payload) { row = { ...payload, updated_at: 'server-timestamp' }; return { select: () => ({ single: async () => ({ data: row, error: null }) }) }; },
        select() { return { eq(column, owner) { assert.equal(column, 'id'); assert.equal(owner, 'verified-owner'); return { maybeSingle: async () => ({ data: row, error: null }) }; } }; },
      };
    },
  };
  const exports = {};
  const code = ts.transpileModule(read('src/features/profile/profile-service.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require: name => {
    if (name === '@/lib/supabase') return { getSupabase: () => client, getDataClient: () => client };
    if (name === './profile-validation') return validation;
    if (name === './profile-errors') return errors;
    if (name === '@/i18n') return i18n;
    throw new Error('Unexpected dependency');
  } });
  const saved = await exports.saveProfile(fields);
  assert.equal(saved.sex, 'intersex');
  assert.equal(saved.id, 'verified-owner');
  for (const key of Object.keys(fields)) assert.equal(saved[key], fields[key]);
  assert.equal(await exports.fetchProfile(), saved);
});
test('external sources remain honest and Health Connect is excluded on iOS', async () => {
  const { HEALTH_SOURCES } = await loadTypeScript(new URL('../src/design/ux-model.ts', import.meta.url));
  for (const source of HEALTH_SOURCES.filter(source => source.name !== 'Manual entry')) {
    assert.equal(source.available, false);
    assert.equal(source.status, 'Not connected');
  }
  assert.match(read('src/design/health-sources.tsx'), /source.name !== 'Health Connect' \|\| Platform.OS !== 'ios'/);
});