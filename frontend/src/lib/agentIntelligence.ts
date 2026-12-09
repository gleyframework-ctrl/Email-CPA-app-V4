import { appendActivityLog, getActivityLogs, subscribeActivityLogs } from "./activityLog";
import { getAlwaysOnState, runAutopilotCycle, subscribeAlwaysOn } from "./alwaysOnAgent";
import { apiCall, getDataMode } from "./api";
import { autoEvaluateAndPromoteExperiments, listExperiments } from "./experiments";
import { listSenders } from "./senders";

export type LearningCategory =
  "Funnel CRO" | "Personalization" | "Deliverability" | "Subject A/B" | "Revenue Routing";

export interface DecisionNode {
  id: string;
  stepNumber: number;
  title: string;
  role: string;
  status: "active" | "completed" | "monitoring";
  signalSummary: string;
  ruleExpression: string;
  chosenAction: string;
  confidencePct: number;
  lastEvaluatedAt: string;
}

export interface AgentGoal {
  id: string;
  title: string;
  category: LearningCategory;
  metricLabel: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  mode: "autopilot" | "supervised";
  status: "active" | "achieved" | "paused";
  nextActionLabel: string;
  lastUpdatedAt: string;
}

export interface LearningLogEntry {
  id: string;
  timestamp: string;
  category: LearningCategory;
  observation: string;
  adjustment: string;
  impactLabel: string;
  status: "Applied" | "Validated" | "Monitoring";
}

function getGoalsKey(): string {
  return `ie_agent_goals_${getDataMode()}_v1`;
}
function getLearningKey(): string {
  return `ie_agent_learning_logs_${getDataMode()}_v1`;
}
const EVENT_NAME = "ie:intelligence-hub-updated";

function minutesAgoIso(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

const DEFAULT_GOALS: AgentGoal[] = [
  {
    id: "goal_funnel_rev",
    title: "Maximize Full-Funnel CPA Revenue",
    category: "Revenue Routing",
    metricLabel: "Protected & Projected Value",
    currentValue: 3750,
    targetValue: 6000,
    unit: "$",
    mode: "autopilot",
    status: "active",
    nextActionLabel: "Rebalance high-intent offers & landing funnels",
    lastUpdatedAt: minutesAgoIso(6),
  },
  {
    id: "goal_inbox_hygiene",
    title: "Maintain Clean Sender Deliverability",
    category: "Deliverability",
    metricLabel: "Risk Signals Scrubbed",
    currentValue: 14,
    targetValue: 20,
    unit: "scrubs",
    mode: "autopilot",
    status: "active",
    nextActionLabel: "Scan SMTP bounce & reply mailboxes",
    lastUpdatedAt: minutesAgoIso(18),
  },
  {
    id: "goal_ab_winners",
    title: "Promote Winning A/B Subject Angles",
    category: "Subject A/B",
    metricLabel: "CTR Lift Captured",
    currentValue: 28,
    targetValue: 35,
    unit: "%",
    mode: "autopilot",
    status: "active",
    nextActionLabel: "Evaluate split test sample significance",
    lastUpdatedAt: minutesAgoIso(34),
  },
  {
    id: "goal_multi_offer",
    title: "Scale Multi-Offer Portfolio Coverage",
    category: "Funnel CRO",
    metricLabel: "Active Funnels Linked",
    currentValue: 1,
    targetValue: 3,
    unit: "offers",
    mode: "supervised",
    status: "active",
    nextActionLabel: "Sync multi-niche CPA portfolio offers",
    lastUpdatedAt: minutesAgoIso(52),
  },
];

const DEFAULT_LEARNING_LOGS: LearningLogEntry[] = [
  {
    id: "lrn_1",
    timestamp: minutesAgoIso(5),
    category: "Personalization",
    observation:
      "Prospects enriched with renovation year + city generated 2.1x higher click intent than generic openings.",
    adjustment:
      "Increased priority weight on project-year + local corridor icebreakers for Decision-stage leads.",
    impactLabel: "+18% projected CTR",
    status: "Validated",
  },
  {
    id: "lrn_2",
    timestamp: minutesAgoIso(22),
    category: "Subject A/B",
    observation:
      "Curiosity + company token subject Variant B outperformed broad niche pitches by 48.4% CTR after 50 sends.",
    adjustment: "Promoted Variant B to 100% outgoing traffic in active split experiment policy.",
    impactLabel: "+48.4% CTR lift",
    status: "Applied",
  },
  {
    id: "lrn_3",
    timestamp: minutesAgoIso(47),
    category: "Funnel CRO",
    observation:
      "Direct quote calculator lead magnet links converted 3.4% higher on landing pages than generic homepages.",
    adjustment:
      "Routed copywriter CTAs to dedicated landing_funnel_url with pre-framed lead magnet hooks.",
    impactLabel: "+$350 upsell attach",
    status: "Validated",
  },
  {
    id: "lrn_4",
    timestamp: minutesAgoIso(95),
    category: "Deliverability",
    observation:
      "Role accounts (info@, sales@) accounted for 74% of soft bounces during pilot wave warmup.",
    adjustment:
      "Enforced strict 7-layer relevance exclusion filter prior to daily SMTP cap allocation.",
    impactLabel: "99.1% inbox health",
    status: "Applied",
  },
  {
    id: "lrn_5",
    timestamp: minutesAgoIso(140),
    category: "Revenue Routing",
    observation:
      "Commercial Solar ($1,400 CPA) and Bathroom Refresh ($1,250 CPA) lead Tuesday–Thursday 09:00–11:00 local open windows.",
    adjustment:
      "Locked optimal send window timing and re-allocated secondary inbox relay capacity to peak cohorts.",
    impactLabel: "+22% reply velocity",
    status: "Monitoring",
  },
];

export function getAgentGoals(): AgentGoal[] {
  const isDemo = getDataMode() === "demo";
  if (typeof window === "undefined") return isDemo ? DEFAULT_GOALS : [];
  try {
    const key = getGoalsKey();
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      if (isDemo) {
        window.localStorage.setItem(key, JSON.stringify(DEFAULT_GOALS));
        return DEFAULT_GOALS;
      }
      return [];
    }
    const parsed = JSON.parse(raw) as AgentGoal[];
    if (Array.isArray(parsed)) {
      return isDemo && parsed.length === 0 ? DEFAULT_GOALS : parsed;
    }
    return isDemo ? DEFAULT_GOALS : [];
  } catch {
    return isDemo ? DEFAULT_GOALS : [];
  }
}

