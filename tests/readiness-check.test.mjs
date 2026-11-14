// Health Readiness Check: model, scoring parity (app / SQL / email), public routing, submit API,
// unsubscribe tokens, SMTP client (scripted fake server), readiness-email and readiness-unsubscribe
// handlers, email content and privacy page. No network, no real email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const content = await loadTypeScript(new URL('../supabase/functions/readiness-email/content.ts', import.meta.url));
const smtp = await loadTypeScript(new URL('../supabase/functions/readiness-email/smtp.ts', import.meta.url));
const email = await loadTypeScript(new URL('../supabase/functions/readiness-email/handler.ts', import.meta.url));
const unsub = await loadTypeScript(new URL('../supabase/functions/readiness-unsubscribe/handler.ts', import.meta.url));
const token = await loadTypeScript(new URL('../supabase/functions/_shared/readiness-token.ts', import.meta.url));

const ZERO = { blood_group: 'no', medications: 'no', lab_results: 'unknown', questions: 'never', emergency_info: 'no', checkup: 'long_ago' };
const TOP = { blood_group: 'sure', medications: 'none', lab_results: 'one_place', questions: 'always', emergency_info: 'yes', checkup: 'recent' };
const ID = '0f8e7d6c-5b4a-4321-8fed-cba987654321';
const SECRET = 'u'.repeat(40), CRON = 'c'.repeat(40);

// ---------- Scoring (the website computes its own score; the SQL trigger recomputes it) ----------
test('Scoring parity: SQL trigger points and email function points are identical; score = points / 12 × 100', () => {
  const sql = JSON.parse(read('supabase/migrations/20261117000100_readiness_responses.sql').match(/select '(\{[^']+\})'::jsonb/)[1]);
  assert.deepEqual(sql, content.POINTS);
  assert.deepEqual(Object.keys(content.POINTS), ['blood_group', 'medications', 'lab_results', 'questions', 'emergency_info', 'checkup']);
  assert.equal(content.scoreFrom(ZERO), 0); assert.equal(content.scoreFrom(TOP), 100);
  assert.equal(content.scoreFrom({ ...ZERO, medications: 'none', questions: 'sometimes', blood_group: 'think' }), 33);
  assert.equal(content.scoreFrom({ ...TOP, checkup: 'bogus' }), null);
});
test('Labels and weakest answers (lowest points first, then question order, max 3)', () => {
  for (const [v, l] of [[100, 'Very ready'], [80, 'Very ready'], [79, 'Partly ready'], [60, 'Partly ready'], [59, 'Not ready yet'], [0, 'Not ready yet']]) assert.equal(content.labelFor(v, 'en'), l, String(v));
  const answers = { ...TOP, blood_group: 'think', lab_results: 'unknown', questions: 'sometimes', checkup: 'long_ago' };
  assert.deepEqual(content.weakest(answers), ['lab_results', 'checkup', 'blood_group']);
  assert.deepEqual(content.weakest(TOP), []);
});
test('No app screens for the Readiness Check (it lives on the marketing website)', async () => {
  const { existsSync } = await import('node:fs');
  for (const f of ['src/app/check.tsx', 'src/app/unsubscribe.tsx', 'src/features/readiness']) assert.equal(existsSync(new URL('../' + f, import.meta.url)), false, f);
  assert.doesNotMatch(read('src/app/_layout.tsx'), /name="check"|name="unsubscribe"/);
});

