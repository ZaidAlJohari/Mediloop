// Readiness Check emails: layout only (all wording is in templates.ts). Builds the result email
// (two versions: score < 70 and >= 70) and the follow-up sequence emails as plain text + HTML, and the
// MIME message. Points must match the SQL trigger in 20261117000100 (tested).
import { COMMON, FOLLOWUPS, LABELS, QUESTIONS, RESULT, type Lang, type QuestionId } from './templates.ts';
export type { Lang, QuestionId } from './templates.ts';

export const POINTS: Record<QuestionId, Record<string, number>> = {
  blood_group: { sure: 2, think: 1, no: 0 },
  medications: { yes: 2, some: 1, no: 0, none: 2 },
  lab_results: { one_place: 2, scattered: 1, unknown: 0 },
  questions: { always: 2, sometimes: 1, never: 0 },
  emergency_info: { yes: 2, maybe: 1, no: 0 },
  checkup: { recent: 2, few_years: 1, long_ago: 0 },
};
const ORDER = Object.keys(POINTS) as QuestionId[];
export const FOLLOWUP_COUNT = 8;
export const REGISTER_URL = 'https://mediloop.expo.app/register';
export const RETAKE_URL = 'https://mediloopuae.netlify.app/#check';
export const FROM_ADDRESS = 'mediloopuae@gmail.com';

export function scoreFrom(answers: Record<string, unknown>): number | null {
  let points = 0;
  for (const q of ORDER) {
    const p = POINTS[q][String(answers?.[q])];
    if (p === undefined) return null;
    points += p;
  }
  return Math.round(points / 12 * 100);
}
/** Up to 3 below-full-mark answers, lowest points first, then question order. */
export function weakest(answers: Record<string, unknown>, max = 3): QuestionId[] {
  return ORDER.map((q, i) => ({ q, i, p: POINTS[q][String(answers?.[q])] ?? 0 }))
    .filter(x => x.p < 2).sort((a, b) => a.p - b.p || a.i - b.i).slice(0, max).map(x => x.q);
}
export const labelFor = (score: number, lang: Lang) => score >= 80 ? LABELS[lang].very : score >= 60 ? LABELS[lang].partly : LABELS[lang].notYet;
export const subjectFor = (score: number, lang: Lang) => RESULT[lang].subject.replace('{score}', String(score));
export const followupSubject = (step: number, lang: Lang) => FOLLOWUPS[lang][step - 1]?.subject ?? '';
export const resultVersion = (score: number) => score < 70 ? 'get_ready' : 'stay_ready';

export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
/** The name as typed, unless it looks like a link, address or markup (someone could abuse the form to
 *  put a link in front of another person's inbox): then a neutral greeting is used. */
export function greetingName(name: string, lang: Lang) {
  const n = name.trim();
  const risky = n.length > 40 || /(:\/\/|www\.|@|\.[a-z]{2,}(\/|$|\s))/i.test(n) || /[<>]/.test(n);
  return risky || !n ? COMMON[lang].helloFallback : n;
}

type Recipient = { name: string; lang: Lang; unsubscribeUrl: string; to: string; messageId: string; date: Date };
export type ResultEmail = Recipient & { kind?: 'result'; score: number; answers: Record<string, unknown> };
export type FollowupEmail = Recipient & { kind: 'followup'; step: number };
export type Rendered = { subject: string; text: string; html: string };

