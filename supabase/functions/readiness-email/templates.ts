// ALL Readiness Check email wording lives here (English + Arabic), so it can be reviewed and edited in
// one place. content.ts only lays it out. Placeholders: {name}, {score}, {answer}.
// Rules for every text: short, honest, no medical claims, no diagnosis. Every email ends with
// "This is general information, not medical advice." and an unsubscribe link (added by content.ts).
// Arabic is Modern Standard Arabic and NEEDS NATIVE-SPEAKER REVIEW before wide use.
export type Lang = 'en' | 'ar';
export type QuestionId = 'blood_group' | 'medications' | 'lab_results' | 'questions' | 'emergency_info' | 'checkup';

// ---------------------------------------------------------------------------------------------------
// Shared lines (header, buttons, footer)
// ---------------------------------------------------------------------------------------------------
export const COMMON = {
  en: {
    hello: 'Hi {name},', helloFallback: 'there',
    cta: 'Get ready with MediLoop, free', retake: 'Retake the check',
    notMedical: 'This is general information, not medical advice.',
    readinessDisclaimer: 'This is a readiness check, not a medical assessment.',
    emergency: 'In an emergency in the UAE, call 998 for an ambulance.',
    team: 'The MediLoop team',
    why: 'You are receiving this because you took the Health Readiness Check on mediloopuae.netlify.app and asked for your result, tips and MediLoop news.',
    unsubscribe: 'Unsubscribe',
    answered: 'You answered: {answer}', tip: 'Tip', how: 'How MediLoop helps',
  },
  ar: {
    hello: 'مرحباً {name}،', helloFallback: 'بك',
    cta: 'استعد مع MediLoop مجاناً', retake: 'أعد الفحص',
    notMedical: 'هذه معلومات عامة، وليست استشارة طبية.',
    readinessDisclaimer: 'هذا فحص للجاهزية، وليس تقييماً طبياً.',
    emergency: 'في حالات الطوارئ داخل الإمارات اتصل بالرقم 998 للإسعاف.',
    team: 'فريق MediLoop',
    why: 'وصلتك هذه الرسالة لأنك أجريت فحص الجاهزية الصحية على mediloopuae.netlify.app وطلبت نتيجتك ونصائح وأخبار MediLoop.',
    unsubscribe: 'إلغاء الاشتراك',
    answered: 'إجابتك: {answer}', tip: 'نصيحة', how: 'كيف يساعدك MediLoop',
  },
} as const;

export const LABELS = {
  en: { very: 'Very ready', partly: 'Partly ready', notYet: 'Not ready yet' },
  ar: { very: 'مستعد جداً', partly: 'مستعد جزئياً', notYet: 'غير مستعد بعد' },
} as const;

// ---------------------------------------------------------------------------------------------------
// Result email (sent once, the evening after the check). Two versions: score < 70 and score >= 70.
// ---------------------------------------------------------------------------------------------------
export const RESULT = {
  en: {
    subject: 'Your Health Readiness result: {score}%',
    intro: 'Thank you for taking the MediLoop Health Readiness Check. Your result:',
    low: {
      heading: 'Here’s how to get ready',
      lead: 'A few small steps make a real difference when you see a doctor or need help quickly. Start with these:',
    },
    high: {
      heading: 'You’re well prepared. Here’s how to stay ready',
      lead: 'Well done: you already have most of the basics in place.',
      tidyHeading: 'Small things to tidy up',
      allFull: 'You got full marks on every question.',
      keepHeading: 'How MediLoop keeps you ready',
      keep: [
        'Health Passport: blood group, allergies, medicines and emergency contacts in one place, shareable by a time-limited QR link.',
        'Appointment preparation: questions, symptoms and documents to bring, ready before each visit.',
        'Medical Vault: lab reports and documents, private and PIN-protected, on your phone.',
      ],
    },
  },
  ar: {
    subject: 'نتيجة جاهزيتك الصحية: {score}%',
    intro: 'شكراً لإجرائك فحص الجاهزية الصحية من MediLoop. نتيجتك:',
    low: {
      heading: 'إليك كيف تستعد',
      lead: 'خطوات صغيرة تُحدث فرقاً حقيقياً عندما تزور الطبيب أو تحتاج إلى المساعدة بسرعة. ابدأ بهذه:',
    },
    high: {
      heading: 'أنت مستعد جيداً. إليك كيف تبقى مستعداً',
      lead: 'أحسنت: لديك بالفعل معظم الأساسيات.',
      tidyHeading: 'أمور صغيرة تستحق الترتيب',
      allFull: 'حصلت على العلامة الكاملة في كل الأسئلة.',
      keepHeading: 'كيف يُبقيك MediLoop مستعداً',
      keep: [
        'الجواز الصحي: فصيلة الدم والحساسية والأدوية وجهات الاتصال للطوارئ في مكان واحد، ويمكن مشاركته برمز QR محدود المدة.',
        'التحضير للموعد: الأسئلة والأعراض والمستندات المطلوبة جاهزة قبل كل زيارة.',
        'الخزنة الطبية: تقارير التحاليل والمستندات، خاصة ومحمية برمز PIN، على هاتفك.',
      ],
    },
  },
} as const;

