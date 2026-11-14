// Readiness Check result email, English or Arabic: subject, plain text, HTML and the MIME message.
// Points must match src/features/readiness/readiness-model.ts and the SQL trigger (tested).
// A readiness check, not a medical assessment: no diagnosis, only practical organising tips.
export type Lang = 'en' | 'ar';
export type QuestionId = 'blood_group' | 'medications' | 'lab_results' | 'questions' | 'emergency_info' | 'checkup';
export const POINTS: Record<QuestionId, Record<string, number>> = {
  blood_group: { sure: 2, think: 1, no: 0 },
  medications: { yes: 2, some: 1, no: 0, none: 2 },
  lab_results: { one_place: 2, scattered: 1, unknown: 0 },
  questions: { always: 2, sometimes: 1, never: 0 },
  emergency_info: { yes: 2, maybe: 1, no: 0 },
  checkup: { recent: 2, few_years: 1, long_ago: 0 },
};
const ORDER = Object.keys(POINTS) as QuestionId[];
export const REGISTER_URL = 'https://mediloop.expo.app/register';
export const RETAKE_URL = 'https://mediloopuae.netlify.app/#check';
export const FROM_ADDRESS = 'mediloopuae@gmail.com';

type Copy = { title: string; answers: Record<string, string>; why: string; tip: string; feature: string; help: string };
const COPY: Record<Lang, Record<QuestionId, Copy>> = {
  en: {
    blood_group: { title: 'Your blood group', answers: { sure: 'Yes, for sure', think: 'I think so', no: 'No' },
      why: 'It is a basic detail that is useful to have at hand for forms, blood donation and emergencies.',
      tip: 'Find it on a past lab report or blood donation card, or ask at your next visit, and save it where you can find it.',
      feature: 'Health Passport', help: 'Save your blood group in your Health Passport and link the lab report from your Medical Vault.' },
    medications: { title: 'Your medicines and supplements', answers: { yes: 'Yes', some: 'Some of them', no: 'No', none: 'I don’t take any' },
      why: 'Doctors and pharmacists need the full list, including supplements, to check what is safe to combine.',
      tip: 'Write down every medicine and supplement with its dose and how often you take it. Update the list whenever something changes.',
      feature: 'Health Passport', help: 'Keep your medicines and supplements in your Health Passport and share them with a time-limited link when you need to.' },
    lab_results: { title: 'Your lab results', answers: { one_place: 'In one place I can open now', scattered: 'Somewhere in my chats or email', unknown: 'I don’t know' },
      why: 'Recent results help your doctor see what has changed, and may save repeating tests you already had.',
      tip: 'Gather your latest lab reports in one place you can open on your phone, before you need them.',
      feature: 'Medical Vault', help: 'Keep lab reports in your Medical Vault: private, PIN-protected and on your phone.' },
    questions: { title: 'Questions for your doctor', answers: { always: 'Always', sometimes: 'Sometimes', never: 'Never' },
      why: 'Visits are short. A written list helps you cover what matters most to you.',
      tip: 'Before each visit, write down your three most important questions and anything that changed since your last visit.',
      feature: 'Appointment preparation', help: 'Appointment preparation lets you note symptoms, questions and documents to bring before each visit.' },
    emergency_info: { title: 'Allergies and emergency contact', answers: { yes: 'Yes', maybe: 'Maybe', no: 'No' },
      why: 'In an emergency, the people helping you may need to know your allergies and who to call.',
      tip: 'Make your allergies and one emergency contact easy to find for someone helping you, for example from your phone.',
      feature: 'Health Passport', help: 'Your Health Passport holds allergies and emergency contacts. Share it by QR code and revoke the link whenever you want.' },
    checkup: { title: 'Your last general check-up', answers: { recent: 'Within 12 months', few_years: '1–3 years ago', long_ago: 'Longer ago or never' },
      why: 'A general check-up is a chance to review your health with a doctor and bring your records up to date.',
      tip: 'If it has been a while, ask your doctor or a clinic whether a general check-up is due for you.',
      feature: 'Appointments', help: 'Add the visit to MediLoop to get a reminder and prepare your questions.' },
  },
  ar: {
    blood_group: { title: 'فصيلة دمك', answers: { sure: 'نعم، بالتأكيد', think: 'أظن ذلك', no: 'لا' },
      why: 'إنها معلومة أساسية من المفيد أن تكون في متناولك للنماذج والتبرّع بالدم وحالات الطوارئ.',
      tip: 'ابحث عنها في تقرير تحليل سابق أو بطاقة تبرّع بالدم، أو اسأل عنها في زيارتك القادمة، واحفظها في مكان تجدها فيه.',
      feature: 'الجواز الصحي', help: 'احفظ فصيلة دمك في جوازك الصحي واربطها بتقرير التحليل من خزنتك الطبية.' },
    medications: { title: 'أدويتك ومكمّلاتك', answers: { yes: 'نعم', some: 'بعضها', no: 'لا', none: 'لا أتناول أياً منها' },
      why: 'يحتاج الأطباء والصيادلة إلى القائمة الكاملة، بما فيها المكمّلات، للتأكد مما يمكن تناوله معاً بأمان.',
      tip: 'اكتب كل دواء ومكمّل غذائي مع جرعته وعدد مرات تناوله، وحدّث القائمة كلما تغيّر شيء.',
      feature: 'الجواز الصحي', help: 'احفظ أدويتك ومكمّلاتك في جوازك الصحي وشاركها برابط محدود المدة عند الحاجة.' },
    lab_results: { title: 'نتائج تحاليلك', answers: { one_place: 'في مكان واحد يمكنني فتحه الآن', scattered: 'في مكان ما بين محادثاتي أو بريدي الإلكتروني', unknown: 'لا أعرف' },
      why: 'تساعد النتائج الحديثة طبيبك على رؤية ما تغيّر، وقد توفّر عليك إعادة تحاليل أجريتها من قبل.',
      tip: 'اجمع تقارير تحاليلك الأخيرة في مكان واحد يمكنك فتحه من هاتفك، قبل أن تحتاج إليها.',
      feature: 'الخزنة الطبية', help: 'احفظ تقارير التحاليل في خزنتك الطبية: خاصة ومحمية برمز PIN وعلى هاتفك.' },
    questions: { title: 'أسئلتك للطبيب', answers: { always: 'دائماً', sometimes: 'أحياناً', never: 'أبداً' },
      why: 'الزيارات قصيرة، والقائمة المكتوبة تساعدك على تغطية أهم ما يعنيك.',
      tip: 'قبل كل زيارة، اكتب أهم ثلاثة أسئلة لديك وأي شيء تغيّر منذ زيارتك السابقة.',
      feature: 'التحضير للموعد', help: 'يتيح لك التحضير للموعد تدوين الأعراض والأسئلة والمستندات المطلوبة قبل كل زيارة.' },
    emergency_info: { title: 'الحساسية وجهة الاتصال للطوارئ', answers: { yes: 'نعم', maybe: 'ربما', no: 'لا' },
      why: 'في حالة الطوارئ، قد يحتاج من يساعدك إلى معرفة الحساسية لديك ومن يتصل به.',
      tip: 'اجعل معلومات الحساسية لديك وجهة اتصال واحدة للطوارئ سهلة الوصول لمن يساعدك، مثلاً من هاتفك.',
      feature: 'الجواز الصحي', help: 'يحفظ جوازك الصحي معلومات الحساسية وجهات الاتصال للطوارئ. شاركه برمز QR وألغِ الرابط متى شئت.' },
    checkup: { title: 'آخر فحص عام', answers: { recent: 'خلال آخر 12 شهراً', few_years: 'قبل سنة إلى 3 سنوات', long_ago: 'قبل ذلك أو لم أجرِه أبداً' },
      why: 'الفحص العام فرصة لمراجعة صحتك مع طبيب وتحديث سجلاتك.',
      tip: 'إذا مرّ وقت طويل، فاسأل طبيبك أو عيادة ما إذا كان موعد فحصك العام قد حان.',
      feature: 'المواعيد', help: 'أضف الزيارة إلى MediLoop لتحصل على تذكير وتحضّر أسئلتك.' },
  },
};
const UI = {
  en: { subject: 'Your Health Readiness result: {score}%', hello: 'Hi {name},', intro: 'Thank you for taking the MediLoop Health Readiness Check. Your result:',
    label: (s: number) => s >= 80 ? 'Very ready' : s >= 60 ? 'Partly ready' : 'Not ready yet',
    focus: 'Where to start', answered: 'You answered: {answer}', tip: 'Tip', how: 'How MediLoop helps',
    cta: 'Get ready with MediLoop, free', retake: 'Retake the check', disclaimer: 'This is a readiness check, not a medical assessment.',
    emergency: 'In an emergency in the UAE, call 998 for an ambulance.',
    why: 'You are receiving this because you asked for your result in the Health Readiness Check on mediloopuae.netlify.app.', unsubscribe: 'Unsubscribe', team: 'The MediLoop team' },
  ar: { subject: 'نتيجة جاهزيتك الصحية: {score}%', hello: 'مرحباً {name}،', intro: 'شكراً لإجرائك فحص الجاهزية الصحية من MediLoop. نتيجتك:',
    label: (s: number) => s >= 80 ? 'مستعد جداً' : s >= 60 ? 'مستعد جزئياً' : 'غير مستعد بعد',
    focus: 'من أين تبدأ', answered: 'إجابتك: {answer}', tip: 'نصيحة', how: 'كيف يساعدك MediLoop',
    cta: 'استعد مع MediLoop مجاناً', retake: 'أعد الفحص', disclaimer: 'هذا فحص للجاهزية، وليس تقييماً طبياً.',
    emergency: 'في حالات الطوارئ داخل الإمارات اتصل بالرقم 998 للإسعاف.',
    why: 'وصلتك هذه الرسالة لأنك طلبت نتيجتك في فحص الجاهزية الصحية على mediloopuae.netlify.app.', unsubscribe: 'إلغاء الاشتراك', team: 'فريق MediLoop' },
} as const;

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
export const labelFor = (score: number, lang: Lang) => UI[lang].label(score);
export const subjectFor = (score: number, lang: Lang) => UI[lang].subject.replace('{score}', String(score));

