// In-app account deletion: model, client call, Profile UI and legal pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FunctionsHttpError, FunctionsFetchError } from '@supabase/supabase-js';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/features/account/delete-account-model.ts', import.meta.url));

test('Step 2 unlocks only for DELETE; outcomes map to clear, distinct reasons', () => {
  for (const ok of ['DELETE', ' delete ', 'Delete']) assert.equal(m.confirmationMatches(ok), true, ok);
  for (const bad of ['', 'DELET', 'DELETE ME', 'yes', 'حذف']) assert.equal(m.confirmationMatches(bad), false, bad);
  assert.deepEqual(m.deletionOutcome(200, { deleted: true, files_deleted: 2 }), { ok: true });
  assert.deepEqual(m.deletionOutcome(200, {}), { ok: false, reason: 'unreachable' }, 'success must be explicit');
  assert.equal(m.deletionOutcome(429, { error: 'rate_limited' }).reason, 'rate_limited');
  assert.equal(m.deletionOutcome(401, { error: 'unauthorized' }).reason, 'signed_out');
  assert.equal(m.deletionOutcome(503, { error: 'storage_cleanup_failed' }).reason, 'partial');
  assert.equal(m.deletionOutcome(503, { error: 'account_delete_failed' }).reason, 'files_deleted_account_kept');
  assert.equal(m.deletionOutcome(404, null).reason, 'not_available', 'function not deployed yet');
  assert.equal(m.deletionOutcome(0, null).reason, 'unreachable');
  assert.equal(m.CONFIRM_PHRASE, 'DELETE');
});

test('The client sends only {confirm:"DELETE"} to delete-account and reads the error body', async () => {
  const api = await loadTypeScript(new URL('../src/features/account/delete-account-api.ts', import.meta.url));
  const calls = [];
  const db = respond => ({ functions: { invoke: async (name, options) => { calls.push({ name, options }); return respond(); } } });
  assert.deepEqual(await api.requestAccountDeletion(db(() => ({ data: { deleted: true }, error: null }))), { ok: true });
  assert.deepEqual(calls[0], { name: 'delete-account', options: { body: { confirm: 'DELETE' } } });
  const http = (status, body) => ({ data: null, error: new FunctionsHttpError(new Response(JSON.stringify(body), { status })) });
  assert.equal((await api.requestAccountDeletion(db(() => http(429, { error: 'rate_limited' })))).reason, 'rate_limited');
  assert.equal((await api.requestAccountDeletion(db(() => http(404, { message: 'Requested function was not found' })))).reason, 'not_available');
  assert.equal((await api.requestAccountDeletion(db(() => ({ data: null, error: new FunctionsFetchError('offline') })))).reason, 'unreachable');
  const foreign = { status: 503, json: async () => ({ error: 'storage_cleanup_failed' }) };
  assert.equal((await api.requestAccountDeletion(db(() => ({ data: null, error: Object.assign(new Error('x'), { context: foreign }) })))).reason, 'partial', 'response from another fetch implementation');
  assert.equal((await api.requestAccountDeletion(db(() => { throw new Error('boom'); }))).reason, 'unreachable');
});

test('Profile: a destructive "Delete account" with two steps (explain, then type DELETE), then sign-out', () => {
  const ui = read('src/features/account/delete-account-section.tsx'), profile = read('src/components/profile/profile-editor.tsx');
  assert.match(profile, /<DeleteAccountSection disabled=\{saving \|\| signingOut\} \/>/);
  assert.ok(profile.indexOf("tr('Sign Out')") < profile.indexOf('<DeleteAccountSection'), 'below Sign Out, in Privacy / Account');
  assert.match(ui, /title=\{tr\('Delete account'\)\} icon="trash-2" destructive/);
  const explain = ui.indexOf("step === 'explain'"), confirm = ui.indexOf("(step === 'confirm' || step === 'deleting')");
  assert.ok(explain > 0 && confirm > explain, 'step 1 then step 2');
  assert.match(ui, /everything in it: your profile, health readings, appointments and preparation notes, Medi AI conversations, Health Passport and its share links, Care Circle connections, and every file in your Medical Vault\./);
  assert.match(ui, /This cannot be undone/);
  assert.match(ui, /disabled=\{!confirmationMatches\(typed\)\} onPress=\{\(\) => void remove\(\)\}/, 'final button only after typing DELETE');
  assert.match(ui, /if \(!userId \|\| !confirmationMatches\(typed\)\) return;/);
  assert.match(ui, /if \(outcome\.ok\) \{ await clearLocalAccountData\(userId\); setStep\('done'\); return; \}/);
  assert.match(ui, /const finish = \(\) => \{ setStep\('closed'\); void signOut\(\); \};/, 'signs out locally (also clears reminders)');
  assert.match(read('src/features/auth/auth-provider.tsx'), /await clearAllReminders\(\)\.catch\(\(\) => \{\}\);\n\s+const \{ error \} = await getSupabase\(\)\.auth\.signOut\(\{ scope: 'local' \}\);/);
  assert.doesNotMatch(ui + read('src/features/account/delete-account-api.ts') + read('src/features/account/delete-account-local.ts'), /console\.|sb_secret|SUPABASE_SECRET/);
  assert.match(read('src/features/account/delete-account-local.ts'), /AsyncStorage\.multiRemove\(\[setupKey\(userId\), VOICE_CONSENT_KEY\]\)/);
});

test('Privacy Policy and Terms say accounts can be deleted in Profile, in English and Arabic', () => {
  const privacy = read('public/privacy.html'), terms = read('public/terms.html');
  for (const page of [privacy, terms]) {
    assert.match(page, /<strong>Profile → Delete account<\/strong>/);
    assert.match(page, /<strong>الملف الشخصي ← حذف الحساب<\/strong>/);
  }
  assert.match(privacy, /every file in your Medical Vault\. It cannot be undone\./);
  assert.match(privacy, /وكل ملف في خزنتك الطبية\. ولا يمكن التراجع عن ذلك\./);
  assert.doesNotMatch(privacy + terms, /ask us to delete your account|لطلب حذف حسابك|وطلب حذف حسابك/, 'no longer email-only');
});
