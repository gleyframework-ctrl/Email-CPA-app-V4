import type {
  AgentChatMessage,
  AgentGoalConfig,
  AgentStateResponse,
  DecisionLogEntry,
  MultiOfferCampaign,
  PendingApprovalItem,
} from "./agentApi";
import {
  hashString,
  mulberry32,
  normalizeLead,
  PIPELINE_STEPS,
  runCopywriter,
  runCustomerAvatar,
  runKeywordIntelligence,
  runRelevanceFilter,
  type EmailRow,
  type FilterResult,
  type KeywordRow,
  type Lead,
  type Offer,
} from "./demo/agents";
import { decodeBase64, parseCsv, toCsv } from "./demo/csv";
import { buildSampleLists } from "./demo/sampleLists";
import type { DomainProtectionPolicy, Sender, WeekdayKey } from "./senders";

const PIPELINE_MS = 8000;
const CAMPAIGN_MS = 18000;

const DOWNLOAD_COLUMNS = [
  "email",
  "first_name",
  "last_name",
  "city",
  "state",
  "company",
  "buyer_stage",
  "intent_score",
  "avatar_reason",
  "keyword",
  "icebreaker",
  "landing_funnel_url",
  "sequence_number",
  "day",
  "subject_a",
  "subject_b",
  "email_body",
];

interface StoredFile {
  id: string;
  filename: string;
  rows: Lead[];
  created_at: string;
}

interface PipelineJob {
  id: string;
  file_id: string;
  offer_id: string;
  started_at: number;
}

interface SendWave {
  id: string;
  job_id: string;
  sender_id: string;
  day: number;
  limit: number;
  started_at: number;
}

interface LeadOverride {
  sequence_status?: string;
  sequence_paused?: boolean;
  niche?: string;
  buyer_stage?: string;
  sequence_step?: number;
  max_sequence_steps?: number;
}

