import { useCallback, useEffect, useState } from "react";
import { getDataMode } from "@/lib/api";

export type SegmentTier = "priority" | "standard";
export type ActivityTrend = "Peak" | "Rising" | "Steady";

export interface SegmentLeadInput {
  email: string;
  opens: number;
  clicks: number;
  replies: number;
  latest: string;
}

export interface SegmentContact {
  email: string;
  segment: SegmentTier;
  opens: number;
  clicks: number;
  replies: number;
  engagementScore: number;
  trend: ActivityTrend;
  latestActivityAt: string;
  promotedAt?: string;
  sourceCampaign?: string;
  promotionReason?: string;
}

export interface SmartSegmentSyncConfig {
  autoSyncEnabled: boolean;
  minEngagementScore: number;
  minOpens: number;
  minClicks: number;
  autoPromoteReplies: boolean;
  recencyWindowHours: number;
}

export interface SegmentSyncEvent {
  id: string;
  email: string;
  fromSegment: "standard" | "new";
  toSegment: SegmentTier;
  score: number;
  opens: number;
  clicks: number;
  replies: number;
  reason: string;
  sourceCampaign: string;
  timestamp: string;
}

const SEGMENTS_KEY_PREFIX = "ie_smart_segments";
const CONFIG_KEY = "ie_smart_segment_config_v1";
const SYNC_LOG_KEY_PREFIX = "ie_smart_segment_events";
const UPDATE_EVENT = "ie:smart-segments-updated";
const DATA_MODE_EVENT = "ie-data-mode-change";
const MAX_SYNC_LOGS = 120;

function getSegmentsKey(): string {
  return `${SEGMENTS_KEY_PREFIX}_${getDataMode()}_v1`;
}

function getSyncLogKey(): string {
  return `${SYNC_LOG_KEY_PREFIX}_${getDataMode()}_v1`;
}

export const DEFAULT_SMART_SEGMENT_CONFIG: SmartSegmentSyncConfig = {
  autoSyncEnabled: true,
  minEngagementScore: 6,
  minOpens: 2,
  minClicks: 1,
  autoPromoteReplies: true,
  recencyWindowHours: 168, // 7 days
};

function emitUpdate() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
}

export function computeEngagementScore(opens: number, clicks: number, replies: number): number {
  return Math.max(0, opens) * 1 + Math.max(0, clicks) * 3 + Math.max(0, replies) * 5;
}

export function loadSmartSegmentConfig(): SmartSegmentSyncConfig {
  if (typeof window === "undefined") return DEFAULT_SMART_SEGMENT_CONFIG;
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_SMART_SEGMENT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SmartSegmentSyncConfig>;
    return {
      autoSyncEnabled: parsed.autoSyncEnabled ?? DEFAULT_SMART_SEGMENT_CONFIG.autoSyncEnabled,
      minEngagementScore:
        Number.isFinite(Number(parsed.minEngagementScore)) && Number(parsed.minEngagementScore) >= 1
          ? Math.round(Number(parsed.minEngagementScore))
          : DEFAULT_SMART_SEGMENT_CONFIG.minEngagementScore,
      minOpens:
        Number.isFinite(Number(parsed.minOpens)) && Number(parsed.minOpens) >= 1
          ? Math.round(Number(parsed.minOpens))
          : DEFAULT_SMART_SEGMENT_CONFIG.minOpens,
      minClicks:
        Number.isFinite(Number(parsed.minClicks)) && Number(parsed.minClicks) >= 0
          ? Math.round(Number(parsed.minClicks))
          : DEFAULT_SMART_SEGMENT_CONFIG.minClicks,
      autoPromoteReplies:
        parsed.autoPromoteReplies ?? DEFAULT_SMART_SEGMENT_CONFIG.autoPromoteReplies,
      recencyWindowHours:
        Number.isFinite(Number(parsed.recencyWindowHours)) &&
        Number(parsed.recencyWindowHours) >= 12
          ? Math.round(Number(parsed.recencyWindowHours))
          : DEFAULT_SMART_SEGMENT_CONFIG.recencyWindowHours,
    };
  } catch {
    return DEFAULT_SMART_SEGMENT_CONFIG;
  }
}

