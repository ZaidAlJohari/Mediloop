import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import ts from 'typescript';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const core = await loadTypeScript(new URL('../src/i18n/core.ts', import.meta.url));
const { AR } = await loadTypeScript(new URL('../src/i18n/ar.ts', import.meta.url));
const lang = await loadTypeScript(new URL('../src/i18n/language-model.ts', import.meta.url));
const FSI = '⁨', LRI = '⁦', PDI = '⁩';

// Unused Expo template leftovers (not imported by any screen) are excluded; checked below.
const TEMPLATE = /src\/components\/(themed-|ui\/|hint-row|web-badge|animated-icon|external-link)|src\/app\/\+html|src\/hooks\/|src\/constants\//;
const files = ext => execSync(`git ls-files -co --exclude-standard "src/**/*.${ext}"`, { encoding: 'utf8' }).split('\n').filter(f => f && !TEMPLATE.test(f));
const PROPS = new Set(['title', 'label', 'accessibilityLabel', 'accessibilityHint', 'placeholder', 'subtitle', 'detail', 'action', 'message', 'addLabel', 'note', 'description']);
const ALLOWED = new Set(['MediLoop', 'Medi', 'Loop', 'Medi AI', 'MEDI AI', 'OpenStreetMap', 'OSM', 'ODbL', 'English']);
const letters = s => /[A-Za-z]{2,}/.test(s) && !ALLOWED.has(s.trim());

