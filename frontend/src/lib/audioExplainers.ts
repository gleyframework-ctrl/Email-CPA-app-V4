export type GuideLanguage = "en" | "ar";

export type SectionAudioId =
  | "quick-start"
  | "hero-start"
  | "one-minute-map"
  | "offer"
  | "upload"
  | "pipeline"
  | "results"
  | "analytics"
  | "agent"
  | "simulator"
  | "teach"
  | "schedule"
  | "senders"
  | "warmup"
  | "rotation"
  | "experiments"
  | "segments"
  | "seeds"
  | "notifications"
  | "settings"
  | "intelligence";

export interface LocalizedAudioText {
  title: string;
  summary: string;
  babySimple: string;
  whatToClick: string;
  voiceScript: string;
  estimatedDurationSec: number;
}

export interface SectionAudioScript extends LocalizedAudioText {
  id: SectionAudioId;
  ar: LocalizedAudioText;
}

export const SECTION_AUDIO_SCRIPTS: Record<SectionAudioId, SectionAudioScript> = {
  "quick-start": {
    id: "quick-start",
    title: "Quick Start Guide",
    summary: "Understand the whole app in 4 tiny steps",
    babySimple:
      "Imagine sending birthday invites: 1) Pick the gift, 2) List your friends, 3) Write 3 polite notes, 4) Drop them in the mailbox and count who smiled.",
    whatToClick:
      "Tap Card 1 (Pick Offer) to go step by step, or Card 5 (AI & Earnings) for autopilot.",
    voiceScript:
      "Welcome! Think of this app like sending friendly party invites in four tiny steps. Step one: pick what gift or offer you want to share. Step two: drop in your list of people, and we remove fake emails automatically. Step three: tap one button so the app writes three polite emails per person. Step four: send them safely and count who opens or clicks. Or tap the AI card to let the smart helper do everything for you.",
    estimatedDurationSec: 23,
    ar: {
      title: "دليل البداية السريعة",
      summary: "افهم التطبيق كله في ٤ خطوات صغيرة جداً",
      babySimple:
        "تخيل أنك ترسل دعوات بسيطة لأصدقائك: ١) اختر الهدية أو العرض، ٢) أضف قائمة الأسماء، ٣) اكتب ٣ رسائل لطيفة، ٤) أرسلها وشاهد من فتحها.",
      whatToClick:
        "اضغط على البطاقة ١ (اختيار العرض) للبدء خطوة بخطوة، أو البطاقة ٥ ليعمل الذكاء الاصطناعي بدلاً منك.",
      voiceScript:
        "أهلاً بك! تخيل هذا التطبيق كأنك ترسل رسائل لطيفة لأصدقائك في أربع خطوات صغيرة جداً. الخطوة الأولى: اختر المنتج أو العرض الذي تريد مشاركته. الخطوة الثانية: أضف قائمة الأشخاص، والتطبيق ينظف العناوين الوهمية تلقائياً. الخطوة الثالثة: بضغطة واحدة يكتب التطبيق ثلاث رسائل مهذبة لكل شخص. الخطوة الرابعة: أرسل الرسائل بأمان وشاهد من فتح أو ضغط على الرابط. أو اضغط زر المساعد الذكي ليقوم بكل شيء بدلاً عنك.",
      estimatedDurationSec: 26,
    },
  },
  "hero-start": {
    id: "hero-start",
    title: "Where To Start",
    summary: "Two big buttons: do it yourself or let AI do it",
    babySimple:
      "Gold button = walk the 4 steps yourself with our hand holding yours. Blue button = sit back and let the robot helper run the steps.",
    whatToClick: "Tap the gold Start Step 1 button, or tap Let AI Do It For Me.",
    voiceScript:
      "You only need one click to begin. Tap the gold button to walk through the four tiny steps yourself, or tap the blue Let AI Do It For Me button if you want the smart helper to set everything up while you watch.",
    estimatedDurationSec: 14,
    ar: {
      title: "من أين تبدأ؟",
      summary: "زران واضحان: ابدأ بنفسك أو دع الذكاء الاصطناعي يعمل",
      babySimple:
        "الزر الذهبي يعني أن تمشي في ٤ خطوات سهلة بنفسك. والزر الأزرق يعني أن تجلس وتترك المساعد الذكي يجهز كل شيء لك.",
      whatToClick:
        "اضغط الزر الذهبي (ابدأ الخطوة ١) أو الزر الأزرق (دع الذكاء الاصطناعي يقوم بذلك).",
      voiceScript:
        "تحتاج إلى ضغطة واحدة فقط لتبدأ. اضغط الزر الذهبي إذا أردت تجربة الخطوات الأربع البسيطة بنفسك، أو اضغط الزر الأزرق ليقوم المساعد الذكي بتجهيز كل شيء لك تلقائياً.",
      estimatedDurationSec: 15,
    },
  },
  "one-minute-map": {
    id: "one-minute-map",
    title: "1-Minute Whole-App Map",
    summary: "Every simple & advanced tool explained with zero jargon",
    babySimple:
      "Left side = the 4 easy steps to send emails. Right side = safety helpers (like warming up slowly and sharing boxes) so your emails never land in Spam.",
    whatToClick:
      "Switch between the 4 Easy Steps, Advanced Tools Made Simple, and Analyst Checklist tabs below.",
    voiceScript:
      "Here is the entire app in one minute, with zero hard words. First, you have four core steps: pick an offer, clean your list, write three short emails, and send them. Second, all the extra tools exist for one simple reason: safety and better results. Warm-Up starts slowly like saying hello softly. Inbox Sharing splits the work across multiple mailboxes so none get tired. A-B Testing tries two titles to keep the winner. Hot Leads puts excited people in a V-I-P basket. And the Profit Simulator is your pretend-play calculator before you send a single email.",
    estimatedDurationSec: 34,
    ar: {
      title: "خريطة التطبيق في دقيقة واحدة",
      summary: "كل الأدوات البسيطة والمتقدمة مشروحة بدون أي تعقيد",
      babySimple:
        "الفكرة كلها قسمان: ٤ خطوات بسيطة لإرسال الرسائل، وأدوات حماية ذكية تجعل رسائلك تصل للبريد الرئيسي ولا تذهب للرسائل المزعجة أبداً.",
      whatToClick:
        "بدّل بين التبويبات بالأسفل لقراءة الخطوات الأربع، أو شرح الأدوات المتقدمة ببساطة، أو قائمة المحلل السريعة.",
      voiceScript:
        "إليك التطبيق كله في دقيقة واحدة وبدون أي مصطلحات صعبة. أولاً لدينا أربع خطوات أساسية: اختر العرض، نظف قائمة الأسماء، اكتب ثلاث رسائل قصيرة، ثم أرسلها. ثانياً، كل الأدوات الإضافية موجودة لهدف واحد بسيط هو الأمان ونتائج أفضل. أداة التسخين تبدأ الإرسال ببطء حتى يثق بك جيميل. تدوير الحسابات يوزع الرسائل على أكثر من بريد حتى لا يتعب أي صندوق. اختبار العناوين يجرب عنوانين ويختار الفائز تلقائياً. العملاء المهتمون يجمع لك من فتح الرسالة مرتين. وحاسبة الأرباح تعطيك توقعاً واضحاً قبل أن تبدأ.",
      estimatedDurationSec: 36,
    },
  },
  offer: {
    id: "offer",
    title: "Step 1: Pick Your Offer",
    summary: "Tell the app what you are sharing and what you earn",
    babySimple:
      "Think of this like putting a price tag on a toy: what is its name, which website link should people click, and how many dollars do you earn per yes?",
    whatToClick:
      "Click any 1-click sample on the left, or fill the 3 boxes and tap the gold Save button.",
    voiceScript:
      "Step one is super easy. Just tell the app what you are sharing. You can click one of the ready sample offers on the left, or type the name, the website link, and how much money you earn each time someone signs up. Then tap the gold Save button to unlock step two.",
    estimatedDurationSec: 16,
    ar: {
      title: "الخطوة ١: اختر العرض",
      summary: "أخبر التطبيق ماذا تشارك وكم تربح من كل عملية",
      babySimple:
        "تخيل أنك تضع بطاقة سعر على منتج: ما اسمه، ما الرابط الذي يضغط عليه الناس، وكم دولاراً تكسب عندما يسجل شخص.",
      whatToClick:
        "اختر عرضاً جاهزاً من اليسار بضغطة واحدة، أو املأ الخانات الثلاث واضغط زر الحفظ الذهبي.",
      voiceScript:
        "الخطوة الأولى سهلة جداً. فقط أخبر التطبيق ما هو الشيء الذي تشاركه. يمكنك اختيار أحد العروض الجاهزة بضغطة واحدة، أو كتابة الاسم والرابط وقيمة الربح لكل تسجيل. بعدها اضغط زر الحفظ الذهبي لتفتح الخطوة الثانية.",
      estimatedDurationSec: 17,
    },
  },
  upload: {
    id: "upload",
    title: "Step 2: Add Your List",
    summary: "Drop in your contacts and clean out fake emails",
    babySimple:
      "Imagine checking addresses on envelopes before mailing: we throw away misspelled or fake addresses so none of your letters bounce back.",
    whatToClick:
      "Tap Use Sample Leads to test in 1 click, or drop your CSV files and click Merge Lists.",
    voiceScript:
      "Step two is for your list of people. You can tap Use Sample Leads to try it right away in one click, or drop your own spreadsheet files into the two boxes. The app automatically throws away broken or fake email addresses so only real, safe people stay in your list.",
    estimatedDurationSec: 16,
    ar: {
      title: "الخطوة ٢: أضف قائمة الأشخاص",
      summary: "ارفع قائمة جهات الاتصال ونظف العناوين الوهمية تلقائياً",
      babySimple:
        "تخيل أنك تفحص العناوين المكتوبة على الظروف قبل إرسالها: نرمي أي عنوان خطأ أو غير حقيقي حتى لا ترتد رسائلك.",
      whatToClick:
        "اضغط (استخدام بيانات تجريبية) للتجربة فوراً بضغطة واحدة، أو ارفع ملفاتك ثم اضغط دمج القوائم.",
      voiceScript:
        "الخطوة الثانية هي لقائمة الأشخاص. يمكنك الضغط على استخدام بيانات تجريبية للتجربة فوراً بضغطة واحدة، أو وضع ملفاتك في الصندوقين. يقوم التطبيق تلقائياً بحذف الإيميلات الوهمية أو الخاطئة لتبقى فقط العناوين الحقيقية والآمنة.",
      estimatedDurationSec: 18,
    },
  },
  pipeline: {
    id: "pipeline",
    title: "Step 3: Write Emails",
    summary: "One tap writes 3 friendly emails for every person",
    babySimple:
      "Instead of typing 100 letters by hand, tap one button and the app writes a friendly hello note, a helpful reminder, and a polite final check-in for each person.",
    whatToClick: "Tap Start Writing Emails and wait a few seconds for the green bar to finish.",
    voiceScript:
      "In step three, just tap the gold Write Emails button. The app writes three short, friendly, personalized emails for every single person on your list, and automatically stops following up the moment someone replies.",
    estimatedDurationSec: 14,
    ar: {
      title: "الخطوة ٣: كتابة الرسائل",
      summary: "ضغطة واحدة تكتب ٣ رسائل لطيفة ومخصصة لكل شخص",
      babySimple:
        "بدلاً من كتابة مئة رسالة بيدك، ضغطة واحدة تجعل التطبيق يكتب رسالة ترحيب لطيفة، وتذكيراً ودوداً، ومتابعة أخيرة مهذبة لكل شخص.",
      whatToClick: "اضغط زر (ابدأ كتابة الرسائل) وانتظر ثواني قليلة حتى يكتمل الشريط.",
      voiceScript:
        "في الخطوة الثالثة، كل ما عليك هو الضغط على زر كتابة الرسائل. سيقوم التطبيق بكتابة ثلاث رسائل قصيرة ولطيفة ومخصصة باسم كل شخص في قائمتك، ويتوقف تلقائياً بمجرد أن يرد عليك الشخص.",
      estimatedDurationSec: 16,
    },
  },
  results: {
    id: "results",
    title: "Step 4: Read & Send",
    summary: "Check your finished emails and send safely",
    babySimple:
      "Read any letter before mailing it. Pick which mailbox sends it, check it looks good, and tap Send Day 1 Emails.",
    whatToClick:
      "Click any person in the table to preview their email, then tap Send Day 1 Emails.",
    voiceScript:
      "In step four, you can inspect every finished email before anything leaves. Click any row to read the exact message, choose which email inbox sends it, and tap Send Day One Emails when you are happy.",
    estimatedDurationSec: 14,
    ar: {
      title: "الخطوة ٤: المراجعة والإرسال",
      summary: "اقرأ الرسائل الجاهزة قبل إرسالها ثم اضغط إرسال",
      babySimple:
        "تقرأ الرسالة قبل وضعها في صندوق البريد. اختر الحساب الذي سيرسل منه التطبيق، راجع النص، ثم اضغط إرسال رسائل اليوم الأول.",
      whatToClick: "اضغط على أي سطر في الجدول لقراءة الرسالة كاملة، ثم اضغط زر الإرسال الذهبي.",
      voiceScript:
        "في الخطوة الرابعة، يمكنك قراءة كل رسالة جاهزة قبل خروجها. اضغط على أي سطر لمشاهدة النص الكامل، واختر حساب البريد المرسل، ثم اضغط زر إرسال رسائل اليوم الأول عندما تكون جاهزاً.",
      estimatedDurationSec: 16,
    },
  },
  analytics: {
    id: "analytics",
    title: "Step 5: See Results",
    summary: "Clear scoreboard of opens, clicks, replies, and earnings",
    babySimple:
      "This is your report card: how many letters were opened, how many people clicked your link, how many replied, and estimated money earned.",
    whatToClick: "Look at the top 4 boxes and the single Next Best Step suggestion box.",
    voiceScript:
      "Here is your simple scoreboard. Look at the top boxes to see estimated earnings, how many people opened your emails, clicked your link, and replied, plus one clear tip on what to improve next.",
    estimatedDurationSec: 13,
    ar: {
      title: "الخطوة ٥: مشاهدة النتائج",
      summary: "لوحة واضحة لمن فتح الرسالة أو ضغط الرابط أو رد عليك",
      babySimple:
        "هذه ورقة النتائج البسيطة: كم شخصاً فتح الرسالة، وكم ضغط على الرابط، وكم رد عليك، وما هو الربح المتوقع.",
      whatToClick: "شاهد المربعات الأربعة في الأعلى، واقرأ صندوق الخطوة التالية المقترحة.",
      voiceScript:
        "هذه هي لوحة النتائج البسيطة. انظر إلى المربعات العلوية لتعرف الأرباح التقديرية، وعدد من فتحوا رسائلك، ومن ضغطوا على الرابط، ومن ردوا عليك، مع نصيحة واحدة واضحة لتحسين النتيجة.",
      estimatedDurationSec: 16,
    },
  },
  agent: {
    id: "agent",
    title: "AI Assistant",
    summary: "Tell the smart helper your goal and let it work for you",
    babySimple:
      "Instead of clicking every step yourself, tell the robot helper what you want—and choose 'Ask Me First' if you want to approve before anything sends.",
    whatToClick:
      "Tap a 1-click task button (like Do Everything For Me) or type your wish in plain words.",
    voiceScript:
      "The AI Assistant can run the whole workflow for you. Tap a one-click task like Do Everything For Me, or type what you want in plain everyday words. Leave Ask Me First selected if you want to say yes before anything sends.",
    estimatedDurationSec: 15,
    ar: {
      title: "المساعد الذكي",
      summary: "أخبر المساعد الذكي بهدفك ودعه ينفذ الخطوات عنك",
      babySimple:
        "بدلاً من الضغط على كل خطوة بنفسك، أخبر المساعد الذكي بما تريد، ويمكنك تفعيل خيار (اسألني أولاً) لتوافق قبل إرسال أي رسالة.",
      whatToClick: "اضغط على مهمة جاهزة مثل (افعل كل شيء لي) أو اكتب طلبك بكلمات بسيطة.",
      voiceScript:
        "المساعد الذكي يمكنه تنفيذ العمل كله بدلاً منك. اضغط على مهمة سريعة مثل افعل كل شيء لي، أو اكتب ما تريده بكلمات عادية بسيطة. واختر اسألني أولاً إذا أردت الموافقة قبل الإرسال.",
      estimatedDurationSec: 16,
    },
  },
  simulator: {
    id: "simulator",
    title: "Profit Simulator",
    summary: "Play with sliders to test 'what-if' money scenarios",
    babySimple:
      "A pretend-play calculator! Move the sliders for 'money per sale' and 'how many emails per day' to see what your numbers look like before you spend anything.",
    whatToClick: "Drag any slider left or right, or tap a 1-click preset like Safe Starter.",
    voiceScript:
      "This is your pretend-play profit calculator. Slide the bars for how much you earn per sale and how many people you email each day to see estimated earnings over six, twelve, or twenty-four months.",
    estimatedDurationSec: 14,
    ar: {
      title: "حاسبة الأرباح التوقعية",
      summary: "حرّك المؤشرات لتجربة سيناريوهات الربح قبل الإرسال",
      babySimple:
        "حاسبة تجربة آمنة! حرّك الأشرطة لترى كم قد تربح إذا أرسلت عدداً أكبر أو ارتفع سعر العرض، بدون أن ترسل أي رسالة حقيقية.",
      whatToClick: "اسحب أي مؤشر يميناً أو يساراً، أو اختر نموذجاً جاهزاً بضغطة واحدة.",
      voiceScript:
        "هذه هي حاسبة الأرباح التجريبية. حرّك أشرطة الربح لكل عملية وعدد الرسائل اليومية لتشاهد التوقعات خلال ستة أو اثني عشر أو أربعة وعشرين شهراً قبل أن تبدأ.",
      estimatedDurationSec: 16,
    },
  },
  teach: {
    id: "teach",
    title: "Teach the AI",
    summary: "Drop old winning emails or notes so the AI learns your style",
    babySimple:
      "Like showing a chef your favorite family recipe: share past emails that worked well, and the AI writes like your best work next time.",
    whatToClick: "Paste a short tip or upload a past winning CSV so the AI remembers it.",
    voiceScript:
      "Have notes or an old spreadsheet from a campaign that worked great? Drop it right here so the AI remembers your winning style next time it writes emails for you.",
    estimatedDurationSec: 11,
    ar: {
      title: "علّم الذكاء الاصطناعي",
      summary: "شارك أمثلتك الناجحة السابقة ليتعلم الذكاء الاصطناعي أسلوبك",
      babySimple:
        "مثل أن تعطي الطباخ وصفتك المفضلة: أضف هنا رسائل أو ملاحظات نجحت معك سابقاً ليستخدمها الذكاء الاصطناعي في المرة القادمة.",
      whatToClick: "اكتب نصيحة سريعة أو ارفع ملف نتائج قديم ليحفظه المساعد الذكي.",
      voiceScript:
        "هل لديك ملاحظات أو ملف لحملة نجحت معك سابقاً؟ أضفها هنا ليتذكر الذكاء الاصطناعي أسلوبك الناجح في المرات القادمة.",
      estimatedDurationSec: 13,
    },
  },
  schedule: {
    id: "schedule",
    title: "Automatic Schedule",
    summary: "Set gentle timers so cleanup and checks run automatically",
    babySimple:
      "Like setting an alarm clock: tell the app to tidy up bad emails or check subject-line winners automatically on a schedule.",
    whatToClick: "Turn on any simple timer switch to let that helper task run on schedule.",
    voiceScript:
      "Set simple timers here so the app cleans bad email addresses, checks for winning subject lines, and handles small maintenance tasks automatically while you are away.",
    estimatedDurationSec: 11,
    ar: {
      title: "الجدول التلقائي",
      summary: "اضبط مؤقتات بسيطة لتعمل المهام الروتينية تلقائياً",
      babySimple:
        "مثل ضبط المنبّه: اختر أن ينظف التطبيق الإيميلات الخاطئة أو يفحص العناوين الفائزة تلقائياً في الوقت الذي تحدده.",
      whatToClick: "فعّل أي مفتاح تشغيل بجانب المهمة التي تريدها أن تعمل تلقائياً.",
      voiceScript:
        "اضبط مؤقتات بسيطة هنا ليقوم التطبيق بتنظيف الإيميلات الخاطئة وفحص العناوين الفائزة وتشغيل المهام الصغيرة تلقائياً أثناء غيابك.",
      estimatedDurationSec: 13,
    },
  },
  senders: {
    id: "senders",
    title: "Email Accounts",
    summary: "Plug in the email mailbox that sends your messages",
    babySimple:
      "Before sending a letter, you need a return mailbox. Enter your email details here and tap Test so we know it connects safely.",
    whatToClick: "Fill in your email address and server details, then tap Test Connection.",
    voiceScript:
      "This is where you plug in your sending email account. Type your mail server, username, and password, then tap Test to make sure it connects cleanly and safely.",
    estimatedDurationSec: 11,
    ar: {
      title: "حسابات البريد المرسلة",
      summary: "اربط صندوق البريد الذي سترسل منه رسائلك",
      babySimple:
        "قبل إرسال أي رسالة تحتاج إلى صندوق بريد يخرج منه الإرسال. أضف بيانات بريدك هنا واضغط اختبار للتأكد أنه يعمل بأمان.",
      whatToClick: "أدخل بيانات البريد والخادم ثم اضغط زر الاختبار.",
      voiceScript:
        "هنا تربط حساب البريد الذي سيُرسل منه التطبيق. أدخل عنوان الخادم واسم المستخدم وكلمة المرور، ثم اضغط اختبار للتأكد من أن الاتصال سليم وآمن.",
      estimatedDurationSec: 14,
    },
  },
  warmup: {
    id: "warmup",
    title: "Warm-Up Helper",
    summary: "Start slow like whispering, not shouting, to avoid Spam",
    babySimple:
      "If a brand-new mailbox sends 500 emails on Day 1, Gmail thinks it's a spammer. Warm-Up sends 5 on Day 1, 10 on Day 2, building trust slowly.",
    whatToClick: "Pick a 1-click preset like Conservative or Standard, then tap Save Schedule.",
    voiceScript:
      "New email accounts should never shout on day one. Pick a one-click preset like Conservative or Standard, and this helper gently sends a few more emails each day so Gmail and Outlook trust your inbox and keep you out of Spam.",
    estimatedDurationSec: 15,
    ar: {
      title: "مساعد التسخين التدريجي",
      summary: "ابدأ الإرسال ببطء حتى يثق بك جيميل ولا يضعك في السبام",
      babySimple:
        "إذا أرسل حساب جديد ٥٠٠ رسالة في أول يوم يظنه جيميل مزعجاً. التسخين يبدأ بـ ٥ رسائل اليوم ثم ١٠ غداً ليبني الثقة بهدوء.",
      whatToClick: "اختر خطة جاهزة مثل (محافظ) أو (قياسي) بضغطة واحدة.",
      voiceScript:
        "الحسابات الجديدة يجب أن تبدأ بهدوء. اختر خطة جاهزة مثل الخطة المحافظة أو القياسية، وسيزيد التطبيق عدد الرسائل تدريجياً كل يوم حتى يثق جيميل وأوتلوك بصندوقك وتبتعد عن الرسائل المزعجة.",
      estimatedDurationSec: 17,
    },
  },
  rotation: {
    id: "rotation",
    title: "Inbox Sharing",
    summary: "Take turns across multiple mailboxes so none get tired",
    babySimple:
      "Don't carry 100 heavy bags with one hand! Share the work across 3 or 4 email accounts so each inbox stays light, safe, and healthy.",
    whatToClick: "Check the email accounts you want in the team and tap Save Rotation Pool.",
    voiceScript:
      "Have two or more email accounts? Group them together here so the app takes turns sending from each inbox automatically. Sharing the load keeps every single account safe and healthy.",
    estimatedDurationSec: 12,
    ar: {
      title: "تدوير الحسابات",
      summary: "توزيع الإرسال بالتناوب بين عدة حسابات لحماية كل حساب",
      babySimple:
        "لا تحمل مئة حقيبة بيد واحدة! وزّع الرسائل بين عدة حسابات بريدية حتى يرتاح كل حساب ويبقى آمناً وسليماً.",
      whatToClick: "حدد الحسابات التي تريد مشاركتها في المجموعة واضغط حفظ.",
      voiceScript:
        "هل لديك أكثر من حساب بريد؟ اجمعها معاً هنا ليتناوب التطبيق في الإرسال من كل حساب تلقائياً، مما يحافظ على سلامة جميع حساباتك.",
      estimatedDurationSec: 14,
    },
  },
  experiments: {
    id: "experiments",
    title: "Subject A/B Tests",
    summary: "Try two email titles on a few people and keep the winner",
    babySimple:
      "Which headline gets more smiles? Show Title A to 10 people and Title B to 10 people. Whichever wins gets sent to everyone else automatically.",
    whatToClick: "Type Subject A and Subject B, then tap Start Test.",
    voiceScript:
      "Not sure which email title gets more opens? Type Subject A and Subject B. A small test group sees each version, and the app automatically sends the winning title to everyone else.",
    estimatedDurationSec: 12,
    ar: {
      title: "اختبار العناوين A/B",
      summary: "جرب عنوانين على عينة صغيرة وأرسل الفائز للجميع تلقائياً",
      babySimple:
        "أي عنوان يجذب الناس أكثر؟ نرسل العنوان الأول لعشرة أشخاص والثاني لعشرة أشخاص، والفائز يُرسل تلقائياً لبقية القائمة.",
      whatToClick: "اكتب العنوان الأول والعنوان الثاني ثم اضغط بدء الاختبار.",
      voiceScript:
        "لست متأكداً أي عنوان بريد يجذب أكثر؟ اكتب العنوان أ والعنوان ب. يجرب التطبيق الاثنين على مجموعة صغيرة ثم يرسل العنوان الفائز تلقائياً لبقية القائمة.",
      estimatedDurationSec: 15,
    },
  },
  segments: {
    id: "segments",
    title: "Hot Leads",
    summary: "Put people who open twice or click in a VIP basket",
    babySimple:
      "When someone peeks at your letter twice or taps your link, they are raising their hand! We put them in this VIP list automatically.",
    whatToClick: "Review the VIP people listed here and send them your best follow-up.",
    voiceScript:
      "Whenever someone opens your email twice or clicks your link, we automatically move them into this Hot Leads VIP list so you can focus on the most interested people first.",
    estimatedDurationSec: 11,
    ar: {
      title: "العملاء المهتمون جداً",
      summary: "تجميع كل من فتح رسالتك مرتين أو ضغط الرابط في قائمة خاصة",
      babySimple:
        "عندما يفتح شخص رسالتك مرتين أو يضغط على الرابط فهذا يعني أنه مهتم جداً! نجمعه لك هنا في قائمة كبار المهتمين تلقائياً.",
      whatToClick: "راجع قائمة المهتمين هنا وركز متابعتك عليهم أولاً.",
      voiceScript:
        "كلما فتح شخص رسالتك مرتين أو ضغط على الرابط، ينقله التطبيق تلقائياً إلى قائمة العملاء المهتمين لتتواصل معهم أولاً.",
      estimatedDurationSec: 13,
    },
  },
  seeds: {
    id: "seeds",
    title: "Test Inboxes",
    summary: "Mail a quiet test copy to yourself to check Spam placement",
    babySimple:
      "Before mailing to strangers, mail a copy to your own secret Gmail or Outlook address so you can open your phone and check: did it land in Inbox or Spam?",
    whatToClick: "Add your own Gmail/Outlook test addresses and click Save Seed List.",
    voiceScript:
      "Add your own Gmail, Outlook, or Yahoo test addresses here. We quietly send a copy to those boxes during every campaign so you can verify your emails land in the main Inbox, not Spam.",
    estimatedDurationSec: 12,
    ar: {
      title: "صناديق الفحص التجريبية",
      summary: "أرسل نسخة لنفسك للتأكد أن الرسالة تصل للوارد وليس للسبام",
      babySimple:
        "قبل الإرسال للناس، أرسل نسخة سرية إلى بريدك الشخصي في جيميل أو أوتلوك لتتأكد بعينك أن الرسالة وصلت للبريد الرئيسي وليس للرسائل المزعجة.",
      whatToClick: "أضف عناوينك التجريبية هنا واضغط حفظ.",
      voiceScript:
        "أضف عناوينك الخاصة في جيميل أو أوتلوك هنا. سيرسل التطبيق نسخة صامتة لها مع كل حملة لتتأكد أن رسائلك تصل إلى البريد الرئيسي دائماً.",
      estimatedDurationSec: 15,
    },
  },
  notifications: {
    id: "notifications",
    title: "Alerts & Winners",
    summary: "Clear notices when a test wins or open rates drop",
    babySimple:
      "A friendly doorbell that rings only when good news happens (a winning title!) or if something needs a quick check.",
    whatToClick: "Read the latest alert cards or tap Mark All Read.",
    voiceScript:
      "Every time a subject test picks a winner or an open rate changes suddenly, a simple alert pops up right here so you never miss anything important.",
    estimatedDurationSec: 10,
    ar: {
      title: "التنبيهات والفائزون",
      summary: "إشعارات واضحة عند فوز عنوان أو تغير نسبة الفتح",
      babySimple:
        "جرس تنبيه لطيف يخبرك فوراً عند وجود خبر سعيد مثل فوز عنوان، أو إذا احتاج شيء لمراجعتك.",
      whatToClick: "اقرأ التنبيهات الأحدث أو اضغط تحديد الكل كمقروء.",
      voiceScript:
        "في كل مرة يفوز فيها عنوان في الاختبار أو تتغير نسبة الفتح، يظهر تنبيه واضح هنا حتى لا يفوتك أي شيء مهم.",
      estimatedDurationSec: 12,
    },
  },
  settings: {
    id: "settings",
    title: "App Settings",
    summary: "Save your default email server and optional keys",
    babySimple:
      "The cupboard where you keep your default mail server details and optional helper keys safe in one place.",
    whatToClick: "Update any default server field and click Save Settings.",
    voiceScript:
      "Save your main email server details here, and add optional AI model keys if you want to connect your own accounts.",
    estimatedDurationSec: 9,
    ar: {
      title: "إعدادات التطبيق",
      summary: "احفظ بيانات خادم البريد الافتراضية والمفاتيح الاختيارية",
      babySimple: "المكان الهادئ الذي تحفظ فيه بيانات البريد الأساسية وأي مفاتيح إضافية بأمان.",
      whatToClick: "عدّل أي حقل تريده ثم اضغط حفظ الإعدادات.",
      voiceScript:
        "احفظ هنا تفاصيل خادم البريد الرئيسي وأي مفاتيح ذكاء اصطناعي اختيارية إذا أردت ربط حساباتك الخاصة.",
      estimatedDurationSec: 12,
    },
  },
  intelligence: {
    id: "intelligence",
    title: "AI Tips & Goals",
    summary: "Pick one simple goal and watch the AI improve it",
    babySimple:
      "Point at a target—like 'more replies' or 'more clicks'—and tap Advance Goal so the AI tweaks your strategy toward it step by step.",
    whatToClick: "Choose a target goal and tap Advance Goal.",
    voiceScript:
      "Set a clear target like more replies or more revenue, and tap Advance Goal to let the AI improve your strategy step by step.",
    estimatedDurationSec: 10,
    ar: {
      title: "أهداف ونصائح الذكاء الاصطناعي",
      summary: "اختر هدفاً بسيطاً وشاهد الذكاء الاصطناعي يحسن النتائج نحوه",
      babySimple:
        "أشِر إلى هدف واضح مثل (ردود أكثر) أو (أرباح أعلى) واضغط زر التقدم نحو الهدف ليحسن النظام خطتك خطوة بخطوة.",
      whatToClick: "اختر هدفاً واضحاً واضغط زر التقدم نحو الهدف.",
      voiceScript:
        "حدد هدفاً واضحاً مثل زيادة الردود أو زيادة الأرباح، ثم اضغط التقدم نحو الهدف ليطور الذكاء الاصطناعي خطتك خطوة بخطوة.",
      estimatedDurationSec: 13,
    },
  },
};

