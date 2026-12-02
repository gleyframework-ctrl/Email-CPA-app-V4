import type {
  AgentStrategizeRequestPayload,
  AgentStrategizeResult,
  ProfitSimAiResult,
  ProfitSimRequestPayload,
} from "./aiTypes";
import { apiFetch } from "./api";
import type { TrainingContextEntry } from "./strategyTrainer";

export type {
  AgentStrategizeRequestPayload,
  AgentStrategizeResult,
  AiWhatIfScenario,
  ProfitSimAiResult,
  ProfitSimRequestPayload,
} from "./aiTypes";

export interface ProfitSimulatorInputs {
  cpaPayout: number;
  upsellLtv: number;
  monthlyVolume: number;
  openRatePct: number;
  ctrPct: number;
  cvrPct: number;
  costPerThousand: number;
  inboxDailyCap: number;
}

export interface ProfitBaselineMetrics {
  opens: number;
  clicks: number;
  conversions: number;
  grossRevenue: number;
  totalCost: number;
  netProfit: number;
  roiPct: number;
  requiredInboxes: number;
  breakEvenCvrPct: number;
}

export type ForecastHorizonMonths = 6 | 12 | 24;

export interface ScalingTrajectoryPoint extends Record<string, unknown> {
  month: string;
  phase: "historical" | "current" | "projected";
  baselineProfit: number;
  optimizedProfit: number;
  roiTrendPct: number;
}

export interface RoiMilestoneSummary {
  horizonMonths: ForecastHorizonMonths;
  label: string;
  roiPct: number;
  netProfit: number;
  roiDeltaFromNowPct: number;
}

export type ComparisonMetric = "profit" | "revenue" | "roi";

export type ComparisonScenarioId =
  "high_ticket" | "scale_3x" | "cro_lift" | "context_benchmarks" | "snapshot" | "custom";

export interface ComparisonScenarioPreset {
  id: Exclude<ComparisonScenarioId, "snapshot" | "custom">;
  label: string;
  description: string;
  apply: (base: ProfitSimulatorInputs, contexts: TrainingContextEntry[]) => ProfitSimulatorInputs;
}

export interface ComparisonOverlayPoint extends Record<string, unknown> {
  month: string;
  phase: "historical" | "current" | "projected";
  modelAValue: number;
  modelBValue: number;
  roiTrendPct: number;
}

export const DEFAULT_ROI_ALERT_THRESHOLD_PCT = 8000;

export const DEFAULT_SIMULATOR_INPUTS: ProfitSimulatorInputs = {
  cpaPayout: 1250,
  upsellLtv: 350,
  monthlyVolume: 5000,
  openRatePct: 44,
  ctrPct: 10.5,
  cvrPct: 6.2,
  costPerThousand: 35,
  inboxDailyCap: 50,
};

export const WHAT_IF_PRESETS: { id: string; label: string; prompt: string }[] = [
  {
    id: "scale_3x",
    label: "3x Volume Stress Test",
    prompt:
      "What happens if we 3x monthly outreach volume over 90 days? Model domain warmup limits, bounce risk, and expected net ROI.",
  },
  {
    id: "cro_lift",
    label: "Calculator Funnel CRO (+2.5% CVR)",
    prompt:
      "What if we replace direct booking links with a calculator lead magnet funnel that lifts landing CVR by +2.5% and adds upsell attach?",
  },
  {
    id: "high_ticket",
    label: "High-Ticket Offer Pivot ($2,400 CPA)",
    prompt:
      "What if we pivot to a $2,400 CPA offer at 35% lower conversion velocity? Project conservative vs target ROI.",
  },
  {
    id: "deliverability_shield",
    label: "Deliverability Guardrail Check",
    prompt:
      "Analyze inbox capacity constraints and how strict role-address suppression impacts net profit at this volume.",
  },
];

