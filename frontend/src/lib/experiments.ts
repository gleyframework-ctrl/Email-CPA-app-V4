import { apiCall } from "@/lib/api";
import {
  logWinnerPromotionNotification,
  syncNotificationsFromExperiments,
} from "@/lib/notifications";

export type WinnerMetric = "ctr" | "open_rate" | "combined";

export interface CampaignExperiment {
  id: string;
  name: string;
  offer_id?: string;
  subject_a: string;
  subject_b: string;
  split_ratio: number;
  active: boolean;
  sent_a: number;
  sent_b: number;
  opens_a: number;
  opens_b: number;
  clicks_a: number;
  clicks_b: number;
  element_clicks_a?: Record<string, number>;
  element_clicks_b?: Record<string, number>;
  auto_declare_enabled: boolean;
  winner_metric: WinnerMetric;
  evaluation_hours: number;
  min_sample_sends: number;
  winner_variant: "A" | "B" | null;
  winner_declared_at?: string;
  winner_reason?: string;
  created_at: string;
  updated_at?: string;
}

export interface ExperimentInput {
  name: string;
  offer_id?: string;
  subject_a: string;
  subject_b: string;
  split_ratio?: number;
  active?: boolean;
  auto_declare_enabled?: boolean;
  winner_metric?: WinnerMetric;
  evaluation_hours?: number;
  min_sample_sends?: number;
}

export interface SplitAssignment {
  step: number;
  variant: "A" | "B";
  subject: string;
}

export interface WinnerEvaluation {
  status: "declared" | "ready_to_declare" | "collecting" | "disabled";
  elapsedHours: number;
  remainingHours: number;
  totalSent: number;
  leader: "A" | "B" | "Tie";
  openRateA: number;
  openRateB: number;
  ctrA: number;
  ctrB: number;
  scoreA: number;
  scoreB: number;
  metricLabel: string;
  rateALabel: string;
  rateBLabel: string;
  reason: string;
}

const STORAGE_KEY = "ie_campaign_experiments_v1";

function normalizeExperiment(
  raw: Partial<CampaignExperiment> & Record<string, unknown>,
  fallback?: CampaignExperiment,
): CampaignExperiment {
  const ratio = Number(raw.split_ratio);
  const rawMetric = raw.winner_metric ?? fallback?.winner_metric;
  const metric: WinnerMetric =
    rawMetric === "open_rate" || rawMetric === "combined" ? rawMetric : "ctr";

  const hasExplicitWinner = "winner_variant" in raw;
  const rawWinner = hasExplicitWinner ? raw.winner_variant : fallback?.winner_variant;
  const winnerVariant = rawWinner === "A" || rawWinner === "B" ? rawWinner : null;

  const evalHours = Number(raw.evaluation_hours ?? fallback?.evaluation_hours);
  const minSample = Number(raw.min_sample_sends ?? fallback?.min_sample_sends);
  const autoDeclare =
    "auto_declare_enabled" in raw
      ? raw.auto_declare_enabled !== false
      : fallback
        ? fallback.auto_declare_enabled
        : true;

  return {
    id: String(raw.id ?? raw._id ?? fallback?.id ?? `exp_${Date.now()}`),
    name: String(raw.name ?? fallback?.name ?? "Subject Split Experiment"),
    offer_id: raw.offer_id
      ? String(raw.offer_id)
      : fallback?.offer_id
        ? fallback.offer_id
        : undefined,
    subject_a: String(raw.subject_a ?? fallback?.subject_a ?? ""),
    subject_b: String(raw.subject_b ?? fallback?.subject_b ?? ""),
    split_ratio:
      winnerVariant !== null ? 1 : Number.isFinite(ratio) && ratio > 0 && ratio < 1 ? ratio : 0.5,
    active: raw.active !== undefined ? raw.active !== false : (fallback?.active ?? true),
    sent_a: Number(raw.sent_a ?? fallback?.sent_a ?? 0) || 0,
    sent_b: Number(raw.sent_b ?? fallback?.sent_b ?? 0) || 0,
    opens_a: Number(raw.opens_a ?? fallback?.opens_a ?? 0) || 0,
    opens_b: Number(raw.opens_b ?? fallback?.opens_b ?? 0) || 0,
    clicks_a: Number(raw.clicks_a ?? fallback?.clicks_a ?? 0) || 0,
    clicks_b: Number(raw.clicks_b ?? fallback?.clicks_b ?? 0) || 0,
    element_clicks_a:
      raw.element_clicks_a && typeof raw.element_clicks_a === "object"
        ? (raw.element_clicks_a as Record<string, number>)
        : fallback?.element_clicks_a,
    element_clicks_b:
      raw.element_clicks_b && typeof raw.element_clicks_b === "object"
        ? (raw.element_clicks_b as Record<string, number>)
        : fallback?.element_clicks_b,
    auto_declare_enabled: autoDeclare,
    winner_metric: metric,
    evaluation_hours: Number.isFinite(evalHours) && evalHours >= 1 ? Math.round(evalHours) : 24,
    min_sample_sends: Number.isFinite(minSample) && minSample >= 2 ? Math.round(minSample) : 50,
    winner_variant: winnerVariant,
    winner_declared_at:
      winnerVariant === null
        ? undefined
        : raw.winner_declared_at
          ? String(raw.winner_declared_at)
          : fallback?.winner_declared_at,
    winner_reason:
      winnerVariant === null
        ? undefined
        : raw.winner_reason
          ? String(raw.winner_reason)
          : fallback?.winner_reason,
    created_at: String(raw.created_at ?? fallback?.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : fallback?.updated_at,
  };
}

function readLocalExperiments(): CampaignExperiment[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((item) => normalizeExperiment(item as Record<string, unknown>))
      : [];
  } catch {
    return [];
  }
}

