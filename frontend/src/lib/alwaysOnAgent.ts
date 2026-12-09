import { appendActivityLog } from "./activityLog";
import { apiCall, getDataMode } from "./api";
import { autoEvaluateAndPromoteExperiments, listExperiments } from "./experiments";
import { listSenders } from "./senders";

export interface AlwaysOnState {
  enabled: boolean;
  lastTickAt: number;
  overnightCycles: number;
  overnightActionsCount: number;
  overnightProjectedRevenue: number;
  overnightFilteredWaste: number;
  lastRunAt: string | null;
  lastOvernightReport: string;
}

const EVENT_NAME = "ie:always-on-updated";

function getStorageKey(): string {
  return `ie_always_on_autopilot_${getDataMode()}_v1`;
}

const DEFAULT_DEMO_STATE: AlwaysOnState = {
  enabled: true,
  lastTickAt: 0,
  overnightCycles: 1,
  overnightActionsCount: 3,
  overnightProjectedRevenue: 2450,
  overnightFilteredWaste: 14,
  lastRunAt: null,
  lastOvernightReport:
    "24/7 Practice Autopilot active: monitoring offer rotation, bounce scrubbers, and A/B split evaluation.",
};

const DEFAULT_LIVE_STATE: AlwaysOnState = {
  enabled: false,
  lastTickAt: 0,
  overnightCycles: 0,
  overnightActionsCount: 0,
  overnightProjectedRevenue: 0,
  overnightFilteredWaste: 0,
  lastRunAt: null,
  lastOvernightReport:
    "Standing by in Live Mode. Click Run Reasoning Cycle to audit real senders, bounces, and A/B experiments.",
};

function getDefaultState(): AlwaysOnState {
  return getDataMode() === "demo" ? DEFAULT_DEMO_STATE : DEFAULT_LIVE_STATE;
}