export function saveSmartSegmentConfig(config: SmartSegmentSyncConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    emitUpdate();
  } catch {
    /* ignore storage errors */
  }
}

function sortContacts(list: SegmentContact[]): SegmentContact[] {
  return [...list].sort(
    (a, b) =>
      b.engagementScore - a.engagementScore || b.latestActivityAt.localeCompare(a.latestActivityAt),
  );
}

export function loadSmartSegments(): SegmentContact[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getSegmentsKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortContacts(parsed as SegmentContact[]) : [];
  } catch {
    return [];
  }
}

function saveSmartSegments(contacts: SegmentContact[]): SegmentContact[] {
  const sorted = sortContacts(contacts);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(getSegmentsKey(), JSON.stringify(sorted));
      emitUpdate();
    } catch {
      /* ignore storage errors */
    }
  }
  return sorted;
}

export function loadSegmentSyncLog(): SegmentSyncEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getSyncLogKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SegmentSyncEvent[]).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } catch {
    return [];
  }
}

function saveSegmentSyncLog(events: SegmentSyncEvent[]): SegmentSyncEvent[] {
  const trimmed = [...events]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, MAX_SYNC_LOGS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(getSyncLogKey(), JSON.stringify(trimmed));
      emitUpdate();
    } catch {
      /* ignore storage errors */
    }
  }
  return trimmed;
}

export function evaluatePriorityQualification(
  lead: SegmentLeadInput,
  config: SmartSegmentSyncConfig,
  now = new Date(),
): {
  qualifies: boolean;
  score: number;
  trend: ActivityTrend;
  reason: string;
} {
  const score = computeEngagementScore(lead.opens, lead.clicks, lead.replies);
  const parsedTime = lead.latest ? new Date(lead.latest).getTime() : now.getTime();
  const ageHours = Number.isFinite(parsedTime)
    ? Math.max(0, (now.getTime() - parsedTime) / 3_600_000)
    : 0;
  // Treat demo timestamps (or valid recent events within window) cleanly
  const withinWindow =
    !Number.isFinite(parsedTime) || ageHours <= config.recencyWindowHours || lead.replies > 0;

  const trend: ActivityTrend =
    lead.replies > 0 || score >= config.minEngagementScore + 4
      ? "Peak"
      : score >= config.minEngagementScore
        ? "Rising"
        : "Steady";

  if (config.autoPromoteReplies && lead.replies > 0) {
    return {
      qualifies: true,
      score,
      trend,
      reason: `Direct reply intent (${lead.replies} repl${lead.replies === 1 ? "y" : "ies"}, score ${score})`,
    };
  }

  if (withinWindow && score >= config.minEngagementScore) {
    return {
      qualifies: true,
      score,
      trend,
      reason: `High engagement score ${score} (${lead.opens} opens, ${lead.clicks} clicks)`,
    };
  }

  if (withinWindow && lead.opens >= config.minOpens && lead.clicks >= config.minClicks) {
    return {
      qualifies: true,
      score,
      trend,
      reason: `Met open/click thresholds (${lead.opens} opens, ${lead.clicks} clicks)`,
    };
  }

  return {
    qualifies: false,
    score,
    trend,
    reason: `Score ${score}/${config.minEngagementScore} — nurturing in Standard list`,
  };
}

