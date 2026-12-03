import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Headphones,
  Link2,
  Mic,
  Pause,
  Play,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import {
  formatAudioTime,
  getAudioPlaybackSnapshot,
  getLocalizedSectionCopy,
  hydrateAudioExplainerPrefs,
  INITIAL_AUDIO_PLAYBACK_SNAPSHOT,
  pauseSectionAudio,
  playSectionAudio,
  removeSectionAudio,
  saveSectionAudioFile,
  saveSectionAudioUrl,
  seekSectionAudio,
  setGuideLanguage,
  subscribeAudioPlayback,
  toggleAudioMuted,
  type AudioPlaybackSnapshot,
  type SectionAudioId,
} from "@/lib/audioExplainers";
import { cn } from "@/lib/utils";

export interface SectionAudioExplainerProps {
  sectionId: SectionAudioId;
  compact?: boolean;
  defaultShowText?: boolean;
  className?: string;
}

export function SectionAudioExplainer({
  sectionId,
  compact = false,
  defaultShowText = false,
  className,
}: SectionAudioExplainerProps) {
  const [snap, setSnap] = useState<AudioPlaybackSnapshot>(INITIAL_AUDIO_PLAYBACK_SNAPSHOT);
  const [showUploader, setShowUploader] = useState(false);
  const [showTranscript, setShowTranscript] = useState(defaultShowText);
  const [urlInput, setUrlInput] = useState("");
  const [savingAudio, setSavingAudio] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    hydrateAudioExplainerPrefs();
    setSnap(getAudioPlaybackSnapshot());
    return subscribeAudioPlayback(() => {
      setSnap(getAudioPlaybackSnapshot());
    });
  }, []);

  const isAr = snap.language === "ar";
  const script = getLocalizedSectionCopy(sectionId, snap.language);
  const customMeta = snap.customMetaMap[sectionId];
  const isCurrent = snap.activeSectionId === sectionId;
  const isPlaying = isCurrent && snap.playing;
  const totalSec = isCurrent
    ? Math.max(1, snap.durationSec)
    : (customMeta?.durationSec ?? script.estimatedDurationSec);
  const currentSec = isCurrent ? Math.min(totalSec, snap.elapsedSec) : 0;
  const pct = Math.min(100, Math.round((currentSec / Math.max(1, totalSec)) * 100));
  const sourceLabel = customMeta
    ? isAr
      ? "ملف صوتي مرفوع"
      : "Uploaded Audio"
    : isAr
      ? "دليل صوتي"
      : "Voice Guide";

  const handleTogglePlay = () => {
    if (isPlaying) {
      pauseSectionAudio();
    } else {
      setShowTranscript(true);
      void playSectionAudio(sectionId);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validExt = /\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name);
    if (!file.type.startsWith("audio/") && !validExt) {
      toast.error(
        isAr
          ? "اختر ملف صوت بصيغة MP3 أو WAV أو OGG أو M4A."
          : "Please pick an MP3, WAV, OGG, or M4A audio file.",
      );
      return;
    }

    setSavingAudio(true);
    try {
      const saved = await saveSectionAudioFile(sectionId, file);
      toast.success(
        isAr
          ? `تم حفظ الصوت "${saved.fileName}" بنجاح.`
          : `Saved audio "${saved.fileName}" for ${script.title}.`,
      );
      setShowUploader(false);
    } catch {
      toast.error(
        isAr
          ? "تعذر حفظ ملف الصوت. جرب ملفاً آخر."
          : "Could not save that audio file. Please try another file.",
      );
    } finally {
      setSavingAudio(false);
    }
  };

  const handleAttachUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned) {
      toast.error(isAr ? "الصق رابط الصوت أولاً." : "Paste an audio link first.");
      return;
    }
    setSavingAudio(true);
    try {
      await saveSectionAudioUrl(sectionId, cleaned);
      toast.success(
        isAr ? `تم ربط الصوت لقسم ${script.title}.` : `Attached audio link for ${script.title}.`,
      );
      setUrlInput("");
      setShowUploader(false);
    } catch {
      toast.error(isAr ? "تعذر ربط هذا الرابط." : "Could not attach that audio link.");
    } finally {
      setSavingAudio(false);
    }
  };

  const handleRemoveCustom = async () => {
    await removeSectionAudio(sectionId);
    toast.info(
      isAr
        ? "تمت إزالة الصوت المخصص والعودة للدليل الصوتي."
        : `Removed custom audio for ${script.title}. Switched back to Voice Guide.`,
    );
  };

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/65 px-3.5 py-2.5 space-y-2.5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Play/Pause + Friendly Label */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? `Pause ${script.title} audio` : `Listen to ${script.title}`}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
              isPlaying
                ? "bg-[var(--color-cyan)] text-[#0f1117]"
                : "bg-[var(--color-gold)] text-[#0f1117] hover:brightness-105",
            )}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isPlaying
                ? isAr
                  ? "إيقاف"
                  : "Pause"
                : customMeta
                  ? isAr
                    ? "تشغيل الملف"
                    : "Play Podcast"
                  : isAr
                    ? "اسمع الشرح"
                    : "Play Voice Guide"}
            </span>
          </button>

          <div className="min-w-0" dir={isAr ? "rtl" : "ltr"}>
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-primary)] truncate">
              {customMeta ? (
                <Headphones
                  className="h-3.5 w-3.5 shrink-0 text-[var(--color-cyan)]"
                  aria-hidden="true"
                />
              ) : (
                <Mic className="h-3.5 w-3.5 shrink-0 text-[var(--color-gold)]" aria-hidden="true" />
              )}
              <span className="truncate">
                {compact ? script.title : isAr ? script.summary : `Listen: ${script.summary}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
              <span
                className={
                  customMeta ? "text-[var(--color-cyan)]" : "text-[var(--color-text-secondary)]"
                }
              >
                {sourceLabel}
              </span>
              {customMeta && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[140px]">{customMeta.fileName}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center/Right: Language Switch, Read Simple, Progress, Mute & Creator Upload */}
        <div className="flex flex-wrap flex-1 min-w-[220px] items-center justify-end gap-2">
          {/* EN / العربية Segmented Toggle */}
          <div
            role="group"
            aria-label="Guide language"
            className="inline-flex h-8 items-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setGuideLanguage("en")}
              aria-pressed={!isAr}
              className={cn(
                "h-full rounded px-2 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                !isAr
                  ? "bg-[var(--color-gold)] text-[#0f1117]"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
              )}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setGuideLanguage("ar")}
              aria-pressed={isAr}
              className={cn(
                "h-full rounded px-2 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                isAr
                  ? "bg-[var(--color-cyan)] text-[#0f1117]"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
              )}
            >
              العربية
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            aria-expanded={showTranscript}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors",
              showTranscript
                ? "border-[var(--color-gold)]/50 bg-[var(--color-gold)]/12 text-[var(--color-gold)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/45",
            )}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isAr ? "اقرأ ببساطة" : "Read Simple"}</span>
          </button>

          <div className="flex flex-1 max-w-[160px] min-w-[110px] items-center gap-2">
            <input
              type="range"
              min={0}
              max={totalSec}
              step={1}
              value={Math.floor(currentSec)}
              aria-label={`Audio progress for ${script.title}`}
              onChange={(e) => seekSectionAudio(sectionId, Number(e.target.value))}
              className="w-full h-1.5 accent-[var(--color-cyan)] cursor-pointer"
            />
            <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums whitespace-nowrap shrink-0">
              {formatAudioTime(currentSec)} / {formatAudioTime(totalSec)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => toggleAudioMuted()}
            aria-label={snap.muted ? "Unmute audio guide" : "Mute audio guide"}
            title={snap.muted ? "Unmute audio" : "Mute audio"}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors",
              snap.muted
                ? "border-[var(--color-error)]/40 bg-[var(--color-error)]/10 text-[var(--color-error)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            {snap.muted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {snap.muted ? (isAr ? "مكتوم" : "Muted") : isAr ? "الصوت" : "Sound"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowUploader((v) => !v)}
            aria-expanded={showUploader}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
            <span>
              {customMeta
                ? isAr
                  ? "تغيير الصوت"
                  : "Change Audio"
                : isAr
                  ? "رفع صوت"
                  : "Upload Audio"}
            </span>
          </button>
          <HelpTip
            label="Section Audio Guide"
            text={
              isAr
                ? "اضغط اسمع الشرح لسماع تبسيط هذا القسم، أو اختر اقرأ ببساطة لقراءة الشرح بالعربية أو الإنجليزية."
                : "Tap Play to hear what this section does in plain words, switch between EN and العربية, or open Read Simple for a 1-sentence breakdown."
            }
          />
        </div>
      </div>

      {/* Expandable Baby-Simple Bilingual Read-Along Card */}
      {showTranscript && (
        <div
          dir={isAr ? "rtl" : "ltr"}
          className="border-t border-[var(--color-border-subtle)] pt-2.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs leading-relaxed"
        >
          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 space-y-1">
            <div className="font-semibold text-[var(--color-gold)]">
              {isAr ? "ببساطة شديدة (مثل قصة صغيرة)" : "Super Simple Analogy"}
            </div>
            <p className="text-[var(--color-text-primary)]">{script.babySimple}</p>
          </div>

          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 space-y-1">
            <div className="font-semibold text-[var(--color-cyan)]">
              {isAr ? "ماذا تضغط الآن؟" : "What To Click Next"}
            </div>
            <p className="text-[var(--color-text-primary)]">{script.whatToClick}</p>
          </div>

          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 space-y-1">
            <div className="font-semibold text-[var(--color-text-secondary)]">
              {isAr ? "نص الدليل الصوتي" : "Full Spoken Guide"}
            </div>
            <p className="text-[var(--color-text-secondary)]">{script.voiceScript}</p>
          </div>
        </div>
      )}

      {/* Creator Custom Audio Uploader Drawer */}
      {showUploader && (
        <div className="border-t border-[var(--color-border-subtle)] pt-2.5 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--color-text-secondary)]" dir={isAr ? "rtl" : "ltr"}>
              {isAr
                ? "أضف تسجيلك الصوتي الخاص (MP3, WAV, OGG, M4A) — يُحفظ بأمان في متصفحك:"
                : "Add your own audio recording (MP3, WAV, OGG, M4A) — saved safely in your browser:"}
            </span>
            <button
              type="button"
              onClick={() => setShowUploader(false)}
              aria-label="Close audio uploader"
              className="inline-flex items-center gap-1 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>{isAr ? "إغلاق" : "Close"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a"
              onChange={handleUploadFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={savingAudio}
              onClick={() => fileInputRef.current?.click()}
              className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {savingAudio
                  ? isAr
                    ? "جارٍ الحفظ…"
                    : "Saving…"
                  : isAr
                    ? "اختر ملف صوت"
                    : "Pick Audio File"}
              </span>
            </button>

            <form
              onSubmit={handleAttachUrl}
              className="flex flex-1 min-w-[200px] items-center gap-1.5"
            >
              <div className="relative flex-1">
                <Link2
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={
                    isAr
                      ? "أو الصق رابط الصوت (https://…/guide.mp3)"
                      : "Or paste audio link (https://…/guide.mp3)"
                  }
                  className="w-full h-8 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-cyan)]"
                />
              </div>
              <button
                type="submit"
                disabled={savingAudio}
                className="btn-outline inline-flex h-8 items-center gap-1 px-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
                <span>{isAr ? "حفظ الرابط" : "Save Link"}</span>
              </button>
            </form>

            {customMeta && (
              <button
                type="button"
                onClick={handleRemoveCustom}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--color-error)]/40 bg-[var(--color-error)]/10 px-2.5 text-xs text-[var(--color-error)] hover:bg-[var(--color-error)]/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? "العودة للدليل الصوتي" : "Use Voice Guide"}</span>
              </button>
            )}
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--color-bg-primary)]">
            <div
              className="h-full bg-[var(--color-cyan)] transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