function writeLocalExperiments(items: CampaignExperiment[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage errors */
  }
}

function extractExperimentArray(
  res: unknown,
  localById: Map<string, CampaignExperiment>,
): CampaignExperiment[] {
  const arr = Array.isArray(res)
    ? res
    : res && typeof res === "object"
      ? ((res as Record<string, unknown>).experiments ??
        (res as Record<string, unknown>).items ??
        [])
      : [];
  return (arr as Record<string, unknown>[]).map((item) => {
    const id = String(item.id ?? item._id ?? "");
    return normalizeExperiment(item, id ? localById.get(id) : undefined);
  });
}

export async function listExperiments(): Promise<{
  experiments: CampaignExperiment[];
  source: "backend" | "local";
}> {
  const local = readLocalExperiments();
  const localById = new Map(local.map((e) => [e.id, e]));
  try {
    const res = await apiCall<unknown>("GET", "/api/experiments");
    const experiments = extractExperimentArray(res, localById);
    writeLocalExperiments(experiments);
    return { experiments, source: "backend" };
  } catch {
    return { experiments: local, source: "local" };
  }
}

export async function createExperiment(
  input: ExperimentInput,
): Promise<{ experiment: CampaignExperiment; source: "backend" | "local" }> {
  const payload = {
    name: input.name.trim(),
    offer_id: input.offer_id?.trim() || undefined,
    subject_a: input.subject_a.trim(),
    subject_b: input.subject_b.trim(),
    split_ratio: 0.5,
    active: input.active ?? true,
    sent_a: 0,
    sent_b: 0,
    opens_a: 0,
    opens_b: 0,
    clicks_a: 0,
    clicks_b: 0,
    auto_declare_enabled: input.auto_declare_enabled ?? true,
    winner_metric: input.winner_metric ?? "ctr",
    evaluation_hours: Math.max(1, Number(input.evaluation_hours ?? 24) || 24),
    min_sample_sends: Math.max(2, Number(input.min_sample_sends ?? 50) || 50),
    winner_variant: null,
  };
  try {
    const res = await apiCall<Record<string, unknown>>("POST", "/api/experiments", payload);
    const rawObj =
      res && typeof res === "object" && "experiment" in res
        ? (res.experiment as Record<string, unknown>)
        : (res ?? {});
    const created = normalizeExperiment({ ...payload, ...rawObj });
    const local = readLocalExperiments().filter((e) => e.id !== created.id);
    writeLocalExperiments([created, ...local]);
    return { experiment: created, source: "backend" };
  } catch {
    const created = normalizeExperiment({
      ...payload,
      id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    });
    writeLocalExperiments([created, ...readLocalExperiments()]);
    return { experiment: created, source: "local" };
  }
}

