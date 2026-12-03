import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Flame,
  ListChecks,
  Pause,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Split,
  Target,
  Upload,
  Users,
  Volume2,
  Workflow,
} from "lucide-react";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import {
  getAudioPlaybackSnapshot,
  hydrateAudioExplainerPrefs,
  INITIAL_AUDIO_PLAYBACK_SNAPSHOT,
  pauseSectionAudio,
  playSectionAudio,
  setGuideLanguage,
  subscribeAudioPlayback,
  type AudioPlaybackSnapshot,
  type SectionAudioId,
} from "@/lib/audioExplainers";
import { cn } from "@/lib/utils";

type GuideTab = "core" | "advanced" | "analyst";

interface CoreBlock {
  num: string;
  to: string;
  audioId: SectionAudioId;
  icon: React.ComponentType<{ className?: string }>;
  en: {
    title: string;
    kidAnalogy: string;
    action: string;
    cta: string;
  };
  ar: {
    title: string;
    kidAnalogy: string;
    action: string;
    cta: string;
  };
}

interface AdvancedSimpleBlock {
  to: string;
  audioId: SectionAudioId;
  icon: React.ComponentType<{ className?: string }>;
  en: {
    title: string;
    kidPhrase: string;
    plainWhy: string;
    cta: string;
  };
  ar: {
    title: string;
    kidPhrase: string;
    plainWhy: string;
    cta: string;
  };
}

interface AnalystCheckItem {
  to: string;
  en: {
    q: string;
    a: string;
    linkLabel: string;
  };
  ar: {
    q: string;
    a: string;
    linkLabel: string;
  };
}

const CORE_BLOCKS: CoreBlock[] = [
  {
    num: "01",
    to: "/offer",
    audioId: "offer",
    icon: Target,
    en: {
      title: "Pick What You Share",
      kidAnalogy: "Like putting a price tag on a toy: name, website link, and how much you earn.",
      action: "Click 1 ready sample or type 3 short boxes.",
      cta: "Open Step 1",
    },
    ar: {
      title: "اختر العرض أو المنتج",
      kidAnalogy: "مثل وضع بطاقة على لعبة: ما اسمها، ما رابطها، وكم تربح عند كل عملية.",
      action: "اختر مثالاً جاهزاً بضغطة أو املأ ٣ خانات.",
      cta: "افتح الخطوة ١",
    },
  },
  {
    num: "02",
    to: "/upload",
    audioId: "upload",
    icon: Upload,
    en: {
      title: "Check Your List",
      kidAnalogy: "Like checking addresses on envelopes so no letter gets lost or returned.",
      action: "Tap 'Use Sample Leads' or drop your CSV file.",
      cta: "Open Step 2",
    },
    ar: {
      title: "أضف ونظّف القائمة",
      kidAnalogy: "مثل فحص العناوين على الظروف قبل الإرسال حتى لا تضيع أي رسالة.",
      action: "اضغط (بيانات تجريبية) أو ارفع ملف الأسماء.",
      cta: "افتح الخطوة ٢",
    },
  },
  {
    num: "03",
    to: "/pipeline",
    audioId: "pipeline",
    icon: Workflow,
    en: {
      title: "Write 3 Friendly Notes",
      kidAnalogy: "Instead of writing 100 letters by hand, 1 tap writes 3 polite notes per person.",
      action: "Tap 'Write Emails' and watch the bar finish.",
      cta: "Open Step 3",
    },
    ar: {
      title: "كتابة ٣ رسائل لطيفة",
      kidAnalogy: "بدلاً من كتابة ١٠٠ رسالة بيدك، ضغطة واحدة تكتب ٣ رسائل مهذبة لكل شخص.",
      action: "اضغط زر كتابة الرسائل وانتظر ثواني.",
      cta: "افتح الخطوة ٣",
    },
  },
  {
    num: "04",
    to: "/results",
    audioId: "results",
    icon: ListChecks,
    en: {
      title: "Mail & Count Smiles",
      kidAnalogy: "Read any note first, send slowly, and count who opened, clicked, or replied.",
      action: "Preview any email row, then tap Send.",
      cta: "Open Step 4",
    },
    ar: {
      title: "الإرسال ومشاهدة النتائج",
      kidAnalogy: "اقرأ أي رسالة قبل خروجها، أرسلها بهدوء، وشاهد من فتح أو ضغط الرابط.",
      action: "عاين الرسائل في الجدول ثم اضغط إرسال.",
      cta: "افتح الخطوة ٤",
    },
  },
];

