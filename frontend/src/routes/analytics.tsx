import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  FileSpreadsheet,
  FileText,
  Flame,
  Hash,
  Inbox,
  Lightbulb,
  Mail,
  MessageSquare,
  MousePointerClick,
  Radar,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { AnalyticsExportModal } from "@/components/AnalyticsExportModal";
import { AgentIntelligenceHubPanel } from "@/components/AgentIntelligenceHubPanel";
import { AgentSchedulerPanel } from "@/components/AgentSchedulerPanel";
import { AgentStrategyPanel } from "@/components/AgentStrategyPanel";
import { AppShell } from "@/components/AppShell";
import { AnomalyDetectionPanel } from "@/components/AnomalyDetectionPanel";
import { CommandSummaryWidget } from "@/components/CommandSummaryWidget";
import { HelpTip } from "@/components/HelpTip";
import { OptimalSendTimePanel } from "@/components/OptimalSendTimePanel";
import { PerformanceMetricsPanel } from "@/components/PerformanceMetricsPanel";
import { PredictiveEngagementPanel } from "@/components/PredictiveEngagementPanel";
import { PredictiveRoiWidget } from "@/components/PredictiveRoiWidget";
import { ResourceMonitorWidget } from "@/components/ResourceMonitorWidget";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { SendTimeOptimizerWidget } from "@/components/SendTimeOptimizerWidget";
import { SmartSegmentSyncPanel } from "@/components/SmartSegmentSyncPanel";
import { Spinner } from "@/components/Spinner";
import { SystemActivityLogPanel } from "@/components/SystemActivityLogPanel";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { useCampaign } from "@/context/CampaignContext";
import { type AnalyticsExportPayload, type ExportFormat } from "@/lib/analyticsExport";
import { detectPerformanceAnomalies, loadAnomalyConfig } from "@/lib/anomalyDetection";
import { apiCall, getDataMode, type DataMode } from "@/lib/api";
import { analyzeOptimalSendTime, buildBaselineHistoricalEvents } from "@/lib/optimalSendTime";
import { errMsg, listSenders, type Sender } from "@/lib/senders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export const Route = createFileRoute("/analytics")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campaign Command Center — Income Engine" },
      {
        name: "description",
        content: "Monitor campaign conversion, hot leads, replies, and inbox health in real time.",
      },
      { property: "og:title", content: "Campaign Command Center — Income Engine" },
      {
        property: "og:description",
        content: "Monitor campaign conversion, hot leads, replies, and inbox health in real time.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalyticsPage,
});

type EventType = "open" | "click" | "reply";

interface TrackingEvent {
  type: EventType;
  email: string;
  time: string;
}

interface LeadActivity {
  email: string;
  opens: number;
  clicks: number;
  replies: number;
  latest: string;
  events: TrackingEvent[];
}

interface MaturityCohort {
  window: string;
  hours: number;
  eligible: number;
  opens: number;
  clicks: number;
  open_rate_pct: number;
  click_rate_pct: number;
  ctor_pct: number;
}

interface MaturityResponse {
  campaign_id: string;
  total_sent: number;
  total_opened: number;
  total_clicked: number;
  overall_open_rate_pct: number;
  overall_click_rate_pct: number;
  cohorts: MaturityCohort[];
  peak_window: string;
  recommendation: string;
  source?: string;
}

const EMPTY_MATURITY: MaturityResponse = {
  campaign_id: "",
  total_sent: 0,
  total_opened: 0,
  total_clicked: 0,
  overall_open_rate_pct: 0,
  overall_click_rate_pct: 0,
  cohorts: [
    {
      window: "2h",
      hours: 2,
      eligible: 0,
      opens: 0,
      clicks: 0,
      open_rate_pct: 0,
      click_rate_pct: 0,
      ctor_pct: 0,
    },
    {
      window: "6h",
      hours: 6,
      eligible: 0,
      opens: 0,
      clicks: 0,
      open_rate_pct: 0,
      click_rate_pct: 0,
      ctor_pct: 0,
    },
    {
      window: "12h",
      hours: 12,
      eligible: 0,
      opens: 0,
      clicks: 0,
      open_rate_pct: 0,
      click_rate_pct: 0,
      ctor_pct: 0,
    },
  ],
  peak_window: "—",
  recommendation:
    "Send your first wave to capture real 2h, 6h, and 12h engagement maturity benchmarks.",
  source: "live",
};

const DEFAULT_MATURITY: MaturityResponse = {
  campaign_id: "",
  total_sent: 64,
  total_opened: 39,
  total_clicked: 13,
  overall_open_rate_pct: 60.9,
  overall_click_rate_pct: 20.3,
  cohorts: [
    {
      window: "2h",
      hours: 2,
      eligible: 64,
      opens: 17,
      clicks: 4,
      open_rate_pct: 26.6,
      click_rate_pct: 6.3,
      ctor_pct: 23.5,
    },
    {
      window: "6h",
      hours: 6,
      eligible: 64,
      opens: 31,
      clicks: 9,
      open_rate_pct: 48.4,
      click_rate_pct: 14.1,
      ctor_pct: 29.0,
    },
    {
      window: "12h",
      hours: 12,
      eligible: 64,
      opens: 39,
      clicks: 13,
      open_rate_pct: 60.9,
      click_rate_pct: 20.3,
      ctor_pct: 33.3,
    },
  ],
  peak_window: "6h",
  recommendation:
    "Opens accelerate between 2h and 6h before settling around 12h. Wait 6h–12h after wave launch before choosing A/B winners.",
  source: "baseline",
};

const MOCK_EMAILS = Array.from(
  { length: 20 },
  (_, index) => `lead_${String(index + 1).padStart(2, "0")}@company-${(index % 7) + 1}.com`,
);

const MOCK_EVENTS: TrackingEvent[] = Array.from({ length: 50 }, (_, index) => {
  const type: EventType = index < 29 ? "open" : index < 43 ? "click" : "reply";
  return {
    type,
    email: MOCK_EMAILS[(index * 7 + (index > 28 ? 3 : 0)) % MOCK_EMAILS.length],
    time: new Date(Date.UTC(2026, 8, 24, 18, 40) - index * 11 * 60_000).toISOString(),
  };
});

