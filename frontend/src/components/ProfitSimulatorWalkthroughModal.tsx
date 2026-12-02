import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface WalkthroughStep {
  id: string;
  title: string;
  summary: string;
  tryItTip: string;
  targetRef: RefObject<HTMLElement | null>;
  onEnter?: () => void;
}

export interface ProfitSimulatorWalkthroughModalProps {
  open: boolean;
  steps: WalkthroughStep[];
  onClose: () => void;
  onComplete: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ModalPosition {
  top: number;
  left: number;
  width: number;
}

const SPOTLIGHT_PADDING = 10;
const VIEWPORT_MARGIN = 16;

export function ProfitSimulatorWalkthroughModal({
  open,
  steps,
  onClose,
  onComplete,
}: ProfitSimulatorWalkthroughModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [modalPos, setModalPos] = useState<ModalPosition | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  const activeStep = steps[stepIndex] ?? steps[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex >= steps.length - 1;

  // Reset to step 0 whenever reopened
  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  const measureTarget = useCallback(() => {
    if (!open || !activeStep) return;
    const el = activeStep.targetRef.current;
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setTargetRect(null);
      return;
    }

    setTargetRect({
      top: rect.top - SPOTLIGHT_PADDING,
      left: rect.left - SPOTLIGHT_PADDING,
      width: rect.width + SPOTLIGHT_PADDING * 2,
      height: rect.height + SPOTLIGHT_PADDING * 2,
    });
  }, [activeStep, open]);

  // Trigger step entry hook, scroll highlighted component into view, and track geometry
  useEffect(() => {
    if (!open || !activeStep) return;

    activeStep.onEnter?.();

    const scrollTimer = window.setTimeout(() => {
      const el = activeStep.targetRef.current;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }
      measureTarget();
    }, 60);

    // Track smoothly while scroll animates and on layout shifts
    let rafId = 0;
    let framesRemaining = 36;
    const tickMeasure = () => {
      measureTarget();
      framesRemaining -= 1;
      if (framesRemaining > 0) {
        rafId = window.requestAnimationFrame(tickMeasure);
      }
    };
    rafId = window.requestAnimationFrame(tickMeasure);

    const handleViewportChange = () => measureTarget();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    let resizeObserver: ResizeObserver | null = null;
    if (activeStep.targetRef.current && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => measureTarget());
      resizeObserver.observe(activeStep.targetRef.current);
    }

    return () => {
      window.clearTimeout(scrollTimer);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      resizeObserver?.disconnect();
    };
  }, [activeStep, measureTarget, open]);

  // Compute smart clamped modal position near the highlighted component
  useLayoutEffect(() => {
    if (!open) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardWidth = Math.min(400, vw - VIEWPORT_MARGIN * 2);
    const cardHeight = modalCardRef.current?.offsetHeight ?? 260;

    if (!targetRect) {
      setModalPos({
        top: Math.max(VIEWPORT_MARGIN, (vh - cardHeight) / 2),
        left: Math.max(VIEWPORT_MARGIN, (vw - cardWidth) / 2),
        width: cardWidth,
      });
      return;
    }

    const gap = 14;
    const spaceBelow = vh - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const spaceRight = vw - (targetRect.left + targetRect.width);
    const spaceLeft = targetRect.left;

    const clampLeft = (desired: number) =>
      Math.min(Math.max(VIEWPORT_MARGIN, desired), vw - cardWidth - VIEWPORT_MARGIN);
    const clampTop = (desired: number) =>
      Math.min(Math.max(VIEWPORT_MARGIN, desired), vh - cardHeight - VIEWPORT_MARGIN);

    const centeredLeft = clampLeft(targetRect.left + targetRect.width / 2 - cardWidth / 2);

    // Prefer placing below or above so reading flow stays natural; fall back to side or docked bottom
    if (spaceBelow >= cardHeight + gap + VIEWPORT_MARGIN) {
      setModalPos({
        top: targetRect.top + targetRect.height + gap,
        left: centeredLeft,
        width: cardWidth,
      });
    } else if (spaceAbove >= cardHeight + gap + VIEWPORT_MARGIN) {
      setModalPos({
        top: targetRect.top - cardHeight - gap,
        left: centeredLeft,
        width: cardWidth,
      });
    } else if (vw >= 960 && spaceRight >= cardWidth + gap + VIEWPORT_MARGIN) {
      setModalPos({
        top: clampTop(targetRect.top),
        left: targetRect.left + targetRect.width + gap,
        width: cardWidth,
      });
    } else if (vw >= 960 && spaceLeft >= cardWidth + gap + VIEWPORT_MARGIN) {
      setModalPos({
        top: clampTop(targetRect.top),
        left: targetRect.left - cardWidth - gap,
        width: cardWidth,
      });
    } else {
      setModalPos({
        top: clampTop(vh - cardHeight - VIEWPORT_MARGIN),
        left: clampLeft((vw - cardWidth) / 2),
        width: cardWidth,
      });
    }
  }, [open, stepIndex, targetRect]);

  const handleNext = useCallback(() => {
    if (isLastStep) {
      onComplete();
      return;
    }
    setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
  }, [isLastStep, onComplete, steps.length]);

  const handleBack = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard shortcuts (Escape to exit, Left/Right arrows to step)
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      const targetTag = (event.target as HTMLElement | null)?.tagName;
      if (targetTag === "INPUT" || targetTag === "TEXTAREA" || targetTag === "SELECT") {
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        handleNext();
      } else if (event.key === "ArrowLeft" && !isFirstStep) {
        event.preventDefault();
        handleBack();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleBack, handleNext, isFirstStep, onClose, open]);

  if (!open || !activeStep || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[90]" role="presentation" aria-live="polite">
      {/* Click-blocking backdrop (transparent if spotlight provides the shadow cutout, dimmed fallback otherwise) */}
      <div
        className={cn(
          "fixed inset-0 transition-opacity duration-200",
          targetRect ? "bg-transparent" : "bg-[#07090e]/80 backdrop-blur-[1px]",
        )}
        aria-hidden="true"
      />

      {/* Spotlight Cutout Frame */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[95] rounded-xl border-2 border-[var(--color-gold)] transition-all duration-300 ease-out"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow: "0 0 0 9999px rgba(7, 9, 14, 0.82), 0 0 32px rgba(232, 197, 71, 0.28)",
          }}
        >
          <span className="absolute -top-3 left-3 inline-flex items-center gap-1 rounded bg-[var(--color-gold)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#0b0d12] shadow">
            Step {stepIndex + 1} of {steps.length}
          </span>
        </div>
      )}

      {/* Walkthrough Modal Card */}
      <div
        ref={modalCardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sim-walkthrough-title"
        aria-describedby="sim-walkthrough-desc"
        className="fixed z-[100] rounded-xl border border-[var(--color-gold)]/55 bg-[#12161f] p-5 shadow-2xl transition-all duration-200 ease-out"
        style={
          modalPos
            ? {
                top: modalPos.top,
                left: modalPos.left,
                width: modalPos.width,
              }
            : {
                bottom: VIEWPORT_MARGIN,
                left: VIEWPORT_MARGIN,
                width: "min(400px, calc(100vw - 32px))",
              }
        }
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--color-gold)]">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">
              Simulator Guide · {stepIndex + 1}/{steps.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close walkthrough"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Step Title & Plain-English Explanation */}
        <div className="space-y-2.5">
          <h4
            id="sim-walkthrough-title"
            className="text-display text-base font-semibold text-[var(--color-text-primary)]"
          >
            {activeStep.title}
          </h4>
          <p
            id="sim-walkthrough-desc"
            className="text-sm leading-relaxed text-[var(--color-text-secondary)]"
          >
            {activeStep.summary}
          </p>

          <div className="rounded-lg border border-[var(--color-cyan)]/35 bg-[var(--color-cyan)]/8 px-3 py-2.5 flex items-start gap-2">
            <Sparkles
              className="h-4 w-4 text-[var(--color-cyan)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="text-xs leading-relaxed text-[var(--color-text-primary)]">
              <strong className="text-[var(--color-cyan)]">Try it:</strong> {activeStep.tryItTip}
            </p>
          </div>
        </div>

        {/* Progress Dots */}
        <div
          className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3.5"
          aria-label="Walkthrough step progress"
        >
          <div className="flex items-center gap-1.5">
            {steps.map((step, idx) => {
              const isActive = idx === stepIndex;
              const isPast = idx < stepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Jump to step ${idx + 1}: ${step.title}`}
                  aria-current={isActive ? "step" : undefined}
                  className={cn(
                    "h-2 rounded-full transition-all cursor-pointer",
                    isActive
                      ? "w-6 bg-[var(--color-gold)]"
                      : isPast
                        ? "w-2 bg-[var(--color-cyan)]/70 hover:bg-[var(--color-cyan)]"
                        : "w-2 bg-[var(--color-border-subtle)] hover:bg-[var(--color-text-secondary)]",
                  )}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Skip Tour
          </button>
        </div>

        {/* Navigation Buttons */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBack}
            disabled={isFirstStep}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            className="btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLastStep ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Finish &amp; Try It</span>
              </>
            ) : (
              <>
                <span>Next Step</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default ProfitSimulatorWalkthroughModal;