const ADVANCED_SIMPLE_BLOCKS: AdvancedSimpleBlock[] = [
  {
    to: "/warmup",
    audioId: "warmup",
    icon: Flame,
    en: {
      title: "Warm-Up Helper",
      kidPhrase: "Whisper before you shout",
      plainWhy:
        "Sending 500 emails from a brand-new inbox looks suspicious. This sends 5 on Day 1, 10 on Day 2, so Gmail trusts you and skips Spam.",
      cta: "Open Warm-Up",
    },
    ar: {
      title: "مساعد التسخين التدريجي",
      kidPhrase: "اهمس أولاً قبل أن تتكلم بصوت عالٍ",
      plainWhy:
        "إرسال ٥٠٠ رسالة من حساب جديد يبدو مريباً. هذه الأداة تبدأ بـ ٥ رسائل اليوم ثم ١٠ غداً حتى يثق بك جيميل ولا يضعك في السبام.",
      cta: "افتح التسخين",
    },
  },
  {
    to: "/rotation",
    audioId: "rotation",
    icon: RefreshCw,
    en: {
      title: "Inbox Sharing",
      kidPhrase: "Two hands carry more",
      plainWhy:
        "Instead of overworking one email box, the app takes turns across multiple accounts automatically so every inbox stays healthy.",
      cta: "Open Sharing",
    },
    ar: {
      title: "تدوير الحسابات",
      kidPhrase: "يدان تحملان أكثر من يد واحدة",
      plainWhy:
        "بدلاً من إرهاق حساب بريد واحد، يتناوب التطبيق بين عدة حسابات تلقائياً ليحافظ على سلامة كل صندوق.",
      cta: "افتح التدوير",
    },
  },
  {
    to: "/experiments",
    audioId: "experiments",
    icon: Split,
    en: {
      title: "Subject A/B Tests",
      kidPhrase: "Test two doors, keep the winner",
      plainWhy:
        "Try Title A on a few people and Title B on a few people. Whichever gets more opens automatically goes to everyone else.",
      cta: "Open A/B Tests",
    },
    ar: {
      title: "اختبار العناوين A/B",
      kidPhrase: "جرّب بابين واختر الأفضل",
      plainWhy:
        "نجرب العنوان أ على عينة صغيرة والعنوان ب على عينة أخرى، والعنوان الفائز يُرسل تلقائياً لبقية القائمة.",
      cta: "افتح الاختبارات",
    },
  },
  {
    to: "/segments",
    audioId: "segments",
    icon: Users,
    en: {
      title: "Hot Leads VIP Basket",
      kidPhrase: "Watch who raises their hand",
      plainWhy:
        "When someone opens your email twice or clicks your link, they are put in a VIP list automatically so you follow up with warm people first.",
      cta: "Open Hot Leads",
    },
    ar: {
      title: "سلة العملاء المهتمين",
      kidPhrase: "انتبه لمن رفع يده متحمساً",
      plainWhy:
        "أي شخص يفتح رسالتك مرتين أو يضغط على الرابط يدخل هذه القائمة تلقائياً لتركز على الأكثر اهتماماً.",
      cta: "افتح المهتمين",
    },
  },
  {
    to: "/seeds",
    audioId: "seeds",
    icon: ShieldCheck,
    en: {
      title: "Test Inboxes (Seeds)",
      kidPhrase: "Mail a copy to yourself first",
      plainWhy:
        "Send a quiet test copy to your own Gmail or Outlook so you can check with your own eyes that emails land in Inbox, not Spam.",
      cta: "Open Test Inboxes",
    },
    ar: {
      title: "صناديق الفحص التجريبية",
      kidPhrase: "أرسل نسخة لنفسك أولاً",
      plainWhy:
        "ترسل نسخة صامتة لبريدك الشخصي في جيميل أو أوتلوك لتتأكد بعينك أن الرسالة تصل للوارد الرئيسي لا للسبام.",
      cta: "افتح الفحص",
    },
  },
  {
    to: "/agent",
    audioId: "simulator",
    icon: Bot,
    en: {
      title: "AI Helper & Money Play",
      kidPhrase: "Robot helper + pretend calculator",
      plainWhy:
        "Slide bars to test what-if earnings before sending, or tap 1 button so the AI runs the 4 steps—and asks your permission before sending.",
      cta: "Open AI Helper",
    },
    ar: {
      title: "المساعد الذكي وحاسبة الأرباح",
      kidPhrase: "مساعد آلي + حاسبة تجربة آمنة",
      plainWhy:
        "حرّك المؤشرات لتجربة الأرباح المتوقعة، أو اضغط زراً واحداً ليدير الذكاء الاصطناعي الخطوات مع خيار موافقتك قبل الإرسال.",
      cta: "افتح المساعد",
    },
  },
];