export const COMPARISON_PRESETS: ComparisonScenarioPreset[] = [
  {
    id: "high_ticket",
    label: "High-Ticket ($2,400 CPA)",
    description: "Pivots CPA payout to $2,400 with 28% conversion velocity dampening.",
    apply: (base) => ({
      ...base,
      cpaPayout: 2400,
      upsellLtv: Math.max(base.upsellLtv, 600),
      cvrPct: Number(Math.max(1.2, base.cvrPct * 0.72).toFixed(1)),
    }),
  },
  {
    id: "scale_3x",
    label: "3x Volume Expansion",
    description: "Triples monthly outreach volume with mild inbox saturation drag.",
    apply: (base) => ({
      ...base,
      monthlyVolume: Math.min(50_000, base.monthlyVolume * 3),
      openRatePct: Number(Math.max(15, base.openRatePct - 3.5).toFixed(1)),
      ctrPct: Number(Math.max(2, base.ctrPct - 0.8).toFixed(1)),
    }),
  },
  {
    id: "cro_lift",
    label: "Funnel CRO (+3% CVR)",
    description: "Replaces cold booking CTAs with an interactive calculator lead magnet.",
    apply: (base) => ({
      ...base,
      cvrPct: Number(Math.min(30, base.cvrPct + 3).toFixed(1)),
      upsellLtv: base.upsellLtv + 150,
    }),
  },
  {
    id: "context_benchmarks",
    label: "Trained Case Studies",
    description: "Applies average Open %, CTR %, and CVR % from active Strategy Trainer data.",
    apply: (base, contexts) => extractBenchmarksFromContexts(contexts, base),
  },
];

export function calculateSimulationBaseline(inputs: ProfitSimulatorInputs): ProfitBaselineMetrics {
  const volume = Math.max(0, inputs.monthlyVolume);
  const opens = Math.round(volume * (inputs.openRatePct / 100));
  const clicks = Math.round(opens * (inputs.ctrPct / 100));
  const conversionsRaw = clicks * (inputs.cvrPct / 100);
  const conversions = Math.round(conversionsRaw * 10) / 10;

  const revenuePerConversion = inputs.cpaPayout + inputs.upsellLtv * 0.45;
  const grossRevenue = Math.round(conversionsRaw * revenuePerConversion);

  const sendCost = (volume / 1000) * inputs.costPerThousand;
  const sendingDaysPerMonth = 22;
  const dailyVolumeNeeded = volume / sendingDaysPerMonth;
  const requiredInboxes = Math.max(
    1,
    Math.ceil(dailyVolumeNeeded / Math.max(10, inputs.inboxDailyCap)),
  );
  const inboxInfraCost = requiredInboxes * 18;
  const totalCost = Math.round(sendCost + inboxInfraCost);

  const netProfit = Math.round(grossRevenue - totalCost);
  const roiPct = totalCost > 0 ? Math.round((netProfit / totalCost) * 100) : 0;

  const breakEvenConversions = revenuePerConversion > 0 ? totalCost / revenuePerConversion : 0;
  const breakEvenCvrPct =
    clicks > 0 ? Number(((breakEvenConversions / clicks) * 100).toFixed(2)) : 0;

  return {
    opens,
    clicks,
    conversions,
    grossRevenue,
    totalCost,
    netProfit,
    roiPct,
    requiredInboxes,
    breakEvenCvrPct,
  };
}

interface TimelineSlot {
  offsetMonths: number;
  label: string;
  phase: "historical" | "current" | "projected";
}

function getTimelineSlots(horizonMonths: ForecastHorizonMonths): TimelineSlot[] {
  const historical: TimelineSlot[] = [
    { offsetMonths: -3, label: "-3M", phase: "historical" },
    { offsetMonths: -2, label: "-2M", phase: "historical" },
    { offsetMonths: -1, label: "-1M", phase: "historical" },
    { offsetMonths: 0, label: "Now", phase: "current" },
  ];

  const step = horizonMonths === 6 ? 1 : horizonMonths === 12 ? 2 : 3;
  const projected: TimelineSlot[] = [];
  for (let m = step; m <= horizonMonths; m += step) {
    projected.push({
      offsetMonths: m,
      label: `M${m}`,
      phase: "projected",
    });
  }

  return [...historical, ...projected];
}