export async function updateExperiment(
  id: string,
  patch: Partial<CampaignExperiment>,
): Promise<{ experiment: CampaignExperiment; source: "backend" | "local" }> {
  const local = readLocalExperiments();
  const existing = local.find((e) => e.id === id);
  try {
    const res = await apiCall<Record<string, unknown>>("PUT", `/api/experiments/${id}`, patch);
    const rawObj =
      res && typeof res === "object" && "experiment" in res
        ? (res.experiment as Record<string, unknown>)
        : (res ?? {});
    const updated = normalizeExperiment({ id, ...patch, ...rawObj }, existing);
    const exists = local.some((e) => e.id === id);
    writeLocalExperiments(
      exists ? local.map((e) => (e.id === id ? updated : e)) : [updated, ...local],
    );
    return { experiment: updated, source: "backend" };
  } catch {
    const updated = normalizeExperiment(
      {
        ...(existing ?? {
          id,
          name: "Subject Split Experiment",
          subject_a: "",
          subject_b: "",
          split_ratio: 0.5,
        }),
        ...patch,
        id,
        updated_at: new Date().toISOString(),
      },
      existing,
    );
    writeLocalExperiments(
      existing ? local.map((e) => (e.id === id ? updated : e)) : [updated, ...local],
    );
    return { experiment: updated, source: "local" };
  }
}

export async function deleteExperiment(id: string): Promise<{ source: "backend" | "local" }> {
  try {
    await apiCall("DELETE", `/api/experiments/${id}`);
    writeLocalExperiments(readLocalExperiments().filter((e) => e.id !== id));
    return { source: "backend" };
  } catch {
    writeLocalExperiments(readLocalExperiments().filter((e) => e.id !== id));
    return { source: "local" };
  }
}

export function evaluateAutoWinner(exp: CampaignExperiment, now = new Date()): WinnerEvaluation {
  const sentA = Math.max(0, exp.sent_a);
  const sentB = Math.max(0, exp.sent_b);
  const totalSent = sentA + sentB;

  const openRateA = sentA > 0 ? Number(((exp.opens_a / sentA) * 100).toFixed(1)) : 0;
  const openRateB = sentB > 0 ? Number(((exp.opens_b / sentB) * 100).toFixed(1)) : 0;
  const ctrA = sentA > 0 ? Number(((exp.clicks_a / sentA) * 100).toFixed(1)) : 0;
  const ctrB = sentB > 0 ? Number(((exp.clicks_b / sentB) * 100).toFixed(1)) : 0;
  const combinedA = Number((openRateA * 0.4 + ctrA * 1.6).toFixed(1));
  const combinedB = Number((openRateB * 0.4 + ctrB * 1.6).toFixed(1));

  const scoreA =
    exp.winner_metric === "open_rate"
      ? openRateA
      : exp.winner_metric === "combined"
        ? combinedA
        : ctrA;
  const scoreB =
    exp.winner_metric === "open_rate"
      ? openRateB
      : exp.winner_metric === "combined"
        ? combinedB
        : ctrB;

  const metricLabel =
    exp.winner_metric === "open_rate"
      ? "Open Rate"
      : exp.winner_metric === "combined"
        ? "Combined Score"
        : "CTR";

  const rateALabel = exp.winner_metric === "combined" ? `${scoreA} pts` : `${scoreA}%`;
  const rateBLabel = exp.winner_metric === "combined" ? `${scoreB} pts` : `${scoreB}%`;

  const leader: "A" | "B" | "Tie" = scoreA === scoreB ? "Tie" : scoreA > scoreB ? "A" : "B";

  const createdMs = new Date(exp.created_at).getTime();
  const elapsedHours =
    Number.isFinite(createdMs) && createdMs > 0
      ? Math.max(0, Math.floor((now.getTime() - createdMs) / 3_600_000))
      : 0;
  const remainingHours = Math.max(0, exp.evaluation_hours - elapsedHours);

  if (exp.winner_variant) {
    return {
      status: "declared",
      elapsedHours,
      remainingHours: 0,
      totalSent,
      leader: exp.winner_variant,
      openRateA,
      openRateB,
      ctrA,
      ctrB,
      scoreA,
      scoreB,
      metricLabel,
      rateALabel,
      rateBLabel,
      reason:
        exp.winner_reason ??
        `Promoted Variant ${exp.winner_variant} (${metricLabel}: ${rateALabel} vs ${rateBLabel})`,
    };
  }

  if (!exp.auto_declare_enabled) {
    return {
      status: "disabled",
      elapsedHours,
      remainingHours,
      totalSent,
      leader,
      openRateA,
      openRateB,
      ctrA,
      ctrB,
      scoreA,
      scoreB,
      metricLabel,
      rateALabel,
      rateBLabel,
      reason: "Manual mode (auto-promote off)",
    };
  }

  const timeMet = elapsedHours >= exp.evaluation_hours;
  const sampleMet = totalSent >= exp.min_sample_sends;
  const ready = timeMet && sampleMet && leader !== "Tie";

  const reason = ready
    ? `Auto-declare ready (${elapsedHours}h elapsed · ${metricLabel}: ${rateALabel} vs ${rateBLabel})`
    : !sampleMet
      ? `Need ${exp.min_sample_sends - totalSent} more sends (${totalSent}/${exp.min_sample_sends})`
      : !timeMet
        ? `${remainingHours}h remaining (${elapsedHours}/${exp.evaluation_hours}h)`
        : `Tied at ${rateALabel} — awaiting separation`;

  return {
    status: ready ? "ready_to_declare" : "collecting",
    elapsedHours,
    remainingHours,
    totalSent,
    leader,
    openRateA,
    openRateB,
    ctrA,
    ctrB,
    scoreA,
    scoreB,
    metricLabel,
    rateALabel,
    rateBLabel,
    reason,
  };
}