export interface CustomAudioMeta {
  sectionId: SectionAudioId;
  sourceType: "file" | "url";
  fileName: string;
  url?: string;
  mimeType?: string;
  durationSec: number;
  updatedAt: string;
}

interface StoredAudioRecord extends CustomAudioMeta {
  blob?: Blob;
}

export interface AudioPlaybackSnapshot {
  activeSectionId: SectionAudioId | null;
  playing: boolean;
  muted: boolean;
  language: GuideLanguage;
  elapsedSec: number;
  durationSec: number;
  sourceLabel: "Uploaded Audio" | "Voice Guide";
  customMetaMap: Partial<Record<SectionAudioId, CustomAudioMeta>>;
}

const DB_NAME = "ie_section_audio_db";
const STORE_NAME = "section_audio";
const META_CACHE_KEY = "ie_section_audio_meta_v1";
const MUTE_KEY = "ie_section_audio_muted_v1";
const LANG_KEY = "ie_guide_lang_v1";

let customMetaCache: Partial<Record<SectionAudioId, CustomAudioMeta>> = {};
let prefsLoaded = false;
let dbLoaded = false;

let activeSectionId: SectionAudioId | null = null;
let playing = false;
let muted = false;
let language: GuideLanguage = "en";
let elapsedSec = 0;
let durationSec = 0;
let activeAudioEl: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let progressTimer: number | null = null;
let playGeneration = 0;