function computeMonthEconomics(
  inputs: ProfitSimulatorInputs,
  baseline: ProfitBaselineMetrics,
  activePatternsCount: number,
  offsetMonths: number,
): {
  baselineProfit: number;
  optimizedProfit: number;
  optimizedRevenue: number;
  monthCost: number;
  roiTrendPct: number;
} {
  const patternMultiplier = 1 + Math.min(0.28, activePatternsCount * 0.045);

  // Deliverability & scaling health from user-inputted variables
  const inboxStress = Math.max(0, (inputs.inboxDailyCap - 65) / 185); // 0 when safe <= 65/day
  const openHealth = Math.min(1.12, Math.max(0.82, inputs.openRatePct / 42));
  const funnelEfficiency = Math.min(1.18, Math.max(0.85, (inputs.cvrPct / 6) * 0.12 + 0.94));

  if (offsetMonths < 0) {
    // Historical warmup ramp leading up to current "Now" baseline
    const stepBack = Math.abs(offsetMonths);
    const histVolumeFactor = Math.max(0.58, 1 - stepBack * 0.11);
    const histEfficiency = Math.max(0.72, 1 - stepBack * 0.075);
    const histCostFactor = Math.max(0.68, 1 - stepBack * 0.08);

    const histRevenue = baseline.grossRevenue * histVolumeFactor * histEfficiency;
    const histCost = Math.max(1, Math.round(baseline.totalCost * histCostFactor));
    const histBaselineProfit = Math.max(0, Math.round(histRevenue - histCost));
    const histOptimizedProfit = Math.max(
      0,
      Math.round(histRevenue * (1 + (patternMultiplier - 1) * 0.5) - histCost),
    );
    const roiTrendPct = Math.round((histBaselineProfit / histCost) * 100);

    return {
      baselineProfit: histBaselineProfit,
      optimizedProfit: histOptimizedProfit,
      optimizedRevenue: Math.max(0, Math.round(histRevenue)),
      monthCost: histCost,
      roiTrendPct,
    };
  }

  if (offsetMonths === 0) {
    const safeCost = Math.max(1, baseline.totalCost);
    const currentOptRev = Math.round(baseline.grossRevenue * patternMultiplier);
    const currentOptProfit = Math.max(0, currentOptRev - safeCost);
    return {
      baselineProfit: Math.max(0, baseline.netProfit),
      optimizedProfit: currentOptProfit,
      optimizedRevenue: currentOptRev,
      monthCost: safeCost,
      roiTrendPct: baseline.roiPct,
    };
  }

  // Projected multi-month compounding driven by user scaling levers
  const volumeScale = 1 + Math.log1p(offsetMonths * 0.34) * 0.72;
  const costScale = 1 + Math.log1p(offsetMonths * 0.34) * 0.46;
  const diminishingDrag = Math.max(
    0.72,
    1 - Math.log1p(offsetMonths) * (0.045 + inboxStress * 0.055),
  );
  const aiCompounding = 1 + Math.log1p(offsetMonths * 0.28) * 0.16 * openHealth * funnelEfficiency;

  const monthCost = Math.max(1, Math.round(baseline.totalCost * costScale));
  const baseRevenue = baseline.grossRevenue * volumeScale * diminishingDrag;
  const optimizedRevenue = Math.round(baseRevenue * patternMultiplier * aiCompounding);

  const baselineProfit = Math.max(0, Math.round(baseRevenue - monthCost));
  const optimizedProfit = Math.max(0, Math.round(optimizedRevenue - monthCost));
  const roiTrendPct = Math.round((optimizedProfit / monthCost) * 100);

  return {
    baselineProfit,
    optimizedProfit,
    optimizedRevenue,
    monthCost,
    roiTrendPct,
  };
}

export function buildScalingTrajectory(
  inputs: ProfitSimulatorInputs,
  baseline: ProfitBaselineMetrics,
  activePatternsCount: number,
  horizonMonths: ForecastHorizonMonths = 6,
): ScalingTrajectoryPoint[] {
  const slots = getTimelineSlots(horizonMonths);

  return slots.map((slot) => {
    const econ = computeMonthEconomics(inputs, baseline, activePatternsCount, slot.offsetMonths);
    return {
      month: slot.label,
      phase: slot.phase,
      baselineProfit: econ.baselineProfit,
      optimizedProfit: econ.optimizedProfit,
      roiTrendPct: econ.roiTrendPct,
    };
  });
}

