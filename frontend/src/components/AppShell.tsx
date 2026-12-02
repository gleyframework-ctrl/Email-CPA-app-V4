import { useEffect, useState, type ReactNode } from "react";
import { FlaskConical, PanelLeft, Radio } from "lucide-react";
import { toast } from "sonner";
import { getDataMode, setDataMode, type DataMode } from "@/lib/api";
import { getAlwaysOnState, runAutopilotCycle, runSleepCatchUpIfNeeded } from "@/lib/alwaysOnAgent";
import { AppSidebar } from "./AppSidebar";
import { NotificationCenter } from "./NotificationCenter";

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const [mode, setMode] = useState<DataMode>("demo");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMode(getDataMode());
    const onModeChange = () => setMode(getDataMode());
    window.addEventListener("ie-data-mode-change", onModeChange);

    void runSleepCatchUpIfNeeded().then((res) => {
      if (res.ranCatchUp) {
        toast.success(`AI Helper caught up ${res.cycles} overnight check(s) while you were away.`);
      }
    });

    const interval = window.setInterval(() => {
      if (getAlwaysOnState().enabled) {
        void runAutopilotCycle("live_tick", 1);
      }
    }, 90_000);

    return () => {
      window.removeEventListener("ie-data-mode-change", onModeChange);
      window.clearInterval(interval);
    };
  }, []);

  const toggleMode = () => {
    const next: DataMode = mode === "demo" ? "live" : "demo";
    setDataMode(next);
    setMode(next);
    toast.info(
      next === "demo"
        ? "Switched to Practice Mode (safe to test everything)."
        : "Switched to Live Mode.",
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex flex-1 min-h-0">
        <AppSidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />
        <div className="flex-1 flex flex-col min-w-0">
          <div
            role="region"
            aria-label="Page controls"
            className="min-h-14 border-b border-[var(--color-border-subtle)] flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2 bg-[var(--color-bg-surface)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] cursor-pointer shrink-0"
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <h1 className="font-display text-base sm:text-lg font-semibold truncate">{title}</h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleMode}
                title="Switch between Practice Mode (safe demo data) and Live API"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {mode === "demo" ? (
                  <FlaskConical
                    className="h-3.5 w-3.5 text-[var(--color-cyan)]"
                    aria-hidden="true"
                  />
                ) : (
                  <Radio className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
                )}
                <span>{mode === "demo" ? "Practice Mode" : "Live Mode"}</span>
              </button>
              <NotificationCenter />
            </div>
          </div>
          <main className="flex-1 overflow-auto p-5 sm:p-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