export const INITIAL_AUDIO_PLAYBACK_SNAPSHOT: AudioPlaybackSnapshot = {
  activeSectionId: null,
  playing: false,
  muted: false,
  language: "en",
  elapsedSec: 0,
  durationSec: 0,
  sourceLabel: "Voice Guide",
  customMetaMap: {},
};

const listeners = new Set<() => void>();

export function hydrateAudioExplainerPrefs(): boolean {
  if (prefsLoaded || typeof window === "undefined") return false;
  prefsLoaded = true;
  let changed = false;
  try {
    const nextMuted = window.localStorage.getItem(MUTE_KEY) === "1";
    if (nextMuted !== muted) {
      muted = nextMuted;
      changed = true;
    }
    const storedLang = window.localStorage.getItem(LANG_KEY);
    if ((storedLang === "ar" || storedLang === "en") && storedLang !== language) {
      language = storedLang;
      changed = true;
    }
    const rawMeta = window.localStorage.getItem(META_CACHE_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Partial<Record<SectionAudioId, CustomAudioMeta>>;
      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
        customMetaCache = parsed;
        changed = true;
      }
    }
  } catch {
    // ignore localStorage read issues
  }
  return changed;
}

function persistMetaCache() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(META_CACHE_KEY, JSON.stringify(customMetaCache));
  } catch {
    // ignore storage quota errors
  }
}