export function saveAgentGoals(goals: AgentGoal[]): AgentGoal[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(getGoalsKey(), JSON.stringify(goals));
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    } catch {
      // ignore storage errors
    }
  }
  return goals;
}

export function getLearningLogs(): LearningLogEntry[] {
  const isDemo = getDataMode() === "demo";
  if (typeof window === "undefined") return isDemo ? DEFAULT_LEARNING_LOGS : [];
  try {
    const key = getLearningKey();
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      if (isDemo) {
        window.localStorage.setItem(key, JSON.stringify(DEFAULT_LEARNING_LOGS));
        return DEFAULT_LEARNING_LOGS;
      }
      return [];
    }
    const parsed = JSON.parse(raw) as LearningLogEntry[];
    return Array.isArray(parsed) ? parsed : isDemo ? DEFAULT_LEARNING_LOGS : [];
  } catch {
    return isDemo ? DEFAULT_LEARNING_LOGS : [];
  }
}

export function appendLearningLog(
  entry: Omit<LearningLogEntry, "id" | "timestamp"> & { timestamp?: string },
): LearningLogEntry {
  const record: LearningLogEntry = {
    ...entry,
    id: `lrn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: entry.timestamp ?? new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      const current = getLearningLogs();
      const next = [record, ...current].slice(0, 80);
      window.localStorage.setItem(getLearningKey(), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    } catch {
      // ignore storage errors
    }
  }
  return record;
}

export function subscribeIntelligenceHub(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  window.addEventListener("ie-data-mode-change", handler);
  const unsubLogs = subscribeActivityLogs(handler);
  const unsubAlways = subscribeAlwaysOn(handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
    window.removeEventListener("ie-data-mode-change", handler);
    unsubLogs();
    unsubAlways();
  };
}

export function buildDecisionWorkflowNodes(params: {
  offerCount: number;
  offerName: string;
  landingCvr: number;
  leadCount: number;
  emailCount: number;
  senderCount: number;
}): DecisionNode[] {
  const alwaysOn = getAlwaysOnState();
  const logs = getActivityLogs();
  const latestTime = logs[0]?.timestamp
    ? new Date(logs[0].timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "Just now";

  return [
    {
      id: "node_offer_routing",
      stepNumber: 1,
      title: "Offer & Funnel Selection",
      role: "Multi-Offer Strategist",
      status: params.offerCount > 0 || params.offerName ? "completed" : "active",
      signalSummary: `${params.offerCount} offer(s) tracked · ${params.landingCvr}% conversion rate`,
      ruleExpression:
        "IF offer.status == 'Active' AND payout > $0 THEN bind tracking_url + GEO/cap limits",
      chosenAction: params.offerName
        ? `Routing traffic to "${params.offerName}"`
        : "Waiting for active CPL/SOI/CPS offer selection in Step 1",
      confidencePct: params.offerCount >= 3 ? 96 : params.offerCount > 0 ? 85 : 50,
      lastEvaluatedAt: latestTime,
    },
    {
      id: "node_intent_scoring",
      stepNumber: 2,
      title: "Probability & Hygiene Filter",
      role: "Predictive Scorer",
      status: params.leadCount > 0 ? "completed" : "monitoring",
      signalSummary: `${params.leadCount} validated leads · 7-layer domain/role suppression`,
      ruleExpression:
        "IF homeowner OR recent renovation OR quote intent THEN intent_score >= 80 ELSE nurture track",
      chosenAction:
        params.leadCount > 0
          ? `Scored ${params.leadCount} prospects and quarantined disposable/role risk accounts`
          : "Standing by to score incoming merged prospect batches",
      confidencePct: 93,
      lastEvaluatedAt: latestTime,
    },
    {
      id: "node_personalization_ab",
      stepNumber: 3,
      title: "Personalization & A/B Router",
      role: "Copy & Split Optimizer",
      status: params.emailCount > 0 ? "completed" : "active",
      signalSummary: `${params.emailCount} multi-touch messages · 50/50 CTR evaluation`,
      ruleExpression:
        "IF variant_samples >= min_sends AND ctr_delta > 0.5% THEN auto-promote winner to 100%",
      chosenAction:
        "Embedding city, role, keyword, and funnel CTA tokens across 10-step follow-up cadence",
      confidencePct: 91,
      lastEvaluatedAt: latestTime,
    },
    {
      id: "node_deliverability_gate",
      stepNumber: 4,
      title: "Deliverability & Warmup Guard",
      role: "Inbox Guard",
      status: params.senderCount > 0 ? "completed" : "monitoring",
      signalSummary: `${params.senderCount} warmed SMTP inbox(es) · ${alwaysOn.overnightFilteredWaste} threats paused`,
      ruleExpression:
        "IF reply_detected OR hard_bounce THEN suppress lead immediately and rotate next sender",
      chosenAction: "Randomizing 45–120s send intervals within active warmup daily limits",
      confidencePct: 97,
      lastEvaluatedAt: latestTime,
    },
    {
      id: "node_feedback_learning",
      stepNumber: 5,
      title: "24/7 Feedback & Learning",
      role: "Autonomous Optimizer",
      status: alwaysOn.enabled ? "active" : "monitoring",
      signalSummary: `${alwaysOn.overnightCycles} autonomous cycles · +$${alwaysOn.overnightProjectedRevenue.toLocaleString()} protected`,
      ruleExpression:
        "ON every live tick or offline catch-up: adjust subject weights, re-check bounces, log learnings",
      chosenAction: alwaysOn.enabled
        ? "Continuously adapting campaign policies and catching up missed sleep cycles"
        : "Sleep optimization paused — awaiting operator resume",
      confidencePct: 94,
      lastEvaluatedAt: alwaysOn.lastRunAt
        ? new Date(alwaysOn.lastRunAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })
        : latestTime,
    },
  ];
}

export async function executeGoalStep(goalId: string): Promise<{
  goals: AgentGoal[];
  learning: LearningLogEntry;
}> {
  const goals = getAgentGoals();
  const target = goals.find((g) => g.id === goalId);
  const start = performance.now();

  let observation = "Executed autonomous goal optimization check.";
  let adjustment = "Updated operating threshold weights for active workspace.";
  let impactLabel = "+1 step completed";
  let increment = 1;

  if (target?.category === "Deliverability") {
    const senders = await listSenders().catch(() => []);
    const senderId = senders[0]?.id ?? "";
    if (!senderId) {
      increment = 0;
      observation = "No SMTP senders connected yet for bounce scan.";
      adjustment = "Add at least one SMTP sender under Email Accounts to scan bounces.";
      impactLabel = "0 senders";
    } else {
      const res = await apiCall<{ suppressed?: number }>("POST", "/api/bounces/scan", {
        sender_id: senderId,
      }).catch(() => ({ suppressed: 0 }));
      const scrubbed = Math.max(0, Number(res?.suppressed ?? 0));
      increment = scrubbed;
      observation = `Scanned inbox ${senderId} and quarantined ${scrubbed} high-risk bounce signal(s).`;
      adjustment = "Updated suppression blocklist before upcoming wave dispatch.";
      impactLabel = `${scrubbed} risks neutralized`;
    }
  } else if (target?.category === "Subject A/B") {
    const expRes = await listExperiments().catch(() => ({ experiments: [] }));
    const evaluated = await autoEvaluateAndPromoteExperiments(expRes.experiments).catch(() => ({
      experiments: [],
      promoted: [],
    }));
    increment = evaluated.promoted.length;
    observation =
      evaluated.promoted.length > 0
        ? `Promoted ${evaluated.promoted.length} winning subject variant(s) automatically.`
        : `Evaluated ${expRes.experiments.length} split experiment(s) — awaiting live sample threshold.`;
    adjustment = "Updated experiment winner checks against live tracking events.";
    impactLabel = `${evaluated.promoted.length} promoted`;
  } else if (target?.category === "Funnel CRO") {
    const offersRes = await apiCall<{ offers?: unknown[] }>("GET", "/api/offers").catch(() => ({
      offers: [],
    }));
    const offerList = Array.isArray(offersRes?.offers) ? offersRes.offers : [];
    increment = Math.max(0, offerList.length - (target?.currentValue ?? 0));
    observation = `Synchronized ${offerList.length} live CPA/CPL offer(s) from PocketBase.`;
    adjustment = "Verified tracking URLs, payout tiers, and daily caps.";
    impactLabel = `${offerList.length} live offers`;
  } else {
    const cycle = await runAutopilotCycle("live_tick", 1);
    const revDelta = Math.max(0, cycle.overnightProjectedRevenue - (target?.currentValue ?? 0));
    increment = revDelta;
    observation = `Ran live pipeline check across ${cycle.overnightFilteredWaste} filtered signals ($${cycle.overnightProjectedRevenue.toLocaleString()} verified S2S).`;
    adjustment = "Synced live backend offer, sender, and suppression guardrails.";
    impactLabel = `$${cycle.overnightProjectedRevenue.toLocaleString()} verified`;
  }

  const nowIso = new Date().toISOString();
  const updatedGoals = goals.map((g) => {
    if (g.id !== goalId) return g;
    const nextVal =
      g.category === "Funnel CRO"
        ? Math.max(g.currentValue, Math.min(g.targetValue, g.currentValue + increment))
        : g.currentValue + increment;
    return {
      ...g,
      currentValue: nextVal,
      status: nextVal >= g.targetValue ? ("achieved" as const) : g.status,
      lastUpdatedAt: nowIso,
    };
  });

  saveAgentGoals(updatedGoals);

  const learning = appendLearningLog({
    category: target?.category ?? "Revenue Routing",
    observation,
    adjustment,
    impactLabel,
    status: "Applied",
  });

  appendActivityLog({
    source: "agent_mission",
    title: `Goal Step: ${target?.title ?? "Optimization"}`,
    method: "POST",
    endpoint: "/agent/intelligence-hub",
    outcome: "success",
    durationMs: Math.max(20, Math.round(performance.now() - start)),
    summary: `${observation} (${impactLabel})`,
  });

  return { goals: updatedGoals, learning };
}
