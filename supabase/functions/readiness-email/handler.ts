// readiness-email: once a day (Supabase Cron, 20:00 UAE = 16:00 UTC) sends Readiness Check emails to
// people who consented and did not unsubscribe:
// * a result email for every new response (two versions: score < 70 "get ready", >= 70 "stay ready");
// * the follow-up sequence: day 3, day 10, then one tip a month (8 in total), timed by the database.
// At most BATCH emails per run (result emails first); the rest go out on the next run.
// * Only the cron job can run it: POST with header x-readiness-cron = READINESS_CRON_SECRET.
// * {"dry_run": true} returns who WOULD be emailed (names and emails masked) and sends nothing.
// * Sends through Gmail SMTP (smtp.gmail.com:465) with GMAIL_USER / GMAIL_APP_PASSWORD. Secrets,
//   names and addresses are never logged; the response holds counts only (or masked dry-run rows).
// * Progress is recorded only after Gmail accepted a message; failures are retried on the next run.
//   Also deletes responses older than 12 months.
import { safeEqual, signUnsubscribe } from '../_shared/readiness-token.ts';
import { buildMessage, followupSubject, FROM_ADDRESS, labelFor, maskEmail, maskName, resultVersion, subjectFor, weakest, type Lang } from './content.ts';
import { SmtpError, SmtpSession, type Conn } from './smtp.ts';

export type Deps = {
  env: (name: string) => string | undefined; fetch: typeof fetch;
  connect: (hostname: string, port: number) => Promise<Conn>;
  now?: () => Date; uuid?: () => string;
};
export const BATCH = 100;
type Row = { id: string; name: string; email: string; lang: string; answers: Record<string, unknown>; score: number };
type Job = Row & { kind: 'result' } | Row & { kind: 'followup'; step: number };
const HEADERS = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

export function secretKey(raw: string | undefined) {
  try {
    const key = (JSON.parse(raw || '') as Record<string, unknown>).default;
    return typeof key === 'string' && /^sb_secret_[A-Za-z0-9_-]+$/.test(key) ? key : null;
  } catch { return null; }
}
const lang = (l: string): Lang => l === 'ar' ? 'ar' : 'en';
// Plain ASCII addresses only (no SMTPUTF8); others are skipped (and stop being retried over time).
const sendable = (p: Row) => /^[\x21-\x7e]+@[\x21-\x7e]+$/.test(p.email) && !/[<>]/.test(p.email);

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

    // Result emails first, then follow-ups with whatever is left of the cap.
    let jobs: Job[];
    try {
      if (!dryRun) await rpc('readiness_cleanup', {});
      const results = (await rpc('readiness_pending', { p_limit: BATCH })) as Row[];
      if (!Array.isArray(results)) throw new Error('bad pending');
      jobs = results.slice(0, BATCH).map(r => ({ ...r, kind: 'result' as const }));
      const room = BATCH - jobs.length;
      if (room > 0) {
        const due = (await rpc('readiness_followups_due', { p_limit: room })) as (Row & { step: number })[];
        if (!Array.isArray(due)) throw new Error('bad followups');
        const busy = new Set(jobs.map(j => j.email));   // never two emails to one address in one run
        jobs.push(...due.filter(d => !busy.has(d.email) && d.step >= 1 && d.step <= 8).slice(0, room).map(d => ({ ...d, kind: 'followup' as const })));
      }
    } catch { return reply({ error: 'database_unavailable' }, 503); }

    if (dryRun) {
      return reply({ dry_run: true, count: jobs.length, cap: BATCH, would_send: jobs.map(j => ({
        kind: j.kind, ...(j.kind === 'followup' ? { step: j.step } : { version: resultVersion(j.score) }),
        name: maskName(j.name), email: maskEmail(j.email), lang: lang(j.lang), score: j.score,
        ...(j.kind === 'result' ? { label: labelFor(j.score, 'en'), weakest: weakest(j.answers) } : {}),
        subject: j.kind === 'result' ? subjectFor(j.score, lang(j.lang)) : followupSubject(j.step, lang(j.lang)), sendable: sendable(j),
      })) });
    }
    const empty = { sent: 0, failed: 0, skipped: 0, marked: 0, results: 0, followups: 0, queued: 0 };
    if (jobs.length === 0) return reply(empty);

    const user = deps.env('GMAIL_USER'), password = deps.env('GMAIL_APP_PASSWORD');
    if (!user || !password) return reply({ error: 'smtp_not_configured' }, 503);
    const stats = { ...empty, queued: jobs.length };
    let session: SmtpSession;
    try {
      session = new SmtpSession(await deps.connect('smtp.gmail.com', 465));
      await session.open(user, password);
    } catch (error) {
      return reply({ error: 'smtp_unavailable', code: error instanceof SmtpError ? error.code : 0 }, 502);
    }
    for (const j of jobs) {
      if (!sendable(j)) { stats.skipped++; continue; }
      let message: string;
      try {
        const common = { name: j.name, lang: lang(j.lang), to: j.email, messageId: deps.uuid?.() ?? crypto.randomUUID(), date: deps.now?.() ?? new Date(),
          unsubscribeUrl: `${base}/functions/v1/readiness-unsubscribe?t=${await signUnsubscribe(j.id, signing)}` };
        message = j.kind === 'result'
          ? buildMessage({ ...common, kind: 'result', score: j.score, answers: j.answers })
          : buildMessage({ ...common, kind: 'followup', step: j.step });
      } catch { stats.skipped++; continue; }   // a row that cannot be built (bad id/step): skip it, keep going
      try {
        await session.send(FROM_ADDRESS, j.email, message);
        stats.sent++; if (j.kind === 'result') stats.results++; else stats.followups++;
      } catch (error) {
        stats.failed++;
        // A rejected recipient or message: reset and carry on. Anything else (connection lost,
        // timeout, daily Gmail limit): stop here; the rest is retried on the next run.
        if (error instanceof SmtpError && error.permanent) { try { await session.reset(); continue; } catch { break; } }
        break;
      }
      try {
        if (j.kind === 'result') await rpc('readiness_mark_emailed', { p_id: j.id });
        else await rpc('readiness_mark_followup', { p_id: j.id, p_step: j.step });
        stats.marked++;
      } catch { /* sent but not recorded: may be re-sent next run */ }
    }
    await session.quit();
    return reply(stats);
  };
}
