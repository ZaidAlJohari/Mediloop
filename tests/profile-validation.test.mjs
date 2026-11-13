import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './load-typescript.mjs';

const { profileToDraft, validateProfile, SEX_OPTIONS, BLOOD_TYPE_OPTIONS } =
  await loadTypeScript(new URL('../src/features/profile/profile-validation.ts', import.meta.url));
const { profileErrorMessage, reportProfileFailure } =
  await loadTypeScript(new URL('../src/features/profile/profile-errors.ts', import.meta.url));
const today = '2026-10-02';
const check = (changes) => validateProfile({ ...profileToDraft(null), ...changes }, today);
const invalid = (field, value) => {
  const result = check({ [field]: value });
  assert.equal(result.valid, false);
  assert.ok(result.errors[field]);
};

test('unknown profile fields round-trip as blank inputs and null values', () => {
  const draft = profileToDraft(null);
  assert.ok(Object.values(draft).every((value) => value === ''));
  const result = validateProfile(draft, today);
  assert.equal(result.valid, true);
  assert.ok(Object.values(result.fields).every((value) => value === null));
});
test('normalization trims names and does not accept injected identity fields', () => {
  const result = check({ full_name: '  A  ', id: 'not-accepted', created_at: 'not-accepted' });
  assert.equal(result.valid, true);
  assert.equal(result.fields.full_name, 'A');
  assert.equal('id' in result.fields, false);
  assert.equal('created_at' in result.fields, false);
});
test('full name limit matches PostgreSQL Unicode character counting', () => {
  assert.equal(check({ full_name: 'a'.repeat(160) }).valid, true);
  invalid('full_name', 'a'.repeat(161));
  assert.equal(check({ full_name: '𐐀'.repeat(160) }).valid, true);
  invalid('full_name', '𐐀'.repeat(161));
});
test('date validation rejects impossible dates and future dates without timezone rollover', () => {
  for (const value of ['2023-02-29','2024-02-30','2024-04-31','0000-01-01','2024-00-01','2024-13-01','2024-01-00','02/03/2000','2026-10-03']) {
    invalid('date_of_birth', value);
  }
  for (const value of ['2000-02-29','2024-02-29','0001-01-01','2026-10-02']) {
    assert.equal(check({ date_of_birth: value }).valid, true);
  }
  invalid('date_of_birth', '1900-02-29');
});
test('measurements accept bounds and decimals, reject zero, overflow and non-decimal input', () => {
  for (const [field, max] of [['height_cm',300],['weight_kg',1000]]) {
    for (const value of ['0','-1','NaN','Infinity','1e2','1.234',String(max+0.01)]) invalid(field,value);
    for (const value of ['0.01', String(max), '1,25']) assert.equal(check({[field]:value}).valid,true);
  }
  assert.equal(check({height_cm:'1,25'}).fields.height_cm,1.25);
});
test('enum fields only accept the database options or null', () => {
  for(const option of SEX_OPTIONS) assert.equal(check({sex:option.value}).valid,true);
  for(const option of BLOOD_TYPE_OPTIONS) assert.equal(check({blood_type:option.value}).valid,true);
  invalid('sex','unknown');
  invalid('blood_type','unknown');
  invalid('blood_type','a+');
});
test('existing numeric and null values populate without invented defaults', () => {
  const fields = {full_name:null,date_of_birth:null,sex:null,height_cm:12.34,weight_kg:null,blood_type:null};
  const draft=profileToDraft(fields);
  assert.equal(draft.height_cm,'12.34');
  assert.equal(draft.weight_kg,'');
  assert.deepEqual(validateProfile(draft,today).fields,fields);
});
test('UI errors and development metadata never reveal backend contents', () => {
  const failure={message:'PRIVATE_BACKEND_CONTENT',details:'PRIVATE_PROFILE_DATA',code:'42501',status:403};
  assert.ok(!profileErrorMessage(failure,'save').includes('PRIVATE'));
  assert.match(profileErrorMessage(new TypeError('PRIVATE_URL'),'load'),/internet connection/);
  const original=console.warn;
  const previous=globalThis.__DEV__;
  let logged='';
  globalThis.__DEV__=true;
  console.warn=(...args)=>{logged=JSON.stringify(args);};
  try{reportProfileFailure('save',failure);}finally{console.warn=original;globalThis.__DEV__=previous;}
  assert.ok(logged.includes('42501'));
  assert.ok(!logged.includes('PRIVATE'));
});

test('QA: "today" for the date of birth is the local calendar date, not the UTC date (UAE 00:00–04:00)', async () => {
  const previous = process.env.TZ;
  process.env.TZ = 'Asia/Dubai';
  try {
    const m = await import('./load-typescript.mjs').then(l => l.loadTypeScript(new URL('../src/features/profile/profile-validation.ts', import.meta.url)));
    const earlyMorning = new Date('2026-11-13T21:30:00Z'); // 01:30 on 14 Nov in Dubai; UTC is still 13 Nov
    assert.equal(m.localToday(earlyMorning), '2026-11-14');
    assert.notEqual(earlyMorning.toISOString().slice(0, 10), '2026-11-14', 'the old UTC rule gave the previous day');
    const draft = { ...m.profileToDraft(null), date_of_birth: '2026-11-14' };
    assert.equal(m.validateProfile(draft, m.localToday(earlyMorning)).valid, true, 'born "today" (local) is not in the future');
    assert.equal(m.validateProfile({ ...draft, date_of_birth: '2026-11-15' }, m.localToday(earlyMorning)).valid, false);
    const { readFileSync } = await import('node:fs');
    assert.match(readFileSync(new URL('../src/features/profile/profile-validation.ts', import.meta.url), 'utf8'), /today = localToday\(\),/);
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