export async function promoteExperimentWinner(
  exp: CampaignExperiment,
  variant: "A" | "B",
  automatic = false,
): Promise<CampaignExperiment> {
  const evalResult = evaluateAutoWinner(exp);
  const nowIso = new Date().toISOString();
  const reason = automatic
    ? `Auto-declared after ${exp.evaluation_hours}h · ${evalResult.metricLabel} ${evalResult.rateALabel} vs ${evalResult.rateBLabel}`
    : `Promoted manually (${evalResult.metricLabel}: A ${evalResult.rateALabel} vs B ${evalResult.rateBLabel})`;

  const res = await updateExperiment(exp.id, {
    winner_variant: variant,
    winner_declared_at: nowIso,
    winner_reason: reason,
    split_ratio: 1,
  });
  logWinnerPromotionNotification(res.experiment, variant, evalResult, automatic);
  return res.experiment;
}

export async function revertExperimentToSplit(
  exp: CampaignExperiment,
): Promise<CampaignExperiment> {
  const res = await updateExperiment(exp.id, {
    winner_variant: null,
    winner_declared_at: undefined,
    winner_reason: undefined,
    split_ratio: 0.5,
  });
  return res.experiment;
}

export async function autoEvaluateAndPromoteExperiments(
  experiments: CampaignExperiment[],
): Promise<{ experiments: CampaignExperiment[]; promoted: CampaignExperiment[] }> {
  const promoted: CampaignExperiment[] = [];
  const nextList = await Promise.all(
    experiments.map(async (exp) => {
      if (!exp.active || !exp.auto_declare_enabled || exp.winner_variant) return exp;
      const evalResult = evaluateAutoWinner(exp);
      if (evalResult.status === "ready_to_declare" && evalResult.leader !== "Tie") {
        const updated = await promoteExperimentWinner(exp, evalResult.leader, true);
        promoted.push(updated);
        return updated;
      }
      return exp;
    }),
  );
  syncNotificationsFromExperiments(nextList, evaluateAutoWinner);
  return { experiments: nextList, promoted };
}

/**
 * Assigns Variant A or Variant B for an outgoing email.
 * Uses 100% of the winning variant once declared, or an exact 50/50 split while testing.
 */
export function assignSubjectVariant(
  index: number,
  subjectA: string,
  subjectB: string,
  winnerVariant?: "A" | "B" | null,
): { variant: "A" | "B"; subject: string } {
  if (winnerVariant === "A") return { variant: "A", subject: subjectA };
  if (winnerVariant === "B") return { variant: "B", subject: subjectB };
  const useA = index % 2 === 0;
  return {
    variant: useA ? "A" : "B",
    subject: useA ? subjectA : subjectB,
  };
}