const MOCK_SUPPRESSED = new Set([MOCK_EMAILS[2], MOCK_EMAILS[8], MOCK_EMAILS[15]]);

function unwrap(value: unknown): unknown {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: unknown }).data;
  }
  return value;
}

function normaliseEvents(value: unknown): TrackingEvent[] {
  const unwrapped = unwrap(value);
  const source = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped && typeof unwrapped === "object" && "events" in unwrapped
      ? (unwrapped as { events: unknown }).events
      : [];

  if (!Array.isArray(source)) return [];
  return source.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const rawType = String(row.type ?? row.event_type ?? "").toLowerCase();
    const type: EventType | null = rawType.includes("reply")
      ? "reply"
      : rawType.includes("click")
        ? "click"
        : rawType.includes("open")
          ? "open"
          : null;
    const email = String(row.email ?? row.email_hash ?? row.lead ?? "Unknown lead");
    if (!type) return [];
    return [{ type, email, time: String(row.time ?? row.timestamp ?? row.created_at ?? "") }];
  });
}

interface DailyMetricPoint {
  dateKey: string;
  label: string;
  opens: number;
  clicks: number;
  ctor: number;
}

function buildDailyTrend30(events: TrackingEvent[], isDemo: boolean): DailyMetricPoint[] {
  const now = new Date();
  const buckets = new Map<string, { label: string; opens: number; clicks: number }>();
  const orderedKeys: string[] = [];

  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset),
    );
    const dateKey = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    orderedKeys.push(dateKey);
    buckets.set(dateKey, { label, opens: 0, clicks: 0 });
  }

  if (isDemo) {
    // Deterministic 30-day baseline showing realistic open/click trajectory across 30 days
    orderedKeys.forEach((key, idx) => {
      const bucket = buckets.get(key);
      if (!bucket) return;
      const wave = Math.sin((idx / 29) * Math.PI * 3) * 4;
      const ramp = idx * 0.65;
      const opens = Math.max(8, Math.round(14 + ramp + wave + ((idx * 5) % 7)));
      const clicks = Math.max(2, Math.round(opens * (0.22 + (idx % 5) * 0.03)));
      bucket.opens = opens;
      bucket.clicks = clicks;
    });
  } else {
    for (const ev of events) {
      if (ev.type !== "open" && ev.type !== "click") continue;
      const parsed = new Date(ev.time);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = parsed.toISOString().slice(0, 10);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      if (ev.type === "open") bucket.opens += 1;
      if (ev.type === "click") bucket.clicks += 1;
    }
  }

  return orderedKeys.map((dateKey) => {
    const item = buckets.get(dateKey)!;
    const ctor = item.opens > 0 ? Math.round((item.clicks / item.opens) * 100) : 0;
    return {
      dateKey,
      label: item.label,
      opens: item.opens,
      clicks: item.clicks,
      ctor,
    };
  });
}

function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / 700, 1);
      setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      {shown.toLocaleString()}
      {suffix}
    </>
  );
}

function ConversionLine({ value }: { value: number }) {
  return (
    <div className="flex min-w-16 flex-1 items-center gap-2" aria-label={`${value}% conversion`}>
      <div className="h-px flex-1 bg-gradient-to-r from-[var(--color-border-subtle)] via-[var(--color-cyan)]/60 to-[var(--color-border-subtle)]" />
      <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">{value}%</span>
    </div>
  );
}

function FunnelNode({
  label,
  value,
  icon: Icon,
  tone,
  pulse = false,
}: {
  label: string;
  value: number;
  icon: ComponentType<{ className?: string }>;
  tone: string;
  pulse?: boolean;
}) {
  return (
    <div className="flex min-w-24 flex-col items-center text-center">
      <motion.div
        animate={
          pulse
            ? {
                boxShadow: ["0 0 0 0 currentColor", "0 0 0 9px transparent", "0 0 0 0 transparent"],
              }
            : undefined
        }
        transition={pulse ? { duration: 2.2, repeat: Infinity, ease: "easeOut" } : undefined}
        className={`flex h-12 w-12 items-center justify-center rounded-full border bg-[var(--color-bg-primary)] ${tone}`}
      >
        <Icon className="h-5 w-5" />
      </motion.div>
      <div className="mt-3 text-xs text-[var(--color-text-secondary)]">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold">
        <CountUp value={value} />
      </div>
    </div>
  );
}