export function syncSmartSegmentsFromActivity(
  leads: SegmentLeadInput[],
  config: SmartSegmentSyncConfig,
  options?: {
    sourceCampaign?: string;
    forceRun?: boolean;
  },
): {
  contacts: SegmentContact[];
  newlyPromoted: SegmentContact[];
  totalPriority: number;
  totalStandard: number;
  events: SegmentSyncEvent[];
} {
  const existingContacts = loadSmartSegments();
  const existingMap = new Map(existingContacts.map((c) => [c.email.toLowerCase(), { ...c }]));
  const existingEvents = loadSegmentSyncLog();

  if (!config.autoSyncEnabled && !options?.forceRun) {
    const priorityCount = existingContacts.filter((c) => c.segment === "priority").length;
    return {
      contacts: existingContacts,
      newlyPromoted: [],
      totalPriority: priorityCount,
      totalStandard: existingContacts.length - priorityCount,
      events: existingEvents,
    };
  }

  const nowIso = new Date().toISOString();
  const sourceCampaign = options?.sourceCampaign?.trim() || "Campaign Activity Stream";
  const newlyPromoted: SegmentContact[] = [];
  const newEvents: SegmentSyncEvent[] = [];

  for (const lead of leads) {
    const key = lead.email.trim().toLowerCase();
    if (!key) continue;

    const prev = existingMap.get(key);
    const mergedOpens = Math.max(prev?.opens ?? 0, lead.opens);
    const mergedClicks = Math.max(prev?.clicks ?? 0, lead.clicks);
    const mergedReplies = Math.max(prev?.replies ?? 0, lead.replies);
    const latest =
      prev?.latestActivityAt && prev.latestActivityAt > lead.latest
        ? prev.latestActivityAt
        : lead.latest || nowIso;

    const evaluation = evaluatePriorityQualification(
      {
        email: key,
        opens: mergedOpens,
        clicks: mergedClicks,
        replies: mergedReplies,
        latest,
      },
      config,
    );

    const wasPriority = prev?.segment === "priority";
    const nextSegment: SegmentTier = wasPriority || evaluation.qualifies ? "priority" : "standard";

    const nextContact: SegmentContact = {
      email: key,
      segment: nextSegment,
      opens: mergedOpens,
      clicks: mergedClicks,
      replies: mergedReplies,
      engagementScore: evaluation.score,
      trend: evaluation.trend,
      latestActivityAt: latest,
      promotedAt: nextSegment === "priority" ? (prev?.promotedAt ?? nowIso) : undefined,
      sourceCampaign:
        nextSegment === "priority" ? (prev?.sourceCampaign ?? sourceCampaign) : sourceCampaign,
      promotionReason:
        nextSegment === "priority"
          ? (prev?.promotionReason ?? evaluation.reason)
          : evaluation.reason,
    };

    existingMap.set(key, nextContact);

    if (!wasPriority && nextSegment === "priority") {
      newlyPromoted.push(nextContact);
      newEvents.push({
        id: `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        email: key,
        fromSegment: prev ? "standard" : "new",
        toSegment: "priority",
        score: evaluation.score,
        opens: mergedOpens,
        clicks: mergedClicks,
        replies: mergedReplies,
        reason: evaluation.reason,
        sourceCampaign,
        timestamp: nowIso,
      });
    }
  }

  const savedContacts = saveSmartSegments(Array.from(existingMap.values()));
  const savedEvents =
    newEvents.length > 0 ? saveSegmentSyncLog([...newEvents, ...existingEvents]) : existingEvents;
  const totalPriority = savedContacts.filter((c) => c.segment === "priority").length;

  return {
    contacts: savedContacts,
    newlyPromoted,
    totalPriority,
    totalStandard: savedContacts.length - totalPriority,
    events: savedEvents,
  };
}

export function replaceLiveSmartSegments(
  leads: SegmentLeadInput[],
  config: SmartSegmentSyncConfig,
  options?: {
    sourceCampaign?: string;
    forceRun?: boolean;
  },
): {
  contacts: SegmentContact[];
  newlyPromoted: SegmentContact[];
  totalPriority: number;
  totalStandard: number;
  events: SegmentSyncEvent[];
} {
  const existingContacts = loadSmartSegments();
  const existingMap = new Map(existingContacts.map((c) => [c.email.toLowerCase(), c]));
  const existingEvents = loadSegmentSyncLog();

  if (!config.autoSyncEnabled && !options?.forceRun) {
    const priorityCount = existingContacts.filter((c) => c.segment === "priority").length;
    return {
      contacts: existingContacts,
      newlyPromoted: [],
      totalPriority: priorityCount,
      totalStandard: existingContacts.length - priorityCount,
      events: existingEvents,
    };
  }

  const nowIso = new Date().toISOString();
  const sourceCampaign = options?.sourceCampaign?.trim() || "Live Tracking & Replies";
  const nextContacts: SegmentContact[] = [];
  const newlyPromoted: SegmentContact[] = [];
  const newEvents: SegmentSyncEvent[] = [];

  for (const lead of leads) {
    const key = lead.email.trim().toLowerCase();
    if (!key) continue;
    if (lead.opens <= 0 && lead.clicks <= 0 && lead.replies <= 0) continue;

    const prev = existingMap.get(key);
    const latest = lead.latest || prev?.latestActivityAt || nowIso;
    const evaluation = evaluatePriorityQualification(
      {
        email: key,
        opens: lead.opens,
        clicks: lead.clicks,
        replies: lead.replies,
        latest,
      },
      config,
    );

    const wasPriority = prev?.segment === "priority";
    const nextSegment: SegmentTier = evaluation.qualifies ? "priority" : "standard";

    const nextContact: SegmentContact = {
      email: key,
      segment: nextSegment,
      opens: lead.opens,
      clicks: lead.clicks,
      replies: lead.replies,
      engagementScore: evaluation.score,
      trend: evaluation.trend,
      latestActivityAt: latest,
      promotedAt: nextSegment === "priority" ? (prev?.promotedAt ?? latest) : undefined,
      sourceCampaign:
        nextSegment === "priority" ? (prev?.sourceCampaign ?? sourceCampaign) : sourceCampaign,
      promotionReason:
        nextSegment === "priority"
          ? (prev?.promotionReason ?? evaluation.reason)
          : evaluation.reason,
    };

    nextContacts.push(nextContact);

    if (!wasPriority && nextSegment === "priority") {
      newlyPromoted.push(nextContact);
      newEvents.push({
        id: `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        email: key,
        fromSegment: prev ? "standard" : "new",
        toSegment: "priority",
        score: evaluation.score,
        opens: lead.opens,
        clicks: lead.clicks,
        replies: lead.replies,
        reason: evaluation.reason,
        sourceCampaign,
        timestamp: latest,
      });
    }
  }

  const savedContacts = saveSmartSegments(nextContacts);
  const savedEvents =
    newEvents.length > 0 ? saveSegmentSyncLog([...newEvents, ...existingEvents]) : existingEvents;
  const totalPriority = savedContacts.filter((c) => c.segment === "priority").length;

  return {
    contacts: savedContacts,
    newlyPromoted,
    totalPriority,
    totalStandard: savedContacts.length - totalPriority,
    events: savedEvents,
  };
}