// ---------- Tokens ----------
test('Unsubscribe tokens: round-trip, tamper-proof, secret-bound', async () => {
  const t = await token.signUnsubscribe(ID, SECRET);
  assert.match(t, token.TOKEN);
  assert.equal(await token.verifyUnsubscribe(t, SECRET), ID);
  assert.equal(await token.verifyUnsubscribe(t, 'x'.repeat(40)), null, 'other secret');
  const other = await token.signUnsubscribe('11111111-1111-4111-8111-111111111111', SECRET);
  assert.equal(await token.verifyUnsubscribe(other.split('.')[0] + '.' + t.split('.')[1], SECRET), null, 'signature of another id');
  assert.equal(await token.verifyUnsubscribe(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'), SECRET), null);
  for (const bad of [null, '', 'abc', t + 'x', 42]) assert.equal(await token.verifyUnsubscribe(bad, SECRET), null);
});

// ---------- SMTP (scripted fake Gmail) ----------
function fakeSmtp({ rcptCode = 250, authCode = 235, dropAfterData = false } = {}) {
  const enc = new TextEncoder(), dec = new TextDecoder();
  let push, inData = false, buf = '', closed = false;
  const log = [], messages = [];
  const readable = new ReadableStream({ start(c) { push = c; c.enqueue(enc.encode('220 smtp.gmail.com ESMTP\r\n')); } });
  const say = s => { if (!closed) push.enqueue(enc.encode(s)); };
  const writable = new WritableStream({ write(chunk) {
    buf += dec.decode(chunk);
    for (;;) {
      if (inData) {
        const end = buf.indexOf('\r\n.\r\n'); if (end < 0) return;
        messages.push(buf.slice(0, end)); buf = buf.slice(end + 5); inData = false;
        if (dropAfterData) { closed = true; push.close(); return; }
        say('250 2.0.0 OK queued\r\n'); continue;
      }
      const i = buf.indexOf('\r\n'); if (i < 0) return;
      const line = buf.slice(0, i); buf = buf.slice(i + 2); log.push(line);
      if (line.startsWith('EHLO')) say('250-smtp.gmail.com at your service\r\n250-AUTH LOGIN PLAIN\r\n250 SMTPUTF8\r\n');
      else if (line.startsWith('AUTH PLAIN')) say(`${authCode} auth\r\n`);
      else if (line.startsWith('MAIL FROM')) say('250 OK\r\n');
      else if (line.startsWith('RCPT TO')) say(`${line.includes('bad@') ? 550 : rcptCode} rcpt\r\n`);
      else if (line === 'DATA') { inData = true; say('354 go ahead\r\n'); }
      else if (line === 'RSET') say('250 OK\r\n');
      else if (line === 'QUIT') { say('221 bye\r\n'); }
    }
  } });
  return { conn: { readable, writable, close() { if (!closed) { closed = true; try { push.close(); } catch { /* */ } } } }, log, messages };
}
test('SMTP: EHLO, AUTH PLAIN, MAIL/RCPT/DATA with dot-stuffing, QUIT', async () => {
  const f = fakeSmtp();
  const s = new smtp.SmtpSession(f.conn, 2000);
  await s.open('mediloopuae@gmail.com', 'app pass word');
  await s.send('mediloopuae@gmail.com', 'sara@example.com', 'Subject: x\r\n\r\n.hidden line\r\nok');
  await s.quit();
  assert.deepEqual(f.log.map(l => l.split(' ')[0]), ['EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT']);
  assert.equal(Buffer.from(f.log[1].split(' ')[2], 'base64').toString(), '\0mediloopuae@gmail.com\0app pass word');
  assert.equal(f.messages[0], 'Subject: x\r\n\r\n..hidden line\r\nok');
});
test('SMTP: auth failure throws with the code only (no credentials); CR/LF in addresses refused', async () => {
  const f = fakeSmtp({ authCode: 535 });
  const s = new smtp.SmtpSession(f.conn, 2000);
  const err = await s.open('u@gmail.com', 'SECRET-PASS').catch(e => e);
  assert.ok(err instanceof smtp.SmtpError); assert.equal(err.code, 535); assert.doesNotMatch(String(err.message), /SECRET|u@gmail/);
  const g = fakeSmtp(); const t = new smtp.SmtpSession(g.conn, 2000); await t.open('u', 'p');
  await assert.rejects(t.send('a@b.c', 'x@y.z\r\nRCPT TO:<evil@x.y>', 'm'), /address/);
});

// ---------- readiness-email handler ----------
const ENV = { SUPABASE_URL: 'https://db.example', SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_test' }),
  READINESS_CRON_SECRET: CRON, READINESS_UNSUBSCRIBE_SECRET: SECRET, GMAIL_USER: 'mediloopuae@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' };
const PENDING = [
  { id: ID, name: 'Sara Ahmed', email: 'sara@example.com', lang: 'en', answers: { ...ZERO, blood_group: 'sure', medications: 'none' }, score: 33 },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Bad', email: 'bad@example.com', lang: 'en', answers: ZERO, score: 0 },
  { id: '33333333-3333-4333-8333-333333333333', name: 'مريم', email: 'maryam@example.ae', lang: 'ar', answers: { ...TOP, lab_results: 'scattered', checkup: 'long_ago', questions: 'never' }, score: 58 },
];
const FOLLOWUPS = [
  { id: '44444444-4444-4444-8444-444444444444', name: 'Omar', email: 'omar@example.com', lang: 'en', answers: TOP, score: 100, step: 1 },
  { id: '55555555-5555-4555-8555-555555555555', name: 'Lina', email: 'lina@example.com', lang: 'en', answers: TOP, score: 92, step: 3 },
];
const fill = (n, prefix, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `${String(i).padStart(8, '0')}-0000-4000-8000-${(prefix === 'r' ? 'a' : 'b').repeat(12)}`,
  name: 'P' + i, email: `${prefix}${i}@example.com`, lang: 'en', answers: ZERO, score: 0, ...extra }));