// Per-question analysis used in the result email (weakest answers first, max 3).
export type QuestionCopy = { title: string; answers: Record<string, string>; why: string; tip: string; feature: string; help: string };
export const QUESTIONS: Record<Lang, Record<QuestionId, QuestionCopy>> = {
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

// ---------------------------------------------------------------------------------------------------
// Follow-up sequence (marketing; only with consent, never after unsubscribe).
// Step 1 = day 3, step 2 = day 10, steps 3-8 = one tip a month. Exactly 8 (the SQL stops after step 8).
// ---------------------------------------------------------------------------------------------------
export type FollowUp = { subject: string; heading: string; intro: string; bullets: readonly string[]; mediloop: string };
export const FOLLOWUPS: Record<Lang, readonly FollowUp[]> = {
  en: [
    { subject: 'Your 5-minute Health Passport', heading: 'Your 5-minute Health Passport',
      intro: 'One quick way to be more ready: put the basics in one place, so you or someone helping you can find them fast.',
      bullets: ['Your blood group, if you know it', 'Allergies, and the reaction you had', 'Medicines and supplements, with doses', 'One emergency contact'],
      mediloop: 'Your Health Passport in MediLoop holds exactly this. You can share it with a time-limited QR link and revoke it at any time.' },
    { subject: 'Walk into your next visit prepared', heading: 'Walk into your next visit prepared',
      intro: 'Doctor visits are short, and it is easy to forget a question once you are in the room. Before your next one:',
      bullets: ['Write down your three most important questions', 'Note what has changed since your last visit, and when it started', 'List the documents and results to bring'],
      mediloop: 'MediLoop’s appointment preparation keeps your questions, symptoms and documents to bring with each appointment, and can remind you before you go.' },
    { subject: 'One list worth keeping up to date', heading: 'Keep your medicine list current',
      intro: 'Whenever a medicine or dose changes, update your list the same day.',
      bullets: ['Include supplements and over-the-counter medicines', 'Note the dose and how often you take it'],
      mediloop: 'Your Health Passport keeps the list on your phone, ready to show or share.' },
    { subject: 'Know who to call', heading: 'Know who to call',
      intro: 'In the UAE, 998 is the ambulance and 999 is the police. Save both in your phone.',
      bullets: ['Make sure someone close to you knows who your emergency contact is', 'Check that your emergency contact’s number is still correct'],
      mediloop: 'Add emergency contacts to your Health Passport, and find UAE emergency numbers in the MediLoop app.' },
    { subject: 'After the visit, write it down', heading: 'After the visit, write it down',
      intro: 'Within a day of a doctor visit, note down what was said while you still remember it.',
      bullets: ['Any new or changed medicines', 'Tests or referrals, and the next steps'],
      mediloop: 'MediLoop lets you keep visit notes with each appointment.' },
    { subject: 'Where is your vaccination record?', heading: 'Keep your vaccination record handy',
      intro: 'Vaccination records are often asked for and often hard to find.',
      bullets: ['Keep a photo or PDF of your record with your other health documents'],
      mediloop: 'Store it in your Medical Vault: private, PIN-protected and on your phone.' },
    { subject: 'A quick check of your medicine cabinet', heading: 'A quick check of your medicine cabinet',
      intro: 'Once in a while, take five minutes to look through your medicines and first-aid supplies.',
      bullets: ['Check expiry dates', 'Ask a pharmacist how to dispose of expired medicines'],
      mediloop: 'Compare what you find with the medicine list in your Health Passport.' },
    { subject: 'Tell one person where to find it', heading: 'Tell one person where to find it',
      intro: 'Your health information helps most when someone can find it on a bad day.',
      bullets: ['Tell one person you trust where your health information is', 'Make sure they can reach your emergency contact'],
      mediloop: 'You can share your Health Passport with a time-limited link and revoke it whenever you want.' },
  ],
  ar: [
    { subject: 'جوازك الصحي في 5 دقائق', heading: 'جوازك الصحي في 5 دقائق',
      intro: 'طريقة سريعة لتكون أكثر استعداداً: اجمع الأساسيات في مكان واحد، لتجدها أنت أو من يساعدك بسرعة.',
      bullets: ['فصيلة دمك، إن كنت تعرفها', 'الحساسية، وما حدث لك عند التعرّض لها', 'الأدوية والمكمّلات مع جرعاتها', 'جهة اتصال واحدة للطوارئ'],
      mediloop: 'جوازك الصحي في MediLoop يحفظ هذه المعلومات تماماً. يمكنك مشاركته برمز QR محدود المدة وإلغاء الرابط في أي وقت.' },
    { subject: 'ادخل زيارتك القادمة مستعداً', heading: 'ادخل زيارتك القادمة مستعداً',
      intro: 'زيارات الطبيب قصيرة، ومن السهل أن تنسى سؤالاً عندما تكون في العيادة. قبل زيارتك القادمة:',
      bullets: ['اكتب أهم ثلاثة أسئلة لديك', 'دوّن ما تغيّر منذ زيارتك السابقة ومتى بدأ', 'جهّز قائمة بالمستندات والنتائج التي ستحضرها'],
      mediloop: 'يحفظ التحضير للموعد في MediLoop أسئلتك والأعراض والمستندات المطلوبة مع كل موعد، ويمكنه تذكيرك قبل الزيارة.' },
    { subject: 'قائمة تستحق التحديث', heading: 'حدّث قائمة أدويتك',
      intro: 'كلما تغيّر دواء أو جرعة، حدّث قائمتك في اليوم نفسه.',
      bullets: ['أضف المكمّلات والأدوية التي تُصرف من دون وصفة', 'دوّن الجرعة وعدد مرات تناولها'],
      mediloop: 'يحفظ جوازك الصحي القائمة على هاتفك، جاهزة للعرض أو المشاركة.' },
    { subject: 'اعرف بمن تتصل', heading: 'اعرف بمن تتصل',
      intro: 'في الإمارات، الرقم 998 للإسعاف و999 للشرطة. احفظهما في هاتفك.',
      bullets: ['تأكّد أن شخصاً قريباً منك يعرف جهة اتصالك للطوارئ', 'تحقّق من أن رقم جهة الاتصال ما زال صحيحاً'],
      mediloop: 'أضف جهات الاتصال للطوارئ إلى جوازك الصحي، وتجد أرقام الطوارئ في الإمارات داخل تطبيق MediLoop.' },
    { subject: 'بعد الزيارة، دوّن ما قيل', heading: 'بعد الزيارة، دوّن ما قيل',
      intro: 'خلال يوم من زيارة الطبيب، دوّن ما قيل ما دمت تتذكره.',
      bullets: ['أي أدوية جديدة أو متغيّرة', 'الفحوصات أو التحويلات والخطوات التالية'],
      mediloop: 'يتيح لك MediLoop حفظ ملاحظات الزيارة مع كل موعد.' },
    { subject: 'أين سجل تطعيماتك؟', heading: 'احتفظ بسجل تطعيماتك في متناولك',
      intro: 'كثيراً ما يُطلب سجل التطعيمات، وكثيراً ما يصعب العثور عليه.',
      bullets: ['احتفظ بصورة أو ملف PDF من سجلك مع مستنداتك الصحية الأخرى'],
      mediloop: 'احفظه في خزنتك الطبية: خاصة ومحمية برمز PIN وعلى هاتفك.' },
    { subject: 'نظرة سريعة على خزانة الأدوية', heading: 'نظرة سريعة على خزانة الأدوية',
      intro: 'بين حين وآخر، خصّص خمس دقائق لمراجعة أدويتك ومستلزمات الإسعافات الأولية.',
      bullets: ['تحقّق من تواريخ الانتهاء', 'اسأل الصيدلي عن طريقة التخلّص من الأدوية المنتهية'],
      mediloop: 'قارن ما تجده بقائمة الأدوية في جوازك الصحي.' },
    { subject: 'أخبر شخصاً واحداً أين يجدها', heading: 'أخبر شخصاً واحداً أين يجدها',
      intro: 'تكون معلوماتك الصحية أكثر فائدة عندما يستطيع أحد العثور عليها في يوم صعب.',
      bullets: ['أخبر شخصاً تثق به أين توجد معلوماتك الصحية', 'تأكّد أنه يستطيع الوصول إلى جهة اتصالك للطوارئ'],
      mediloop: 'يمكنك مشاركة جوازك الصحي برابط محدود المدة وإلغاؤه متى شئت.' },
  ],
};