export function moveContactSegment(
  email: string,
  targetSegment: SegmentTier,
  reason?: string,
): SegmentContact[] {
  const key = email.trim().toLowerCase();
  const contacts = loadSmartSegments();
  const existingEvents = loadSegmentSyncLog();
  const nowIso = new Date().toISOString();

  let changedFrom: SegmentTier | null = null;
  let score = 0;
  let opens = 0;
  let clicks = 0;
  let replies = 0;

  const updated = contacts.map((c) => {
    if (c.email.toLowerCase() !== key) return c;
    changedFrom = c.segment;
    score = c.engagementScore;
    opens = c.opens;
    clicks = c.clicks;
    replies = c.replies;
    return {
      ...c,
      segment: targetSegment,
      promotedAt: targetSegment === "priority" ? (c.promotedAt ?? nowIso) : undefined,
      promotionReason:
        reason ??
        (targetSegment === "priority"
          ? "Manually promoted to Priority list"
          : "Returned to Standard target list"),
    };
  });

  const saved = saveSmartSegments(updated);

  if (changedFrom && changedFrom !== targetSegment && targetSegment === "priority") {
    saveSegmentSyncLog([
      {
        id: `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        email: key,
        fromSegment: "standard",
        toSegment: "priority",
        score,
        opens,
        clicks,
        replies,
        reason: reason ?? "Manually promoted to Priority list",
        sourceCampaign: "Manual Segment Override",
        timestamp: nowIso,
      },
      ...existingEvents,
    ]);
  }

  return saved;
}

export function buildBaselineSegmentLeads(): SegmentLeadInput[] {
  const now = Date.now();
  return Array.from({ length: 16 }, (_, idx) => {
    const email = `lead_${String(idx + 1).padStart(2, "0")}@company-${(idx % 7) + 1}.com`;
    const opens = idx % 4 === 0 ? 4 : idx % 3 === 0 ? 3 : 1;
    const clicks = idx % 4 === 0 ? 2 : idx % 5 === 0 ? 1 : 0;
    const replies = idx === 0 || idx === 8 ? 1 : 0;
    return {
      email,
      opens,
      clicks,
      replies,
      latest: new Date(now - (idx + 1) * 42 * 60_000).toISOString(),
    };
  });
}

export function simulateHighIntentActivityBurst(config: SmartSegmentSyncConfig) {
  const existing = loadSmartSegments();
  if (getDataMode() !== "demo") {
    const priorityCount = existing.filter((c) => c.segment === "priority").length;
    return {
      contacts: existing,
      newlyPromoted: [],
      totalPriority: priorityCount,
      totalStandard: existing.length - priorityCount,
      events: loadSegmentSyncLog(),
    };
  }
  const candidates = existing.filter((c) => c.segment === "standard");
  const nowIso = new Date().toISOString();

  const syntheticLead: SegmentLeadInput =
    candidates.length > 0
      ? {
          email: candidates[0].email,
          opens: Math.max(config.minOpens + 1, candidates[0].opens + 2),
          clicks: Math.max(config.minClicks + 1, candidates[0].clicks + 2),
          replies: candidates[0].replies,
          latest: nowIso,
        }
      : {
          email: `vip_prospect_${Math.floor(100 + Math.random() * 900)}@enterprise-hub.io`,
          opens: Math.max(3, config.minOpens + 1),
          clicks: Math.max(2, config.minClicks + 1),
          replies: 1,
          latest: nowIso,
        };

  return syncSmartSegmentsFromActivity([syntheticLead], config, {
    sourceCampaign: "Real-Time Engagement Spike",
    forceRun: true,
  });
}

export function buildPriorityListCsv(priorityContacts: SegmentContact[]): string {
  const header =
    "email,first_name,company,segment,engagement_score,opens,clicks,replies,promoted_at,reason";
  const rows = priorityContacts.map((c) => {
    const localPart = c.email.split("@")[0] || "Contact";
    const domainPart = (c.email.split("@")[1] || "account.com").split(".")[0] || "Account";
    const firstName = localPart.replace(/[._-]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
    const company = domainPart.replace(/[-_]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
    const safeReason = `"${(c.promotionReason ?? "").replace(/"/g, '""')}"`;
    return [
      c.email,
      `"${firstName}"`,
      `"${company}"`,
      "Priority",
      c.engagementScore,
      c.opens,
      c.clicks,
      c.replies,
      c.promotedAt ?? "",
      safeReason,
    ].join(",");
  });
  return [header, ...rows].join("\r\n");
}

