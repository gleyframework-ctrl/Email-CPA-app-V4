export type ActivitySource = "agent_mission" | "strategy_rule" | "scheduler" | "api_automation";

export type ActivityOutcome = "success" | "awaiting_approval" | "skipped" | "error";

export interface ActivityLogRecord {
  id: string;
  timestamp: string;
  source: ActivitySource;
  title: string;
  method: "GET" | "POST" | "PUT" | "EVENT";
  endpoint: string;
  outcome: ActivityOutcome;
  durationMs: number;
  summary: string;
  details?: unknown;
}

const STORAGE_KEY = "ie_system_activity_log_v1";
const EVENT_NAME = "ie:activity-log-updated";

function minutesAgoIso(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

const DEFAULT_LOGS: ActivityLogRecord[] = [
  {
    id: "act_seed_1",
    timestamp: minutesAgoIso(8),
    source: "agent_mission",
    title: "Compile 5-Agent Email Sequence",
    method: "POST",
    endpoint: "/api/process/merged_8f2a?offer_id=off_bath_1250",
    outcome: "success",
    durationMs: 462,
    summary: "Generated 72 personalized 3-touch messages across 24 verified leads.",
    details: { job_id: "job_q4_01", sequences_generated: 72, projected_revenue_usd: 3750 },
  },
  {
    id: "act_seed_2",
    timestamp: minutesAgoIso(19),
    source: "strategy_rule",
    title: "Hot Intent Revenue Boost",
    method: "POST",
    endpoint: "/api/results/send",
    outcome: "awaiting_approval",
    durationMs: 148,
    summary: "Click intent rate hit 19.4% (>= 18% threshold) — queued Promotion Wave for approval.",
    details: { rule_id: "rule_hot_surge", metric: "click_rate", observed: 19.4, threshold: 18 },
  },
  {
    id: "act_seed_3",
    timestamp: minutesAgoIso(42),
    source: "scheduler",
    title: "Morning Deliverability & Bounce Scrub",
    method: "POST",
    endpoint: "/api/bounces/scan",
    outcome: "success",
    durationMs: 215,
    summary: "Scanned primary growth inbox; suppressed 2 stale bounces and auto-paused 1 reply.",
    details: { sender_id: "snd_primary_growth", suppressed: 2, auto_paused: 1 },
  },
  {
    id: "act_seed_4",
    timestamp: minutesAgoIso(75),
    source: "agent_mission",
    title: "Create Subject A/B Experiment",
    method: "POST",
    endpoint: "/api/experiments",
    outcome: "success",
    durationMs: 184,
    summary: "Armed 50/50 subject line split test targeting CTR uplift.",
    details: { experiment_id: "exp_q4_split", split_ratio: 0.5, winner_metric: "ctr" },
  },
  {
    id: "act_seed_5",
    timestamp: minutesAgoIso(110),
    source: "api_automation",
    title: "Verify SMTP Connection Health",
    method: "POST",
    endpoint: "/api/senders/snd_primary_growth/test",
    outcome: "success",
    durationMs: 129,
    summary: "SMTP handshake & SPF/DKIM alignment verified (99.1% inbox score).",
    details: { sender_id: "snd_primary_growth", status: "connected", latency_ms: 129 },
  },
  {
    id: "act_seed_6",
    timestamp: minutesAgoIso(155),
    source: "agent_mission",
    title: "Merge & Deduplicate Lead Lists",
    method: "POST",
    endpoint: "/api/merge",
    outcome: "success",
    durationMs: 312,
    summary: "Cross-matched extracted & validated CSVs; 24 qualified leads retained, 3 filtered.",
    details: { matched: 24, unmatched: 3, filename: "merged_final.csv" },
  },
  {
    id: "act_seed_7",
    timestamp: minutesAgoIso(210),
    source: "scheduler",
    title: "Subject A/B Winner Check",
    method: "GET",
    endpoint: "/api/experiments",
    outcome: "success",
    durationMs: 96,
    summary: "Evaluated split test sample size; Variant B leading (+48.4% CTR lift).",
    details: { leader: "B", ctr_a: "3.1%", ctr_b: "4.6%" },
  },
];

export function getActivityLogs(): ActivityLogRecord[] {
  if (typeof window === "undefined") return DEFAULT_LOGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_LOGS));
      return DEFAULT_LOGS;
    }
    const parsed = JSON.parse(raw) as ActivityLogRecord[];
    return Array.isArray(parsed) ? parsed : DEFAULT_LOGS;
  } catch {
    return DEFAULT_LOGS;
  }
}

export function appendActivityLog(
  entry: Omit<ActivityLogRecord, "id" | "timestamp"> & { timestamp?: string },
): ActivityLogRecord {
  const record: ActivityLogRecord = {
    ...entry,
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: entry.timestamp ?? new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      const current = getActivityLogs();
      const next = [record, ...current].slice(0, 150);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    } catch {
      // ignore storage errors
    }
  }

  return record;
}

export function resetDemoActivityLogs(): ActivityLogRecord[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_LOGS));
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    } catch {
      // ignore
    }
  }
  return DEFAULT_LOGS;
}

export function clearActivityLogs(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    } catch {
      // ignore
    }
  }
}

export function subscribeActivityLogs(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}
