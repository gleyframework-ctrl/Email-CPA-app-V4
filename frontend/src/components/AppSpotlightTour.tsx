import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useSpotlightTour } from "@/context/SpotlightTourContext";
import {
  formatAudioTime,
  getAudioPlaybackSnapshot,
  getLocalizedSectionCopy,
  hydrateAudioExplainerPrefs,
  INITIAL_AUDIO_PLAYBACK_SNAPSHOT,
  pauseSectionAudio,
  playSectionAudio,
  setGuideLanguage,
  subscribeAudioPlayback,
  toggleAudioMuted,
  type AudioPlaybackSnapshot,
} from "@/lib/audioExplainers";
import { cn } from "@/lib/utils";

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function AppSpotlightTour() {
  const {
    isOpen,
    stepIndex,
    steps,
    autoPlayAudio,
    setAutoPlayAudio,
    closeTour,
    nextStep,
    prevStep,
  } = useSpotlightTour();

  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [audioSnap, setAudioSnap] = useState<AudioPlaybackSnapshot>(
    INITIAL_AUDIO_PLAYBACK_SNAPSHOT,
  );

  const step = steps[stepIndex];

  useEffect(() => {
    hydrateAudioExplainerPrefs();
    setAudioSnap(getAudioPlaybackSnapshot());
    return subscribeAudioPlayback(() => {
      setAudioSnap(getAudioPlaybackSnapshot());
    });
  }, []);

  useEffect(() => {
    if (!isOpen || !step) return;

    const measure = () => {
      const el = document.querySelector(`[data-tour-id="${step.targetId}"]`) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 8;
      setTargetRect({
        top: Math.max(8, r.top - pad),
        left: Math.max(8, r.left - pad),
        width: Math.min(window.innerWidth - 16, r.width + pad * 2),
        height: r.height + pad * 2,
      });
    };

    const el = document.querySelector(`[data-tour-id="${step.targetId}"]`) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    const t1 = window.setTimeout(measure, 120);
    const t2 = window.setTimeout(measure, 420);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [isOpen, step]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour(true);
      if (e.key === "ArrowRight") nextStep();
      if (e.key === "ArrowLeft") prevStep();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, closeTour, nextStep, prevStep]);

  if (!isOpen || !step) return null;

  const isAr = audioSnap.language === "ar";
  const isLast = stepIndex === steps.length - 1;
  const isAudioForStep = audioSnap.activeSectionId === step.audioSectionId;
  const isPlaying = isAudioForStep && audioSnap.playing;
  const localizedAudio = getLocalizedSectionCopy(step.audioSectionId, audioSnap.language);
  const totalSec = isAudioForStep
    ? Math.max(1, audioSnap.durationSec)
    : localizedAudio.estimatedDurationSec;
  const currentSec = isAudioForStep ? Math.min(totalSec, audioSnap.elapsedSec) : 0;
  const pct = Math.min(100, Math.round((currentSec / Math.max(1, totalSec)) * 100));

  const title = isAr ? step.ar.title : step.title;
  const description = isAr ? step.ar.description : step.description;

  const viewportH = typeof window !== "undefined" ? window.innerHeight : 800;
  const viewportW = typeof window !== "undefined" ? window.innerWidth : 1200;
  const cardWidth = Math.min(450, viewportW - 24);
  let cardTop = Math.round(viewportH * 0.5 - 175);
  let cardLeft = Math.round((viewportW - cardWidth) / 2);

  if (targetRect) {
    const spaceBelow = viewportH - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    if (spaceBelow >= 320) {
      cardTop = Math.min(viewportH - 330, targetRect.top + targetRect.height + 14);
    } else if (spaceAbove >= 320) {
      cardTop = Math.max(12, targetRect.top - 330);
    } else {
      cardTop = Math.max(12, viewportH - 340);
    }
    cardLeft = Math.max(12, Math.min(viewportW - cardWidth - 12, targetRect.left));
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="spotlight-tour-title"
      className="fixed inset-0 z-[100]"
    >
      {/* Backdrop Dim with SVG Cutout */}
      <svg className="pointer-events-auto fixed inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id="ie-spotlight-mask">
            <rect width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx="12"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(6, 9, 15, 0.78)"
          mask="url(#ie-spotlight-mask)"
          onClick={() => closeTour(true)}
        />
      </svg>

      {/* Glowing Ring Around Active Component */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl border-2 border-[var(--color-gold)] transition-all duration-300"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow: "0 0 0 4px rgba(232, 197, 71, 0.25), 0 0 28px rgba(79, 209, 232, 0.4)",
          }}
        />
      )}

      {/* Floating Tour Card */}
      <div
        dir={isAr ? "rtl" : "ltr"}
        className="fixed z-[105] rounded-xl border border-[var(--color-gold)]/55 bg-[var(--color-bg-surface)] p-5 shadow-2xl space-y-4 transition-all duration-300"
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold text-[var(--color-cyan)]">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isAr
                  ? `الخطوة ${stepIndex + 1} من ${steps.length}`
                  : `Step ${stepIndex + 1} of ${steps.length}`}
              </span>
            </div>
            <h3
              id="spotlight-tour-title"
              className="font-display text-lg font-bold text-[var(--color-text-primary)]"
            >
              {title}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0" dir="ltr">
            <div
              role="group"
              aria-label="Tour language"
              className="inline-flex h-7 items-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setGuideLanguage("en")}
                className={cn(
                  "h-full rounded px-2 text-[11px] font-semibold cursor-pointer",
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
                className={cn(
                  "h-full rounded px-2 text-[11px] font-semibold cursor-pointer",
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
              onClick={() => closeTour(true)}
              aria-label="Skip guided tour"
              className="rounded-md p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Simple 1-sentence explanation */}
        <p className="font-sans text-sm leading-relaxed text-[var(--color-text-primary)]">
          {description}
        </p>

        {/* Synced Section Audio Controls */}
        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/80 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isPlaying) {
                    pauseSectionAudio();
                  } else {
                    void playSectionAudio(step.audioSectionId);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-cyan)] px-2.5 py-1 text-xs font-semibold text-[#0f1117] cursor-pointer whitespace-nowrap"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isPlaying ? (isAr ? "إيقاف" : "Pause") : isAr ? "اسمع" : "Listen"}</span>
              </button>

              <button
                type="button"
                onClick={() => void playSectionAudio(step.audioSectionId, { restart: true })}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-1 text-xs text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>{isAr ? "إعادة" : "Replay Audio"}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleAudioMuted()}
                aria-label={audioSnap.muted ? "Unmute audio" : "Mute audio"}
                className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2 py-1 text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                {audioSnap.muted ? (
                  <VolumeX className="h-3 w-3 text-[var(--color-error)]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                )}
                <span>
                  {audioSnap.muted ? (isAr ? "مكتوم" : "Muted") : isAr ? "الصوت" : "Sound"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAutoPlayAudio(!autoPlayAudio)}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] cursor-pointer whitespace-nowrap ${
                  autoPlayAudio
                    ? "border-[var(--color-gold)]/50 bg-[var(--color-gold)]/15 text-[var(--color-gold)]"
                    : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)]"
                }`}
              >
                <span>
                  {isAr
                    ? `تشغيل تلقائي: ${autoPlayAudio ? "نعم" : "لا"}`
                    : `Auto-Play: ${autoPlayAudio ? "ON" : "OFF"}`}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2" dir="ltr">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-bg-primary)]">
              <div
                className="h-full bg-[var(--color-cyan)] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
              {formatAudioTime(currentSec)} / {formatAudioTime(totalSec)}
            </span>
          </div>
        </div>

        {/* Step Navigation Buttons */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => closeTour(true)}
            className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer whitespace-nowrap"
          >
            {isAr ? "تخطي الجولة" : "Skip Tour"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={prevStep}
              className="btn-outline inline-flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? "السابق" : "Back"}</span>
            </button>

            <button
              type="button"
              onClick={nextStep}
              className="btn-gold inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {isLast ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? "تم، لنبدأ!" : "Done, Let's Go!"}</span>
                </>
              ) : (
                <>
                  <span>{isAr ? "التالي" : "Next"}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