// ---------- HTML building blocks ----------
const INK = '#13294B', MUTED = '#4A596C', ACCENT = '#1F5F99', MINT = '#1C6B5E', LINE = '#E3E0D8';
const para = (html: string, style = '') => `<p style="margin:0 0 12px;font-size:15px;line-height:23px;color:${MUTED};${style}">${html}</p>`;
const h2 = (text: string) => `<p style="margin:20px 0 10px;font-size:17px;font-weight:700;color:${INK}">${escapeHtml(text)}</p>`;
const list = (items: readonly string[]) => `<ul style="margin:0 0 12px;padding-inline-start:20px;color:${MUTED};font-size:15px;line-height:23px">${items.map(i => `<li style="margin:0 0 6px">${escapeHtml(i)}</li>`).join('')}</ul>`;
function shell(lang: Lang, subject: string, body: string, unsubscribeUrl: string, extraNote: string) {
  const c = COMMON[lang], rtl = lang === 'ar', align = rtl ? 'right' : 'left', dir = rtl ? 'rtl' : 'ltr';
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F6F4EF;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F4EF"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid ${LINE};border-radius:18px" dir="${dir}">
<tr><td style="padding:28px;text-align:${align}">
<p style="margin:0 0 20px;font-size:20px;font-weight:700;color:${INK}" dir="ltr" align="${align}">Medi<span style="color:#3F8395">Loop</span></p>
${body}
<p style="margin:20px 0 0"><a href="${REGISTER_URL}" style="display:inline-block;background:${INK};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">${escapeHtml(c.cta)}</a></p>
<p style="margin:14px 0 0;font-size:15px"><a href="${RETAKE_URL}" style="color:${ACCENT};font-weight:600">${escapeHtml(c.retake)}</a></p>
<p style="margin:20px 0 4px;font-size:13px;line-height:19px;color:${MUTED}">${escapeHtml(extraNote)} ${escapeHtml(c.notMedical)} ${escapeHtml(c.emergency)}</p>
<p style="margin:12px 0 0;font-size:15px;color:${INK}">${escapeHtml(c.team)}</p>
</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:18px;color:${MUTED};text-align:center">${escapeHtml(c.why)}<br><a href="${escapeHtml(unsubscribeUrl)}" style="color:${ACCENT}">${escapeHtml(c.unsubscribe)}</a> · <a href="mailto:${FROM_ADDRESS}" style="color:${ACCENT}">${FROM_ADDRESS}</a></p>
</td></tr></table></body></html>`;
}
function textFooter(lang: Lang, unsubscribeUrl: string, extraNote: string) {
  const c = COMMON[lang];
  return ['', `${c.cta}: ${REGISTER_URL}`, `${c.retake}: ${RETAKE_URL}`, '', [extraNote, c.notMedical].filter(Boolean).join(' '), c.emergency, '', c.team, '', '--', c.why, `${c.unsubscribe}: ${unsubscribeUrl}`].join('\n');
}

// ---------- Result email ----------
export function renderResult(e: ResultEmail): Rendered {
  const c = COMMON[e.lang], r = RESULT[e.lang], q = QUESTIONS[e.lang];
  const subject = subjectFor(e.score, e.lang), label = labelFor(e.score, e.lang), hello = c.hello.replace('{name}', greetingName(e.name, e.lang));
  const low = e.score < 70, weak = weakest(e.answers);
  const heading = low ? r.low.heading : r.high.heading, lead = low ? r.low.lead : r.high.lead;
  const answered = (id: QuestionId) => c.answered.replace('{answer}', q[id].answers[String(e.answers[id])] ?? '');
  // Text
  const t: string[] = [hello, '', r.intro, `${e.score}% · ${label}`, '', heading, lead, ''];
  if (!low) t.push(r.high.tidyHeading + ':', weak.length ? '' : r.high.allFull);
  weak.forEach((id, i) => t.push(`${i + 1}. ${q[id].title}`, `   ${answered(id)}`, `   ${q[id].why}`, `   ${c.tip}: ${q[id].tip}`, `   ${c.how} (${q[id].feature}): ${q[id].help}`, ''));
  if (!low) t.push(r.high.keepHeading + ':', ...r.high.keep.map(k => '- ' + k));
  const text = t.join('\n').replace(/\n{3,}/g, '\n\n') + '\n' + textFooter(e.lang, e.unsubscribeUrl, c.readinessDisclaimer);
  // HTML
  const items = weak.map(id => `<div style="padding:14px 0;border-top:1px solid ${LINE}">
<p style="margin:0 0 6px;font-size:16px;font-weight:700;color:${INK}">${escapeHtml(q[id].title)}</p>
${para(escapeHtml(answered(id)), 'font-style:italic')}${para(escapeHtml(q[id].why))}
${para(`<strong style="color:${INK}">${escapeHtml(c.tip)}:</strong> ${escapeHtml(q[id].tip)}`)}
${para(`<strong style="color:${MINT}">${escapeHtml(c.how)} · ${escapeHtml(q[id].feature)}:</strong> ${escapeHtml(q[id].help)}`, 'margin:0')}</div>`).join('');
  const body = `${para(escapeHtml(hello), `color:${INK};font-weight:600`)}${para(escapeHtml(r.intro))}
<p style="margin:8px 0 4px;font-size:44px;font-weight:800;color:${INK}" dir="ltr">${e.score}%</p>
<p style="margin:0 0 8px;font-size:17px;font-weight:700;color:${ACCENT}">${escapeHtml(label)}</p>
${h2(heading)}${para(escapeHtml(lead))}
${low ? items : `${h2(r.high.tidyHeading)}${weak.length ? items : para(escapeHtml(r.high.allFull))}${h2(r.high.keepHeading)}${list(r.high.keep)}`}`;
  return { subject, text, html: shell(e.lang, subject, body, e.unsubscribeUrl, c.readinessDisclaimer) };
}

// ---------- Follow-up emails ----------
export function renderFollowup(e: FollowupEmail): Rendered {
  const f = FOLLOWUPS[e.lang][e.step - 1];
  if (!f) throw new Error('invalid step');
  const c = COMMON[e.lang], hello = c.hello.replace('{name}', greetingName(e.name, e.lang));
  const text = [hello, '', f.heading, '', f.intro, '', ...f.bullets.map(b => '- ' + b), '', f.mediloop].join('\n') + '\n' + textFooter(e.lang, e.unsubscribeUrl, '');
  const body = `${para(escapeHtml(hello), `color:${INK};font-weight:600`)}<p style="margin:0 0 12px;font-size:22px;font-weight:800;color:${INK}">${escapeHtml(f.heading)}</p>
${para(escapeHtml(f.intro))}${list(f.bullets)}${para(`<strong style="color:${MINT}">MediLoop:</strong> ${escapeHtml(f.mediloop)}`)}`;
  return { subject: f.subject, text, html: shell(e.lang, f.subject, body, e.unsubscribeUrl, '') };
}

// ---------- MIME ----------
function b64Utf8(text: string) { let bin = ''; for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b); return btoa(bin); }
const wrap76 = (s: string) => s.replace(/(.{76})/g, '$1\r\n').replace(/\r\n$/, '');
/** RFC 2047 encoded-word (UTF-8, base64), split so each word stays under 75 characters. */
export function encodeHeader(text: string) {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const words: string[] = []; let chunk = '';
  for (const ch of text) {
    if (new TextEncoder().encode(chunk + ch).length > 42) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map(w => `=?UTF-8?B?${b64Utf8(w)}?=`).join('\r\n ');
}
/** Full MIME message: multipart/alternative with text and HTML, both base64 (no dot or line-length issues). */
export function buildMessage(e: ResultEmail | FollowupEmail) {
  if (/[\r\n<>]/.test(e.to)) throw new Error('invalid recipient');
  if (!/^https:\/\/[\x21-\x7e]+$/.test(e.unsubscribeUrl) || /[<>]/.test(e.unsubscribeUrl)) throw new Error('invalid unsubscribe url');
  const r = e.kind === 'followup' ? renderFollowup(e) : renderResult(e);
  const boundary = 'mediloop-' + e.messageId.replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  return [
    `From: MediLoop <${FROM_ADDRESS}>`, `To: <${e.to}>`, `Subject: ${encodeHeader(r.subject)}`,
    `Date: ${e.date.toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${e.messageId}@mediloop.expo.app>`, 'MIME-Version: 1.0',
    `List-Unsubscribe: <${e.unsubscribeUrl}>, <mailto:${FROM_ADDRESS}?subject=unsubscribe>`, 'List-Unsubscribe-Post: List-Unsubscribe=One-Click',
    `Content-Language: ${e.lang}`, `Content-Type: multipart/alternative; boundary="${boundary}"`, '',
    `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64Utf8(r.text)),
    `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64Utf8(r.html)),
    `--${boundary}--`, '',
  ].join('\r\n');
}
/** For dry runs: "Sara" -> "S***", "sara@example.com" -> "s***@e***.com". */
export function maskName(name: string) { const first = [...name.trim()][0] ?? ''; return first + '***'; }
export function maskEmail(email: string) {
  const [local, domain = ''] = email.split('@');
  const dot = domain.lastIndexOf('.');
  return `${local.slice(0, 1)}***@${domain.slice(0, 1)}***${dot > 0 ? domain.slice(dot) : ''}`;
}