function notify() {
  listeners.forEach((fn) => fn());
}

export function getLocalizedSectionCopy(
  sectionId: SectionAudioId,
  lang: GuideLanguage = language,
): LocalizedAudioText {
  const base = SECTION_AUDIO_SCRIPTS[sectionId];
  return lang === "ar" ? base.ar : base;
}

export function getGuideLanguage(): GuideLanguage {
  return language;
}

export function setGuideLanguage(nextLang: GuideLanguage) {
  if (language === nextLang) return;
  language = nextLang;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LANG_KEY, nextLang);
    } catch {
      // ignore storage errors
    }
  }

  // If a built-in voice guide is currently playing, restart it immediately in the new language
  if (playing && activeSectionId && !customMetaCache[activeSectionId]) {
    const currentId = activeSectionId;
    void playSectionAudio(currentId, { restart: true });
    return;
  }

  notify();
}

export function toggleGuideLanguage(): GuideLanguage {
  const next: GuideLanguage = language === "en" ? "ar" : "en";
  setGuideLanguage(next);
  return next;
}

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "sectionId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open audio database"));
  });
}

async function readRecordFromDb(sectionId: SectionAudioId): Promise<StoredAudioRecord | null> {
  try {
    const db = await openAudioDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(sectionId);
      req.onsuccess = () => resolve((req.result as StoredAudioRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function hydrateAudioExplainerCatalog(): Promise<void> {
  if (typeof window === "undefined") return;
  if (hydrateAudioExplainerPrefs()) {
    notify();
  }
  if (dbLoaded) return;
  dbLoaded = true;
  try {
    const db = await openAudioDb();
    const records = await new Promise<StoredAudioRecord[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredAudioRecord[] | undefined) ?? []);
      req.onerror = () => resolve([]);
    });
    const nextMap: Partial<Record<SectionAudioId, CustomAudioMeta>> = {};
    for (const rec of records) {
      nextMap[rec.sectionId] = {
        sectionId: rec.sectionId,
        sourceType: rec.sourceType,
        fileName: rec.fileName,
        url: rec.url,
        mimeType: rec.mimeType,
        durationSec: rec.durationSec,
        updatedAt: rec.updatedAt,
      };
    }
    customMetaCache = nextMap;
    persistMetaCache();
    notify();
  } catch {
    // keep cached metadata if IndexedDB is unavailable
  }
}

function probeAudioDuration(src: string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(15);
      return;
    }
    const audio = new Audio();
    const cleanup = () => {
      audio.src = "";
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(15);
    }, 1800);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 15;
      cleanup();
      resolve(Math.max(1, Math.round(dur)));
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(15);
    };
    audio.src = src;
  });
}