export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
/** The name as typed, unless it looks like a link or address (someone could abuse the form to put a
 *  link in front of another person's inbox): then a neutral greeting is used. */
export function greetingName(name: string, lang: Lang) {
  const n = name.trim();
  const risky = n.length > 40 || /(:\/\/|www\.|@|\.[a-z]{2,}(\/|$|\s))/i.test(n) || /[<>]/.test(n);
  return risky || !n ? (lang === 'ar' ? 'بك' : 'there') : n;
}
/** unsubscribeUrl: the readiness-unsubscribe Edge Function URL with the signed token (?t=...). */
export type EmailInput = { name: string; lang: Lang; score: number; answers: Record<string, unknown>; unsubscribeUrl: string };

export function renderText(e: EmailInput) {
  const u = UI[e.lang], c = COPY[e.lang];
  const items = weakest(e.answers).map((q, i) => [
    `${i + 1}. ${c[q].title}`, `   ${u.answered.replace('{answer}', c[q].answers[String(e.answers[q])] ?? '')}`,
    `   ${c[q].why}`, `   ${u.tip}: ${c[q].tip}`, `   ${u.how} (${c[q].feature}): ${c[q].help}`].join('\n'));
  return [u.hello.replace('{name}', greetingName(e.name, e.lang)), '', u.intro, `${e.score}% · ${u.label(e.score)}`, '', u.focus, '', items.join('\n\n'), '',
    `${u.cta}: ${REGISTER_URL}`, `${u.retake}: ${RETAKE_URL}`, '', u.disclaimer, u.emergency, '', u.team, '', '--', u.why, `${u.unsubscribe}: ${e.unsubscribeUrl}`].join('\n');
}
export function renderHtml(e: EmailInput) {
  const u = UI[e.lang], c = COPY[e.lang], rtl = e.lang === 'ar', align = rtl ? 'right' : 'left';
  const p = (text: string, style = '') => `<p style="margin:0 0 12px;font-size:15px;line-height:23px;color:#4A596C;${style}">${text}</p>`;
  const items = weakest(e.answers).map(q => `<tr><td style="padding:16px 0;border-top:1px solid #E3E0D8;text-align:${align}">
<p style="margin:0 0 6px;font-size:17px;font-weight:700;color:#13294B">${escapeHtml(c[q].title)}</p>
${p(escapeHtml(u.answered.replace('{answer}', c[q].answers[String(e.answers[q])] ?? '')), 'font-style:italic')}
${p(escapeHtml(c[q].why))}
${p(`<strong style="color:#13294B">${escapeHtml(u.tip)}:</strong> ${escapeHtml(c[q].tip)}`)}
${p(`<strong style="color:#1C6B5E">${escapeHtml(u.how)} · ${escapeHtml(c[q].feature)}:</strong> ${escapeHtml(c[q].help)}`, 'margin:0')}
</td></tr>`).join('');
  return `<!doctype html><html lang="${e.lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subjectFor(e.score, e.lang))}</title></head>
<body style="margin:0;padding:0;background:#F6F4EF;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F4EF"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E3E0D8;border-radius:18px" dir="${rtl ? 'rtl' : 'ltr'}">
<tr><td style="padding:28px 28px 8px;text-align:${align}">
<p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#13294B">Medi<span style="color:#3F8395">Loop</span></p>
${p(escapeHtml(u.hello.replace('{name}', greetingName(e.name, e.lang))), 'color:#13294B;font-weight:600')}
${p(escapeHtml(u.intro))}
<p style="margin:8px 0 4px;font-size:44px;font-weight:800;color:#13294B" dir="ltr" align="${align}">${e.score}%</p>
<p style="margin:0 0 20px;font-size:17px;font-weight:700;color:#1F5F99">${escapeHtml(u.label(e.score))}</p>
<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:1.4px;color:#1F5F99">${escapeHtml(u.focus.toUpperCase())}</p>
</td></tr>
<tr><td style="padding:0 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table></td></tr>
<tr><td style="padding:12px 28px 28px;text-align:${align}">
<a href="${REGISTER_URL}" style="display:inline-block;background:#13294B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">${escapeHtml(u.cta)}</a>
<p style="margin:14px 0 0;font-size:15px"><a href="${RETAKE_URL}" style="color:#1F5F99;font-weight:600">${escapeHtml(u.retake)}</a></p>
<p style="margin:20px 0 4px;font-size:13px;line-height:19px;color:#4A596C">${escapeHtml(u.disclaimer)} ${escapeHtml(u.emergency)}</p>
<p style="margin:12px 0 0;font-size:15px;color:#13294B">${escapeHtml(u.team)}</p>
</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:18px;color:#4A596C;text-align:center">${escapeHtml(u.why)}<br><a href="${escapeHtml(e.unsubscribeUrl)}" style="color:#1F5F99">${escapeHtml(u.unsubscribe)}</a> · <a href="mailto:${FROM_ADDRESS}" style="color:#1F5F99">${FROM_ADDRESS}</a></p>
</td></tr></table></body></html>`;
}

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
export function buildMessage(e: EmailInput & { to: string; messageId: string; date: Date }) {
  if (/[\r\n<>]/.test(e.to)) throw new Error('invalid recipient');
  const boundary = 'mediloop-' + e.messageId.replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  if (!/^https:\/\/[\x21-\x7e]+$/.test(e.unsubscribeUrl) || /[<>]/.test(e.unsubscribeUrl)) throw new Error('invalid unsubscribe url');
  const unsub = e.unsubscribeUrl;
  return [
    `From: MediLoop <${FROM_ADDRESS}>`, `To: <${e.to}>`, `Subject: ${encodeHeader(subjectFor(e.score, e.lang))}`,
    `Date: ${e.date.toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${e.messageId}@mediloop.expo.app>`, 'MIME-Version: 1.0',
    `List-Unsubscribe: <${unsub}>, <mailto:${FROM_ADDRESS}?subject=unsubscribe>`, 'List-Unsubscribe-Post: List-Unsubscribe=One-Click', `Content-Language: ${e.lang}`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`, '',
    `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64Utf8(renderText(e))),
    `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64Utf8(renderHtml(e))),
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