function ProgressRing({ progress }: { progress: number }) {
  return (
    <div className="relative h-24 w-24" role="progressbar" aria-valuenow={progress}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="var(--color-border-subtle)"
          strokeWidth="7"
        />
        <motion.circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="var(--color-cyan)"
          strokeWidth="7"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray="1"
          animate={{ strokeDashoffset: 1 - progress / 100 }}
          transition={{ duration: 0.35 }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-sm text-[var(--color-cyan)]">
        {progress}%
      </span>
    </div>
  );
}

function AnalyticsPage() {
  const { state, setState } = useCampaign();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const isDemo = dataMode === "demo";
  const [campaignId, setCampaignId] = useState(state.jobId || "");
  const [events, setEvents] = useState<TrackingEvent[]>(() =>
    getDataMode() === "demo" ? MOCK_EVENTS : [],
  );
  const [loading, setLoading] = useState(false);
  const [senders, setSenders] = useState<Sender[]>([]);
  const [senderId, setSenderId] = useState("");
  const [scanning, setScanning] = useState<"bounces" | "replies" | null>(null);
  const [scanProgress, setScanProgress] = useState(0);
  const [trendMode, setTrendMode] = useState<"area" | "bar">("area");
  const [showOpens, setShowOpens] = useState(true);
  const [showClicks, setShowClicks] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportInitialFormat, setExportInitialFormat] = useState<ExportFormat>("pdf");
  const [focusView, setFocusView] = useState<
    "overview" | "intelligence" | "revenue" | "funnel" | "system"
  >("overview");

  const [maturity, setMaturity] = useState<MaturityResponse>(() =>
    getDataMode() === "demo" ? DEFAULT_MATURITY : EMPTY_MATURITY,
  );
  const [maturityLoading, setMaturityLoading] = useState(false);
  const campaignIdRef = useRef(campaignId);
  campaignIdRef.current = campaignId;

  const loadMaturity = useCallback(async (cid: string, modeOverride?: DataMode) => {
    const mode = modeOverride ?? getDataMode();
    if (mode === "demo") {
      setMaturity(DEFAULT_MATURITY);
      return;
    }
    setMaturityLoading(true);
    try {
      const qs = cid.trim() ? `?campaign_id=${encodeURIComponent(cid.trim())}` : "";
      const res = await apiCall<MaturityResponse>("GET", `/api/analytics/maturity${qs}`);
      if (res && Array.isArray(res.cohorts) && res.cohorts.length > 0 && res.total_sent > 0) {
        setMaturity(res);
      } else {
        setMaturity({
          ...EMPTY_MATURITY,
          campaign_id: cid.trim(),
          recommendation: res?.recommendation || EMPTY_MATURITY.recommendation,
        });
      }
    } catch {
      setMaturity(EMPTY_MATURITY);
    } finally {
      setMaturityLoading(false);
    }
  }, []);

  const fetchLiveTracking = useCallback(
    async (cid: string, notifyOnEmpty = false) => {
      const mode = getDataMode();
      if (mode === "demo") {
        setEvents(MOCK_EVENTS);
        setMaturity(DEFAULT_MATURITY);
        return;
      }
      setLoading(true);
      try {
        void loadMaturity(cid, "live");
        const target = cid.trim() || "all";
        const result = await apiCall<unknown>("GET", `/api/tracking/${encodeURIComponent(target)}`);
        const liveEvents = normaliseEvents(result).sort((a, b) => b.time.localeCompare(a.time));
        setEvents(liveEvents);
        if (liveEvents.length === 0 && notifyOnEmpty) {
          toast.info("No live tracking events found yet — metrics are at 0.");
        }
      } catch (error) {
        setEvents([]);
        if (notifyOnEmpty) {
          toast.error(errMsg(error));
        }
      } finally {
        setLoading(false);
      }
    },
    [loadMaturity],
  );

  useEffect(() => {
    const syncAndLoad = () => {
      const nextMode = getDataMode();
      setDataMode(nextMode);
      if (nextMode === "demo") {
        setEvents(MOCK_EVENTS);
        setMaturity(DEFAULT_MATURITY);
      } else {
        setEvents([]);
        setMaturity(EMPTY_MATURITY);
        void fetchLiveTracking(campaignIdRef.current, false);
      }
      listSenders()
        .then(setSenders)
        .catch(() => setSenders([]));
    };

    syncAndLoad();
    window.addEventListener("ie-data-mode-change", syncAndLoad);
    window.addEventListener("ie-api-base-change", syncAndLoad);
    return () => {
      window.removeEventListener("ie-data-mode-change", syncAndLoad);
      window.removeEventListener("ie-api-base-change", syncAndLoad);
    };
  }, [fetchLiveTracking]);

  useEffect(() => {
    if (!scanning) return;
    const timer = window.setInterval(() => {
      setScanProgress((value) => Math.min(value + Math.ceil((92 - value) / 7), 92));
    }, 260);
    return () => window.clearInterval(timer);
  }, [scanning]);

  const load = async () => {
    if (getDataMode() === "demo") {
      setEvents(MOCK_EVENTS);
      toast.info("Practice Mode active — showing sample campaign events.");
      return;
    }
    await fetchLiveTracking(campaignId, true);
  };

  const leads = useMemo(() => {
    const grouped = new Map<string, LeadActivity>();
    events.forEach((event) => {
      const current = grouped.get(event.email) ?? {
        email: event.email,
        opens: 0,
        clicks: 0,
        replies: 0,
        latest: event.time,
        events: [],
      };
      current[`${event.type}s` as "opens" | "clicks" | "replies"] += 1;
      current.latest = current.latest > event.time ? current.latest : event.time;
      current.events.push(event);
      grouped.set(event.email, current);
    });
    return [...grouped.values()].sort((a, b) => b.latest.localeCompare(a.latest));
  }, [events]);

  const opens = events.filter((event) => event.type === "open").length;
  const clicks = events.filter((event) => event.type === "click").length;
  const replies = events.filter((event) => event.type === "reply").length;
  const liveTrackedSent = Math.max(maturity.total_sent || 0, leads.length);
  const sent = isDemo ? Math.max(64, leads.length * 4, opens + clicks + replies) : liveTrackedSent;
  const delivered = isDemo ? Math.max(opens + clicks + replies, Math.round(sent * 0.94)) : sent;
  const uniqueOpened = leads.filter((lead) => lead.opens > 0).length;
  const uniqueClicked = leads.filter((lead) => lead.clicks > 0).length;
  const uniqueReplied = leads.filter((lead) => lead.replies > 0).length;
  const funnel = [sent, delivered, uniqueOpened, uniqueClicked, uniqueReplied];
  const conversion = (from: number, to: number) => (from > 0 ? Math.round((to / from) * 100) : 0);
  const openRate = sent > 0 ? (uniqueOpened / sent) * 100 : 0;
  const clickRate = uniqueOpened > 0 ? (uniqueClicked / uniqueOpened) * 100 : 0;
  const replyRate = sent > 0 ? (uniqueReplied / sent) * 100 : 0;

  const cpaPayout = Math.max(0, Number(state.offerPayout) || 0);
  const estimatedConversions = isDemo
    ? Math.max(1, Math.round(uniqueReplied * 0.45))
    : uniqueReplied > 0
      ? Math.round(uniqueReplied * 0.45)
      : 0;
  const projectedCpaRevenue = Math.round(estimatedConversions * cpaPayout * 100) / 100;
  const estimatedSendCost = isDemo
    ? Math.max(18, Math.round(sent * 0.35))
    : sent > 0
      ? Math.max(1, Math.round(sent * 0.35))
      : 0;
  const estimatedRoiPct =
    estimatedSendCost > 0 && sent > 0
      ? Math.round(((projectedCpaRevenue - estimatedSendCost) / estimatedSendCost) * 100)
      : 0;
  const activePipelineValue = Math.round(uniqueClicked * cpaPayout * 0.25 * 100) / 100;
  const conversionRate = uniqueClicked > 0 ? (estimatedConversions / uniqueClicked) * 100 : 0;

  const recommendation =
    !isDemo && sent === 0 && events.length === 0
      ? {
          icon: Clock,
          title: "Awaiting First Campaign Wave",
          text: "No live opens, clicks, or replies logged yet. Send your first wave in Step 4 to start tracking real engagement.",
          tone: "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)]",
        }
      : uniqueReplied > 5
        ? {
            icon: Flame,
            title: "Hot Campaign",
            text: "You have active conversations. Action: Go to your inbox and follow up on interested leads!",
            tone: "border-[var(--color-success)]/35 bg-[var(--color-success)]/10 text-[var(--color-success)]",
          }
        : uniqueOpened > 0 && clickRate >= 20 && uniqueReplied === 0
          ? {
              icon: Target,
              title: "High Interest, No Replies",
              text: "Leads are clicking but not replying yet. Action: Test a proof or urgency angle on Day 5.",
              tone: "border-[var(--color-cyan)]/35 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]",
            }
          : {
              icon: Lightbulb,
              title: "Low Open Rate",
              text: "Your subject lines might be landing in promotions or feel too generic. Action: Test a new curiosity angle on Day 3.",
              tone: "border-[var(--color-gold)]/35 bg-[var(--color-gold)]/10 text-[var(--color-gold)]",
            };

  const trend = useMemo(() => {
    const slots = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
      label: `${index * 3}h`,
      activity: 0,
    }));
    events.forEach((_, index) => {
      slots[index % slots.length].activity += 1;
    });
    return slots;
  }, [events]);

  const dailyTrend30 = useMemo(() => buildDailyTrend30(events, isDemo), [events, isDemo]);
  const total30Opens = useMemo(
    () => dailyTrend30.reduce((sum, d) => sum + d.opens, 0),
    [dailyTrend30],
  );
  const total30Clicks = useMemo(
    () => dailyTrend30.reduce((sum, d) => sum + d.clicks, 0),
    [dailyTrend30],
  );
  const ctor30 = total30Opens > 0 ? Math.round((total30Clicks / total30Opens) * 100) : 0;
  const peakDay = useMemo(
    () =>
      total30Opens === 0 && total30Clicks === 0
        ? { label: "—", opens: 0, clicks: 0 }
        : dailyTrend30.reduce(
            (best, cur) => (cur.opens + cur.clicks > best.opens + best.clicks ? cur : best),
            dailyTrend30[0] ?? { label: "—", opens: 0, clicks: 0 },
          ),
    [dailyTrend30, total30Opens, total30Clicks],
  );

  const exportPayload: Omit<AnalyticsExportPayload, "reportTitle" | "stakeholderNotes"> = useMemo(
    () => ({
      campaignId,
      campaignLabel: campaignId.trim()
        ? `Campaign ${campaignId.trim()}`
        : isDemo
          ? "Practice Mode Baseline"
          : "Live Campaign",
      dataSource: isDemo ? "Practice Mode Baseline" : "Live Campaign",
      generatedAt: new Date().toISOString(),
      recommendation: {
        title: recommendation.title,
        text: recommendation.text,
      },
      funnel: {
        sent,
        delivered,
        uniqueOpened,
        uniqueClicked,
        uniqueReplied,
        totalOpens: opens,
        totalClicks: clicks,
        totalReplies: replies,
        deliveryRatePct: conversion(sent, delivered),
        openRatePct: openRate,
        clickIntentPct: clickRate,
        ctor30Pct: ctor30,
        replyRatePct: sent > 0 ? (uniqueReplied / sent) * 100 : 0,
      },
      peakDay,
      dailyTrend30,
      anomalySummary: detectPerformanceAnomalies(dailyTrend30, loadAnomalyConfig()),
      optimalSendWindow: analyzeOptimalSendTime(isDemo ? buildBaselineHistoricalEvents() : events, {
        goal: "balanced",
        timezone: "local",
      }),
      leads: leads.map((lead) => ({
        email: lead.email,
        opens: lead.opens,
        clicks: lead.clicks,
        replies: lead.replies,
        latest: lead.latest,
        isHot: lead.opens > 2 || lead.clicks > 1,
        isAutoPaused: (isDemo && MOCK_SUPPRESSED.has(lead.email)) || lead.replies > 0,
      })),
    }),
    [
      campaignId,
      isDemo,
      recommendation.title,
      recommendation.text,
      sent,
      delivered,
      uniqueOpened,
      uniqueClicked,
      uniqueReplied,
      opens,
      clicks,
      replies,
      openRate,
      clickRate,
      ctor30,
      peakDay,
      dailyTrend30,
      events,
      leads,
    ],
  );

  const openExportModal = (preferredFormat: ExportFormat) => {
    setExportInitialFormat(preferredFormat);
    setExportOpen(true);
  };

  const scan = async (kind: "bounces" | "replies") => {
    if (!senderId) {
      toast.error("Select a sender before starting a scan.");
      return;
    }
    setScanning(kind);
    setScanProgress(8);
    try {
      const result = unwrap(
        await apiCall<unknown>("POST", `/api/${kind}/scan`, { sender_id: senderId }),
      );
      const row = result && typeof result === "object" ? (result as Record<string, unknown>) : {};
      const paused = Number(row.auto_paused ?? row.paused ?? row.replied ?? 0);
      const suppressed = Number(row.suppressed ?? row.bounces ?? row.bounce_count ?? 0);
      setScanProgress(100);
      toast.success(
        `✅ Scan Complete. Auto-paused ${paused} leads, suppressed ${suppressed} bounces.`,
      );
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      window.setTimeout(() => {
        setScanning(null);
        setScanProgress(0);
      }, 500);
    }
  };

  return (
    <AppShell title="Step 5 — See Results">
      <TooltipProvider delayDuration={200}>
        <div className="mx-auto max-w-[1500px] space-y-5">
          <WorkflowProgress currentStep={5} />
          <SectionAudioExplainer sectionId="analytics" />

          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between"
          >
            <div>
              <div className="mb-1.5 flex items-center gap-2 font-mono text-xs text-[var(--color-cyan)]">
                <Activity className="h-3.5 w-3.5" /> Live Campaign Results
              </div>
              <h2 className="font-display text-2xl lg:text-3xl font-semibold">
                See how your emails are doing
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-[var(--color-text-secondary)]">
                Check who opened, clicked, or replied, and see what simple action to take next.
              </p>
            </div>
            <div className="flex w-full max-w-2xl flex-wrap items-center gap-2 sm:flex-nowrap">
              <div className="relative min-w-[180px] flex-1">
                <Hash
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <Input
                  value={campaignId}
                  onChange={(event) => setCampaignId(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && load()}
                  placeholder="Campaign ID (optional)"
                  className="h-10 w-full bg-[var(--color-bg-elevated)] pl-8"
                />
              </div>
              <HelpTip
                label="Campaign ID"
                text="Paste a specific campaign ID here to look up its saved numbers, or leave as-is for the current run."
              />
              <Button
                onClick={load}
                disabled={loading || !campaignId.trim()}
                className="h-10 shrink-0 whitespace-nowrap"
              >
                {loading ? <Spinner /> : <Search />} Load
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => openExportModal("csv")}
                className="h-10 shrink-0 whitespace-nowrap"
                title="Download report as spreadsheet (CSV)"
              >
                <FileSpreadsheet className="h-4 w-4 text-[var(--color-success)]" /> CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => openExportModal("pdf")}
                className="h-10 shrink-0 whitespace-nowrap"
                title="Download report as PDF"
              >
                <FileText className="h-4 w-4 text-[var(--color-cyan)]" /> PDF
              </Button>
            </div>
          </motion.div>

          <div
            role="tablist"
            aria-label="Results Sections"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-1.5 font-sans text-xs"
          >
            {(
              [
                { id: "overview", label: "Overview", icon: Eye },
                { id: "intelligence", label: "AI Insights", icon: Bot },
                { id: "revenue", label: "Money & Forecasts", icon: Coins },
                { id: "funnel", label: "Send Timing & Hot Leads", icon: Clock },
                { id: "system", label: "Logs & Health", icon: ShieldCheck },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={focusView === tab.id}
                  onClick={() => setFocusView(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    focusView === tab.id
                      ? "bg-[var(--color-gold)] text-[#0f1117] font-semibold"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {focusView === "overview" && (
            <>
              <CommandSummaryWidget />

              {/* 4 Key Numbers */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4">
                  <div className="flex items-center justify-between font-sans text-xs text-[var(--color-text-secondary)]">
                    <span>Est. Earnings</span>
                    <Coins className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-gold)] tabular-nums">
                    $
                    {projectedCpaRevenue.toLocaleString(undefined, {
                      minimumFractionDigits: projectedCpaRevenue % 1 !== 0 ? 2 : 0,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                    {estimatedConversions} est. actions × $
                    {cpaPayout.toLocaleString(undefined, {
                      minimumFractionDigits: cpaPayout % 1 !== 0 ? 2 : 0,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4">
                  <div className="flex items-center justify-between font-sans text-xs text-[var(--color-text-secondary)]">
                    <span>Active Leads Value</span>
                    <Flame className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-cyan)] tabular-nums">
                    $
                    {activePipelineValue.toLocaleString(undefined, {
                      minimumFractionDigits: activePipelineValue % 1 !== 0 ? 2 : 0,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                    From {uniqueClicked} people who clicked
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4">
                  <div className="flex items-center justify-between font-sans text-xs text-[var(--color-text-secondary)]">
                    <span>Estimated Return</span>
                    <TrendingUp
                      className="h-3.5 w-3.5 text-[var(--color-success)]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-success)] tabular-nums">
                    {sent > 0 && estimatedSendCost > 0
                      ? `${estimatedRoiPct >= 0 ? "+" : ""}${estimatedRoiPct.toLocaleString()}%`
                      : "—"}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                    Est. cost ${estimatedSendCost.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4">
                  <div className="flex items-center justify-between font-sans text-xs text-[var(--color-text-secondary)]">
                    <span>People Who Replied</span>
                    <MessageSquare
                      className="h-3.5 w-3.5 text-[var(--color-purple)]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-text-primary)] tabular-nums">
                    {uniqueReplied} ({conversion(uniqueOpened, uniqueReplied)}%)
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                    Of {uniqueOpened} people who opened
                  </div>
                </div>
              </div>

              {/* 1 Clear Next Step Box */}
              <motion.section
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 }}
                className={`flex items-start gap-4 rounded-lg border px-5 py-4 ${recommendation.tone}`}
              >
                <div className="mt-0.5 rounded-md border border-current/20 bg-current/10 p-2">
                  <recommendation.icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-semibold">{recommendation.title}</span>
                    <span className="font-mono text-[11px] opacity-80">· Suggested Next Step</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--color-text-primary)]">
                    {recommendation.text}
                  </p>
                </div>
                <Link
                  to="/agent"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-current/30 bg-current/10 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-current/20"
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>Ask AI to Help</span>
                </Link>
              </motion.section>

              {/* Simple Journey Funnel */}
              <motion.section
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12 }}
                className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5"
              >
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-semibold">Email Journey</h3>
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                      How many people moved through each step
                    </p>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-text-secondary)]">
                    <span
                      className={`h-2 w-2 rounded-full ${isDemo ? "bg-[var(--color-gold)]" : "animate-pulse bg-[var(--color-success)]"}`}
                    />
                    {isDemo ? "Sample preview data" : "Live campaign data"}
                  </div>
                </div>
                <div className="overflow-x-auto pb-2">
                  <div className="flex min-w-[790px] items-start">
                    <FunnelNode
                      label="Sent"
                      value={funnel[0]}
                      icon={Send}
                      tone="border-[var(--color-purple)]/50 text-[var(--color-purple)]"
                    />
                    <ConversionLine value={conversion(funnel[0], funnel[1])} />
                    <FunnelNode
                      label="Delivered"
                      value={funnel[1]}
                      icon={CheckCircle2}
                      tone="border-[var(--color-text-secondary)]/60 text-[var(--color-text-primary)]"
                    />
                    <ConversionLine value={conversion(funnel[1], funnel[2])} />
                    <FunnelNode
                      label="Opened"
                      value={funnel[2]}
                      icon={Eye}
                      tone="border-[var(--color-success)]/60 text-[var(--color-success)]"
                    />
                    <ConversionLine value={conversion(funnel[2], funnel[3])} />
                    <FunnelNode
                      label="Clicked"
                      value={funnel[3]}
                      icon={MousePointerClick}
                      tone="border-[var(--color-cyan)]/60 text-[var(--color-cyan)]"
                    />
                    <ConversionLine value={conversion(funnel[3], funnel[4])} />
                    <FunnelNode
                      label="Replied"
                      value={funnel[4]}
                      icon={MessageSquare}
                      tone="border-[var(--color-gold)]/70 text-[var(--color-gold)]"
                      pulse
                    />
                  </div>
                </div>
              </motion.section>

              {/* Engagement Maturity Cohorts (2h / 6h / 12h) */}
              <motion.section
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14 }}
                aria-label="Engagement Maturity Cohorts"
                className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 overflow-hidden"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-5 py-4 border-b border-[var(--color-border-subtle)]">
                  <div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
                      <h3 className="font-display font-semibold">
                        Engagement Maturity (2h / 6h / 12h)
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                      Cumulative open and click curve measured at 2, 6, and 12 hours after send
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                    <span>Peak window: {maturity.peak_window}</span>
                    <span aria-hidden="true">·</span>
                    <span>{maturity.total_sent.toLocaleString()} tracked sends</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {maturity.source === "live"
                        ? "Live cohort timestamps"
                        : "Representative curve"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)]">
                  {maturity.cohorts.map((cohort) => {
                    const isPeak = cohort.window === maturity.peak_window;
                    return (
                      <div key={cohort.window} className="px-5 py-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                            {cohort.hours} Hours Post-Send
                          </span>
                          <span
                            className={`font-mono text-xs ${
                              isPeak
                                ? "text-[var(--color-gold)] font-medium"
                                : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {isPeak ? "Peak velocity" : `${cohort.window} mark`}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-3">
                          <div>
                            <div className="text-[11px] text-[var(--color-text-secondary)]">
                              Open Rate
                            </div>
                            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--color-success)]">
                              {maturityLoading ? "—" : `${cohort.open_rate_pct}%`}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[var(--color-text-secondary)]">
                              Click Rate
                            </div>
                            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--color-cyan)]">
                              {maturityLoading ? "—" : `${cohort.click_rate_pct}%`}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[var(--color-text-secondary)]">
                              CTOR
                            </div>
                            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--color-text-primary)]">
                              {maturityLoading ? "—" : `${cohort.ctor_pct}%`}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 h-1.5 w-full rounded-sm bg-[var(--color-bg-elevated)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--color-cyan)] transition-all duration-300"
                            style={{
                              width: `${Math.min(100, Math.max(2, cohort.open_rate_pct))}%`,
                            }}
                          />
                        </div>

                        <div className="mt-2 font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                          {cohort.opens.toLocaleString()} opens · {cohort.clicks.toLocaleString()}{" "}
                          clicks of {cohort.eligible.toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="px-5 py-3 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/45 text-xs text-[var(--color-text-secondary)]">
                  {maturity.recommendation}
                </div>
              </motion.section>

              <SendTimeOptimizerWidget
                niche={state.offerNiche}
                isDemo={isDemo}
                liveEvents={events}
                maturity={maturity}
                appliedDay={state.recommendedLaunchDay}
                appliedHour={state.recommendedLaunchHour}
                appliedTimezone={state.recommendedLaunchTimezone}
                onApplySchedule={({ day, hour, timezoneName }) =>
                  setState((s) => ({
                    ...s,
                    recommendedLaunchDay: day,
                    recommendedLaunchHour: hour,
                    recommendedLaunchTimezone: timezoneName,
                  }))
                }
              />
            </>
          )}

          {focusView === "intelligence" && (
            <div className="space-y-5">
              <AgentIntelligenceHubPanel />
              <AgentStrategyPanel
                openRate={openRate}
                clickRate={clickRate}
                replyRate={replyRate}
                conversionRate={conversionRate}
                roiPct={estimatedRoiPct}
                campaignId={campaignId}
              />
              <AnomalyDetectionPanel
                dailyTrend30={dailyTrend30}
                campaignId={campaignId}
                isLiveCampaign={!isDemo}
              />
            </div>
          )}

          {focusView === "revenue" && (
            <div className="space-y-5">
              <motion.section
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5"
              >
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-gold)]">
                      <Coins className="h-3.5 w-3.5" /> Money &amp; Return Summary
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                      {state.offerName
                        ? `Current offer: ${state.offerName} ($${cpaPayout.toLocaleString()} / ${state.offerType || "action"})`
                        : cpaPayout > 0
                          ? `Based on $${cpaPayout.toLocaleString()} per ${state.offerType || "action"}`
                          : "Select an offer in Step 1 to calculate live CPA projections"}
                    </p>
                  </div>
                  <Link
                    to="/agent"
                    className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-3.5 text-xs font-medium text-[var(--color-cyan)] transition hover:bg-[var(--color-cyan)]/20"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Open Profit Simulator
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </motion.section>
              <PerformanceMetricsPanel
                dailyTrend30={dailyTrend30}
                cpaPayout={cpaPayout}
                openRate={openRate}
                clickRate={clickRate}
                replyRate={replyRate}
                isDemo={isDemo}
              />
              <PredictiveRoiWidget
                dailyTrend30={dailyTrend30}
                openRate={openRate}
                clickRate={clickRate}
                isDemo={isDemo}
              />
              <PredictiveEngagementPanel historicalOpenRate={openRate} isLiveCampaign={!isDemo} />
            </div>
          )}

          {focusView === "funnel" && (
            <div className="space-y-5">
              <SmartSegmentSyncPanel
                leads={leads}
                campaignId={campaignId}
                isLiveCampaign={!isDemo}
              />
              <SendTimeOptimizerWidget
                niche={state.offerNiche}
                isDemo={isDemo}
                liveEvents={events}
                maturity={maturity}
                appliedDay={state.recommendedLaunchDay}
                appliedHour={state.recommendedLaunchHour}
                appliedTimezone={state.recommendedLaunchTimezone}
                onApplySchedule={({ day, hour, timezoneName }) =>
                  setState((s) => ({
                    ...s,
                    recommendedLaunchDay: day,
                    recommendedLaunchHour: hour,
                    recommendedLaunchTimezone: timezoneName,
                  }))
                }
              />
              <OptimalSendTimePanel events={events} isLiveCampaign={!isDemo} />
              <AgentSchedulerPanel campaignId={campaignId} />
            </div>
          )}

          {focusView === "system" && (
            <div className="space-y-5">
              <SystemActivityLogPanel />
              <ResourceMonitorWidget />
            </div>
          )}

          {focusView === "overview" && (
            <>
              <motion.section
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.17 }}
                className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5"
              >
                <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h3 className="font-display font-semibold">30-Day Email Performance Trend</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                      <span>
                        {isDemo ? "Representative 30-day baseline" : "Live campaign 30-day window"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--color-success)]">
                        {total30Opens.toLocaleString()} opens
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--color-cyan)]">
                        {total30Clicks.toLocaleString()} clicks
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ctor30}% click-to-open</span>
                      <span aria-hidden="true">·</span>
                      <span>Peak: {peakDay.label}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-3 font-mono text-xs">
                      <button
                        type="button"
                        onClick={() => setShowOpens((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors whitespace-nowrap shrink-0 ${
                          showOpens
                            ? "border-[var(--color-success)]/50 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                            : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                        }`}
                      >
                        <span className="h-2 w-2 rounded-xs bg-[var(--color-success)]" />
                        Opens
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowClicks((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors whitespace-nowrap shrink-0 ${
                          showClicks
                            ? "border-[var(--color-cyan)]/50 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]"
                            : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                        }`}
                      >
                        <span className="h-2 w-2 rounded-xs bg-[var(--color-cyan)]" />
                        Clicks
                      </button>
                    </div>

                    <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                      {(
                        [
                          { key: "area", label: "Trend", icon: TrendingUp },
                          { key: "bar", label: "Daily Bars", icon: BarChart3 },
                        ] as const
                      ).map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setTrendMode(m.key)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              trendMode === m.key
                                ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                                : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="h-64 w-full" aria-label="30-day daily email opens and clicks chart">
                  <ResponsiveContainer width="100%" height="100%">
                    {trendMode === "area" ? (
                      <AreaChart
                        data={dailyTrend30}
                        margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="opensFill30" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--color-success)" stopOpacity={0.32} />
                            <stop
                              offset="100%"
                              stopColor="var(--color-success)"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                          <linearGradient id="clicksFill30" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--color-cyan)" stopOpacity={0.34} />
                            <stop offset="100%" stopColor="var(--color-cyan)" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          stroke="var(--color-border-subtle)"
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          interval={4}
                          tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                          axisLine={{ stroke: "var(--color-border-subtle)" }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          width={36}
                          tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <ChartTooltip
                          contentStyle={{
                            background: "var(--color-bg-elevated)",
                            border: "1px solid var(--color-border-subtle)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            fontFamily: "var(--font-mono)",
                          }}
                        />
                        {showOpens && (
                          <Area
                            type="monotone"
                            dataKey="opens"
                            name="Email Opens"
                            stroke="var(--color-success)"
                            fill="url(#opensFill30)"
                            strokeWidth={2}
                          />
                        )}
                        {showClicks && (
                          <Area
                            type="monotone"
                            dataKey="clicks"
                            name="Email Clicks"
                            stroke="var(--color-cyan)"
                            fill="url(#clicksFill30)"
                            strokeWidth={2}
                          />
                        )}
                      </AreaChart>
                    ) : (
                      <BarChart
                        data={dailyTrend30}
                        margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid
                          stroke="var(--color-border-subtle)"
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          interval={4}
                          tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                          axisLine={{ stroke: "var(--color-border-subtle)" }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          width={36}
                          tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <ChartTooltip
                          contentStyle={{
                            background: "var(--color-bg-elevated)",
                            border: "1px solid var(--color-border-subtle)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            fontFamily: "var(--font-mono)",
                          }}
                        />
                        {showOpens && (
                          <Bar
                            dataKey="opens"
                            name="Email Opens"
                            fill="var(--color-success)"
                            radius={[2, 2, 0, 0]}
                          />
                        )}
                        {showClicks && (
                          <Bar
                            dataKey="clicks"
                            name="Email Clicks"
                            fill="var(--color-cyan)"
                            radius={[2, 2, 0, 0]}
                          />
                        )}
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </motion.section>
            </>
          )}

          {focusView === "overview" && (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <motion.section
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="min-w-0 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/75 backdrop-blur-xl"
              >
                <div className="flex flex-col gap-4 border-b border-[var(--color-border-subtle)] p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Radar className="h-4 w-4 text-[var(--color-cyan)]" />
                      <h3 className="font-display font-semibold">Interested People</h3>
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                      {leads.length} people interacted · {events.length} actions
                    </p>
                  </div>
                  <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                    <span>
                      <strong className="mr-1 text-[var(--color-success)]">
                        <CountUp value={opens} />
                      </strong>
                      opens
                    </span>
                    <span>
                      <strong className="mr-1 text-[var(--color-cyan)]">
                        <CountUp value={clicks} />
                      </strong>
                      clicks
                    </span>
                    <span>
                      <strong className="mr-1 text-[var(--color-gold)]">
                        <CountUp value={replies} />
                      </strong>
                      replies
                    </span>
                  </div>
                </div>
                <div className="max-h-[670px] space-y-2 overflow-y-auto p-3 sm:p-4">
                  {leads.length === 0 ? (
                    <div className="py-20 text-center text-sm text-[var(--color-text-secondary)]">
                      <Inbox className="mx-auto mb-4 h-10 w-10 text-[var(--color-text-secondary)]" />
                      <p>No interactions yet — send your first wave</p>
                    </div>
                  ) : (
                    leads.map((lead, index) => {
                      const isHot = lead.opens > 2 || lead.clicks > 1;
                      const isPaused =
                        (isDemo && MOCK_SUPPRESSED.has(lead.email)) || lead.replies > 0;
                      return (
                        <motion.article
                          key={lead.email}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: Math.min(index * 0.035, 0.35) }}
                          className="group grid gap-3 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4 transition-colors hover:border-[var(--color-cyan)]/35 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-mono text-xs text-[var(--color-text-primary)]">
                                {lead.email}
                              </span>
                              {isHot && (
                                <span className="font-mono text-[11px] font-semibold text-[var(--color-gold)]">
                                  · Hot Lead
                                </span>
                              )}
                              {isPaused && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="cursor-help font-mono text-[11px] text-[var(--color-success)]">
                                      · Replied (Paused)
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent className="max-w-64 bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]">
                                    This person already replied. No more automatic follow-ups will
                                    be sent.
                                  </TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                            <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                              Latest signal{" "}
                              {lead.latest ? new Date(lead.latest).toLocaleString() : "just now"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Signal
                              icon={Eye}
                              value={lead.opens}
                              label="opens"
                              tone="text-[var(--color-success)]"
                            />
                            <Signal
                              icon={MousePointerClick}
                              value={lead.clicks}
                              label="clicks"
                              tone="text-[var(--color-cyan)]"
                            />
                            <Signal
                              icon={MessageSquare}
                              value={lead.replies}
                              label="replies"
                              tone="text-[var(--color-gold)]"
                            />
                          </div>
                        </motion.article>
                      );
                    })
                  )}
                </div>
              </motion.section>

              <aside className="space-y-5">
                <motion.section
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.25 }}
                  className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5 backdrop-blur-xl"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[var(--color-success)]" />
                    <h3 className="font-display font-semibold">Inbox health</h3>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[var(--color-text-secondary)]">
                    Protect deliverability by finding bounces and stopping follow-ups to leads who
                    replied.
                  </p>
                  <div className="mt-5">
                    <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                      <span>Sender to inspect</span>
                      <HelpTip
                        label="Sender to inspect"
                        text="Choose which email account you want to check for bounced messages or new replies."
                      />
                    </div>
                    <Select value={senderId} onValueChange={setSenderId}>
                      <SelectTrigger className="bg-[var(--color-bg-primary)]">
                        <span className="inline-flex items-center gap-2 truncate">
                          <Mail
                            className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          />
                          <SelectValue placeholder="Select sender" />
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        {senders.map((sender) => (
                          <SelectItem key={sender.id} value={sender.id}>
                            {sender.label || sender.from_email || sender.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {scanning ? (
                    <div className="mt-6 flex flex-col items-center rounded-md border border-[var(--color-cyan)]/20 bg-[var(--color-cyan)]/5 py-6">
                      <ProgressRing progress={scanProgress} />
                      <div className="mt-3 text-sm font-medium">Scanning {scanning}…</div>
                      <div className="mt-1 text-xs text-[var(--color-text-secondary)]">
                        Checking message signals securely
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 grid gap-2">
                      <Button
                        variant="outline"
                        onClick={() => scan("bounces")}
                        disabled={!senderId}
                      >
                        <RefreshCw /> Scan for Bounces
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => scan("replies")}
                        disabled={!senderId}
                      >
                        <MessageSquare /> Scan for Replies
                      </Button>
                    </div>
                  )}
                  <div className="mt-4 flex items-center gap-2 border-t border-[var(--color-border-subtle)] pt-4 text-xs text-[var(--color-text-secondary)]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success)]" /> Automation
                    safeguards active
                  </div>
                </motion.section>

                <motion.section
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.32 }}
                  className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-display text-sm font-semibold">Signal velocity</div>
                      <div className="mt-1 text-xs text-[var(--color-text-secondary)]">
                        Activity across 24 hours
                      </div>
                    </div>
                    <TrendingUp className="h-4 w-4 text-[var(--color-purple)]" />
                  </div>
                  {!isDemo && events.length === 0 ? (
                    <div className="mt-4 rounded border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 py-10 px-4 text-center text-xs text-[var(--color-text-secondary)]">
                      No signal velocity yet — send your first wave to track 24h opens, clicks, and
                      replies.
                    </div>
                  ) : (
                    <div className="mt-4 h-32" aria-label="Campaign activity sparkline">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trend} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                          <defs>
                            <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
                              <stop
                                offset="0%"
                                stopColor="var(--color-purple)"
                                stopOpacity={0.35}
                              />
                              <stop offset="100%" stopColor="var(--color-purple)" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="label" hide />
                          <ChartTooltip
                            contentStyle={{
                              background: "var(--color-bg-elevated)",
                              border: "1px solid var(--color-border-subtle)",
                              borderRadius: "6px",
                              fontSize: "11px",
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="activity"
                            stroke="var(--color-purple)"
                            fill="url(#activityFill)"
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--color-border-subtle)] pt-4">
                    <MiniMetric label="Open rate" value={Math.round(openRate)} />
                    <MiniMetric label="Click intent" value={Math.round(clickRate)} />
                  </div>
                </motion.section>
              </aside>
            </div>
          )}
        </div>
        <AnalyticsExportModal
          open={exportOpen}
          onOpenChange={setExportOpen}
          payload={exportPayload}
          initialFormat={exportInitialFormat}
        />
      </TooltipProvider>
    </AppShell>
  );
}

function Signal({
  icon: Icon,
  value,
  label,
  tone,
}: {
  icon: ComponentType<{ className?: string }>;
  value: number;
  label: string;
  tone: string;
}) {
  return (
    <div
      className="flex min-w-14 items-center justify-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2 py-1.5"
      title={`${value} ${label}`}
    >
      <Icon className={`h-3.5 w-3.5 ${tone}`} />
      <span className="font-mono text-xs">{value}</span>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="font-display text-xl font-semibold">
        <CountUp value={value} suffix="%" />
      </div>
      <div className="mt-1 font-mono text-[9px] uppercase tracking-wider text-[var(--color-text-secondary)]">
        {label}
      </div>
    </div>
  );
}