export function buildRoiGrowthMilestones(
  inputs: ProfitSimulatorInputs,
  baseline: ProfitBaselineMetrics,
  activePatternsCount: number,
): RoiMilestoneSummary[] {
  const horizons: ForecastHorizonMonths[] = [6, 12, 24];
  return horizons.map((horizonMonths) => {
    const econ = computeMonthEconomics(inputs, baseline, activePatternsCount, horizonMonths);
    return {
      horizonMonths,
      label: `${horizonMonths} Months`,
      roiPct: econ.roiTrendPct,
      netProfit: econ.optimizedProfit,
      roiDeltaFromNowPct: econ.roiTrendPct - baseline.roiPct,
    };
  });
}

export function buildComparisonOverlayData(
  inputsA: ProfitSimulatorInputs,
  baselineA: ProfitBaselineMetrics,
  inputsB: ProfitSimulatorInputs,
  baselineB: ProfitBaselineMetrics,
  activePatternsCount: number,
  metric: ComparisonMetric,
  horizonMonths: ForecastHorizonMonths = 6,
): ComparisonOverlayPoint[] {
  const slots = getTimelineSlots(horizonMonths);

  const pickMetric = (econ: ReturnType<typeof computeMonthEconomics>): number => {
    if (metric === "revenue") return econ.optimizedRevenue;
    if (metric === "roi") return econ.roiTrendPct;
    return econ.optimizedProfit;
  };

  return slots.map((slot) => {
    const econA = computeMonthEconomics(inputsA, baselineA, activePatternsCount, slot.offsetMonths);
    const econB = computeMonthEconomics(inputsB, baselineB, activePatternsCount, slot.offsetMonths);

    return {
      month: slot.label,
      phase: slot.phase,
      modelAValue: pickMetric(econA),
      modelBValue: pickMetric(econB),
      roiTrendPct: econA.roiTrendPct,
    };
  });
}

export function extractBenchmarksFromContexts(
  entries: TrainingContextEntry[],
  current: ProfitSimulatorInputs,
): ProfitSimulatorInputs {
  const active = entries.filter((e) => e.active);
  const pool = active.length > 0 ? active : entries;
  if (pool.length === 0) return current;

  const opens = pool
    .map((e) => e.metricsSnapshot.avgOpenRate)
    .filter((v): v is number => v !== undefined);
  const ctrs = pool
    .map((e) => e.metricsSnapshot.avgCtr)
    .filter((v): v is number => v !== undefined);
  const cvrs = pool
    .map((e) => e.metricsSnapshot.avgCvr)
    .filter((v): v is number => v !== undefined);

  const avg = (arr: number[], fallback: number) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : fallback;

  return {
    ...current,
    openRatePct: avg(opens, current.openRatePct),
    ctrPct: avg(ctrs, current.ctrPct),
    cvrPct: avg(cvrs, current.cvrPct),
  };
}

export async function requestAiProfitSimulation(
  payload: ProfitSimRequestPayload,
): Promise<ProfitSimAiResult> {
  const response = await apiFetch("/api/ai/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as ProfitSimAiResult & { error?: string; code?: string };
  if (!response.ok) {
    throw new Error(data.error || `AI simulation failed (${response.status})`);
  }
  return data;
}

export async function requestAiAgentStrategize(
  payload: AgentStrategizeRequestPayload,
): Promise<AgentStrategizeResult> {
  const response = await apiFetch("/api/ai/strategize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as AgentStrategizeResult & { error?: string; code?: string };
  if (!response.ok) {
    throw new Error(data.error || `AI strategy synthesis failed (${response.status})`);
  }
  return data;
}

export const PROFIT_SIM_DRAFT_STORAGE_KEY = "ie_profit_simulator_draft_v1";

export interface ProfitSimulatorDraft {
  version: 1;
  savedAt: string;
  inputs: ProfitSimulatorInputs;
  whatIfPrompt: string;
  roiThresholdPct: number;
  roiAlertsEnabled: boolean;
  chartViewMode: "trajectory" | "compare";
  horizonMonths: ForecastHorizonMonths;
  compareScenarioId: ComparisonScenarioId;
  compareMetric: ComparisonMetric;
  snapshotInputs: ProfitSimulatorInputs | null;
  customModelBInputs: ProfitSimulatorInputs;
  customModelBLabel: string;
  aiResult: ProfitSimAiResult | null;
}

function sanitizeSimulatorInputs(
  raw: unknown,
  fallback: ProfitSimulatorInputs,
): ProfitSimulatorInputs {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Partial<Record<keyof ProfitSimulatorInputs, unknown>>;
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, n));
  };

  return {
    cpaPayout: num(r.cpaPayout, fallback.cpaPayout, 50, 5000),
    upsellLtv: num(r.upsellLtv, fallback.upsellLtv, 0, 2500),
    monthlyVolume: num(r.monthlyVolume, fallback.monthlyVolume, 500, 50000),
    openRatePct: num(r.openRatePct, fallback.openRatePct, 10, 75),
    ctrPct: num(r.ctrPct, fallback.ctrPct, 1, 25),
    cvrPct: num(r.cvrPct, fallback.cvrPct, 0.5, 30),
    costPerThousand: num(r.costPerThousand, fallback.costPerThousand, 1, 500),
    inboxDailyCap: num(r.inboxDailyCap, fallback.inboxDailyCap, 10, 250),
  };
}