export function buildSplitPreview(exp: CampaignExperiment, count: number): SplitAssignment[] {
  const rows: SplitAssignment[] = [];
  for (let i = 0; i < count; i++) {
    const { variant, subject } = assignSubjectVariant(
      i,
      exp.subject_a,
      exp.subject_b,
      exp.winner_variant,
    );
    rows.push({
      step: i + 1,
      variant,
      subject,
    });
  }
  return rows;
}

export interface ExperimentComparisonRow {
  id: string;
  name: string;
  shortName: string;
  subjectA: string;
  subjectB: string;
  sentA: number;
  sentB: number;
  opensA: number;
  opensB: number;
  clicksA: number;
  clicksB: number;
  openRateA: number;
  openRateB: number;
  ctrA: number;
  ctrB: number;
  ctorA: number;
  ctorB: number;
  openDeltaPp: number;
  ctrDeltaPp: number;
  leader: "A" | "B" | "Tie";
  winnerVariant: "A" | "B" | null;
  active: boolean;
}

export interface AggregatedExperimentMetrics {
  experimentCount: number;
  totalSentA: number;
  totalSentB: number;
  totalOpensA: number;
  totalOpensB: number;
  totalClicksA: number;
  totalClicksB: number;
  openRateA: number;
  openRateB: number;
  ctrA: number;
  ctrB: number;
  ctorA: number;
  ctorB: number;
  openDeltaPp: number;
  ctrDeltaPp: number;
  openRelativeLiftPct: number;
  ctrRelativeLiftPct: number;
  leadingVariant: "A" | "B" | "Tie";
  aWinsCount: number;
  bWinsCount: number;
  tiedCount: number;
  perExperiment: ExperimentComparisonRow[];
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

export function aggregateExperimentPerformance(
  experiments: CampaignExperiment[],
): AggregatedExperimentMetrics {
  let totalSentA = 0;
  let totalSentB = 0;
  let totalOpensA = 0;
  let totalOpensB = 0;
  let totalClicksA = 0;
  let totalClicksB = 0;
  let aWinsCount = 0;
  let bWinsCount = 0;
  let tiedCount = 0;

  const perExperiment: ExperimentComparisonRow[] = experiments.map((exp) => {
    const sentA = Math.max(0, exp.sent_a);
    const sentB = Math.max(0, exp.sent_b);
    const opensA = Math.max(0, exp.opens_a);
    const opensB = Math.max(0, exp.opens_b);
    const clicksA = Math.max(0, exp.clicks_a);
    const clicksB = Math.max(0, exp.clicks_b);

    totalSentA += sentA;
    totalSentB += sentB;
    totalOpensA += opensA;
    totalOpensB += opensB;
    totalClicksA += clicksA;
    totalClicksB += clicksB;

    const openRateA = sentA > 0 ? round1((opensA / sentA) * 100) : 0;
    const openRateB = sentB > 0 ? round1((opensB / sentB) * 100) : 0;
    const ctrA = sentA > 0 ? round1((clicksA / sentA) * 100) : 0;
    const ctrB = sentB > 0 ? round1((clicksB / sentB) * 100) : 0;
    const ctorA = opensA > 0 ? round1((clicksA / opensA) * 100) : 0;
    const ctorB = opensB > 0 ? round1((clicksB / opensB) * 100) : 0;
    const openDeltaPp = round1(openRateB - openRateA);
    const ctrDeltaPp = round1(ctrB - ctrA);

    const evalRes = evaluateAutoWinner(exp);
    const leader = exp.winner_variant ?? evalRes.leader;
    if (leader === "A") aWinsCount += 1;
    else if (leader === "B") bWinsCount += 1;
    else tiedCount += 1;

    const shortName = exp.name.length > 22 ? `${exp.name.slice(0, 20)}…` : exp.name;

    return {
      id: exp.id,
      name: exp.name,
      shortName,
      subjectA: exp.subject_a,
      subjectB: exp.subject_b,
      sentA,
      sentB,
      opensA,
      opensB,
      clicksA,
      clicksB,
      openRateA,
      openRateB,
      ctrA,
      ctrB,
      ctorA,
      ctorB,
      openDeltaPp,
      ctrDeltaPp,
      leader,
      winnerVariant: exp.winner_variant,
      active: exp.active,
    };
  });

  const openRateA = totalSentA > 0 ? round1((totalOpensA / totalSentA) * 100) : 0;
  const openRateB = totalSentB > 0 ? round1((totalOpensB / totalSentB) * 100) : 0;
  const ctrA = totalSentA > 0 ? round1((totalClicksA / totalSentA) * 100) : 0;
  const ctrB = totalSentB > 0 ? round1((totalClicksB / totalSentB) * 100) : 0;
  const ctorA = totalOpensA > 0 ? round1((totalClicksA / totalOpensA) * 100) : 0;
  const ctorB = totalOpensB > 0 ? round1((totalClicksB / totalOpensB) * 100) : 0;
  const openDeltaPp = round1(openRateB - openRateA);
  const ctrDeltaPp = round1(ctrB - ctrA);
  const openRelativeLiftPct =
    openRateA > 0 ? round1(((openRateB - openRateA) / openRateA) * 100) : 0;
  const ctrRelativeLiftPct = ctrA > 0 ? round1(((ctrB - ctrA) / ctrA) * 100) : 0;

  const scoreA = openRateA * 0.4 + ctrA * 1.6;
  const scoreB = openRateB * 0.4 + ctrB * 1.6;
  const leadingVariant: "A" | "B" | "Tie" = scoreA === scoreB ? "Tie" : scoreB > scoreA ? "B" : "A";

  return {
    experimentCount: experiments.length,
    totalSentA,
    totalSentB,
    totalOpensA,
    totalOpensB,
    totalClicksA,
    totalClicksB,
    openRateA,
    openRateB,
    ctrA,
    ctrB,
    ctorA,
    ctorB,
    openDeltaPp,
    ctrDeltaPp,
    openRelativeLiftPct,
    ctrRelativeLiftPct,
    leadingVariant,
    aWinsCount,
    bWinsCount,
    tiedCount,
    perExperiment,
  };
}

export function buildSampleExperimentPortfolio(
  subjectAOverride?: string,
  subjectBOverride?: string,
): CampaignExperiment[] {
  const now = Date.now();
  return [
    {
      id: "sample_exp_partner",
      name: "Partner Outreach Split",
      offer_id: "off_partner_q4",
      subject_a: subjectAOverride || "Quick question about {{company}}",
      subject_b: subjectBOverride || "{{first_name}}, quick idea for {{company}}",
      split_ratio: 0.5,
      active: true,
      sent_a: 250,
      sent_b: 250,
      opens_a: 114,
      opens_b: 142,
      clicks_a: 34,
      clicks_b: 56,
      auto_declare_enabled: true,
      winner_metric: "ctr",
      evaluation_hours: 24,
      min_sample_sends: 50,
      winner_variant: "B",
      winner_declared_at: new Date(now - 3 * 3_600_000).toISOString(),
      created_at: new Date(now - 36 * 3_600_000).toISOString(),
    },
    {
      id: "sample_exp_demo",
      name: "SaaS Demo Follow-Up",
      offer_id: "off_saas_demo",
      subject_a: "15-min walkthrough for {{company}}?",
      subject_b: "Cut onboarding time by 40% at {{company}}",
      split_ratio: 0.5,
      active: true,
      sent_a: 180,
      sent_b: 180,
      opens_a: 86,
      opens_b: 95,
      clicks_a: 29,
      clicks_b: 38,
      auto_declare_enabled: true,
      winner_metric: "combined",
      evaluation_hours: 24,
      min_sample_sends: 50,
      winner_variant: null,
      created_at: new Date(now - 14 * 3_600_000).toISOString(),
    },
    {
      id: "sample_exp_case",
      name: "Case Study Re-Engage",
      offer_id: "off_case_study",
      subject_a: "How Acme scaled pipeline in 14 days",
      subject_b: "{{first_name}}, saw this benchmark for {{niche}}",
      split_ratio: 0.5,
      active: true,
      sent_a: 140,
      sent_b: 140,
      opens_a: 74,
      opens_b: 65,
      clicks_a: 28,
      clicks_b: 19,
      auto_declare_enabled: true,
      winner_metric: "open_rate",
      evaluation_hours: 48,
      min_sample_sends: 50,
      winner_variant: "A",
      winner_declared_at: new Date(now - 8 * 3_600_000).toISOString(),
      created_at: new Date(now - 60 * 3_600_000).toISOString(),
    },
  ];
}