export async function saveSectionAudioFile(
  sectionId: SectionAudioId,
  file: File,
): Promise<CustomAudioMeta> {
  const objectUrl = URL.createObjectURL(file);
  let detectedDuration = 15;
  try {
    detectedDuration = await probeAudioDuration(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const record: StoredAudioRecord = {
    sectionId,
    sourceType: "file",
    fileName: file.name,
    mimeType: file.type || "audio/mpeg",
    durationSec: detectedDuration,
    updatedAt: new Date().toISOString(),
    blob: file,
  };

  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save audio file"));
    });
  } catch {
    // fallback still populates session metadata cache
  }

  const meta: CustomAudioMeta = {
    sectionId: record.sectionId,
    sourceType: record.sourceType,
    fileName: record.fileName,
    mimeType: record.mimeType,
    durationSec: record.durationSec,
    updatedAt: record.updatedAt,
  };
  customMetaCache = { ...customMetaCache, [sectionId]: meta };
  persistMetaCache();
  if (activeSectionId === sectionId) {
    stopSectionAudio();
  } else {
    notify();
  }
  return meta;
}

export async function saveSectionAudioUrl(
  sectionId: SectionAudioId,
  rawUrl: string,
): Promise<CustomAudioMeta> {
  const trimmed = rawUrl.trim();
  const detectedDuration = await probeAudioDuration(trimmed);
  let labelName = "Linked audio";
  try {
    const u = new URL(trimmed);
    const tail = u.pathname.split("/").filter(Boolean).pop();
    if (tail) labelName = decodeURIComponent(tail);
  } catch {
    labelName = trimmed.slice(0, 32);
  }

  const record: StoredAudioRecord = {
    sectionId,
    sourceType: "url",
    fileName: labelName,
    url: trimmed,
    durationSec: detectedDuration,
    updatedAt: new Date().toISOString(),
  };

  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save audio URL"));
    });
  } catch {
    // continue with in-memory + localStorage metadata
  }

  const meta: CustomAudioMeta = {
    sectionId,
    sourceType: "url",
    fileName: record.fileName,
    url: trimmed,
    durationSec: detectedDuration,
    updatedAt: record.updatedAt,
  };
  customMetaCache = { ...customMetaCache, [sectionId]: meta };
  persistMetaCache();
  if (activeSectionId === sectionId) {
    stopSectionAudio();
  } else {
    notify();
  }
  return meta;
}