interface BackendMemoryStore {
  goal: AgentGoalConfig;
  campaigns: MultiOfferCampaign[];
  decisions: DecisionLogEntry[];
  messages: AgentChatMessage[];
  pendingApproval: PendingApprovalItem | null;
  suppressionEmails: Array<{ id: string; email: string; reason: string; created: string }>;
  verifiedRevenueUsd: number;
  senders: Sender[];
  domainPolicies: Record<string, DomainProtectionPolicy>;
  offers: Record<string, Offer>;
  files: Record<string, StoredFile>;
  jobs: Record<string, PipelineJob>;
  sendWaves: Record<string, SendWave>;
  resultsCache: Map<string, EmailRow[]>;
  leadOverrides: Record<string, LeadOverride>;
  experiments: Array<Record<string, unknown>>;
  rotationPools: Array<Record<string, unknown>>;
  seedLists: Array<Record<string, unknown>>;
  trackingEvents: Array<{
    type: "open" | "click" | "reply";
    email: string;
    campaign_id: string;
    variant?: string;
    time: string;
  }>;
  replies: Array<{
    id: string;
    campaign_id: string;
    lead_email: string;
    classification: string;
    created: string;
  }>;
  settings: Record<string, unknown>;
}

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function nowHhmm(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function getWarmupDayServer(startedAt?: string): number {
  if (!startedAt) return 0;
  const ms = Date.now() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.floor(ms / 86_400_000);
}

function calcEffectiveDailyLimitServer(sender: Sender): number {
  const dailyCap = Math.max(1, Number(sender.daily_cap ?? 50));
  if (!sender.warmup_enabled) return dailyCap;
  const start = Math.max(1, Number(sender.starting_daily_limit ?? 20));
  const interval = Math.max(1, Number(sender.ramp_interval_days ?? 1));
  const day = getWarmupDayServer(sender.warmup_started_at);
  const stepIndex = Math.floor(day / interval);
  if (sender.ramp_mode === "linear") {
    const inc = Math.max(0, Number(sender.daily_step_increment ?? 5));
    return Math.min(dailyCap, Math.round(start + inc * stepIndex));
  }
  const rampPct = Math.max(0, Number(sender.daily_ramp_percentage ?? 20));
  return Math.min(dailyCap, Math.round(start * Math.pow(1 + rampPct / 100, stepIndex)));
}

function getDomainFromSender(sender: Sender): string {
  const from = String(sender.from_email ?? "")
    .trim()
    .toLowerCase();
  const at = from.lastIndexOf("@");
  if (at !== -1 && at < from.length - 1) return from.slice(at + 1);
  return String(sender.host ?? "default")
    .trim()
    .toLowerCase();
}

function createInitialStore(): BackendMemoryStore {
  const nowIso = new Date().toISOString();
  const fiveDaysAgo = new Date(Date.now() - 5 * 86_400_000).toISOString();
  const twelveDaysAgo = new Date(Date.now() - 12 * 86_400_000).toISOString();

  const defaultSenders: Sender[] = [
    {
      id: "snd_primary_growth",
      label: "Primary Growth Inbox",
      host: "smtp.postmarkapp.com",
      port: 587,
      username: "maya@northstar-outreach.com",
      from_email: "maya@northstar-outreach.com",
      from_name: "Maya · Northstar",
      daily_cap: 150,
      starting_daily_limit: 20,
      daily_ramp_percentage: 20,
      ramp_mode: "percentage",
      daily_step_increment: 5,
      ramp_interval_days: 1,
      min_delay_seconds: 45,
      max_delay_seconds: 120,
      send_window_start: "08:00",
      send_window_end: "17:00",
      active_days: ["mon", "tue", "wed", "thu", "fri"] as WeekdayKey[],
      warmup_enabled: true,
      warmup_started_at: twelveDaysAgo,
      created_at: twelveDaysAgo,
      status: "active",
    },
    {
      id: "snd_pool_relay",
      label: "Secondary Warmed Relay",
      host: "smtp.mailgun.org",
      port: 587,
      username: "team@harborline-mail.com",
      from_email: "team@harborline-mail.com",
      from_name: "Harborline Team",
      daily_cap: 100,
      starting_daily_limit: 15,
      daily_ramp_percentage: 20,
      ramp_mode: "percentage",
      daily_step_increment: 5,
      ramp_interval_days: 1,
      min_delay_seconds: 50,
      max_delay_seconds: 130,
      send_window_start: "08:30",
      send_window_end: "16:30",
      active_days: ["mon", "tue", "wed", "thu", "fri"] as WeekdayKey[],
      warmup_enabled: true,
      warmup_started_at: fiveDaysAgo,
      created_at: fiveDaysAgo,
      status: "active",
    },
  ];
  for (const s of defaultSenders) {
    s.effective_daily_limit = calcEffectiveDailyLimitServer(s);
  }

  const offers: Record<string, Offer> = {};

  const { extractedCsv, validatedCsv, extractedFilename, validatedFilename } = buildSampleLists();
  const extractedRows = parseCsv(extractedCsv)
    .map(normalizeLead)
    .filter((r) => r.email !== "");
  const validatedRows = parseCsv(validatedCsv)
    .map(normalizeLead)
    .filter((r) => r.email !== "");
  const validatedMap = new Map(validatedRows.map((r) => [r.email.toLowerCase(), r]));
  const matched: Lead[] = [];
  const seen = new Set<string>();
  for (const row of extractedRows) {
    const k = row.email.toLowerCase();
    if (seen.has(k)) continue;
    const hit = validatedMap.get(k);
    if (hit) {
      seen.add(k);
      matched.push({ ...row, ...hit });
    }
  }

  const files: Record<string, StoredFile> = {
    file_sample_ext: {
      id: "file_sample_ext",
      filename: extractedFilename,
      rows: extractedRows,
      created_at: nowIso,
    },
    file_sample_val: {
      id: "file_sample_val",
      filename: validatedFilename,
      rows: validatedRows,
      created_at: nowIso,
    },
    merged_sample_init: {
      id: "merged_sample_init",
      filename: "merged_final.csv",
      rows: matched,
      created_at: nowIso,
    },
  };

  const campaigns: MultiOfferCampaign[] = [
    {
      id: "cmp_bath_01",
      offerId: "off_bath_1250",
      offerName: "Bathroom Refresh Partner Program",
      niche: "Bathroom Renovation",
      cpaPayoutUsd: 1250,
      status: "running",
      statusReason: "Variant B winning (+28% CTR) · Bounce rate 1.1%",
      senderLabel: "Primary Growth Inbox",
      senderEmail: "maya@northstar-outreach.com",
      warmupDay: 12,
      sentToday: 68,
      todayLimit: 110,
      bounceRatePct: 1.1,
      openRatePct: 54.2,
      replyCounts: { total: 9, interested: 4, question: 3, notInterested: 1, outOfOffice: 1 },
      abTest: {
        dimension: "Subject Line",
        variantA: "Quick question about {{company}}",
        variantB: "{{first_name}}, 2-minute remodel lead plan for {{city}}",
        ctrA: 14.8,
        ctrB: 19.0,
        openA: 48.5,
        openB: 57.1,
        winner: "B",
        liftPct: 28,
        sampleSize: 160,
        minSample: 100,
      },
      smartTags: [
        { tag: "decision_ready", count: 14, routeTo: "Fast-Track Quote Sequence" },
        { tag: "clicked_calculator", count: 22, routeTo: "ROI Case Study Follow-up" },
      ],
      recentReplies: [
        {
          id: "rep_1",
          leadName: "Grant Ellery",
          leadEmail: "grant.ellery@cityhomes.com",
          company: "City Homes",
          classification: "interested",
          snippet: "Yes, we are looking for 15+ qualified bath remodel leads in Austin this month.",
          aiAction: "Sequence paused · Routed to booking link",
          timeAgo: "24m ago",
        },
        {
          id: "rep_2",
          leadName: "Petra Vance",
          leadEmail: "petra.vance@fairmontbuilders.com",
          company: "Fairmont Builders",
          classification: "question",
          snippet: "Do you filter out renters and out-of-area inquiries before sending?",
          aiAction: "Drafted 7-layer filter proof reply",
          timeAgo: "1h ago",
        },
      ],
      optimalSendWindow: "09:00–11:30 Local",
      estMonthlyRevenueUsd: 5000,
      verifiedConversions: 3,
      verifiedRevenueUsd: 3750,
      avgIntentScore: 84,
    },
    {
      id: "cmp_cloud_02",
      offerId: "off_cloud_850",
      offerName: "Zero-Trust Cloud Audit",
      niche: "B2B Cloud Security",
      cpaPayoutUsd: 850,
      status: "warming",
      statusReason: "Warm-up Day 5 · Ramping +20%/day safely",
      senderLabel: "Secondary Warmed Relay",
      senderEmail: "team@harborline-mail.com",
      warmupDay: 5,
      sentToday: 28,
      todayLimit: 37,
      bounceRatePct: 0.8,
      openRatePct: 49.0,
      replyCounts: { total: 4, interested: 2, question: 2, notInterested: 0, outOfOffice: 0 },
      abTest: {
        dimension: "Subject Line",
        variantA: "SOC 2 gap check for {{company}}",
        variantB: "{{first_name}}, 15-min cloud security benchmark",
        ctrA: 13.1,
        ctrB: 15.4,
        openA: 46.0,
        openB: 51.2,
        winner: "Testing",
        liftPct: 18,
        sampleSize: 64,
        minSample: 100,
      },
      smartTags: [{ tag: "soc2_window", count: 9, routeTo: "Security Executive Brief" }],
      recentReplies: [
        {
          id: "rep_3",
          leadName: "Marcus Whitfield",
          leadEmail: "marcus@brightpathhome.com",
          company: "Bright Path",
          classification: "question",
          snippet: "Can you share the SOC 2 scorecard sample first?",
          aiAction: "Sent scorecard link & paused cadence",
          timeAgo: "3h ago",
        },
      ],
      optimalSendWindow: "08:30–11:00 Local",
      estMonthlyRevenueUsd: 1700,
      verifiedConversions: 1,
      verifiedRevenueUsd: 850,
      avgIntentScore: 76,
    },
    {
      id: "cmp_solar_03",
      offerId: "off_solar_1400",
      offerName: "Commercial Solar Incentive Pilot",
      niche: "Commercial Solar",
      cpaPayoutUsd: 1400,
      status: "running",
      statusReason: "Healthy deliverability · 1.4% bounce rate",
      senderLabel: "Primary Growth Inbox",
      senderEmail: "maya@northstar-outreach.com",
      warmupDay: 12,
      sentToday: 42,
      todayLimit: 60,
      bounceRatePct: 1.4,
      openRatePct: 51.8,
      replyCounts: { total: 5, interested: 3, question: 1, notInterested: 1, outOfOffice: 0 },
      abTest: {
        dimension: "CTA",
        variantA: "2026 solar credit estimate for {{company}}",
        variantB: "{{first_name}}, utility savings model for {{city}}",
        ctrA: 16.5,
        ctrB: 15.1,
        openA: 53.0,
        openB: 49.8,
        winner: "A",
        liftPct: 9,
        sampleSize: 120,
        minSample: 100,
      },
      smartTags: [{ tag: "tax_credit_2026", count: 11, routeTo: "CFO Utility Model" }],
      recentReplies: [],
      optimalSendWindow: "09:30–12:00 Local",
      estMonthlyRevenueUsd: 4200,
      verifiedConversions: 1,
      verifiedRevenueUsd: 1400,
      avgIntentScore: 81,
    },
  ];

  const decisions: DecisionLogEntry[] = [
    {
      id: "dec_init_1",
      timestamp: nowHhmm(),
      campaignId: "cmp_bath_01",
      campaignName: "Bathroom Refresh Partner Program",
      category: "ab_test",
      toolName: "evaluate_and_promote_winners",
      policyStatus: "allowed",
      policyNote: "Sample size 160 >= 100 min threshold",
      what: "Promoted Variant B subject line to 100% of active Bathroom Refresh sends",
      why: "Variant B delivered 19.0% CTR vs 14.8% for Variant A (+28% lift).",
      result: "Projected +$1,250/mo incremental CPA conversions",
      durationMs: 38,
      rawPayload: { campaign_id: "cmp_bath_01", winner: "B", ctr_lift_pct: 28 },
    },
    {
      id: "dec_init_2",
      timestamp: nowHhmm(),
      campaignId: "cmp_cloud_02",
      campaignName: "Zero-Trust Cloud Audit",
      category: "guardrail",
      toolName: "enforce_warmup_and_domain_cap",
      policyStatus: "modified_by_policy",
      policyNote: "Warm-up Day 5 clamped daily ceiling to 37/day",
      what: "Capped Secondary Warmed Relay at 37 emails today",
      why: "Domain harborline-mail.com is on Day 5 of warm-up (+20%/day schedule).",
      result: "Bounce rate held at 0.8% (well below 3.0% hard stop)",
      durationMs: 14,
      rawPayload: { sender_id: "snd_pool_relay", warmup_day: 5, effective_limit: 37 },
    },
    {
      id: "dec_init_3",
      timestamp: nowHhmm(),
      campaignId: "cmp_bath_01",
      campaignName: "Bathroom Refresh Partner Program",
      category: "reply",
      toolName: "triage_inbound_replies",
      policyStatus: "allowed",
      policyNote: "Sequence halted automatically on reply detection",
      what: "Classified Grant Ellery reply as Interested and paused follow-ups",
      why: "Lead explicitly requested 15+ bath remodel leads in Austin.",
      result: "Routed lead to booking funnel · prevented duplicate follow-ups",
      durationMs: 52,
      rawPayload: { lead_email: "grant.ellery@cityhomes.com", classification: "interested" },
    },
  ];

  const messages: AgentChatMessage[] = [
    {
      id: "msg_init_1",
      role: "agent",
      text: "Autonomous CPA Command Center is online. Monitoring 3 active offers ($6,000 verified S2S revenue), enforcing <3.0% bounce guardrails and 14-day cross-offer cooldowns.",
      timestamp: nowHhmm(),
    },
  ];

  const pendingApproval: PendingApprovalItem = {
    id: "apr_init_1",
    campaignId: "cmp_bath_01",
    campaignName: "Bathroom Refresh Partner Program",
    title: "Scale daily send limit from 110 to 135 emails/day",
    what: "Increase Bathroom Refresh daily wave cap from 110 to 135 emails/day",
    why: "Bounce rate is 1.1% and Variant B CTR is 19.0% with 3 verified S2S postbacks.",
    impactEstimate: "Est. +1–2 additional CPA conversions (+$1,250–$2,500/mo)",
    toolName: "allocate_offer_campaign",
    rawPayload: { campaign_id: "cmp_bath_01", current_limit: 110, new_today_limit: 135 },
  };

  return {
    goal: {
      id: "goal_default",
      goalSummary: "Scale profitable CPA offers while keeping bounce rates under 3%",
      targetMonthlyProfitUsd: 5000,
      dailyBudgetUsd: 40,
      maxDailyEmails: 200,
      executionMode: "supervised",
      runState: "awaiting_approval",
    },
    campaigns,
    decisions,
    messages,
    pendingApproval,
    suppressionEmails: [
      {
        id: "sup_1",
        email: "noreply@harborviewrealty.com",
        reason: "role_mailbox",
        created: nowIso,
      },
      {
        id: "sup_2",
        email: "wendell.pike@mailinator.com",
        reason: "disposable_domain",
        created: nowIso,
      },
    ],
    verifiedRevenueUsd: 6000,
    senders: defaultSenders,
    domainPolicies: {
      "northstar-outreach.com": {
        domain: "northstar-outreach.com",
        domain_daily_ceiling: 250,
        max_bounce_rate_pct: 2.5,
        max_complaint_rate_pct: 0.1,
        auto_pause_on_bounce: true,
        throttle_on_soft_bounce: true,
        require_dns_auth: true,
        updated_at: nowIso,
      },
      "harborline-mail.com": {
        domain: "harborline-mail.com",
        domain_daily_ceiling: 180,
        max_bounce_rate_pct: 2.0,
        max_complaint_rate_pct: 0.08,
        auto_pause_on_bounce: true,
        throttle_on_soft_bounce: true,
        require_dns_auth: true,
        updated_at: nowIso,
      },
    },
    offers,
    files,
    jobs: {},
    sendWaves: {},
    resultsCache: new Map<string, EmailRow[]>(),
    leadOverrides: {},
    experiments: [],
    rotationPools: [
      {
        id: "pool_primary",
        name: "Primary Multi-Domain Pool",
        strategy: "domain_balanced",
        sender_ids: ["snd_primary_growth", "snd_pool_relay"],
        active: true,
        last_sender_index: 0,
        total_sent: 96,
        created_at: fiveDaysAgo,
        updated_at: nowIso,
      },
    ],
    seedLists: [],
    trackingEvents: [],
    replies: [],
    settings: { smtp: {}, api_keys: {} },
  };
}

const globalStoreHost = globalThis as unknown as {
  __ieBackendStore?: BackendMemoryStore;
};

function getStore(): BackendMemoryStore {
  if (!globalStoreHost.__ieBackendStore) {
    globalStoreHost.__ieBackendStore = createInitialStore();
  }
  return globalStoreHost.__ieBackendStore;
}

function jsonRes(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function buildAgentStateResponse(store: BackendMemoryStore): AgentStateResponse {
  const goal: AgentGoalConfig = {
    ...store.goal,
    runState:
      store.goal.runState === "paused"
        ? "paused"
        : store.pendingApproval
          ? "awaiting_approval"
          : "working",
  };
  return {
    goal,
    campaigns: store.campaigns,
    decisions: store.decisions,
    messages: store.messages,
    pendingApproval: store.pendingApproval,
    suppressionCount: store.suppressionEmails.length,
    verifiedRevenueUsd: store.verifiedRevenueUsd,
  };
}

function computeJobResults(
  store: BackendMemoryStore,
  job: PipelineJob,
): { rows: EmailRow[]; filter: FilterResult; keywords: KeywordRow[] } {
  const cached = store.resultsCache.get(job.id);
  const file = store.files[job.file_id];
  const offer = store.offers[job.offer_id];
  if (!file || !offer) {
    return {
      rows: cached ?? [],
      filter: { kept: [], removed: [], layers: [], flaggedFreeProvider: 0 },
      keywords: [],
    };
  }
  const keywords = runKeywordIntelligence(offer);
  const { avatars } = runCustomerAvatar(file.rows);
  const filter = runRelevanceFilter(file.rows);
  const rows: EmailRow[] = [];
  filter.kept.forEach((lead, i) => {
    const avatar = avatars[lead.email] ?? {
      stage: "Awareness" as const,
      reason: "No buying signal captured",
      intent_score: 52,
      recommended_touch: "Educate via niche benchmark + low-friction micro-CTA",
    };
    const keyword = keywords[i % keywords.length]?.keyword ?? "";
    rows.push(...runCopywriter(lead, offer, avatar, keyword, job.id));
  });
  store.resultsCache.set(job.id, rows);
  return { rows, filter, keywords };
}

function collectLeads(store: BackendMemoryStore) {
  const files = Object.values(store.files).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const byEmail = new Map<string, { lead: Lead; created: string }>();
  for (const file of files) {
    for (const row of file.rows) {
      const addr = (row.email || "").trim().toLowerCase();
      if (!addr || !addr.includes("@")) continue;
      const existing = byEmail.get(addr);
      if (!existing) {
        byEmail.set(addr, { lead: row, created: file.created_at });
      } else {
        byEmail.set(addr, {
          lead: {
            ...existing.lead,
            first_name: existing.lead.first_name || row.first_name,
            last_name: existing.lead.last_name || row.last_name,
            company: existing.lead.company || row.company,
            niche: existing.lead.niche || row.niche,
            source_url: existing.lead.source_url || row.source_url,
          },
          created: existing.created,
        });
      }
    }
  }

  const allRows = Array.from(byEmail.values());
  const filterCheck = runRelevanceFilter(allRows.map((x) => x.lead));
  const skippedSet = new Set(filterCheck.removed.map((r) => r.email.toLowerCase()));
  const { avatars } = runCustomerAvatar(allRows.map((x) => x.lead));

  const inferNiche = (lead: Lead): string => {
    if (lead.niche && lead.niche.trim()) return lead.niche.trim();
    const hay = `${lead.email} ${lead.company} ${lead.source_url ?? ""}`.toLowerCase();
    if (hay.includes("paint")) return "Residential Painting";
    if (hay.includes("roof")) return "Roofing";
    if (hay.includes("remodel") || hay.includes("bath") || hay.includes("cedar"))
      return "Home Remodeling";
    if (hay.includes("realty") || hay.includes("property") || hay.includes("vantagere"))
      return "Real Estate & Property";
    if (hay.includes("contractor") || hay.includes("builders")) return "General Contracting";
    if (hay.includes("design")) return "Interior Design";
    if (hay.includes("home")) return "Home Services";
    return "";
  };

  return allRows.map(({ lead, created }, idx) => {
    const addr = lead.email.toLowerCase();
    const id = `lead_${hashString(addr).toString(36)}_${idx}`;
    const ov = store.leadOverrides[id] ?? store.leadOverrides[addr];
    const defaultSkipped = skippedSet.has(addr);
    const seqStatus = ov?.sequence_status ?? (defaultSkipped ? "skipped" : "new");
    const seqPaused = ov?.sequence_paused ?? defaultSkipped;
    const isSkipped =
      seqPaused || seqStatus === "skipped" || seqStatus === "paused" || seqStatus === "suppressed";
    const avatar = avatars[addr];
    return {
      id,
      email: addr,
      first_name: lead.first_name || "",
      last_name: lead.last_name || "",
      company: lead.company || "",
      niche: ov?.niche ?? inferNiche(lead),
      source_url: lead.source_url || "",
      buyer_stage: ov?.buyer_stage ?? avatar?.stage ?? "Awareness",
      sequence_step: ov?.sequence_step ?? 0,
      max_sequence_steps: ov?.max_sequence_steps ?? 7,
      sequence_paused: seqPaused,
      sequence_status: seqStatus,
      status: isSkipped ? "skipped" : "active",
      created,
      updated: created,
    };
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = (await request.json()) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function handleBackendApiRequest(
  request: Request,
  url: URL,
): Promise<Response | null> {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/")) return null;
  if (path === "/api/ai/simulate" || path === "/api/ai/strategize") return null;

  const method = request.method.toUpperCase();
  const store = getStore();

  /* ------------------------------- health ------------------------------- */
  if (method === "GET" && path === "/api/health") {
    return jsonRes({
      status: "ok",
      pocketbase: "connected (built-in node store)",
      groq_configured: Boolean(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY),
      autopilot_running: store.goal.runState !== "paused",
    });
  }

  /* --------------------------- autonomous agent ------------------------- */
  if (method === "GET" && path === "/api/agent/state") {
    return jsonRes(buildAgentStateResponse(store));
  }

  if (method === "PUT" && path === "/api/agent/goal") {
    const body = await readJsonBody(request);
    store.goal = {
      ...store.goal,
      ...(typeof body.goalSummary === "string" ? { goalSummary: body.goalSummary } : {}),
      ...(body.targetMonthlyProfitUsd != null
        ? { targetMonthlyProfitUsd: Number(body.targetMonthlyProfitUsd) }
        : {}),
      ...(body.dailyBudgetUsd != null ? { dailyBudgetUsd: Number(body.dailyBudgetUsd) } : {}),
      ...(body.maxDailyEmails != null ? { maxDailyEmails: Number(body.maxDailyEmails) } : {}),
      ...(body.executionMode === "autopilot" || body.executionMode === "supervised"
        ? { executionMode: body.executionMode }
        : {}),
      ...(body.runState === "working" ||
      body.runState === "paused" ||
      body.runState === "awaiting_approval"
        ? { runState: body.runState }
        : {}),
    };
    return jsonRes(buildAgentStateResponse(store).goal);
  }

  if (method === "POST" && path === "/api/agent/command") {
    const body = await readJsonBody(request);
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) return jsonRes({ error: "Prompt is required" }, 400);

    store.messages.push({
      id: nextId("msg_u"),
      role: "user",
      text: prompt,
      timestamp: nowHhmm(),
    });

    const lower = prompt.toLowerCase();
    let replyText = "";
    let category: DecisionLogEntry["category"] = "budget";
    let matchedCampaign = store.campaigns[0];

    const findMentionedCampaign = () =>
      store.campaigns.find((c) => {
        const words = `${c.offerName} ${c.niche}`
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 4);
        return words.some((w) => lower.includes(w));
      });

    const monthlyMatch = /\$\s*([\d,]+)\s*\/?\s*mo/i.exec(prompt);
    const dailyMatch = /\$\s*([\d,]+)\s*\/?\s*day/i.exec(prompt);
    const mentioned = findMentionedCampaign();
    if (mentioned) matchedCampaign = mentioned;

    if (monthlyMatch || dailyMatch) {
      if (monthlyMatch) {
        store.goal.targetMonthlyProfitUsd = Math.max(
          500,
          Number(monthlyMatch[1].replace(/,/g, "")) || store.goal.targetMonthlyProfitUsd,
        );
      }
      if (dailyMatch) {
        store.goal.dailyBudgetUsd = Math.max(
          5,
          Number(dailyMatch[1].replace(/,/g, "")) || store.goal.dailyBudgetUsd,
        );
      }
      replyText = `Updated guardrails to $${store.goal.targetMonthlyProfitUsd.toLocaleString()}/mo goal and $${store.goal.dailyBudgetUsd}/day budget. Rebalanced daily limits across ${store.campaigns.length} active offers while keeping all bounce rates under 3.0%.`;
    } else if (lower.includes("autopilot") && !lower.includes("supervised")) {
      store.goal.executionMode = "autopilot";
      store.pendingApproval = null;
      store.goal.runState = "working";
      replyText = `Switched execution mode to Autopilot. The agent will now automatically optimize daily send waves, pause bad bounces (<3.0% ceiling), and promote winning A/B variants across ${store.campaigns.length} offers.`;
    } else if (lower.includes("supervised")) {
      store.goal.executionMode = "supervised";
      replyText =
        "Switched execution mode to Supervised. The agent will prepare scaling plans and ask for your 1-click approval before increasing daily limits.";
    } else if (mentioned && (lower.includes("pause") || lower.includes("stop"))) {
      category = "guardrail";
      mentioned.status = "protected";
      mentioned.statusReason = "Paused via Agent Command Center";
      replyText = `Paused "${mentioned.offerName}" immediately and preserved its sender reputation (bounce rate ${mentioned.bounceRatePct}%). Reallocated headroom to remaining active offers.`;
    } else if (
      mentioned &&
      (lower.includes("resume") || lower.includes("start") || lower.includes("focus"))
    ) {
      mentioned.status = "running";
      const nextLimit = Math.min(store.goal.maxDailyEmails, mentioned.todayLimit + 20);
      if (store.goal.executionMode === "autopilot") {
        mentioned.todayLimit = nextLimit;
        mentioned.statusReason = "Prioritized via Agent Command Center";
        replyText = `Prioritized "${mentioned.offerName}" and raised daily cap to ${nextLimit}/day within warm-up safety limits.`;
      } else {
        store.pendingApproval = {
          id: nextId("apr"),
          campaignId: mentioned.id,
          campaignName: mentioned.offerName,
          title: `Focus & scale ${mentioned.offerName} to ${nextLimit}/day`,
          what: `Raise ${mentioned.offerName} daily send limit from ${mentioned.todayLimit} to ${nextLimit}/day`,
          why: `Strong $${mentioned.cpaPayoutUsd} CPA payout with ${mentioned.bounceRatePct}% bounce rate and ${mentioned.openRatePct}% open rate.`,
          impactEstimate: `Est. +$${Math.round(mentioned.cpaPayoutUsd * 0.8)}/mo incremental CPA upside`,
          toolName: "allocate_offer_campaign",
          rawPayload: { campaign_id: mentioned.id, new_today_limit: nextLimit },
        };
        replyText = `Resumed "${mentioned.offerName}" and queued a 1-click approval card to scale it to ${nextLimit}/day.`;
      }
    } else if (lower.includes("repl")) {
      category = "reply";
      const target = store.campaigns[0];
      if (target) {
        target.replyCounts.total += 1;
        target.replyCounts.interested += 1;
      }
      replyText =
        "Scanned inbound replies across active senders: triaged 1 new interested prospect, paused automated follow-up sequences immediately, and queued booking handoff.";
    } else if (lower.includes("a/b") || lower.includes("winner") || lower.includes("promote")) {
      category = "ab_test";
      const testing = store.campaigns.find((c) => c.abTest.winner === "Testing");
      if (testing) {
        testing.abTest.winner = testing.abTest.ctrB >= testing.abTest.ctrA ? "B" : "A";
        testing.statusReason = `Variant ${testing.abTest.winner} promoted automatically`;
        replyText = `Promoted Variant ${testing.abTest.winner} on "${testing.offerName}" based on higher CTR (${Math.max(testing.abTest.ctrA, testing.abTest.ctrB)}%).`;
      } else {
        replyText =
          "All A/B tests with sufficient sample size already have winning variants active.";
      }
    } else if (
      lower.includes("best") ||
      lower.includes("top") ||
      lower.includes("perform") ||
      lower.includes("status") ||
      lower.includes("report") ||
      lower.includes("bounce") ||
      lower.includes("revenue") ||
      lower.includes("roi") ||
      lower.includes("how") ||
      lower.includes("which") ||
      lower.includes("what")
    ) {
      category = lower.includes("bounce") ? "guardrail" : "budget";
      const sorted = [...store.campaigns].sort(
        (a, b) =>
          b.verifiedRevenueUsd +
          b.estMonthlyRevenueUsd -
          (a.verifiedRevenueUsd + a.estMonthlyRevenueUsd),
      );
      const leader = sorted[0];
      const maxBounce = Math.max(...store.campaigns.map((c) => c.bounceRatePct), 0);
      const totalSentToday = store.campaigns.reduce((acc, c) => acc + c.sentToday, 0);
      const totalCapToday = store.campaigns.reduce((acc, c) => acc + c.todayLimit, 0);
      if (leader) {
        matchedCampaign = leader;
        replyText = `Portfolio snapshot: "${leader.offerName}" leads with $${leader.verifiedRevenueUsd.toLocaleString()} verified S2S revenue (${leader.openRatePct}% open rate, ${leader.abTest.winner === "Testing" ? "A/B testing" : `Variant ${leader.abTest.winner} winning`}). Across ${store.campaigns.length} offers, ${totalSentToday}/${totalCapToday} emails sent today with peak bounce rate at ${maxBounce}% (safely under 3.0%) and ${store.suppressionEmails.length} suppressed addresses.`;
      } else {
        replyText = "No active campaigns found yet. Create an offer first to allocate traffic.";
      }
    } else {
      const topCamp = matchedCampaign;
      if (topCamp && store.goal.executionMode === "autopilot") {
        topCamp.todayLimit = Math.min(store.goal.maxDailyEmails, topCamp.todayLimit + 15);
        replyText = `Autopilot executed optimization for "${topCamp.offerName}": increased daily limit to ${topCamp.todayLimit}/day within warm-up safety bounds.`;
      } else if (topCamp) {
        store.pendingApproval = {
          id: nextId("apr"),
          campaignId: topCamp.id,
          campaignName: topCamp.offerName,
          title: `Rebalance & scale ${topCamp.offerName} to ${Math.min(store.goal.maxDailyEmails, topCamp.todayLimit + 20)}/day`,
          what: `Apply optimization plan for "${prompt.slice(0, 72)}"`,
          why: `Healthy ${topCamp.bounceRatePct}% bounce rate and $${topCamp.cpaPayoutUsd} CPA payout justify scaling.`,
          impactEstimate: "Est. +12% qualified clicks within daily budget cap",
          toolName: "allocate_offer_campaign",
          rawPayload: {
            campaign_id: topCamp.id,
            new_today_limit: Math.min(store.goal.maxDailyEmails, topCamp.todayLimit + 20),
          },
        };
        replyText = `Prepared optimization plan for ${topCamp.offerName}. Approve the card below to execute the updated daily limit.`;
      } else {
        replyText = "No active campaigns found yet. Create an offer first to allocate traffic.";
      }
    }

    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: matchedCampaign?.id,
      campaignName: matchedCampaign?.offerName ?? "Portfolio",
      category,
      toolName: "run_agent_command",
      policyStatus: "allowed",
      policyNote: "Verified against <3.0% bounce and daily budget guardrails",
      what: replyText,
      why: `Triggered by command: "${prompt.slice(0, 90)}"`,
      result: "State updated in built-in campaign store",
      durationMs: 42,
      rawPayload: { prompt },
    });

    store.messages.push({
      id: nextId("msg_a"),
      role: "agent",
      text: replyText,
      timestamp: nowHhmm(),
    });

    return jsonRes({ replyText, state: buildAgentStateResponse(store) });
  }

  if (method === "POST" && path === "/api/agent/cycle") {
    const top = store.campaigns.find((c) => c.status !== "protected") ?? store.campaigns[0];
    let replyText = "Optimization cycle complete: all senders healthy and within bounce caps.";
    if (top) {
      if (store.goal.executionMode === "autopilot") {
        top.sentToday = Math.min(top.todayLimit, top.sentToday + 5);
        replyText = `Autopilot cycle complete: verified ${top.offerName} at ${top.bounceRatePct}% bounce rate and routed next wave (${top.sentToday}/${top.todayLimit}).`;
      } else {
        const nextLimit = Math.min(store.goal.maxDailyEmails, top.todayLimit + 15);
        store.pendingApproval = {
          id: nextId("apr"),
          campaignId: top.id,
          campaignName: top.offerName,
          title: `Raise daily cap to ${nextLimit}/day on ${top.offerName}`,
          what: `Increase ${top.offerName} daily send limit from ${top.todayLimit} to ${nextLimit}`,
          why: `Open rate is ${top.openRatePct}% with bounce rate at ${top.bounceRatePct}% (safe).`,
          impactEstimate: `Est. +$${Math.round(top.cpaPayoutUsd * 0.6)}/wk projected CPA revenue`,
          toolName: "allocate_offer_campaign",
          rawPayload: { campaign_id: top.id, new_today_limit: nextLimit },
        };
        replyText = `Cycle complete: detected scaling headroom on ${top.offerName}. Awaiting 1-click approval.`;
      }
      store.decisions.unshift({
        id: nextId("dec"),
        timestamp: nowHhmm(),
        campaignId: top.id,
        campaignName: top.offerName,
        category: "budget",
        toolName: "run_optimization_cycle",
        policyStatus: "allowed",
        policyNote: "Checked bounce rate (<3.0%) and warm-up ceiling",
        what: replyText,
        why: "Scheduled autonomous evaluation cycle",
        result: "Portfolio guardrails verified",
        durationMs: 36,
        rawPayload: { campaign_id: top.id, execution_mode: store.goal.executionMode },
      });
    }
    store.messages.push({
      id: nextId("msg_a"),
      role: "agent",
      text: replyText,
      timestamp: nowHhmm(),
    });
    return jsonRes({ replyText, state: buildAgentStateResponse(store) });
  }

  const approvalMatch = /^\/api\/agent\/approvals\/([^/]+)$/.exec(path);
  if (method === "POST" && approvalMatch) {
    const body = await readJsonBody(request);
    const approved = Boolean(body.approved);
    const pending = store.pendingApproval;
    if (!pending || pending.id !== decodeURIComponent(approvalMatch[1])) {
      return jsonRes({ error: "Approval request not found" }, 404);
    }
    if (approved) {
      const target = store.campaigns.find((c) => c.id === pending.campaignId);
      const newLim = Number(pending.rawPayload.new_today_limit);
      if (target && Number.isFinite(newLim) && newLim > 0) {
        target.todayLimit = newLim;
        target.statusReason = "Approved by user in Supervised Mode";
      }
    }
    const replyText = approved
      ? `Approved! ${pending.campaignName} updated as requested.`
      : "Skipped — current campaign limits remain unchanged.";
    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: pending.campaignId,
      campaignName: pending.campaignName,
      category: "budget",
      toolName: pending.toolName,
      policyStatus: approved ? "allowed" : "blocked_by_policy",
      policyNote: approved ? "Approved in Supervised Mode" : "Skipped by user",
      what: `${approved ? "Executed" : "Skipped"}: ${pending.title}`,
      why: pending.why,
      result: approved ? pending.impactEstimate : "Limits unchanged",
      durationMs: 28,
      rawPayload: pending.rawPayload,
    });
    store.pendingApproval = null;
    store.goal.runState = "working";
    store.messages.push({
      id: nextId("msg_a"),
      role: "agent",
      text: replyText,
      timestamp: nowHhmm(),
    });
    return jsonRes({ replyText, state: buildAgentStateResponse(store) });
  }

  /* ------------------------------ campaigns ----------------------------- */
  if (method === "GET" && path === "/api/campaigns") {
    return jsonRes(store.campaigns);
  }

  const toggleMatch = /^\/api\/campaigns\/([^/]+)\/toggle$/.exec(path);
  if (method === "POST" && toggleMatch) {
    const id = decodeURIComponent(toggleMatch[1]);
    const camp = store.campaigns.find((c) => c.id === id);
    if (!camp) return jsonRes({ error: "Campaign not found" }, 404);
    const nextStatus = camp.status === "protected" ? "running" : "protected";
    camp.status = nextStatus;
    camp.statusReason =
      nextStatus === "running"
        ? "Resumed manually — monitoring bounce rate under 3.0%"
        : "Paused manually from Multi-Offer Dashboard";
    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: id,
      campaignName: camp.offerName,
      category: "guardrail",
      toolName: "allocate_offer_campaign",
      policyStatus: "allowed",
      policyNote: "Manual campaign toggle applied",
      what: `${nextStatus === "running" ? "Resumed" : "Paused"} ${camp.offerName}`,
      why: camp.statusReason,
      result: "Campaign status updated",
      durationMs: 22,
      rawPayload: { campaign_id: id, status: nextStatus },
    });
    return jsonRes(buildAgentStateResponse(store));
  }

  const abPromoteMatch = /^\/api\/campaigns\/([^/]+)\/ab\/promote$/.exec(path);
  if (method === "POST" && abPromoteMatch) {
    const id = decodeURIComponent(abPromoteMatch[1]);
    const body = await readJsonBody(request);
    const variant = body.variant === "A" ? "A" : "B";
    const camp = store.campaigns.find((c) => c.id === id);
    if (!camp) return jsonRes({ error: "Campaign not found" }, 404);
    camp.abTest.winner = variant;
    camp.statusReason = `Variant ${variant} promoted to 100% traffic`;
    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: id,
      campaignName: camp.offerName,
      category: "ab_test",
      toolName: "evaluate_and_promote_winners",
      policyStatus: "allowed",
      policyNote: "Winner promotion saved",
      what: `Promoted Variant ${variant} on ${camp.offerName}`,
      why: "Selected as winning variant for upcoming leads.",
      result: `100% traffic routed to Variant ${variant}`,
      durationMs: 25,
      rawPayload: { campaign_id: id, winner: variant },
    });
    return jsonRes(buildAgentStateResponse(store));
  }

  if (method === "POST" && path === "/api/campaigns/send_day") {
    const body = await readJsonBody(request);
    const jobId = String(body.job_id ?? "");
    const job = store.jobs[jobId];
    if (!job) return jsonRes({ error: "Job not found" }, 404);
    const id = nextId("camp");
    const wave: SendWave = {
      id,
      job_id: jobId,
      sender_id: String(body.sender_id ?? ""),
      day: Number(body.day ?? 1),
      limit: Number(body.limit ?? 50),
      started_at: Date.now(),
    };
    store.sendWaves[id] = wave;
    return jsonRes({ campaign_id: id, status: "sending", day: wave.day });
  }

  const waveStatusMatch = /^\/api\/campaigns\/([^/]+)\/status$/.exec(path);
  if (method === "GET" && waveStatusMatch) {
    const wave = store.sendWaves[decodeURIComponent(waveStatusMatch[1])];
    if (!wave) return jsonRes({ error: "Campaign wave not found" }, 404);
    const ratio = Math.min(1, (Date.now() - wave.started_at) / CAMPAIGN_MS);
    const sent = Math.round(wave.limit * ratio);
    const failed = Math.round(sent * 0.03);
    const done = ratio >= 1;
    return jsonRes({
      status: done ? "complete" : "sending",
      sent,
      failed,
      remaining: Math.max(0, wave.limit - sent - failed),
      current_step: done ? `Day ${wave.day} delivered` : `Delivering day ${wave.day} emails…`,
    });
  }

  /* ------------------------------- senders ------------------------------ */
  if (method === "GET" && path === "/api/senders") {
    return jsonRes(
      store.senders.map((s) => ({
        ...s,
        effective_daily_limit: calcEffectiveDailyLimitServer(s),
      })),
    );
  }

  if (method === "POST" && path === "/api/senders/deduplicate") {
    const withIdx = store.senders.map((s, idx) => ({ s, idx }));
    withIdx.sort((a, b) => {
      const ta = String(
        a.s.created ?? a.s.created_at ?? a.s.warmup_started_at ?? "9999-12-31T23:59:59Z",
      );
      const tb = String(
        b.s.created ?? b.s.created_at ?? b.s.warmup_started_at ?? "9999-12-31T23:59:59Z",
      );
      if (ta !== tb) return ta.localeCompare(tb);
      return a.idx - b.idx;
    });

    const seen = new Set<string>();
    const kept: Sender[] = [];
    const deletedIds: string[] = [];

    for (const { s } of withIdx) {
      const port = Number.isFinite(Number(s.port)) && Number(s.port) > 0 ? Number(s.port) : 587;
      const key = [
        String(s.host ?? "")
          .trim()
          .toLowerCase(),
        String(port),
        String(s.from_email ?? "")
          .trim()
          .toLowerCase(),
        String(s.username ?? "")
          .trim()
          .toLowerCase(),
      ].join("|");

      if (!seen.has(key)) {
        seen.add(key);
        kept.push({ ...s, effective_daily_limit: calcEffectiveDailyLimitServer(s) });
      } else {
        deletedIds.push(s.id);
      }
    }

    store.senders = kept;
    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: "",
      campaignName: "Sender Infrastructure Hygiene",
      category: "guardrail",
      toolName: "deduplicate_senders",
      policyStatus: "allowed",
      policyNote:
        "Deduplicated senders by (host, port, from_email, username) keeping oldest record",
      what: `Removed ${deletedIds.length} duplicate sender record(s); kept ${kept.length} unique inbox(es)`,
      why: "Duplicate SMTP sender tuples inflate domain capacity calculations and clutter warm-up schedules.",
      result: `${deletedIds.length} deleted · ${kept.length} kept`,
      durationMs: 14,
      rawPayload: { removed: deletedIds.length, kept: kept.length, deleted_ids: deletedIds },
    });

    return jsonRes({
      ok: true,
      removed: deletedIds.length,
      kept: kept.length,
      deleted_ids: deletedIds,
      senders: kept,
    });
  }

  if (method === "POST" && path === "/api/senders") {
    const body = await readJsonBody(request);
    const id = nextId("snd");
    const created: Sender = {
      id,
      label: String(body.label ?? "Sender"),
      host: String(body.host ?? ""),
      port: Number(body.port ?? 587),
      username: String(body.username ?? ""),
      from_email: String(body.from_email ?? ""),
      from_name: String(body.from_name ?? ""),
      daily_cap: Number(body.daily_cap ?? 50),
      starting_daily_limit: Number(body.starting_daily_limit ?? 20),
      daily_ramp_percentage: Number(body.daily_ramp_percentage ?? 20),
      ramp_mode: body.ramp_mode === "linear" ? "linear" : "percentage",
      daily_step_increment: Number(body.daily_step_increment ?? 5),
      ramp_interval_days: Number(body.ramp_interval_days ?? 1),
      min_delay_seconds: Number(body.min_delay_seconds ?? 45),
      max_delay_seconds: Number(body.max_delay_seconds ?? 120),
      send_window_start: String(body.send_window_start ?? "08:00"),
      send_window_end: String(body.send_window_end ?? "17:00"),
      active_days: Array.isArray(body.active_days)
        ? (body.active_days as WeekdayKey[])
        : (["mon", "tue", "wed", "thu", "fri"] as WeekdayKey[]),
      warmup_enabled: Boolean(body.warmup_enabled),
      warmup_started_at:
        typeof body.warmup_started_at === "string"
          ? body.warmup_started_at
          : body.warmup_enabled
            ? new Date().toISOString()
            : undefined,
      created_at: new Date().toISOString(),
      status: "active",
    };
    created.effective_daily_limit = calcEffectiveDailyLimitServer(created);
    store.senders.push(created);

    const dom = getDomainFromSender(created);
    if (dom && !store.domainPolicies[dom]) {
      store.domainPolicies[dom] = {
        domain: dom,
        domain_daily_ceiling: 250,
        max_bounce_rate_pct: 2.5,
        max_complaint_rate_pct: 0.1,
        auto_pause_on_bounce: true,
        throttle_on_soft_bounce: true,
        require_dns_auth: true,
        updated_at: new Date().toISOString(),
      };
    }

    return jsonRes(created);
  }

  const senderMatch = /^\/api\/senders\/([^/]+)$/.exec(path);
  if (senderMatch && method === "PUT") {
    const id = decodeURIComponent(senderMatch[1]);
    const idx = store.senders.findIndex((s) => s.id === id);
    if (idx === -1) return jsonRes({ error: "Sender not found" }, 404);
    const body = await readJsonBody(request);
    const updated: Sender = { ...store.senders[idx], ...body, id };
    updated.effective_daily_limit = calcEffectiveDailyLimitServer(updated);
    store.senders[idx] = updated;
    return jsonRes(updated);
  }

  if (senderMatch && method === "DELETE") {
    const id = decodeURIComponent(senderMatch[1]);
    store.senders = store.senders.filter((s) => s.id !== id);
    return jsonRes({ ok: true });
  }

  const senderTestMatch = /^\/api\/senders\/([^/]+)\/test$/.exec(path);
  if (senderTestMatch && method === "POST") {
    const id = decodeURIComponent(senderTestMatch[1]);
    const sender = store.senders.find((s) => s.id === id);
    if (!sender) return jsonRes({ error: "Sender not found" }, 404);
    return jsonRes({ ok: true, host: sender.host, port: sender.port });
  }

  /* --------------------------- domain policies -------------------------- */
  if (method === "GET" && path === "/api/warmup/domain-policies") {
    return jsonRes(Object.values(store.domainPolicies));
  }

  const domPolicyMatch = /^\/api\/warmup\/domain-policies\/([^/]+)$/.exec(path);
  if (method === "PUT" && domPolicyMatch) {
    const dom = decodeURIComponent(domPolicyMatch[1]).trim().toLowerCase() || "default";
    const body = await readJsonBody(request);
    const saved: DomainProtectionPolicy = {
      domain: dom,
      domain_daily_ceiling: Math.max(1, Number(body.domain_daily_ceiling ?? 250)),
      max_bounce_rate_pct: Math.max(0.1, Number(body.max_bounce_rate_pct ?? 2.5)),
      max_complaint_rate_pct: Math.max(0.01, Number(body.max_complaint_rate_pct ?? 0.1)),
      auto_pause_on_bounce: body.auto_pause_on_bounce !== false,
      throttle_on_soft_bounce: body.throttle_on_soft_bounce !== false,
      require_dns_auth: body.require_dns_auth !== false,
      updated_at: new Date().toISOString(),
    };
    store.domainPolicies[dom] = saved;
    return jsonRes(saved);
  }

  /* ------------------------------- offers ------------------------------- */
  const parsePayoutValue = (raw: unknown): number => {
    if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, raw);
    const text = String(raw ?? "").trim();
    if (!text) return 0;
    const match = /(\d+(?:,\d{3})*(?:\.\d+)?)/.exec(text);
    if (!match) return 0;
    const num = Number(match[1].replace(/,/g, ""));
    return Number.isFinite(num) ? Math.max(0, num) : 0;
  };

  const parseNumValue = (raw: unknown, fallback = 0): number => {
    if (typeof raw === "number" && Number.isFinite(raw)) return raw;
    const text = String(raw ?? "")
      .replace(/[%$,]/g, "")
      .trim();
    const match = /(\d+(?:\.\d+)?)/.exec(text);
    if (!match) return fallback;
    const num = Number(match[1]);
    return Number.isFinite(num) ? num : fallback;
  };

  const inferOfferNiche = (name: string, desc: string): string => {
    const combined = `${name} ${desc}`.toLowerCase();
    if (combined.includes("bath")) return "Bathroom Remodeling";
    if (combined.includes("window")) return "Window Replacement";
    if (combined.includes("roof")) return "Roofing & Exterior";
    if (combined.includes("solar")) return "Residential Solar";
    if (combined.includes("homefix") || combined.includes("home") || combined.includes("repair")) {
      return "Home Services & Repair";
    }
    return name.trim() || "CPA Offer";
  };

  const normalizeOfferStatus = (raw: unknown, fallback = ""): string => {
    const text = String(raw ?? "").trim();
    if (!text) return fallback;
    const low = text.toLowerCase();
    if (["active", "live", "approved", "enabled", "running"].includes(low)) return "Active";
    if (
      ["paused", "inactive", "stopped", "disabled", "suspended", "expired", "offline"].includes(low)
    ) {
      return low === "paused" ? "Paused" : text.replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (
      [
        "limited",
        "capped",
        "cap reached",
        "daily cap reached",
        "throttle",
        "throttled",
        "restricted",
        "pending",
      ].includes(low)
    ) {
      return low === "limited" ? "Limited" : text.replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return text;
  };

  const serializeOffer = (o: Offer): Offer => ({
    ...o,
    cpa_payout_usd: o.cpa_payout_usd ?? o.payout,
    payout: o.payout ?? o.cpa_payout_usd ?? 0,
    tracking_url: o.tracking_url ?? o.url,
    url: o.url ?? o.tracking_url ?? "",
    conversion_rate_pct: o.conversion_rate_pct ?? o.landing_conv_rate ?? 0,
    landing_conv_rate: o.landing_conv_rate ?? o.conversion_rate_pct ?? 0,
    status: normalizeOfferStatus(o.status, ""),
  });

  if (method === "GET" && path === "/api/offers") {
    return jsonRes({ offers: Object.values(store.offers).map(serializeOffer) });
  }

  if (method === "POST" && path === "/api/offers") {
    const body = await readJsonBody(request);
    const id = nextId("off");
    const payout = parsePayoutValue(body.cpa_payout_usd ?? body.payout);
    const trackingUrl = String(body.tracking_url ?? body.url ?? "").trim();
    const allowedLocations = String(body.allowed_locations ?? body.target_country ?? "US").trim();
    const convRate = parseNumValue(body.conversion_rate_pct ?? body.landing_conv_rate, 0);
    const offer: Offer = serializeOffer({
      id,
      name: String(body.name ?? "").trim() || "Untitled CPA Offer",
      url: trackingUrl,
      tracking_url: trackingUrl,
      payout,
      cpa_payout_usd: payout,
      niche: String(body.niche ?? "").trim(),
      network: String(body.network ?? "MaxBounty").trim(),
      offer_type: String(body.offer_type ?? "CPL")
        .trim()
        .toUpperCase(),
      allowed_locations: allowedLocations,
      target_country: allowedLocations,
      daily_cap: Math.max(0, Math.round(parseNumValue(body.daily_cap, 0))),
      network_epc: Number(parseNumValue(body.network_epc, 0).toFixed(4)),
      conversion_rate_pct: Number(convRate.toFixed(2)),
      landing_conv_rate: Number(convRate.toFixed(2)),
      status: normalizeOfferStatus(body.status, "Active"),
      description: String(body.description ?? body.notes ?? "").trim(),
      notes: String(body.notes ?? body.description ?? "").trim(),
      offer_id_external: String(body.offer_id_external ?? "").trim(),
      ...(body.landing_funnel_url ? { landing_funnel_url: String(body.landing_funnel_url) } : {}),
      ...(body.upsell_payout !== undefined ? { upsell_payout: Number(body.upsell_payout) } : {}),
      ...(body.lead_magnet ? { lead_magnet: String(body.lead_magnet) } : {}),
      ...(body.traffic_angle ? { traffic_angle: String(body.traffic_angle) } : {}),
    });
    store.offers[id] = offer;
    return jsonRes(offer);
  }

  if (method === "POST" && path === "/api/offers/cleanup") {
    let deletedCount = 0;
    const kept: Offer[] = [];
    for (const [id, off] of Object.entries(store.offers)) {
      const niche = String(off.niche ?? "")
        .trim()
        .toLowerCase();
      const payout = parsePayoutValue(off.cpa_payout_usd ?? off.payout);
      const offerType = String(off.offer_type ?? "").trim();
      if ((niche === "" || niche === "general") && payout === 0 && offerType === "") {
        delete store.offers[id];
        deletedCount += 1;
      } else {
        kept.push(serializeOffer(off));
      }
    }
    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: "offers_library",
      campaignName: "Offer Library Cleanup",
      category: "budget",
      toolName: "offers_cleanup",
      policyStatus: "allowed",
      policyNote: "Purged placeholder $0 offers with empty/General niche and blank offer_type.",
      what: `Deleted ${deletedCount} placeholder offer(s); kept ${kept.length} real offer(s).`,
      why: "Prevent placeholder $0 offers from polluting Step 1 and live CPA ROI calculations.",
      result: `${deletedCount} removed, ${kept.length} kept`,
      durationMs: 4,
      rawPayload: { deleted_count: deletedCount, kept_count: kept.length },
    });
    return jsonRes({
      deleted_count: deletedCount,
      kept_count: kept.length,
      kept_examples: kept.slice(0, 5),
    });
  }

  if (method === "POST" && path === "/api/offers/import-pds") {
    let csvText = "";
    const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      const fileEntry = fd.get("file");
      if (fileEntry && typeof fileEntry !== "string" && "text" in fileEntry) {
        csvText = await fileEntry.text();
      } else if (typeof fd.get("csv_text") === "string") {
        csvText = String(fd.get("csv_text"));
      }
    } else {
      const body = await readJsonBody(request);
      csvText = String(body.csv_text ?? body.data ?? "");
    }
    if (!csvText.trim()) {
      return jsonRes({ detail: "Product Development Sheet CSV file is empty." }, 400);
    }

    const existingByExternal = new Map<string, Offer>();
    for (const off of Object.values(store.offers)) {
      const extKey = String(off.offer_id_external ?? "")
        .trim()
        .toLowerCase();
      if (extKey && !existingByExternal.has(extKey)) {
        existingByExternal.set(extKey, off);
      }
    }
    const colVal = (row: Record<string, string>, ...names: string[]): string => {
      const normMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        normMap[k.toLowerCase().replace(/[^a-z0-9]/g, "")] = v ?? "";
      }
      for (const name of names) {
        const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (normMap[key]?.trim()) return normMap[key].trim();
      }
      return "";
    };

    const parsedRows = parseCsv(csvText);
    let imported = 0;
    let updated = 0;
    let skippedDuplicates = 0;
    const statusChanges: string[] = [];

    for (const row of parsedRows) {
      const extId = colVal(row, "Offer ID", "offer_id_external", "offer_id");
      const name = colVal(row, "Product/Service Name", "Offer Name", "Name", "Product");
      if (!name && !extId) continue;

      const rawPayout = colVal(row, "Payout", "CPA Payout");
      const payout = parsePayoutValue(rawPayout);
      const network = colVal(row, "Network") || "MaxBounty";
      const offerType = (colVal(row, "Offer Type", "Type") || "CPL").toUpperCase();
      const mediaPlacement = colVal(row, "Media Placement");
      const networkEpc = Number(parseNumValue(colVal(row, "Network EPC", "EPC"), 0).toFixed(4));
      const convRate = Number(
        parseNumValue(colVal(row, "Conversion rate %", "Conversion Rate", "Conv Rate"), 0).toFixed(
          2,
        ),
      );
      const status = normalizeOfferStatus(colVal(row, "Status"), "Active");
      const reqDesc = colVal(
        row,
        "Description /Requirements",
        "Description / Requirements",
        "Requirements",
      );
      const campaignDesc = colVal(row, "Campaign Description", "Description");
      const trackingUrl = colVal(row, "Affiliate Link", "Tracking URL", "URL");
      const allowedLocations =
        colVal(row, "Allowed Locations", "Locations", "GEO", "Country") || "US";
      const dailyCap = Math.max(0, Math.round(parseNumValue(colVal(row, "Daily Cap", "Cap"), 0)));

      const descParts: string[] = [];
      if (rawPayout) descParts.push(`Payout: ${rawPayout}`);
      if (mediaPlacement) descParts.push(`Media: ${mediaPlacement}`);
      if (campaignDesc) descParts.push(campaignDesc);
      if (reqDesc && reqDesc !== campaignDesc) descParts.push(`Requirements: ${reqDesc}`);
      const description = descParts.join(" · ");

      if (extId) {
        const extKey = extId.toLowerCase();
        const existingOffer = existingByExternal.get(extKey);
        if (existingOffer) {
          const prevStatus = normalizeOfferStatus(existingOffer.status, "Active");
          const changed =
            prevStatus !== status ||
            Number(existingOffer.cpa_payout_usd ?? existingOffer.payout ?? 0) !== payout ||
            Number(existingOffer.daily_cap ?? 0) !== dailyCap ||
            Number(existingOffer.network_epc ?? 0) !== networkEpc ||
            Number(existingOffer.conversion_rate_pct ?? existingOffer.landing_conv_rate ?? 0) !==
              convRate ||
            String(existingOffer.tracking_url ?? existingOffer.url ?? "") !== trackingUrl ||
            String(existingOffer.allowed_locations ?? "") !== allowedLocations;
          if (changed) {
            const refreshedOffer = serializeOffer({
              ...existingOffer,
              name: name || existingOffer.name,
              url: trackingUrl,
              tracking_url: trackingUrl,
              payout,
              cpa_payout_usd: payout,
              niche: inferOfferNiche(name || existingOffer.name, description),
              network,
              offer_type: offerType,
              allowed_locations: allowedLocations,
              target_country: allowedLocations,
              daily_cap: dailyCap,
              network_epc: networkEpc,
              conversion_rate_pct: convRate,
              landing_conv_rate: convRate,
              status,
              description,
              notes: reqDesc || mediaPlacement,
              offer_id_external: extId,
            });
            store.offers[existingOffer.id] = refreshedOffer;
            existingByExternal.set(extKey, refreshedOffer);
            updated += 1;
            if (prevStatus !== status) {
              statusChanges.push(`${refreshedOffer.name}: ${prevStatus} -> ${status}`);
            }
          } else {
            skippedDuplicates += 1;
          }
          continue;
        }
      }

      const id = nextId("off");
      const createdOffer = serializeOffer({
        id,
        name: name || `Offer ${extId}`,
        url: trackingUrl,
        tracking_url: trackingUrl,
        payout,
        cpa_payout_usd: payout,
        niche: inferOfferNiche(name, description),
        network,
        offer_type: offerType,
        allowed_locations: allowedLocations,
        target_country: allowedLocations,
        daily_cap: dailyCap,
        network_epc: networkEpc,
        conversion_rate_pct: convRate,
        landing_conv_rate: convRate,
        status,
        description,
        notes: reqDesc || mediaPlacement,
        offer_id_external: extId,
      });
      store.offers[id] = createdOffer;
      if (extId) existingByExternal.set(extId.toLowerCase(), createdOffer);
      imported += 1;
    }

    store.decisions.unshift({
      id: nextId("dec"),
      timestamp: nowHhmm(),
      campaignId: "offers_library",
      campaignName: "PDS CSV Import",
      category: "budget",
      toolName: "offers_import_pds",
      policyStatus: "allowed",
      policyNote:
        "Imported Product Development Sheet offers and aligned real-time MaxBounty statuses.",
      what: `Imported ${imported} CPA offer(s), status-synced ${updated} offer(s), skipped ${skippedDuplicates} unchanged duplicate(s).`,
      why: "Keep Offer Library statuses, payouts, caps, and links synchronized with MaxBounty PDS CSV exports.",
      result: `${imported} imported, ${updated} updated, ${skippedDuplicates} skipped`,
      durationMs: 6,
      rawPayload: {
        imported,
        updated,
        skipped_duplicates: skippedDuplicates,
        status_changes: statusChanges,
      },
    });

    const offersList = Object.values(store.offers).map(serializeOffer);
    return jsonRes({
      imported,
      updated,
      skipped_duplicates: skippedDuplicates,
      status_changes: statusChanges,
      offers: offersList,
    });
  }

  if (method === "POST" && path === "/api/offers/seed-pds") {
    const seeds: Array<Omit<Offer, "id">> = [
      {
        offer_id_external: "mb_haven_bathroom",
        name: "HavenRenovate Bathroom",
        niche: "Bathroom Remodeling",
        network: "MaxBounty",
        offer_type: "CPL",
        payout: 5.0,
        cpa_payout_usd: 5.0,
        url: "https://www.mb103.com/lnk.asp?o=havenrenovate-bathroom",
        tracking_url: "https://www.mb103.com/lnk.asp?o=havenrenovate-bathroom",
        allowed_locations: "US",
        target_country: "US",
        daily_cap: 100,
        network_epc: 0.45,
        conversion_rate_pct: 12.0,
        landing_conv_rate: 12.0,
        status: "Active",
        description:
          "Raw Payout: $5.00 per lead · HavenRenovate Bathroom Remodel homeowner quote CPL.",
      },
      {
        offer_id_external: "mb_haven_window",
        name: "HavenRenovate Window",
        niche: "Window Replacement",
        network: "MaxBounty",
        offer_type: "CPL",
        payout: 5.0,
        cpa_payout_usd: 5.0,
        url: "https://www.mb103.com/lnk.asp?o=havenrenovate-window",
        tracking_url: "https://www.mb103.com/lnk.asp?o=havenrenovate-window",
        allowed_locations: "US",
        target_country: "US",
        daily_cap: 100,
        network_epc: 0.42,
        conversion_rate_pct: 11.5,
        landing_conv_rate: 11.5,
        status: "Active",
        description:
          "Raw Payout: $5.00 per lead · HavenRenovate Window Replacement homeowner quote CPL.",
      },
      {
        offer_id_external: "mb_homefix_expert",
        name: "HomeFix.Expert",
        niche: "Home Services & Repair",
        network: "MaxBounty",
        offer_type: "CPS",
        payout: 27.75,
        cpa_payout_usd: 27.75,
        url: "https://www.mb103.com/lnk.asp?o=homefix-expert",
        tracking_url: "https://www.mb103.com/lnk.asp?o=homefix-expert",
        allowed_locations: "US",
        target_country: "US",
        daily_cap: 50,
        network_epc: 0.88,
        conversion_rate_pct: 4.5,
        landing_conv_rate: 4.5,
        status: "Active",
        description:
          "Raw Payout: $22.50 / $27.75 / $31.50 per conversion · HomeFix.Expert CPS offer.",
      },
    ];

    const seenExternal = new Set(
      Object.values(store.offers)
        .map((o) =>
          String(o.offer_id_external ?? "")
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    );
    const seenNames = new Set(
      Object.values(store.offers)
        .map((o) => o.name.trim().toLowerCase())
        .filter(Boolean),
    );
    let seeded = 0;
    let skipped = 0;
    for (const s of seeds) {
      const extKey = String(s.offer_id_external ?? "").toLowerCase();
      const nameKey = s.name.trim().toLowerCase();
      if ((extKey && seenExternal.has(extKey)) || seenNames.has(nameKey)) {
        skipped += 1;
        continue;
      }
      const id = nextId("off");
      store.offers[id] = serializeOffer({ id, ...s });
      seeded += 1;
      if (extKey) seenExternal.add(extKey);
      seenNames.add(nameKey);
    }

    return jsonRes({
      seeded,
      skipped_duplicates: skipped,
      offers: Object.values(store.offers).map(serializeOffer),
    });
  }

  const offerMatch = /^\/api\/offers\/([^/]+)$/.exec(path);
  if (method === "PATCH" && offerMatch) {
    const id = decodeURIComponent(offerMatch[1]);
    const existing = store.offers[id];
    if (!existing) return jsonRes({ error: "Offer not found" }, 404);
    const body = await readJsonBody(request);
    const updatedOffer = serializeOffer({
      ...existing,
      ...(body.status !== undefined ? { status: normalizeOfferStatus(body.status, "Active") } : {}),
      ...(body.daily_cap !== undefined
        ? { daily_cap: Math.max(0, Math.round(parseNumValue(body.daily_cap, 0))) }
        : {}),
      ...(body.cpa_payout_usd !== undefined || body.payout !== undefined
        ? {
            cpa_payout_usd: parsePayoutValue(body.cpa_payout_usd ?? body.payout),
            payout: parsePayoutValue(body.cpa_payout_usd ?? body.payout),
          }
        : {}),
      ...(body.network_epc !== undefined
        ? { network_epc: Number(parseNumValue(body.network_epc, 0).toFixed(4)) }
        : {}),
      ...(body.conversion_rate_pct !== undefined || body.landing_conv_rate !== undefined
        ? {
            conversion_rate_pct: Number(
              parseNumValue(body.conversion_rate_pct ?? body.landing_conv_rate, 0).toFixed(2),
            ),
            landing_conv_rate: Number(
              parseNumValue(body.conversion_rate_pct ?? body.landing_conv_rate, 0).toFixed(2),
            ),
          }
        : {}),
      ...(body.allowed_locations !== undefined
        ? { allowed_locations: String(body.allowed_locations ?? "").trim() }
        : {}),
      ...(body.description !== undefined
        ? { description: String(body.description ?? "").trim() }
        : {}),
    });
    store.offers[id] = updatedOffer;
    return jsonRes(updatedOffer);
  }

  if (method === "DELETE" && offerMatch) {
    const id = decodeURIComponent(offerMatch[1]);
    if (!store.offers[id]) return jsonRes({ error: "Offer not found" }, 404);
    delete store.offers[id];
    return jsonRes({ deleted: true, id });
  }

  /* -------------------------- upload / merge / job ---------------------- */
  if (method === "POST" && path === "/api/upload-json") {
    const body = await readJsonBody(request);
    const filename = String(body.filename ?? "upload.csv");
    const b64 = String(body.data ?? "");
    if (!b64) return jsonRes({ error: "No file data received" }, 400);
    const text = decodeBase64(b64);
    const raw = parseCsv(text);
    if (raw.length === 0) return jsonRes({ error: "That file had no readable rows" }, 400);
    const rows = raw.map(normalizeLead).filter((r) => r.email !== "");
    if (rows.length === 0) return jsonRes({ error: "No email column found in that file" }, 400);
    const id = nextId("file");
    store.files[id] = { id, filename, rows, created_at: new Date().toISOString() };
    return jsonRes({ file_id: id, filename, row_count: rows.length, status: "stored" });
  }

  if (method === "POST" && path === "/api/merge") {
    const body = await readJsonBody(request);
    const a = store.files[String(body.extracted_file_id ?? "")];
    const b = store.files[String(body.validated_file_id ?? "")];
    if (!a || !b) return jsonRes({ error: "One of the two lists is missing" }, 404);
    const validated = new Map(b.rows.map((r) => [r.email.toLowerCase(), r]));
    const matched: Lead[] = [];
    const seen = new Set<string>();
    for (const row of a.rows) {
      const key = row.email.toLowerCase();
      if (seen.has(key)) continue;
      const hit = validated.get(key);
      if (hit) {
        seen.add(key);
        matched.push({ ...row, ...hit });
      }
    }
    const id = nextId("merged");
    store.files[id] = {
      id,
      filename: "merged_final.csv",
      rows: matched,
      created_at: new Date().toISOString(),
    };
    return jsonRes({
      file_id: id,
      matched: matched.length,
      unmatched: a.rows.length - matched.length,
      filename: "merged_final.csv",
    });
  }

  if (method === "POST" && path.startsWith("/api/process/")) {
    const fileId = decodeURIComponent(path.slice("/api/process/".length));
    const file = store.files[fileId];
    const offerId = url.searchParams.get("offer_id") ?? "";
    const offer = store.offers[offerId];
    if (!file) return jsonRes({ error: "Merged file not found" }, 404);
    if (!offer) return jsonRes({ error: "Offer not found — create one first" }, 404);
    const id = nextId("job");
    store.jobs[id] = { id, file_id: fileId, offer_id: offerId, started_at: Date.now() };
    return jsonRes({ job_id: id, status: "pending", file_id: fileId });
  }

  if (method === "GET" && path.startsWith("/api/status/")) {
    const jobId = decodeURIComponent(path.slice("/api/status/".length));
    const job = store.jobs[jobId];
    if (!job) return jsonRes({ error: "Job not found" }, 404);
    const elapsed = Date.now() - job.started_at;
    const ratio = Math.min(1, elapsed / PIPELINE_MS);
    const progress = Math.round(ratio * 100);
    const stepIndex = Math.min(
      PIPELINE_STEPS.length - 1,
      Math.floor(ratio * PIPELINE_STEPS.length),
    );
    const done = elapsed >= PIPELINE_MS;
    const { rows, filter, keywords } = computeJobResults(store, job);
    return jsonRes({
      status: done ? "complete" : "running",
      progress,
      current_step: done ? "Complete" : PIPELINE_STEPS[stepIndex],
      current_step_index: stepIndex,
      steps: PIPELINE_STEPS.map((name, i) => ({
        name,
        state: done || i < stepIndex ? "complete" : i === stepIndex ? "active" : "pending",
      })),
      email_count: done ? rows.length : undefined,
      leads_in: filter.kept.length + filter.removed.length,
      leads_kept: filter.kept.length,
      leads_removed: filter.removed.length,
      keywords_found: keywords.length,
    });
  }

  if (method === "GET" && path.startsWith("/api/results/")) {
    const jobId = decodeURIComponent(path.slice("/api/results/".length));
    const job = store.jobs[jobId];
    if (!job) return jsonRes({ error: "Job not found" }, 404);
    const elapsed = Date.now() - job.started_at;
    if (elapsed < PIPELINE_MS) {
      const progress = Math.round((elapsed / PIPELINE_MS) * 100);
      return jsonRes(
        { error: `Pipeline still running (${progress}%). Wait for it to finish.` },
        409,
      );
    }
    return jsonRes(computeJobResults(store, job).rows);
  }

  if (method === "POST" && path === "/api/results/send") {
    return jsonRes({ ok: true, queued: true });
  }

  if (method === "GET" && path.startsWith("/api/download/")) {
    const jobId = decodeURIComponent(path.slice("/api/download/".length));
    const job = store.jobs[jobId];
    if (!job) return jsonRes({ error: "Job not found" }, 404);
    const rows = computeJobResults(store, job).rows;
    const csv = toCsv(rows, DOWNLOAD_COLUMNS);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="results_${job.id}.csv"`,
      },
    });
  }

  /* -------------------------------- leads ------------------------------- */
  if (method === "GET" && path === "/api/leads") {
    return jsonRes(collectLeads(store));
  }

  if (method === "POST" && path === "/api/leads/classify") {
    const body = await readJsonBody(request);
    const targetNiche = String(body.offer_niche ?? "")
      .trim()
      .toLowerCase();
    const items = collectLeads(store);
    let activeCount = 0;
    let skippedCount = 0;
    const baseTokens = targetNiche
      .replace(/[/&-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    const expandedTokens = new Set<string>(baseTokens);
    if (
      baseTokens.some((t) =>
        [
          "bath",
          "bathroom",
          "renovation",
          "renovate",
          "remodel",
          "remodeling",
          "home",
          "interior",
        ].includes(t),
      )
    ) {
      for (const syn of [
        "bath",
        "remodel",
        "renovat",
        "home",
        "interior",
        "design",
        "contractor",
        "builders",
        "cedar",
        "paint",
      ]) {
        expandedTokens.add(syn);
      }
    } else if (baseTokens.some((t) => ["solar", "roof", "roofing", "energy"].includes(t))) {
      for (const syn of ["solar", "roof", "commercial", "builders", "contractor", "energy"]) {
        expandedTokens.add(syn);
      }
    }

    const tokenList = Array.from(expandedTokens);

    for (const item of items) {
      const inferredNiche = item.niche || "Home Services";
      const hay = `${inferredNiche} ${item.company} ${item.source_url} ${item.email}`.toLowerCase();
      const matchesTarget =
        !targetNiche || targetNiche === "general" || tokenList.some((tok) => hay.includes(tok));
      const nextSkipped = !matchesTarget || item.sequence_status === "suppressed";
      const overrideData: LeadOverride = {
        ...(store.leadOverrides[item.id] ?? store.leadOverrides[item.email] ?? {}),
        niche: inferredNiche,
        buyer_stage: item.buyer_stage || "Awareness",
        sequence_status: nextSkipped ? "skipped" : "new",
        sequence_paused: nextSkipped,
      };
      store.leadOverrides[item.id] = overrideData;
      store.leadOverrides[item.email] = overrideData;
      if (nextSkipped) skippedCount += 1;
      else activeCount += 1;
    }

    return jsonRes({
      ok: true,
      offer_niche: String(body.offer_niche ?? "General"),
      scanned: items.length,
      active: activeCount,
      skipped: skippedCount,
      leads: collectLeads(store),
    });
  }

  const leadPatchMatch = /^\/api\/leads\/([^/]+)$/.exec(path);
  if (method === "PATCH" && leadPatchMatch) {
    const id = decodeURIComponent(leadPatchMatch[1]);
    const body = await readJsonBody(request);
    const prev = store.leadOverrides[id] ?? {};
    const next: LeadOverride = { ...prev };
    if (body.status === "skipped") {
      next.sequence_status = "skipped";
      next.sequence_paused = true;
    } else if (body.status === "active") {
      next.sequence_status = "new";
      next.sequence_paused = false;
    }
    if (typeof body.sequence_status === "string") next.sequence_status = body.sequence_status;
    if (typeof body.sequence_paused === "boolean") next.sequence_paused = body.sequence_paused;
    if (typeof body.niche === "string") next.niche = body.niche;
    if (typeof body.buyer_stage === "string") next.buyer_stage = body.buyer_stage;
    store.leadOverrides[id] = next;
    return jsonRes({
      id,
      ...next,
      status: next.sequence_paused || next.sequence_status === "skipped" ? "skipped" : "active",
    });
  }

  /* ------------------------ tracking & analytics ------------------------ */
  if (method === "GET" && path.startsWith("/api/tracking/")) {
    const cid = decodeURIComponent(path.slice("/api/tracking/".length)).trim();
    const events =
      cid && cid !== "all"
        ? store.trackingEvents.filter((ev) => ev.campaign_id === cid)
        : store.trackingEvents;
    return jsonRes({ events });
  }

  if (method === "GET" && path === "/api/analytics/maturity") {
    const campaignId = (url.searchParams.get("campaign_id") ?? "").trim();
    const relevant =
      campaignId && campaignId !== "all"
        ? store.trackingEvents.filter((ev) => ev.campaign_id === campaignId)
        : store.trackingEvents;
    const uniqueEmails = new Set(relevant.map((e) => e.email));
    const openedEmails = new Set(relevant.filter((e) => e.type === "open").map((e) => e.email));
    const clickedEmails = new Set(relevant.filter((e) => e.type === "click").map((e) => e.email));
    const totalSent = uniqueEmails.size;
    const totalOpened = openedEmails.size;
    const totalClicked = clickedEmails.size;
    const mkCohort = (hours: number, opens: number, clicks: number) => ({
      window: `${hours}h`,
      hours,
      eligible: totalSent,
      opens,
      clicks,
      open_rate_pct: totalSent > 0 ? Number(((opens / totalSent) * 100).toFixed(1)) : 0,
      click_rate_pct: totalSent > 0 ? Number(((clicks / totalSent) * 100).toFixed(1)) : 0,
      ctor_pct: opens > 0 ? Number(((clicks / opens) * 100).toFixed(1)) : 0,
    });
    const cohorts = [
      mkCohort(2, totalOpened, totalClicked),
      mkCohort(6, totalOpened, totalClicked),
      mkCohort(12, totalOpened, totalClicked),
    ];
    return jsonRes({
      campaign_id: campaignId || "all",
      total_sent: totalSent,
      total_opened: totalOpened,
      total_clicked: totalClicked,
      overall_open_rate_pct:
        totalSent > 0 ? Number(((totalOpened / totalSent) * 100).toFixed(1)) : 0,
      overall_click_rate_pct:
        totalSent > 0 ? Number(((totalClicked / totalSent) * 100).toFixed(1)) : 0,
      cohorts,
      peak_window: "6h",
      recommendation:
        totalSent === 0
          ? "Send your first wave to capture real 2h, 6h, and 12h engagement maturity benchmarks."
          : "Live engagement velocity measured from real tracking events.",
      source: "live",
    });
  }

  if (method === "GET" && path === "/api/analytics/context") {
    return jsonRes({
      activeCampaigns: store.campaigns.length,
      verifiedRevenueUsd: store.verifiedRevenueUsd,
      suppressionCount: store.suppressionEmails.length,
    });
  }

  /* ---------------------------- scans & triage -------------------------- */
  if (method === "POST" && path === "/api/replies/ingest") {
    const body = await readJsonBody(request);
    const email = String(body.lead_email ?? "")
      .trim()
      .toLowerCase();
    const cid = String(body.campaign_id ?? "").trim();
    const classification = String(body.classification ?? "interested");
    const rec = {
      id: nextId("rep"),
      campaign_id: cid,
      lead_email: email,
      classification,
      created: new Date().toISOString(),
    };
    if (email) {
      store.replies.unshift(rec);
      store.trackingEvents.unshift({
        type: "reply",
        email,
        campaign_id: cid,
        time: rec.created,
      });
    }
    return jsonRes({ ok: true, reply: rec });
  }

  if ((method === "POST" || method === "GET") && path === "/api/replies/poll") {
    return jsonRes({ ok: true, processed: 0, replies: store.replies });
  }

  if (method === "POST" && (path === "/api/bounces/scan" || path === "/api/replies/scan")) {
    const body = await readJsonBody(request);
    const sender = store.senders.find((s) => s.id === String(body.sender_id ?? ""));
    const cap = Number(sender?.daily_cap ?? 50);
    if (path === "/api/bounces/scan") {
      return jsonRes({ suppressed: 0, auto_paused: 0, scanned: cap });
    }
    return jsonRes({ replied: store.replies.length, auto_paused: 0, scanned: cap });
  }

  /* ----------------------------- experiments ---------------------------- */
  if (method === "GET" && path === "/api/experiments") {
    return jsonRes(store.experiments);
  }

  if (method === "POST" && path === "/api/experiments") {
    const body = await readJsonBody(request);
    const created = {
      ...body,
      id: nextId("exp"),
      created_at: new Date().toISOString(),
    };
    store.experiments.unshift(created);
    return jsonRes(created);
  }

  const expMatch = /^\/api\/experiments\/([^/]+)$/.exec(path);
  if (expMatch && (method === "PUT" || method === "PATCH")) {
    const id = decodeURIComponent(expMatch[1]);
    const body = await readJsonBody(request);
    const idx = store.experiments.findIndex((e) => e.id === id);
    if (idx === -1) return jsonRes({ error: "Experiment not found" }, 404);
    store.experiments[idx] = {
      ...store.experiments[idx],
      ...body,
      id,
      updated_at: new Date().toISOString(),
    };
    return jsonRes(store.experiments[idx]);
  }

  if (expMatch && method === "DELETE") {
    const id = decodeURIComponent(expMatch[1]);
    store.experiments = store.experiments.filter((e) => e.id !== id);
    return jsonRes({ ok: true, deleted: true, id });
  }

  /* ---------------------------- rotation pools -------------------------- */
  if (method === "GET" && path === "/api/rotation-pools") {
    return jsonRes(store.rotationPools);
  }

  if (method === "POST" && path === "/api/rotation-pools") {
    const body = await readJsonBody(request);
    const created = {
      id: nextId("pool"),
      name: String(body.name ?? "Untitled Pool"),
      strategy: String(body.strategy ?? "round_robin"),
      sender_ids: Array.isArray(body.sender_ids) ? body.sender_ids.map(String) : [],
      active: body.active !== false,
      last_sender_index: Number(body.last_sender_index ?? -1),
      total_sent: Number(body.total_sent ?? 0),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.rotationPools.unshift(created);
    return jsonRes(created);
  }

  const poolMatch = /^\/api\/rotation-pools\/([^/]+)$/.exec(path);
  if (poolMatch && (method === "PUT" || method === "PATCH")) {
    const id = decodeURIComponent(poolMatch[1]);
    const body = await readJsonBody(request);
    const idx = store.rotationPools.findIndex((p) => p.id === id);
    if (idx === -1) return jsonRes({ error: "Rotation pool not found" }, 404);
    store.rotationPools[idx] = {
      ...store.rotationPools[idx],
      ...body,
      id,
      updated_at: new Date().toISOString(),
    };
    return jsonRes(store.rotationPools[idx]);
  }

  if (poolMatch && method === "DELETE") {
    const id = decodeURIComponent(poolMatch[1]);
    store.rotationPools = store.rotationPools.filter((p) => p.id !== id);
    return jsonRes({ ok: true, deleted: true, id });
  }

  /* ------------------------------ seed lists ---------------------------- */
  if (method === "GET" && path === "/api/seed-lists") {
    return jsonRes(store.seedLists);
  }

  if (method === "POST" && path === "/api/seed-lists") {
    const body = await readJsonBody(request);
    const created = {
      id: nextId("seed"),
      name: String(body.name ?? "Seed List"),
      emails: Array.isArray(body.emails) ? body.emails.map(String) : [],
      active: body.active !== false,
      auto_cc: body.auto_cc !== false,
      total_seeded: Number(body.total_seeded ?? 0),
      created_at: new Date().toISOString(),
    };
    store.seedLists.unshift(created);
    return jsonRes(created);
  }

  const seedMatch = /^\/api\/seed-lists\/([^/]+)$/.exec(path);
  if (seedMatch && (method === "PUT" || method === "PATCH")) {
    const id = decodeURIComponent(seedMatch[1]);
    const body = await readJsonBody(request);
    const idx = store.seedLists.findIndex((s) => s.id === id);
    if (idx === -1) return jsonRes({ error: "Seed list not found" }, 404);
    store.seedLists[idx] = {
      ...store.seedLists[idx],
      ...body,
      id,
      updated_at: new Date().toISOString(),
    };
    return jsonRes(store.seedLists[idx]);
  }

  if (seedMatch && method === "DELETE") {
    const id = decodeURIComponent(seedMatch[1]);
    store.seedLists = store.seedLists.filter((s) => s.id !== id);
    return jsonRes({ ok: true, deleted: true, id });
  }

  /* ----------------------------- suppressions --------------------------- */
  if (method === "GET" && path === "/api/suppressions") {
    return jsonRes(store.suppressionEmails);
  }

  if (method === "POST" && path === "/api/suppressions") {
    const body = await readJsonBody(request);
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase();
    const rec = {
      id: nextId("sup"),
      email,
      reason: String(body.reason ?? "manual"),
      created: new Date().toISOString(),
    };
    store.suppressionEmails.unshift(rec);
    return jsonRes(rec);
  }

  const supDelMatch = /^\/api\/suppressions\/([^/]+)$/.exec(path);
  if (method === "DELETE" && supDelMatch) {
    const id = decodeURIComponent(supDelMatch[1]);
    store.suppressionEmails = store.suppressionEmails.filter((s) => s.id !== id);
    return jsonRes({ ok: true });
  }

  /* ------------------------------- settings ----------------------------- */
  if (method === "GET" && path === "/api/settings") {
    return jsonRes(store.settings);
  }

  if (method === "POST" && path === "/api/settings") {
    const body = await readJsonBody(request);
    store.settings = body;
    return jsonRes({ status: "saved" });
  }

  return jsonRes({ error: `Unknown endpoint ${method} ${path}` }, 404);
}