export function downloadPriorityListCsv(priorityContacts: SegmentContact[]): string {
  const csv = `\uFEFF${buildPriorityListCsv(priorityContacts)}`;
  const filename = `priority-segment-${new Date().toISOString().slice(0, 10)}.csv`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function useSmartSegments() {
  const [contacts, setContacts] = useState<SegmentContact[]>(() => loadSmartSegments());
  const [config, setConfig] = useState<SmartSegmentSyncConfig>(() => loadSmartSegmentConfig());
  const [events, setEvents] = useState<SegmentSyncEvent[]>(() => loadSegmentSyncLog());

  const refresh = useCallback(() => {
    setContacts(loadSmartSegments());
    setConfig(loadSmartSegmentConfig());
    setEvents(loadSegmentSyncLog());
  }, []);

  useEffect(() => {
    // Seed representative sample contacts only in Practice Mode ("demo")
    const syncInitial = () => {
      if (getDataMode() === "demo" && loadSmartSegments().length === 0) {
        syncSmartSegmentsFromActivity(buildBaselineSegmentLeads(), loadSmartSegmentConfig(), {
          sourceCampaign: "Initial Baseline Sync",
          forceRun: true,
        });
      }
      refresh();
    };
    syncInitial();
    window.addEventListener(UPDATE_EVENT, refresh);
    window.addEventListener(DATA_MODE_EVENT, syncInitial);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(UPDATE_EVENT, refresh);
      window.removeEventListener(DATA_MODE_EVENT, syncInitial);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);

  const priorityContacts = contacts.filter((c) => c.segment === "priority");
  const standardContacts = contacts.filter((c) => c.segment === "standard");

  return {
    contacts,
    priorityContacts,
    standardContacts,
    config,
    events,
    refresh,
  };
}