test('No hard-coded UI text: every JSX text, user-facing prop and rendered literal goes through tr()', () => {
  const found = [];
  for (const f of files('tsx')) {
    const src = ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const at = n => `${f}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText(src).slice(0, 70)}`;
    const visit = n => {
      if (ts.isJsxText(n) && letters(n.text.replace(/\s+/g, ' ').trim())) found.push(at(n));
      if (ts.isJsxAttribute(n) && PROPS.has(n.name.getText(src)) && n.initializer) {
        const init = n.initializer, e = ts.isJsxExpression(init) ? init.expression : init;
        if (e && (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) && letters(e.text)) found.push(at(n));
        if (e && (ts.isTemplateExpression(e) || (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken && /['"`][^'"`]*[A-Za-z]{2,}/.test(e.getText(src))))) found.push(at(n));
      }
      if (ts.isJsxExpression(n) && n.expression && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) {
        const e = n.expression;
        if ((ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) && letters(e.text)) found.push(at(n));
        if (ts.isConditionalExpression(e)) for (const b of [e.whenTrue, e.whenFalse]) if ((ts.isStringLiteral(b) || ts.isNoSubstitutionTemplateLiteral(b)) && letters(b.text)) found.push(at(n));
        if (ts.isTemplateExpression(e) && /[A-Za-z]{2,}/.test(e.head.text + e.templateSpans.map(s => s.literal.text).join(''))) found.push(at(n));
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  assert.deepEqual(found, [], 'wrap these in tr()');
  for (const f of execSync('git ls-files "src/components/themed-*" "src/components/hint-row.tsx" "src/components/web-badge.tsx" "src/components/animated-icon*" "src/components/external-link.tsx" "src/components/ui/*"', { encoding: 'utf8' }).split('\n').filter(Boolean)) {
    const name = f.replace(/^src\//, '@/').replace(/(\.web)?\.tsx?$/, '');
    assert.equal(execSync(`grep -rl "${name}'" src || true`, { encoding: 'utf8' }).split('\n').filter(x => x && !TEMPLATE.test(x)).length, 0, `${f} is used by the app, so it must be translated`);
  }
});
test('Arabic dictionary: complete, non-empty, placeholders match, and Arabic where it should be', () => {
  const latinOnly = new Set(['English', 'WHOOP', 'Apple Health', 'Health Connect', 'Medi AI', 'MEDI AI', 'Volunteers.ae', 'AB+', 'AB-', 'YYYY-MM-DD', '{metric} ({unit})', '{field}: {option}', '{service}: {number}', '{count} / {max} characters']);
  for (const [k, v] of Object.entries(AR)) {
    assert.ok(typeof v === 'string' && v.trim(), k);
    assert.deepEqual([...v.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort(), [...k.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort(), `placeholders: ${k}`);
    if (!latinOnly.has(k) && /[A-Za-z]{3,}/.test(k.replace(/\{\w+\}|MediLoop|Medi AI|OpenStreetMap|OSM|ODbL|PIN|PDF|JPEG|PNG|OCR|HTTPS|localhost|YYYY-MM-DD|HH:MM|HH:mm(:ss)?|mmHg|Vault|UAE|AB[+-]/g, '')))
      assert.match(v, /[؀-ۿ]/, `not translated: ${k}`);
  }
  // Medically careful wording is kept: the core disclaimers say "not a diagnosis".
  assert.equal(AR['General information, not a diagnosis.'], 'معلومات عامة وليست تشخيصاً.');
  assert.match(AR['Health information, not medical diagnosis.'], /ليست تشخيصاً/);
  assert.match(read('src/i18n/ar.ts'), /NEEDS NATIVE-SPEAKER REVIEW/);
});
test('Every value shown from a constant table has an Arabic entry', async () => {
  const load = p => loadTypeScript(new URL('../' + p, import.meta.url));
  const want = [];
  const chat = await load('src/features/medi-ai/chat-presentation.ts');
  for (const p of [...chat.STARTER_PROMPTS, ...chat.FOLLOW_UPS]) want.push(p.label, p.text);
  want.push(chat.ANSWER_FOOTER);
  const v2 = await load('src/features/medi-ai/chat-ui-model.ts');
  want.push(...v2.WAITING_STATUSES, v2.REPLYING_ANNOUNCEMENT, ...Object.values(v2.HISTORY_GROUP_LABELS));
  const model = await load('src/features/medi-ai/chat-model.ts'); want.push(...Object.values(model.LIMIT_MESSAGES), model.NO_REPLY_MESSAGE);
  const nearby = await load('src/features/nearby/nearby-data.ts'); want.push(...Object.values(nearby.CATEGORY_LABELS));
  const nstate = await load('src/features/nearby/nearby-state.ts'); for (const e of Object.values(nstate.NEARBY_ERRORS)) want.push(e.title, e.detail);
  const ux = await load('src/design/ux-model.ts'); for (const t of ux.PRIMARY_TABS) want.push(t.label); for (const s of ux.HEALTH_SOURCES) want.push(s.name, s.status);
  const hm = await load('src/types/health-measurement.ts'); for (const m of Object.values(hm.HEALTH_METRICS)) want.push(m.label);
  const vault = await load('src/features/vault/vault-model.ts'); want.push(...vault.CATEGORIES);
  const prep = await load('src/features/appointments/prep-model.ts'); want.push(...prep.SYMPTOM_OPTIONS, prep.DRAFT_INTRO);
  const prof = await load('src/features/profile/profile-validation.ts'); for (const o of [...prof.SEX_OPTIONS, ...prof.BLOOD_TYPE_OPTIONS]) if (/[a-z]{2}/.test(o.label)) want.push(o.label);
  const comm = await load('src/features/community/community-model.ts');
  for (const c of comm.UAE_CONTACTS) want.push(c.label);
  const vol = await load('src/features/community/volunteer-model.ts'); for (const e of vol.EMIRATES) want.push(e.label); want.push(...Object.values(vol.TYPE_LABELS));
  want.push('Near me', 'Closest to me', 'Show all opportunities', 'Distance', 'Type', 'Date', 'All types');
  for (const s of comm.VOLUNTEER_SOURCES) want.push(s.title, s.description, s.provenance);
  for (const s of ['ID card', 'Insurance card', 'List of current medicines', 'Upcoming', 'Completed', 'Cancelled', 'Copied', 'Copy failed. Try again.', 'New conversation', 'Manual']) want.push(s);
  const missing = [...new Set(want)].filter(k => !Object.hasOwn(AR, k));
  assert.deepEqual(missing, []);
});
test('tr(): language switch, placeholders, and direction isolation for numbers, phones and names', () => {
  core.setLanguage('en');
  assert.equal(core.tr('Call {name} on {phone}?', { name: 'Sara', phone: '+971 50 000 0000' }), 'Call Sara on +971 50 000 0000?');
  core.setLanguage('ar');
  const ar = core.tr('Call {name} on {phone}?', { name: 'Sara', phone: '+971 50 000 0000' });
  assert.ok(ar.includes(FSI + '+971 50 000 0000' + PDI), 'phone stays left-to-right inside Arabic');
  assert.match(ar, /^الاتصال/); assert.equal(core.isRTL(), true);
  assert.equal(core.ltr('120 / 80 mmHg'), LRI + '120 / 80 mmHg' + PDI);
  assert.equal(core.trValue('Lab Results'), 'نتائج المختبر'); assert.equal(core.trValue('My own label'), 'My own label');
  core.setLanguage('en'); assert.equal(core.ltr('5'), '5'); assert.equal(core.isRTL(), false);
});
test('Language preference: System by default, follows the device; Arabic only for Arabic locales', () => {
  assert.equal(lang.parseLanguagePreference(null), 'system'); assert.equal(lang.parseLanguagePreference('fr'), 'system'); assert.equal(lang.parseLanguagePreference('ar'), 'ar');
  assert.equal(lang.resolveLanguage('system', ['ar']), 'ar'); assert.equal(lang.resolveLanguage('system', ['ar-AE']), 'ar');
  assert.equal(lang.resolveLanguage('system', ['en-AE', 'ar']), 'en'); assert.equal(lang.resolveLanguage('system', []), 'en');
  assert.equal(lang.resolveLanguage('en', ['ar']), 'en');
  const provider = read('src/i18n/provider.tsx');
  assert.match(provider, /try \{ const stored = parsePreference\(await AsyncStorage\.getItem\(LANGUAGE_STORAGE_KEY\)\)/);
  assert.match(provider, /AsyncStorage\.setItem\(LANGUAGE_STORAGE_KEY, next\)\.catch/);
  assert.match(provider, /document\.documentElement\.dir = rtl \? 'rtl' : 'ltr'/); assert.match(provider, /I18nManager\.forceRTL\(rtl\)/);
  assert.match(provider, /direction: rtl \? 'rtl' : 'ltr'/);
  assert.match(read('src/components/profile/profile-editor.tsx'), /<LanguageSetting \/>/);
  const plugin = JSON.parse(read('app.json')).expo.plugins.find(p => Array.isArray(p) && p[0] === 'expo-localization')[1];
  assert.equal(plugin.supportsRTL, true); assert.deepEqual(plugin.supportedLocales, ['en', 'ar']);
});
test('Dates in Arabic: month and weekday names, ص/م, Arabic comma, Western digits', async () => {
  const f = await loadTypeScript(new URL('../src/lib/format-date.ts', import.meta.url));
  // format-date has its own copy of the i18n core inlined by the loader; switch it via its import.
  const fcore = await loadTypeScript(new URL('../src/i18n/core.ts', import.meta.url));
  fcore.setLanguage('en');
  assert.equal(f.formatDateTime(new Date(2026, 10, 9, 7, 0)), '9 Nov 2026, 7:00 AM');
  assert.match(read('src/lib/format-date.ts'), /'نوفمبر'/); assert.match(read('src/lib/format-date.ts'), /'ص' : 'م'/);
});
test('Layout mirrors in Arabic: no physical left/right styles; directional icons flip', () => {
  const offenders = files('tsx').filter(f => /(margin|padding)(Left|Right)\b|[^a-zA-Z](left|right): |textAlign: ?'(left|right)'|border(Left|Right)/.test(read(f)));
  assert.deepEqual(offenders, []);
  const prim = read('src/design/primitives.tsx');
  assert.match(prim, /isRTL\(\) && DIRECTIONAL_ICONS\.has\(name\) \? \{ transform: \[\{ scaleX: -1 \}\] \}/);
  for (const n of ['arrow-left', 'arrow-right', 'chevron-right', 'arrow-up-left', 'corner-down-left']) assert.match(prim, new RegExp(`'${n}'`));
});
test('Medi AI replies in the UI language via ?lang= (body schema unchanged, so old and new versions interoperate)', async () => {
  const backend = await loadTypeScript(new URL('../supabase/functions/medi-ai/backend.ts', import.meta.url));
  assert.equal(backend.parseLanguage('ar'), 'ar'); assert.equal(backend.parseLanguage('fr'), 'en'); assert.equal(backend.parseLanguage(null), 'en');
  const en = backend.modelRequest([], 'hi'), ar = backend.modelRequest([], 'hi', 'ar');
  assert.equal(en.systemInstruction.parts[0].text, backend.INSTRUCTIONS);
  assert.ok(ar.systemInstruction.parts[0].text.startsWith(backend.INSTRUCTIONS), 'all safety rules kept');
  assert.match(ar.systemInstruction.parts[0].text, /Modern Standard Arabic/); assert.match(ar.systemInstruction.parts[0].text, /معلومات عامة وليست تشخيصاً/);
  const ok = { conversation_id: '00000000-0000-4000-8000-000000000001', request_id: '00000000-0000-4000-8000-000000000002', message: 'hi', include_health_context: false };
  assert.doesNotThrow(() => backend.validateRequest(ok));
  assert.throws(() => backend.validateRequest({ ...ok, language: 'ar' }), 'language never travels in the body');
  assert.match(read('src/features/medi-ai/chat-service.ts'), /functions\.invoke\('medi-ai\?lang=' \+ getLanguage\(\)/);
});
test('Arabic name for the Health Passport is "الجواز الصحي" everywhere (not "جواز السفر الصحي")', () => {
  const values = Object.values(AR).join('\n');
  assert.doesNotMatch(values, /جواز السفر|جواز سفر|جوازات السفر/);
  assert.equal(AR['Health Passport'], 'الجواز الصحي'); assert.match(AR['Shared Health Passport'], /جواز صحي/);
});

test('QA: messages put into state are translated before they are shown (sign-up confirmation, Prep "Saved.")', () => {
  // These reached the screen as raw English in Arabic: they bypassed tr() in a setState / default parameter.
  const form = read('src/components/auth/auth-form.tsx');
  assert.match(form, /setNotice\(tr\('Check your inbox for a confirmation email\./);
  assert.ok(Object.hasOwn(AR, 'Check your inbox for a confirmation email. Confirm your address, then return to MediLoop to log in. If you already have an account, log in instead.'));
  assert.ok(Object.hasOwn(AR, 'Saved.'));
  const offenders = execSync(`grep -rnE "set[A-Z][A-Za-z]*\\\\('[A-Z][a-z][^']{6,}'\\\\)" src || true`, { encoding: 'utf8' })
    .split('\n').filter(l => l && !/set(Filter|Phase|Status|Mode|Tab|Step|View)\(/.test(l));
  assert.deepEqual(offenders, [], 'no English sentence set straight into state');
});