const ANALYST_CHECKS: AnalystCheckItem[] = [
  {
    to: "/offer",
    en: {
      q: "1. What is the whole product in one sentence?",
      a: "A guided 4-step outbound email & CPA campaign builder (Offer → Clean List → 3-Day Emails → Safe Send) with an optional AI Autopilot.",
      linkLabel: "Try Step 1",
    },
    ar: {
      q: "١. ما هو التطبيق كله في جملة واحدة؟",
      a: "منصة من ٤ خطوات سهلة لحملات البريد والعروض (اختيار العرض ← تنظيف القائمة ← كتابة ٣ رسائل ← الإرسال الآمن) مع مساعد ذكي اختياري.",
      linkLabel: "جرّب الخطوة ١",
    },
  },
  {
    to: "/upload",
    en: {
      q: "2. Can an analyst test everything in 30 seconds safely?",
      a: "Yes. Built-in Sample Offers and 1-Click Sample Leads run locally in Demo Mode—no real emails leave unless you connect an SMTP inbox and click Send.",
      linkLabel: "Try Sample Leads",
    },
    ar: {
      q: "٢. هل يمكن تجربة التطبيق في ٣٠ ثانية بأمان تام؟",
      a: "نعم. توجد عروض وقوائم تجريبية بضغطة واحدة في الوضع التجريبي—لن تخرج أي رسالة حقيقية إلا إذا ربطت بريدك وضغطت إرسال.",
      linkLabel: "جرّب البيانات الجاهزة",
    },
  },
  {
    to: "/warmup",
    en: {
      q: "3. Why are there extra tools like Warm-Up, Rotation & Seeds?",
      a: "They protect sender reputation: bad emails are stripped, new inboxes warm up slowly, multiple inboxes share the load, and seed boxes verify Inbox placement.",
      linkLabel: "Check Safety Tools",
    },
    ar: {
      q: "٣. لماذا توجد أدوات التسخين والتدوير وصناديق الفحص؟",
      a: "لحماية سمعة البريد: حذف العناوين التالفة، البدء التدريجي، توزيع الضغط على عدة حسابات، والتأكد من الوصول للبريد الرئيسي.",
      linkLabel: "افحص أدوات الأمان",
    },
  },
  {
    to: "/analytics",
    en: {
      q: "4. Where do results, ROI projections, and exports live?",
      a: "See opens, clicks, replies, and next-step advice on Analytics, or test 6/12/24-month ROI scenarios and export PDF/CSV reports in the Profit Simulator.",
      linkLabel: "View Live Results",
    },
    ar: {
      q: "٤. أين توجد النتائج وتوقعات الأرباح والتقارير؟",
      a: "شاهد نسب الفتح والنقرات والردود في صفحة النتائج، واختبر توقعات الأرباح لـ ٦ و١٢ و٢٤ شهراً في حاسبة الأرباح مع تصدير PDF وCSV.",
      linkLabel: "شاهد النتائج",
    },
  },
];