export function loadProfitSimulatorDraft(): ProfitSimulatorDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFIT_SIM_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProfitSimulatorDraft>;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 1) return null;

    const horizonMonths: ForecastHorizonMonths =
      parsed.horizonMonths === 6 || parsed.horizonMonths === 12 || parsed.horizonMonths === 24
        ? parsed.horizonMonths
        : 12;
    const chartViewMode: "trajectory" | "compare" =
      parsed.chartViewMode === "compare" ? "compare" : "trajectory";
    const compareMetric: ComparisonMetric =
      parsed.compareMetric === "revenue" || parsed.compareMetric === "roi"
        ? parsed.compareMetric
        : "profit";
    const validScenarioIds: ComparisonScenarioId[] = [
      "high_ticket",
      "scale_3x",
      "cro_lift",
      "context_benchmarks",
      "snapshot",
      "custom",
    ];
    const compareScenarioId: ComparisonScenarioId = validScenarioIds.includes(
      parsed.compareScenarioId as ComparisonScenarioId,
    )
      ? (parsed.compareScenarioId as ComparisonScenarioId)
      : "high_ticket";

    return {
      version: 1,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
      inputs: sanitizeSimulatorInputs(parsed.inputs, DEFAULT_SIMULATOR_INPUTS),
      whatIfPrompt:
        typeof parsed.whatIfPrompt === "string" && parsed.whatIfPrompt.trim()
          ? parsed.whatIfPrompt
          : WHAT_IF_PRESETS[0].prompt,
      roiThresholdPct:
        typeof parsed.roiThresholdPct === "number" && Number.isFinite(parsed.roiThresholdPct)
          ? Math.max(50, parsed.roiThresholdPct)
          : DEFAULT_ROI_ALERT_THRESHOLD_PCT,
      roiAlertsEnabled:
        typeof parsed.roiAlertsEnabled === "boolean" ? parsed.roiAlertsEnabled : true,
      chartViewMode,
      horizonMonths,
      compareScenarioId,
      compareMetric,
      snapshotInputs: parsed.snapshotInputs
        ? sanitizeSimulatorInputs(parsed.snapshotInputs, DEFAULT_SIMULATOR_INPUTS)
        : null,
      customModelBInputs: sanitizeSimulatorInputs(parsed.customModelBInputs, {
        ...DEFAULT_SIMULATOR_INPUTS,
        cpaPayout: 2400,
        cvrPct: 4.5,
      }),
      customModelBLabel:
        typeof parsed.customModelBLabel === "string" && parsed.customModelBLabel.trim()
          ? parsed.customModelBLabel
          : "Custom Model B",
      aiResult: parsed.aiResult && typeof parsed.aiResult === "object" ? parsed.aiResult : null,
    };
  } catch {
    return null;
  }
}

export function saveProfitSimulatorDraft(
  draft: Omit<ProfitSimulatorDraft, "version" | "savedAt">,
): ProfitSimulatorDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const payload: ProfitSimulatorDraft = {
      ...draft,
      version: 1,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(PROFIT_SIM_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

export function clearProfitSimulatorDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PROFIT_SIM_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