export async function removeSectionAudio(sectionId: SectionAudioId): Promise<void> {
  if (activeSectionId === sectionId) {
    stopSectionAudio();
  }
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(sectionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IndexedDB delete failure
  }
  const next = { ...customMetaCache };
  delete next[sectionId];
  customMetaCache = next;
  persistMetaCache();
  notify();
}

export function exportAudioLinksManifest(): string {
  const urls: Record<string, { url: string; fileName: string }> = {};
  for (const [k, meta] of Object.entries(customMetaCache)) {
    if (meta?.sourceType === "url" && meta.url) {
      urls[k] = { url: meta.url, fileName: meta.fileName };
    }
  }
  return JSON.stringify({ version: 1, links: urls }, null, 2);
}

function clearEnginesOnly() {
  if (progressTimer !== null && typeof window !== "undefined") {
    window.clearInterval(progressTimer);
    progressTimer = null;
  }
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.onended = null;
    activeAudioEl.ontimeupdate = null;
    activeAudioEl.onerror = null;
    activeAudioEl.src = "";
    activeAudioEl = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore speech synthesis cancellation errors
    }
  }
}

export function stopSectionAudio() {
  playGeneration += 1;
  clearEnginesOnly();
  activeSectionId = null;
  playing = false;
  elapsedSec = 0;
  durationSec = 0;
  notify();
}