export function getAlwaysOnState(): AlwaysOnState {
  const defaults = getDefaultState();
  if (typeof window === "undefined") return defaults;
  try {
    const key = getStorageKey();
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      const initial: AlwaysOnState = {
        ...defaults,
        lastTickAt: Date.now(),
        lastRunAt: getDataMode() === "demo" ? new Date().toISOString() : null,
      };
      window.localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<AlwaysOnState>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

function saveAlwaysOnState(next: AlwaysOnState): AlwaysOnState {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(getStorageKey(), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    } catch {
      // ignore quota/private mode errors
    }
  }
  return next;
}

export function setAlwaysOnEnabled(enabled: boolean): AlwaysOnState {
  const current = getAlwaysOnState();
  const updated = saveAlwaysOnState({
    ...current,
    enabled,
    lastTickAt: Date.now(),
  });
  appendActivityLog({
    source: "scheduler",
    title: enabled ? "24/7 Sleep Autopilot Armed" : "24/7 Sleep Autopilot Paused",
    method: "EVENT",
    endpoint: "/agent/always-on",
    outcome: "success",
    durationMs: 12,
    summary: enabled
      ? "Background & offline catch-up optimization cycles enabled across active modules."
      : "Autonomous catch-up paused by operator.",
  });
  return updated;
}

export function subscribeAlwaysOn(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  window.addEventListener("ie-data-mode-change", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
    window.removeEventListener("ie-data-mode-change", handler);
  };
}

let inFlightCycle: Promise<AlwaysOnState> | null = null;

export async function runAutopilotCycle(
  reason: "live_tick" | "sleep_catchup" | "manual_sleep_sim",
  cyclesCount = 1,
): Promise<AlwaysOnState> {
  if (inFlightCycle) return inFlightCycle;

  inFlightCycle = (async () => {
    const startMs = performance.now();
    const isDemo = getDataMode() === "demo";
    const current = getAlwaysOnState();
    const effectiveCycles = Math.max(1, Math.min(16, cyclesCount));

    let bouncedSuppressed = 0;
    let repliesPaused = 0;
    let promotedCount = 0;
    let activeOffersCount = 0;
    let verifiedRevenueUsd = 0;

    try {
      const [sendersRes, expRes, offersRes, analyticsRes] = await Promise.allSettled([
        listSenders(),
        listExperiments(),
        apiCall<{ offers?: unknown[] }>("GET", "/api/offers"),
        apiCall<{ verifiedRevenueUsd?: number }>("GET", "/api/analytics/context"),
      ]);

      if (offersRes.status === "fulfilled" && Array.isArray(offersRes.value?.offers)) {
        activeOffersCount = offersRes.value.offers.length;
      }

      if (analyticsRes.status === "fulfilled") {
        verifiedRevenueUsd = Number(analyticsRes.value?.verifiedRevenueUsd ?? 0) || 0;
      }

      if (sendersRes.status === "fulfilled" && sendersRes.value.length > 0) {
        const sender = sendersRes.value[0];
        const [bScan, rScan] = await Promise.allSettled([
          apiCall<{ suppressed?: number }>("POST", "/api/bounces/scan", { sender_id: sender.id }),
          apiCall<{ replied?: number }>("POST", "/api/replies/scan", { sender_id: sender.id }),
        ]);
        if (bScan.status === "fulfilled") {
          bouncedSuppressed = Number(bScan.value?.suppressed ?? 0) || 0;
        }
        if (rScan.status === "fulfilled") {
          repliesPaused = Number(rScan.value?.replied ?? 0) || 0;
        }
      } else if (isDemo) {
        bouncedSuppressed = effectiveCycles;
        repliesPaused = effectiveCycles;
      }

      if (expRes.status === "fulfilled") {
        const evalRes = await autoEvaluateAndPromoteExperiments(expRes.value.experiments);
        promotedCount = evalRes.promoted.length;
      }
    } catch {
      // keep cycle resilient during transient network errors
    }

    const wastePrevented = bouncedSuppressed + repliesPaused;
    const actionsPerformed = isDemo
      ? Math.max(2, effectiveCycles * 3 + promotedCount)
      : (activeOffersCount > 0 ? 1 : 0) + (wastePrevented > 0 ? 1 : 0) + promotedCount;
    const revDelta = isDemo
      ? effectiveCycles * (320 + Math.max(1, activeOffersCount) * 140) + promotedCount * 450
      : 0;
    const nextProtectedRevenue = isDemo
      ? current.overnightProjectedRevenue + revDelta
      : verifiedRevenueUsd;
    const nowIso = new Date().toISOString();

    const reportText = isDemo
      ? reason === "manual_sleep_sim"
        ? `Simulated ${effectiveCycles}h Sleep Run: scrubbed ${wastePrevented} bounces/replies, audited ${Math.max(1, activeOffersCount)} CPA offer(s), promoted ${promotedCount} A/B winner(s), and modeled +$${revDelta.toLocaleString()} pipeline value.`
        : `Practice catch-up: swept ${wastePrevented} bounce/reply signals across ${Math.max(1, activeOffersCount)} offer(s).`
      : `Live audit complete: ${activeOffersCount} offer(s), ${wastePrevented} real bounce/reply signal(s) scanned, ${promotedCount} A/B winner(s) promoted ($${verifiedRevenueUsd.toLocaleString()} verified S2S).`;

    const next = saveAlwaysOnState({
      enabled: current.enabled,
      lastTickAt: Date.now(),
      overnightCycles: current.overnightCycles + effectiveCycles,
      overnightActionsCount: current.overnightActionsCount + actionsPerformed,
      overnightProjectedRevenue: nextProtectedRevenue,
      overnightFilteredWaste: current.overnightFilteredWaste + wastePrevented,
      lastRunAt: nowIso,
      lastOvernightReport: reportText,
    });

    appendActivityLog({
      source: reason === "live_tick" ? "api_automation" : "scheduler",
      title:
        reason === "manual_sleep_sim"
          ? `24/7 Sleep Mode (${effectiveCycles}h Cycle)`
          : reason === "sleep_catchup"
            ? `24/7 Catch-Up (${effectiveCycles} cycles)`
            : "24/7 Live Reasoning Check",
      method: "POST",
      endpoint: "/api/bounces/scan + /api/experiments",
      outcome: "success",
      durationMs: Math.max(24, Math.round(performance.now() - startMs)),
      summary: reportText,
      details: {
        cycles: effectiveCycles,
        waste_prevented: wastePrevented,
        promoted_winners: promotedCount,
        verified_revenue_usd: nextProtectedRevenue,
      },
    });

    return next;
  })();

  try {
    return await inFlightCycle;
  } finally {
    inFlightCycle = null;
  }
}

export async function runSleepCatchUpIfNeeded(): Promise<{
  ranCatchUp: boolean;
  cycles: number;
  state: AlwaysOnState;
}> {
  const current = getAlwaysOnState();
  if (!current.enabled) {
    return { ranCatchUp: false, cycles: 0, state: current };
  }

  const now = Date.now();
  const elapsedMs = current.lastTickAt > 0 ? Math.max(0, now - current.lastTickAt) : 0;
  // Trigger catch-up if user returns after >= 3 minutes away
  if (elapsedMs >= 180_000) {
    const missedHours = Math.max(1, Math.min(12, Math.round(elapsedMs / 3_600_000) || 1));
    const updated = await runAutopilotCycle("sleep_catchup", missedHours);
    return { ranCatchUp: true, cycles: missedHours, state: updated };
  }

  return { ranCatchUp: false, cycles: 0, state: current };
}