function emailSetup({ env = ENV, smtpOpts, pending = PENDING, followups = [] } = {}) {
  const calls = [], f = fakeSmtp(smtpOpts); let connected = 0;
  const handler = email.createHandler({ env: n => env[n], now: () => new Date('2026-11-14T16:00:00Z'), uuid: () => 'uuid-' + calls.length,
    connect: async (host, port) => { connected++; assert.equal(host, 'smtp.gmail.com'); assert.equal(port, 465); return f.conn; },
    fetch: async (url, init) => { const name = url.split('/').pop(), body = JSON.parse(init.body); calls.push({ name, body, headers: init.headers });
      const out = name === 'readiness_pending' ? pending.slice(0, body.p_limit) : name === 'readiness_followups_due' ? followups.slice(0, body.p_limit) : name === 'readiness_cleanup' ? 0 : true;
      return new Response(JSON.stringify(out)); } });
  return { handler, calls, f, connections: () => connected };
}
const cronPost = (body = {}, secret = CRON) => new Request('https://fn.example/readiness-email', { method: 'POST', headers: { 'x-readiness-cron': secret }, body: JSON.stringify(body) });
test('Email function: only the cron secret can run it', async () => {
  const { handler, calls } = emailSetup();
  for (const req of [cronPost({}, 'wrong'), cronPost({}, ''), new Request('https://fn.example/x', { method: 'POST', body: '{}' })])
    assert.equal((await handler(req)).status, 401);
  assert.equal((await handler(new Request('https://fn.example/x'))).status, 405);
  assert.equal((await emailSetup({ env: { ...ENV, READINESS_CRON_SECRET: 'short' } }).handler(cronPost({}, 'short'))).status, 401, 'weak secret refused');
  assert.equal(calls.length, 0);
});
test('Email function: dry run masks names and emails, lists results and follow-ups, sends/marks/deletes nothing', async () => {
  const { handler, calls, connections } = emailSetup({ followups: FOLLOWUPS });
  const body = await (await handler(cronPost({ dry_run: true }))).json();
  assert.equal(body.dry_run, true); assert.equal(body.count, 5); assert.equal(body.cap, 100);
  assert.deepEqual(body.would_send[0], { kind: 'result', version: 'get_ready', name: 'S***', email: 's***@e***.com', lang: 'en', score: 33, label: 'Not ready yet',
    weakest: ['lab_results', 'questions', 'emergency_info'], subject: 'Your Health Readiness result: 33%', sendable: true });
  assert.equal(body.would_send[2].subject, 'نتيجة جاهزيتك الصحية: 58%');
  assert.deepEqual(body.would_send[3], { kind: 'followup', step: 1, name: 'O***', email: 'o***@e***.com', lang: 'en', score: 100, subject: 'Your 5-minute Health Passport', sendable: true });
  assert.equal(body.would_send[4].subject, 'One list worth keeping up to date');
  const text = JSON.stringify(body);
  for (const secret of ['Sara Ahmed', 'sara@example.com', 'maryam', 'Ahmed', 'Omar', 'lina@']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(calls.map(c => c.name), ['readiness_pending', 'readiness_followups_due']); assert.equal(connections(), 0);
});
test('Email function: sends results and follow-ups, records only successes, skips a rejected recipient and carries on', async () => {
  const { handler, calls, f } = emailSetup({ followups: FOLLOWUPS });
  const body = await (await handler(cronPost())).json();
  assert.deepEqual(body, { sent: 4, failed: 1, skipped: 0, marked: 4, results: 2, followups: 2, queued: 5 });
  assert.deepEqual(calls.map(c => c.name), ['readiness_cleanup', 'readiness_pending', 'readiness_followups_due', 'readiness_mark_emailed', 'readiness_mark_emailed', 'readiness_mark_followup', 'readiness_mark_followup']);
  assert.deepEqual(calls.filter(c => c.name === 'readiness_mark_emailed').map(c => c.body.p_id), [ID, PENDING[2].id], 'bad@ not marked: retried next run');
  assert.deepEqual(calls.filter(c => c.name === 'readiness_mark_followup').map(c => c.body), [{ p_id: FOLLOWUPS[0].id, p_step: 1 }, { p_id: FOLLOWUPS[1].id, p_step: 3 }]);
  assert.equal(calls[0].headers.apikey, 'sb_secret_test');
  assert.ok(f.log.includes('RSET'), 'reset after the 550'); assert.equal(f.messages.length, 4);
  assert.match(f.messages[0], /^From: MediLoop <mediloopuae@gmail\.com>\r\nTo: <sara@example\.com>\r\nSubject: Your Health Readiness result: 33%/);
  assert.match(f.messages[2], /To: <omar@example\.com>\r\nSubject: Your 5-minute Health Passport/);
  assert.doesNotMatch(JSON.stringify(body), /abcd efgh|sara/);
});
test('Email function: at most 100 emails per run, result emails first; the rest wait for the next run', async () => {
  let s = emailSetup({ pending: fill(130, 'r'), followups: fill(20, 'f', { step: 1 }) });
  let body = await (await s.handler(cronPost({ dry_run: true }))).json();
  assert.equal(body.count, 100); assert.ok(body.would_send.every(w => w.kind === 'result'));
  assert.equal(s.calls.find(c => c.name === 'readiness_pending').body.p_limit, 100);
  assert.equal(s.calls.some(c => c.name === 'readiness_followups_due'), false, 'no room left for follow-ups');
  s = emailSetup({ pending: fill(70, 'r'), followups: fill(50, 'f', { step: 2 }) });
  body = await (await s.handler(cronPost({ dry_run: true }))).json();
  assert.equal(body.count, 100); assert.equal(body.would_send.filter(w => w.kind === 'followup').length, 30);
  assert.equal(s.calls.find(c => c.name === 'readiness_followups_due').body.p_limit, 30);
  s = emailSetup({ pending: fill(70, 'r'), followups: fill(50, 'f', { step: 2 }) });
  body = await (await s.handler(cronPost())).json();
  assert.equal(body.sent, 100); assert.equal(s.f.messages.length, 100);
});
test('Email function: a row that cannot be built is skipped and the run continues', async () => {
  const body = await (await emailSetup({ pending: [{ ...PENDING[0], id: 'not-a-uuid' }, PENDING[2]] }).handler(cronPost())).json();
  assert.equal(body.skipped, 1); assert.equal(body.sent, 1);
});
test('Email function: never two emails to one address in one run; out-of-range steps ignored', async () => {
  const dup = { ...FOLLOWUPS[0], email: 'sara@example.com' }, bad = { ...FOLLOWUPS[1], step: 9 };
  const body = await (await emailSetup({ followups: [dup, bad] }).handler(cronPost({ dry_run: true }))).json();
  assert.equal(body.count, 3); assert.ok(body.would_send.every(w => w.kind === 'result'));
});
test('Email function: a dropped connection stops the run; nothing after it is recorded', async () => {
  const { handler, calls } = emailSetup({ smtpOpts: { dropAfterData: true }, followups: FOLLOWUPS });
  const body = await (await handler(cronPost())).json();
  assert.equal(body.sent, 0); assert.equal(body.marked, 0); assert.equal(body.failed, 1);
  assert.equal(calls.filter(c => /mark/.test(c.name)).length, 0);
});
test('Email function: missing Gmail secrets -> 503 without connecting; functions never log', async () => {
  const { handler, connections } = emailSetup({ env: { ...ENV, GMAIL_APP_PASSWORD: undefined } });
  assert.equal((await handler(cronPost())).status, 503); assert.equal(connections(), 0);
  for (const f of ['readiness-email/handler.ts', 'readiness-email/smtp.ts', 'readiness-email/content.ts', 'readiness-email/templates.ts', 'readiness-email/index.js',
    'readiness-unsubscribe/handler.ts', 'readiness-unsubscribe/index.js', '_shared/readiness-token.ts'])
    assert.doesNotMatch(read('supabase/functions/' + f), /console\./, f);
});

// ---------- Email content ----------
const decodeParts = msg => [...msg.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/g)].map(m => Buffer.from(m[1].replace(/\r\n/g, ''), 'base64').toString('utf8'));
const UNSUB = 'https://db.example/functions/v1/readiness-unsubscribe?t=TOKEN';
const msgFor = (over) => content.buildMessage({ name: 'Sara & Co', lang: 'en', score: 33, answers: PENDING[0].answers, unsubscribeUrl: UNSUB, to: 'sara@example.com', messageId: 'm1', date: new Date('2026-11-14T16:00:00Z'), ...over });
function assertFooter(part, lang = 'en') {
  assert.ok(part.includes(UNSUB), 'unsubscribe link (Edge Function)');
  assert.match(part, /https:\/\/mediloop\.expo\.app\/register/); assert.match(part, /https:\/\/mediloopuae\.netlify\.app\/#check/);
  assert.match(part, lang === 'en' ? /This is general information, not medical advice\./ : /هذه معلومات عامة، وليست استشارة طبية\./);
  assert.doesNotMatch(part, /diagnos/i);
}
test('Result email, score < 70: "Here’s how to get ready", score + label, 3 weakest with tip and MediLoop help', () => {
  const msg = msgFor();
  assert.ok(msg.includes(`List-Unsubscribe: <${UNSUB}>, <mailto:mediloopuae@gmail.com?subject=unsubscribe>`));
  assert.match(msg, /List-Unsubscribe-Post: List-Unsubscribe=One-Click/); assert.match(msg, /Content-Type: multipart\/alternative/);
  const [text, html] = decodeParts(msg);
  for (const part of [text, html]) {
    assertFooter(part); assert.match(part, /33%/); assert.match(part, /Not ready yet/);
    assert.match(part, /Here’s how to get ready/); assert.doesNotMatch(part, /well prepared/);
    assert.match(part, /This is a readiness check, not a medical assessment\./);
    assert.match(part, /Medical Vault/); assert.match(part, /Appointment preparation/); assert.match(part, /Health Passport/);
  }
  assert.match(html, /<a href="https:\/\/mediloop\.expo\.app\/register"[^>]*>Get ready with MediLoop, free<\/a>/, 'main button -> register');
  assert.match(text, /^Hi Sara & Co,/); assert.match(html, /Hi Sara &amp; Co,/);
  assert.match(text, /You answered: I don’t know/);
  assert.throws(() => msgFor({ unsubscribeUrl: 'https://x>\r\nBcc: a@b.c' }));
});
test('Result email, score >= 70: "You’re well prepared", praise, non-full answers, how MediLoop keeps you ready', () => {
  const answers = { ...TOP, checkup: 'few_years' };
  const [text, html] = decodeParts(msgFor({ score: 92, answers }));
  for (const part of [text, html]) {
    assertFooter(part); assert.match(part, /92%/); assert.match(part, /Very ready/);
    assert.match(part, /You’re well prepared\. Here’s how to stay ready/); assert.doesNotMatch(part, /Here’s how to get ready/);
    assert.match(part, /Small things to tidy up/); assert.match(part, /Your last general check-up/); assert.match(part, /You answered: 1–3 years ago/);
    assert.match(part, /How MediLoop keeps you ready/);
  }
  const [allText] = decodeParts(msgFor({ score: 100, answers: TOP }));
  assert.match(allText, /You got full marks on every question\./); assert.match(allText, /How MediLoop keeps you ready/);
  assert.equal(content.resultVersion(69), 'get_ready'); assert.equal(content.resultVersion(70), 'stay_ready');
});
test('Result email (AR): RTL HTML, Arabic subject encoded per RFC 2047, both versions', () => {
  const msg = msgFor({ name: 'مريم', lang: 'ar', score: 58, answers: PENDING[2].answers });
  const subject = msg.match(/^Subject: ((?:.*\r\n )*.*)\r\n/m)[1];
  assert.match(subject, /^=\?UTF-8\?B\?/); assert.doesNotMatch(subject, /[^\x00-\x7f]/, 'header is ASCII');
  assert.equal(subject.split('\r\n ').map(w => Buffer.from(w.slice(10, -2), 'base64').toString('utf8')).join(''), 'نتيجة جاهزيتك الصحية: 58%');
  const [text, html] = decodeParts(msg);
  assert.match(html, /dir="rtl"/); assert.match(text, /مرحباً مريم،/); assert.match(text, /غير مستعد بعد/); assert.match(text, /إليك كيف تستعد/);
  assertFooter(text, 'ar'); assert.match(html, /أعد الفحص/);
  const [high] = decodeParts(msgFor({ name: 'مريم', lang: 'ar', score: 100, answers: TOP }));
  assert.match(high, /أنت مستعد جيداً/);
});
test('Follow-up emails: 8 steps in EN and AR, each short, with disclaimer, buttons and unsubscribe', async () => {
  const templates = await loadTypeScript(new URL('../supabase/functions/readiness-email/templates.ts', import.meta.url));
  assert.equal(templates.FOLLOWUPS.en.length, content.FOLLOWUP_COUNT); assert.equal(templates.FOLLOWUPS.ar.length, content.FOLLOWUP_COUNT);
  assert.match(read('supabase/migrations/20261117000100_readiness_responses.sql'), /check \(sequence_step between 0 and 8\)/, 'SQL stops after the same number of steps');
  assert.equal(templates.FOLLOWUPS.en[0].subject, 'Your 5-minute Health Passport');
  assert.equal(templates.FOLLOWUPS.en[1].subject, 'Walk into your next visit prepared');
  for (const lang of ['en', 'ar']) for (let step = 1; step <= 8; step++) {
    const msg = content.buildMessage({ kind: 'followup', step, name: 'Sara', lang, unsubscribeUrl: UNSUB, to: 'sara@example.com', messageId: 'm' + step, date: new Date() });
    assert.match(msg, /List-Unsubscribe: /);
    const [text, html] = decodeParts(msg);
    assertFooter(text, lang); assertFooter(html, lang);
    assert.ok(text.length < 1600, `${lang} step ${step} is short (${text.length})`);
    assert.doesNotMatch(text, /cure|guarantee|prevent|treat/i, 'no medical claims');
    if (lang === 'ar') assert.match(html, /dir="rtl"/);
  }
  assert.throws(() => content.buildMessage({ kind: 'followup', step: 9, name: 'x', lang: 'en', unsubscribeUrl: UNSUB, to: 'a@b.co', messageId: 'm', date: new Date() }));
});
test('Email content: link-like names get a neutral greeting; masking helpers', () => {
  assert.equal(content.greetingName('Sara', 'en'), 'Sara');
  for (const n of ['click http://evil.example', 'www.evil.com', 'win at evil.com now', 'x@y.z', 'a'.repeat(41), '<b>x</b>']) assert.equal(content.greetingName(n, 'en'), 'there', n);
  assert.equal(content.maskName('Zaid'), 'Z***'); assert.equal(content.maskEmail('zaid@gmail.com'), 'z***@g***.com');
});

// ---------- readiness-unsubscribe handler ----------
function unsubSetup(env = ENV, status = 200) {
  const calls = [];
  const handler = unsub.createHandler({ env: n => env[n], fetch: async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('true', { status }); } });
  return { calls, handler };
}
const unsubUrl = t => 'https://db.example/functions/v1/readiness-unsubscribe' + (t === undefined ? '' : '?t=' + encodeURIComponent(t));
test('Unsubscribe function: GET with a valid signed token unsubscribes that id and redirects to the confirmation page', async () => {
  const { handler, calls } = unsubSetup();
  const t = await token.signUnsubscribe(ID, SECRET);
  const res = await handler(new Request(unsubUrl(t)));
  assert.equal(res.status, 303); assert.equal(res.headers.get('location'), 'https://mediloop.expo.app/unsubscribed.html#done');
  assert.equal(res.headers.get('cache-control'), 'no-store'); assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(calls[0].url, 'https://db.example/rest/v1/rpc/readiness_unsubscribe'); assert.deepEqual(calls[0].body, { p_id: ID });
});
test('Unsubscribe function: forged, tampered or missing tokens change nothing (#invalid); database errors -> #error', async () => {
  const { handler, calls } = unsubSetup();
  const t = await token.signUnsubscribe(ID, SECRET), forged = await token.signUnsubscribe(ID, 'z'.repeat(40));
  for (const bad of [undefined, '', 'x', forged, t.slice(0, -2) + 'AA', t + 'x', 'a'.repeat(200)])
    assert.equal((await handler(new Request(unsubUrl(bad)))).headers.get('location'), 'https://mediloop.expo.app/unsubscribed.html#invalid', String(bad));
  assert.equal(calls.length, 0);
  assert.equal((await unsubSetup(ENV, 500).handler(new Request(unsubUrl(t)))).headers.get('location'), 'https://mediloop.expo.app/unsubscribed.html#error');
  assert.equal((await unsubSetup({ ...ENV, READINESS_UNSUBSCRIBE_SECRET: undefined }).handler(new Request(unsubUrl(t)))).headers.get('location'), 'https://mediloop.expo.app/unsubscribed.html#error');
});
test('Unsubscribe function: RFC 8058 one-click POST works; other methods refused', async () => {
  const { handler, calls } = unsubSetup();
  const t = await token.signUnsubscribe(ID, SECRET);
  const res = await handler(new Request(unsubUrl(t), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }));
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: true }); assert.equal(calls.length, 1);
  assert.equal((await handler(new Request(unsubUrl('nope'), { method: 'POST', body: '' }))).status, 404);
  assert.equal((await handler(new Request(unsubUrl(t), { method: 'PUT', body: '' }))).status, 405);
});
test('Confirmation page: static, bilingual, noindex, three states', () => {
  const page = read('public/unsubscribed.html');
  assert.match(page, /<meta name="robots" content="noindex, nofollow">/);
  for (const k of ['You’re unsubscribed', 'This link is not valid', 'Something went wrong', 'تم إلغاء اشتراكك', 'هذا الرابط غير صالح', 'حدث خطأ ما']) assert.ok(page.includes(k), k);
  assert.match(page, /dir="rtl"/); assert.match(page, /location\.hash/);
});

// ---------- Privacy + config ----------
test('Privacy policy (EN + AR) covers the Readiness Check; functions registered with verify_jwt off', () => {
  const html = read('public/privacy.html'), [en, ar] = html.split('<section id="ar"');
  assert.match(en, /Health Readiness Check/); assert.match(en, /12 months/); assert.match(en, /unsubscribe/i); assert.match(en, /Gmail/);
  assert.match(en, /occasional health tips and MediLoop news/); assert.match(en, /at most one email a month/); assert.doesNotMatch(en, /only if your score is below 70/);
  assert.match(ar, /رسالة واحدة في الشهر كحد أقصى/);
  assert.match(ar, /فحص الجاهزية الصحية/); assert.match(ar, /12 شهراً/); assert.match(ar, /إلغاء الاشتراك/);
  const config = read('supabase/config.toml');
  for (const f of ['readiness-email', 'readiness-unsubscribe']) assert.match(config, new RegExp(`\\[functions\\.${f}\\][^\\[]*verify_jwt = false[^\\[]*entrypoint = "\\./functions/${f}/index\\.js"`));
});