export function pauseSectionAudio() {
  playGeneration += 1;
  clearEnginesOnly();
  playing = false;
  notify();
}

export function setAudioMuted(nextMuted: boolean) {
  muted = nextMuted;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }
  if (activeAudioEl) {
    activeAudioEl.muted = muted;
  }
  if (muted && typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  notify();
}

export function toggleAudioMuted(): boolean {
  setAudioMuted(!muted);
  return muted;
}

function pickVoiceForLanguage(lang: GuideLanguage): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    const prefix = lang === "ar" ? "ar" : "en";
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix) && v.localService) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ??
      null
    );
  } catch {
    return null;
  }
}

function startVoiceGuideFallback(sectionId: SectionAudioId, startOffsetSec: number, gen: number) {
  const localized = getLocalizedSectionCopy(sectionId, language);
  durationSec = localized.estimatedDurationSec;
  elapsedSec = Math.min(startOffsetSec, durationSec);
  playing = true;
  notify();

  if (!muted && typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      const utterance = new SpeechSynthesisUtterance(localized.voiceScript);
      utterance.lang = language === "ar" ? "ar-SA" : "en-US";
      const matchedVoice = pickVoiceForLanguage(language);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
      utterance.rate = language === "ar" ? 0.94 : 0.96;
      utterance.pitch = 1.0;
      utterance.volume = 0.95;
      utterance.onend = () => {
        if (gen !== playGeneration) return;
        clearEnginesOnly();
        playing = false;
        elapsedSec = durationSec;
        notify();
      };
      utterance.onerror = () => {
        // Keep the visual timer running smoothly even if OS TTS has no voices
      };
      window.speechSynthesis.speak(utterance);
    } catch {
      // Visual timer fallback runs below
    }
  }

  if (typeof window !== "undefined") {
    const startedAt = Date.now() - elapsedSec * 1000;
    progressTimer = window.setInterval(() => {
      if (gen !== playGeneration) return;
      const next = (Date.now() - startedAt) / 1000;
      if (next >= durationSec) {
        clearEnginesOnly();
        playing = false;
        elapsedSec = durationSec;
        notify();
        return;
      }
      elapsedSec = next;
      notify();
    }, 250);
  }
}