export function OneMinuteGuideSection() {
  const [tab, setTab] = useState<GuideTab>("core");
  const [snap, setSnap] = useState<AudioPlaybackSnapshot>(INITIAL_AUDIO_PLAYBACK_SNAPSHOT);

  useEffect(() => {
    hydrateAudioExplainerPrefs();
    setSnap(getAudioPlaybackSnapshot());
    return subscribeAudioPlayback(() => setSnap(getAudioPlaybackSnapshot()));
  }, []);

  const isAr = snap.language === "ar";

  const handleQuickPlay = (sectionId: SectionAudioId) => {
    const isPlayingThis = snap.activeSectionId === sectionId && snap.playing;
    if (isPlayingThis) {
      pauseSectionAudio();
    } else {
      void playSectionAudio(sectionId, { restart: true });
    }
  };

  return (
    <section
      id="one-minute-guide"
      data-tour-id="tour-one-minute-guide"
      aria-labelledby="one-minute-guide-heading"
      dir={isAr ? "rtl" : "ltr"}
      className="border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/45"
    >
      <div className="mx-auto max-w-screen-2xl px-6 py-10 lg:py-12 space-y-6">
        {/* Top Header + Language Switch */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-cyan)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isAr
                  ? "دليل الدقيقة الواحدة · شرح بسيط جداً بالعربية والإنجليزية"
                  : "60-Second Picture Guide · Zero Jargon · English & Arabic"}
              </span>
            </div>
            <h2
              id="one-minute-guide-heading"
              className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-[var(--color-text-primary)] text-balance"
            >
              {isAr
                ? "افهم التطبيق كله في دقيقة واحدة (بأبسط شرح ممكن)"
                : "Understand the whole app in 1 minute — explained simply"}
            </h2>
            <p className="font-sans text-sm lg:text-base leading-relaxed text-[var(--color-text-secondary)]">
              {isAr
                ? "سواء كنت مبتدئاً تماماً أو محللاً يفحص النظام بسرعة: هنا كل خطوة بسيطة وكل أداة متقدمة مشروحة كقصة قصيرة سهلة الفهم، مع صوت بالعربية أو الإنجليزية."
                : "Whether you are brand new or an analyst reviewing the app in 60 seconds, every simple step and every advanced safety tool is broken down in plain words—with English and Arabic voice guides."}
            </p>
          </div>

          <div
            dir="ltr"
            role="group"
            aria-label="Choose guide language"
            className="inline-flex h-10 items-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1 shrink-0 self-start lg:self-auto"
          >
            <button
              type="button"
              onClick={() => setGuideLanguage("en")}
              aria-pressed={!isAr}
              className={cn(
                "h-full rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                !isAr
                  ? "bg-[var(--color-gold)] text-[#0f1117]"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
              )}
            >
              English Guide
            </button>
            <button
              type="button"
              onClick={() => setGuideLanguage("ar")}
              aria-pressed={isAr}
              className={cn(
                "h-full rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                isAr
                  ? "bg-[var(--color-cyan)] text-[#0f1117]"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
              )}
            >
              الشرح بالعربية
            </button>
          </div>
        </div>

        {/* Built-in Voice Message Guide with Read-Along Text */}
        <SectionAudioExplainer sectionId="one-minute-map" defaultShowText />

        {/* 3 Segmented Perspective Tabs */}
        <div
          role="tablist"
          aria-label="1-minute breakdown views"
          className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border-subtle)] pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "core"}
            onClick={() => setTab("core")}
            className={cn(
              "inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
              tab === "core"
                ? "border-[var(--color-gold)] bg-[var(--color-gold)] text-[#0f1117]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <span>
              {isAr ? "١. الخطوات الأربع الأساسية (١٥ ثانية)" : "1. The 4 Core Steps (15s)"}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "advanced"}
            onClick={() => setTab("advanced")}
            className={cn(
              "inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
              tab === "advanced"
                ? "border-[var(--color-cyan)] bg-[var(--color-cyan)] text-[#0f1117]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <span>
              {isAr
                ? "٢. الأدوات المعقدة مشروحة ببساطة (٣٠ ثانية)"
                : "2. Complex Tools Made Baby-Simple (30s)"}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "analyst"}
            onClick={() => setTab("analyst")}
            className={cn(
              "inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
              tab === "analyst"
                ? "border-[var(--color-success)] bg-[var(--color-success)] text-[#0f1117]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <span>
              {isAr ? "٣. ملخص فحص المحلل السريع (١٥ ثانية)" : "3. Analyst 60-Second Check (15s)"}
            </span>
          </button>
        </div>

        {/* Tab 1: The 4 Core Steps */}
        {tab === "core" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {CORE_BLOCKS.map((block) => {
              const Icon = block.icon;
              const copy = isAr ? block.ar : block.en;
              const isPlayingThis = snap.activeSectionId === block.audioId && snap.playing;
              return (
                <div
                  key={block.num}
                  className="flex flex-col justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--color-gold)]">
                        {isAr ? `خطوة ${block.num}` : `Step ${block.num}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuickPlay(block.audioId)}
                          aria-label={isAr ? `استمع لشرح ${copy.title}` : `Listen to ${copy.title}`}
                          className={cn(
                            "inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors",
                            isPlayingThis
                              ? "border-[var(--color-cyan)] bg-[var(--color-cyan)]/15 text-[var(--color-cyan)]"
                              : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
                          )}
                        >
                          {isPlayingThis ? (
                            <Pause className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Volume2
                              className="h-3 w-3 text-[var(--color-gold)]"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {isPlayingThis ? (isAr ? "إيقاف" : "Pause") : isAr ? "اسمع" : "Listen"}
                          </span>
                        </button>
                        <Icon
                          className="h-4 w-4 text-[var(--color-cyan)] shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <h3 className="font-display text-base font-bold text-[var(--color-text-primary)]">
                      {copy.title}
                    </h3>

                    <p className="text-xs leading-relaxed text-[var(--color-text-primary)]/90">
                      <span className="font-semibold text-[var(--color-gold)]">
                        {isAr ? "تخيلها هكذا: " : "Think of it like: "}
                      </span>
                      {copy.kidAnalogy}
                    </p>

                    <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      <span className="font-semibold text-[var(--color-cyan)]">
                        {isAr ? "تضغط على: " : "You click: "}
                      </span>
                      {copy.action}
                    </p>
                  </div>

                  <Link
                    to={block.to}
                    className="pt-3 border-t border-[var(--color-border-subtle)]/70 inline-flex items-center justify-between text-xs font-semibold text-[var(--color-gold)] hover:underline"
                  >
                    <span>{copy.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 2: Complex Tools Made Baby-Simple */}
        {tab === "advanced" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ADVANCED_SIMPLE_BLOCKS.map((item) => {
              const Icon = item.icon;
              const copy = isAr ? item.ar : item.en;
              const isPlayingThis = snap.activeSectionId === item.audioId && snap.playing;
              return (
                <div
                  key={item.audioId}
                  className="flex flex-col justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon
                          className="h-4 w-4 text-[var(--color-cyan)] shrink-0"
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)] truncate">
                          {copy.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQuickPlay(item.audioId)}
                        aria-label={isAr ? `استمع لشرح ${copy.title}` : `Listen to ${copy.title}`}
                        className={cn(
                          "inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors",
                          isPlayingThis
                            ? "border-[var(--color-cyan)] bg-[var(--color-cyan)]/15 text-[var(--color-cyan)]"
                            : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
                        )}
                      >
                        {isPlayingThis ? (
                          <Pause className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Volume2
                            className="h-3 w-3 text-[var(--color-gold)]"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {isPlayingThis ? (isAr ? "إيقاف" : "Pause") : isAr ? "اسمع" : "Listen"}
                        </span>
                      </button>
                    </div>

                    <div className="text-xs font-semibold text-[var(--color-gold)]">
                      {isAr
                        ? `الفكرة البسيطة: "${copy.kidPhrase}"`
                        : `Simple Rule: "${copy.kidPhrase}"`}
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      {copy.plainWhy}
                    </p>
                  </div>

                  <Link
                    to={item.to}
                    className="pt-3 border-t border-[var(--color-border-subtle)]/70 inline-flex items-center justify-between text-xs font-semibold text-[var(--color-cyan)] hover:underline"
                  >
                    <span>{copy.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 3: Analyst 60-Second Check */}
        {tab === "analyst" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ANALYST_CHECKS.map((item) => {
              const copy = isAr ? item.ar : item.en;
              return (
                <div
                  key={item.to + copy.q}
                  className="flex flex-col justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle2
                        className="h-4 w-4 text-[var(--color-success)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                        {copy.q}
                      </h3>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      {copy.a}
                    </p>
                  </div>

                  <Link
                    to={item.to}
                    className="pt-3 border-t border-[var(--color-border-subtle)]/70 inline-flex items-center justify-between text-xs font-semibold text-[var(--color-gold)] hover:underline"
                  >
                    <span>{copy.linkLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
