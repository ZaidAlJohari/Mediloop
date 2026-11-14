// readiness-email: once a day (Supabase Cron, 20:00 UAE = 16:00 UTC) emails Readiness Check results
// with tips to people who consented, scored below 70, were not emailed yet and did not unsubscribe.
// * Only the cron job can run it: POST with header x-readiness-cron = READINESS_CRON_SECRET.
// * {"dry_run": true} returns who WOULD be emailed (names and emails masked) and sends nothing.
// * Sends through Gmail SMTP (smtp.gmail.com:465) with GMAIL_USER / GMAIL_APP_PASSWORD. Secrets,
//   names and addresses are never logged; the response holds counts only (or masked dry-run rows).
// * emailed_at is set only after Gmail accepted the message; failures are retried on the next run
//   (for up to 14 days, see readiness_pending). Also deletes responses older than 12 months.
import { safeEqual, signUnsubscribe } from '../_shared/readiness-token.ts';
import { buildMessage, FROM_ADDRESS, labelFor, maskEmail, maskName, subjectFor, weakest, type Lang } from './content.ts';
import { SmtpError, SmtpSession, type Conn } from './smtp.ts';

export type Deps = {
  env: (name: string) => string | undefined; fetch: typeof fetch;
  connect: (hostname: string, port: number) => Promise<Conn>;
  now?: () => Date; uuid?: () => string;
};
export const BATCH = 100;
type Pending = { id: string; name: string; email: string; lang: string; answers: Record<string, unknown>; score: number };
const HEADERS = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

export function secretKey(raw: string | undefined) {
  try {
    const key = (JSON.parse(raw || '') as Record<string, unknown>).default;
    return typeof key === 'string' && /^sb_secret_[A-Za-z0-9_-]+$/.test(key) ? key : null;
  } catch { return null; }
}

export function createHandler(deps: Deps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
    const cron = deps.env('READINESS_CRON_SECRET');
    const given = request.headers.get('x-readiness-cron') ?? '';
    if (!cron || cron.length < 32 || !safeEqual(given, cron)) return reply({ error: 'unauthorized' }, 401);
    let dryRun = false;
    try {
      const text = await request.text();
      if (text.length > 256) return reply({ error: 'bad_request' }, 400);
      const body = text.trim() ? JSON.parse(text) as Record<string, unknown> : {};
      dryRun = body?.dry_run === true;
    } catch { return reply({ error: 'bad_request' }, 400); }

    const base = deps.env('SUPABASE_URL')?.replace(/\/$/, ''), secret = secretKey(deps.env('SUPABASE_SECRET_KEYS'));
    const signing = deps.env('READINESS_UNSUBSCRIBE_SECRET');
    if (!base || !secret || !signing || signing.length < 32) return reply({ error: 'not_configured' }, 503);
    const rpc = async (name: string, args: Record<string, unknown>) => {
      const response = await deps.fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
      if (!response.ok) throw new Error('rpc ' + name + ' ' + response.status);
      return response.json();
    };

    let pending: Pending[];
    try {
      if (!dryRun) await rpc('readiness_cleanup', {});
      pending = (await rpc('readiness_pending', { p_limit: BATCH })) as Pending[];
      if (!Array.isArray(pending)) throw new Error('bad pending');
    } catch { return reply({ error: 'database_unavailable' }, 503); }
    const lang = (l: string): Lang => l === 'ar' ? 'ar' : 'en';
    // Plain ASCII addresses only (no SMTPUTF8); others are skipped and expire after 14 days.
    const sendable = (p: Pending) => /^[\x21-\x7e]+@[\x21-\x7e]+$/.test(p.email) && !/[<>]/.test(p.email);

    if (dryRun) {
      return reply({ dry_run: true, count: pending.length, would_send: pending.map(p => ({
        name: maskName(p.name), email: maskEmail(p.email), lang: lang(p.lang), score: p.score, label: labelFor(p.score, 'en'),
        subject: subjectFor(p.score, lang(p.lang)), weakest: weakest(p.answers), sendable: sendable(p),
      })) });
    }
    if (pending.length === 0) return reply({ sent: 0, failed: 0, skipped: 0 });

    const user = deps.env('GMAIL_USER'), password = deps.env('GMAIL_APP_PASSWORD');
    if (!user || !password) return reply({ error: 'smtp_not_configured' }, 503);
    let sent = 0, failed = 0, skipped = 0, marked = 0;
    let session: SmtpSession;
    try {
      session = new SmtpSession(await deps.connect('smtp.gmail.com', 465));
      await session.open(user, password);
    } catch (error) {
      return reply({ error: 'smtp_unavailable', code: error instanceof SmtpError ? error.code : 0 }, 502);
    }
    for (const p of pending) {
      if (!sendable(p)) { skipped++; continue; }
      try {
        const message = buildMessage({ name: p.name, lang: lang(p.lang), score: p.score, answers: p.answers, to: p.email,
          unsubscribeUrl: `${base}/functions/v1/readiness-unsubscribe?t=${await signUnsubscribe(p.id, signing)}`, messageId: deps.uuid?.() ?? crypto.randomUUID(), date: deps.now?.() ?? new Date() });
        await session.send(FROM_ADDRESS, p.email, message);
        sent++;
      } catch (error) {
        failed++;
        // A rejected recipient or message: reset and carry on. Anything else (connection lost,
        // timeout, daily Gmail limit): stop here; the rest is retried on the next run.
        if (error instanceof SmtpError && error.permanent) { try { await session.reset(); continue; } catch { break; } }
        break;
      }
      try { await rpc('readiness_mark_emailed', { p_id: p.id }); marked++; } catch { /* sent but not marked: may be re-sent next run */ }
    }
    await session.quit();
    return reply({ sent, failed, skipped, marked, pending: pending.length });
  };
}