export async function playSectionAudio(
  sectionId: SectionAudioId,
  options?: { restart?: boolean },
): Promise<void> {
  if (typeof window === "undefined") return;

  const isSameSection = activeSectionId === sectionId;
  const restart = options?.restart ?? false;
  const resumeOffset =
    isSameSection && !restart && elapsedSec > 0 && elapsedSec < durationSec - 0.3 ? elapsedSec : 0;

  playGeneration += 1;
  const gen = playGeneration;
  clearEnginesOnly();

  activeSectionId = sectionId;
  const customMeta = customMetaCache[sectionId];
  const fallbackScript = getLocalizedSectionCopy(sectionId, language);
  durationSec = customMeta?.durationSec ?? fallbackScript.estimatedDurationSec;
  elapsedSec = resumeOffset;
  playing = true;
  notify();

  if (customMeta) {
    const record = await readRecordFromDb(sectionId);
    if (gen !== playGeneration) return;

    let src: string | null = null;
    if (record?.blob) {
      activeObjectUrl = URL.createObjectURL(record.blob);
      src = activeObjectUrl;
    } else if (record?.url || customMeta.url) {
      src = record?.url ?? customMeta.url ?? null;
    }

    if (src) {
      const audio = new Audio(src);
      audio.muted = muted;
      activeAudioEl = audio;

      audio.onloadedmetadata = () => {
        if (gen !== playGeneration) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          durationSec = Math.max(1, Math.round(audio.duration));
        }
        if (resumeOffset > 0 && resumeOffset < durationSec) {
          audio.currentTime = resumeOffset;
        }
        notify();
      };
      audio.ontimeupdate = () => {
        if (gen !== playGeneration) return;
        elapsedSec = audio.currentTime;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          durationSec = Math.max(1, Math.round(audio.duration));
        }
        notify();
      };
      audio.onended = () => {
        if (gen !== playGeneration) return;
        clearEnginesOnly();
        playing = false;
        elapsedSec = durationSec;
        notify();
      };
      audio.onerror = () => {
        if (gen !== playGeneration) return;
        clearEnginesOnly();
        startVoiceGuideFallback(sectionId, resumeOffset, gen);
      };

      try {
        await audio.play();
        return;
      } catch {
        if (gen !== playGeneration) return;
        clearEnginesOnly();
        startVoiceGuideFallback(sectionId, resumeOffset, gen);
        return;
      }
    }
  }

  startVoiceGuideFallback(sectionId, resumeOffset, gen);
}

export function seekSectionAudio(sectionId: SectionAudioId, nextSeconds: number) {
  const meta = customMetaCache[sectionId];
  const maxDur =
    meta?.durationSec ?? getLocalizedSectionCopy(sectionId, language).estimatedDurationSec;
  const clamped = Math.max(0, Math.min(maxDur, nextSeconds));
  if (activeSectionId === sectionId && activeAudioEl) {
    activeAudioEl.currentTime = clamped;
    elapsedSec = clamped;
    notify();
    return;
  }
  if (activeSectionId === sectionId) {
    elapsedSec = clamped;
    if (playing) {
      void playSectionAudio(sectionId, { restart: false });
    } else {
      notify();
    }
  }
}

export function getAudioPlaybackSnapshot(): AudioPlaybackSnapshot {
  const customMeta = activeSectionId ? customMetaCache[activeSectionId] : undefined;
  return {
    activeSectionId,
    playing,
    muted,
    language,
    elapsedSec,
    durationSec,
    sourceLabel: customMeta ? "Uploaded Audio" : "Voice Guide",
    customMetaMap: customMetaCache,
  };
}

export function subscribeAudioPlayback(listener: () => void): () => void {
  listeners.add(listener);
  void hydrateAudioExplainerCatalog();
  return () => {
    listeners.delete(listener);
  };
}

export function formatAudioTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
