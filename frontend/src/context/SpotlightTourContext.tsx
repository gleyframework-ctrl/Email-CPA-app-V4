import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { pauseSectionAudio, playSectionAudio, type SectionAudioId } from "@/lib/audioExplainers";

export interface SpotlightTourStep {
  id: string;
  targetId: string;
  title: string;
  description: string;
  ar: {
    title: string;
    description: string;
  };
  audioSectionId: SectionAudioId;
}

export const APP_TOUR_STEPS: SpotlightTourStep[] = [
  {
    id: "hero-start",
    targetId: "tour-hero-actions",
    title: "1. Two Easy Ways To Start",
    description:
      "Tap the gold button to follow 4 simple steps yourself, or tap the blue button to let the AI helper do everything.",
    ar: {
      title: "١. طريقتان سهلتان للبداية",
      description:
        "اضغط الزر الذهبي للمشي في ٤ خطوات بنفسك، أو اضغط الزر الأزرق ليقوم المساعد الذكي بكل شيء عنك.",
    },
    audioSectionId: "hero-start",
  },
  {
    id: "checklist",
    targetId: "tour-checklist",
    title: "2. Tap Any Step Box",
    description:
      "These 4 small boxes show your whole journey. Completed steps turn green so you always know what comes next.",
    ar: {
      title: "٢. اضغط على أي خطوة للبدء",
      description: "هذه المربعات الأربعة تلخص رحلتك كاملة، وتتحول للأخضر كلما أنهيت خطوة.",
    },
    audioSectionId: "pipeline",
  },
  {
    id: "one-minute-guide",
    targetId: "tour-one-minute-guide",
    title: "3. 1-Minute Guide (EN / العربية)",
    description:
      "Need any tool explained in simple words? Listen or read right here in English or Arabic anytime.",
    ar: {
      title: "٣. دليل الدقيقة الواحدة بالعربي والإنجليزي",
      description:
        "كل خطوة وكل أداة متقدمة مشروحة هنا بكلمات بسيطة جداً وصوت واضح بالعربية أو الإنجليزية.",
    },
    audioSectionId: "one-minute-map",
  },
];

const TOUR_STORAGE_KEY = "ie_spotlight_tour_done_v1";

interface SpotlightTourContextValue {
  isOpen: boolean;
  stepIndex: number;
  steps: SpotlightTourStep[];
  autoPlayAudio: boolean;
  setAutoPlayAudio: (value: boolean) => void;
  startTour: () => void;
  closeTour: (markDone?: boolean) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (idx: number) => void;
}

const SpotlightTourContext = createContext<SpotlightTourContextValue | null>(null);

export function SpotlightTourProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [autoPlayAudio, setAutoPlayAudio] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const done = window.localStorage.getItem(TOUR_STORAGE_KEY);
      if (!done && pathname === "/") {
        const timer = window.setTimeout(() => {
          setStepIndex(0);
          setIsOpen(true);
        }, 450);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, [pathname]);

  const startTour = useCallback(() => {
    setStepIndex(0);
    if (pathname !== "/") {
      void navigate({ to: "/" }).then(() => {
        window.setTimeout(() => setIsOpen(true), 140);
      });
    } else {
      setIsOpen(true);
    }
  }, [navigate, pathname]);

  const closeTour = useCallback((markDone = true) => {
    setIsOpen(false);
    pauseSectionAudio();
    if (markDone && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const nextStep = useCallback(() => {
    if (stepIndex >= APP_TOUR_STEPS.length - 1) {
      closeTour(true);
      return;
    }
    setStepIndex((i) => Math.min(APP_TOUR_STEPS.length - 1, i + 1));
  }, [stepIndex, closeTour]);

  const prevStep = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  const goToStep = useCallback((idx: number) => {
    setStepIndex(Math.max(0, Math.min(APP_TOUR_STEPS.length - 1, idx)));
  }, []);

  useEffect(() => {
    if (!isOpen || !autoPlayAudio) return;
    const step = APP_TOUR_STEPS[stepIndex];
    if (!step) return;
    const timer = window.setTimeout(() => {
      void playSectionAudio(step.audioSectionId, { restart: true });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isOpen, stepIndex, autoPlayAudio]);

  return (
    <SpotlightTourContext.Provider
      value={{
        isOpen,
        stepIndex,
        steps: APP_TOUR_STEPS,
        autoPlayAudio,
        setAutoPlayAudio,
        startTour,
        closeTour,
        nextStep,
        prevStep,
        goToStep,
      }}
    >
      {children}
    </SpotlightTourContext.Provider>
  );
}

export function useSpotlightTour() {
  const ctx = useContext(SpotlightTourContext);
  if (!ctx) {
    throw new Error("useSpotlightTour must be used inside SpotlightTourProvider");
  }
  return ctx;
}
