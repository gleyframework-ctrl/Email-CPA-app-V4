import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Gauge,
  Layers,
  Mail,
  Pause,
  Percent,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import {
  ALL_WEEKDAYS,
  buildWarmupSchedule,
  calcEffectiveLimit,
  deduplicateSendersStrict,
  DEFAULT_ACTIVE_DAYS,
  defaultDomainPolicy,
  errMsg,
  estimateDaysToFullCap,
  getSenderDomain,
  getSenderEffectiveLimit,
  getWarmupDay,
  listDomainPoliciesStrict,
  listSendersStrict,
  saveDomainPolicyStrict,
  updateSenderWarmupStrict,
  type DomainProtectionPolicy,
  type RampMode,
  type Sender,
  type WeekdayKey,
} from "@/lib/senders";
import { getSavedOptimalSendWindow } from "@/lib/optimalSendTime";

export const Route = createFileRoute("/warmup")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Warm-up Scheduler — Income Engine" },
      {
        name: "description",
        content:
          "Define gradual email sending ramp-up schedules, daily volume caps, sending windows, and domain reputation protection guardrails.",
      },
      { property: "og:title", content: "Warm-up Scheduler — Income Engine" },
      {
        property: "og:description",
        content:
          "Define gradual email sending ramp-up schedules, daily volume caps, sending windows, and domain reputation protection guardrails.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WarmupSchedulerPage,
});

interface ScheduleDraft {
  daily_cap: number;
  starting_daily_limit: number;
  daily_ramp_percentage: number;
  ramp_mode: RampMode;
  daily_step_increment: number;
  ramp_interval_days: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  send_window_start: string;
  send_window_end: string;
  active_days: WeekdayKey[];
}

type StatusFilter = "all" | "warming" | "idle";

const RAMP_PRESETS: {
  id: string;
  label: string;
  description: string;
  draft: Partial<ScheduleDraft>;
  policy: Partial<DomainProtectionPolicy>;
}[] = [
  {
    id: "conservative",
    label: "Conservative",
    description: "New domain: 10/day start, +15% ramp, Mon–Fri",
    draft: {
      starting_daily_limit: 10,
      daily_ramp_percentage: 15,
      ramp_mode: "percentage",
      daily_step_increment: 4,
      ramp_interval_days: 1,
      daily_cap: 80,
      min_delay_seconds: 60,
      max_delay_seconds: 150,
      active_days: ["mon", "tue", "wed", "thu", "fri"],
    },
    policy: {
      domain_daily_ceiling: 150,
      max_bounce_rate_pct: 2.0,
      max_complaint_rate_pct: 0.08,
      auto_pause_on_bounce: true,
      throttle_on_soft_bounce: true,
      require_dns_auth: true,
    },
  },
  {
    id: "standard",
    label: "Standard",
    description: "Aged domain: 20/day start, +20% ramp, Mon–Fri",
    draft: {
      starting_daily_limit: 20,
      daily_ramp_percentage: 20,
      ramp_mode: "percentage",
      daily_step_increment: 8,
      ramp_interval_days: 1,
      daily_cap: 150,
      min_delay_seconds: 45,
      max_delay_seconds: 120,
      active_days: ["mon", "tue", "wed", "thu", "fri"],
    },
    policy: {
      domain_daily_ceiling: 300,
      max_bounce_rate_pct: 2.5,
      max_complaint_rate_pct: 0.1,
      auto_pause_on_bounce: true,
      throttle_on_soft_bounce: true,
      require_dns_auth: true,
    },
  },
  {
    id: "steady_linear",
    label: "Linear Step",
    description: "Predictable +10 emails every 2 days, 7 days/wk",
    draft: {
      starting_daily_limit: 15,
      daily_ramp_percentage: 20,
      ramp_mode: "linear",
      daily_step_increment: 10,
      ramp_interval_days: 2,
      daily_cap: 120,
      min_delay_seconds: 45,
      max_delay_seconds: 110,
      active_days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    },
    policy: {
      domain_daily_ceiling: 250,
      max_bounce_rate_pct: 3.0,
      max_complaint_rate_pct: 0.1,
      auto_pause_on_bounce: true,
      throttle_on_soft_bounce: true,
      require_dns_auth: true,
    },
  },
];

function toDraft(s: Sender): ScheduleDraft {
  return {
    daily_cap: Math.max(1, Number(s.daily_cap ?? 50)),
    starting_daily_limit: Math.max(1, Number(s.starting_daily_limit ?? 20)),
    daily_ramp_percentage: Math.max(0, Number(s.daily_ramp_percentage ?? 20)),
    ramp_mode: s.ramp_mode === "linear" ? "linear" : "percentage",
    daily_step_increment: Math.max(0, Number(s.daily_step_increment ?? 5)),
    ramp_interval_days: Math.max(1, Number(s.ramp_interval_days ?? 1)),
    min_delay_seconds: Math.max(0, Number(s.min_delay_seconds ?? 45)),
    max_delay_seconds: Math.max(0, Number(s.max_delay_seconds ?? 120)),
    send_window_start: s.send_window_start ?? "08:00",
    send_window_end: s.send_window_end ?? "17:00",
    active_days:
      Array.isArray(s.active_days) && s.active_days.length > 0
        ? s.active_days
        : DEFAULT_ACTIVE_DAYS,
  };
}

function WarmupSchedulerPage() {
  const [senders, setSenders] = useState<Sender[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ScheduleDraft>>({});
  const [policies, setPolicies] = useState<Record<string, DomainProtectionPolicy>>({});
  const [loading, setLoading] = useState(true);
  const [deduping, setDeduping] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [backendConnected, setBackendConnected] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [selectedSenderId, setSelectedSenderId] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<string>("default");
  const [policyDraft, setPolicyDraft] = useState<DomainProtectionPolicy>(() =>
    defaultDomainPolicy("default"),
  );

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [expandedDomains, setExpandedDomains] = useState<Record<string, boolean>>({});
  const [projectionDays, setProjectionDays] = useState<14 | 30>(14);
  const optimalWindow = useMemo(() => getSavedOptimalSendWindow(), []);

  const loadAll = async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const [items, livePolicies] = await Promise.all([
        listSendersStrict(),
        listDomainPoliciesStrict(),
      ]);
      setSenders(items);
      setDrafts(Object.fromEntries(items.map((s) => [s.id, toDraft(s)])));
      setPolicies(livePolicies);
      setBackendConnected(true);

      const firstSender = items.find((s) => s.id === selectedSenderId) ?? items[0] ?? null;
      if (firstSender) {
        setSelectedSenderId(firstSender.id);
        const dom = getSenderDomain(firstSender);
        setSelectedDomain(dom);
        setPolicyDraft(livePolicies[dom] ?? defaultDomainPolicy(dom));
      }
    } catch (err) {
      setBackendConnected(false);
      setBackendError(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedSender = useMemo(
    () => senders.find((s) => s.id === selectedSenderId) ?? senders[0] ?? null,
    [senders, selectedSenderId],
  );

  const selectedDraft = useMemo(
    () =>
      selectedSender
        ? (drafts[selectedSender.id] ?? toDraft(selectedSender))
        : {
            daily_cap: 50,
            starting_daily_limit: 20,
            daily_ramp_percentage: 20,
            ramp_mode: "percentage" as RampMode,
            daily_step_increment: 5,
            ramp_interval_days: 1,
            min_delay_seconds: 45,
            max_delay_seconds: 120,
            send_window_start: "08:00",
            send_window_end: "17:00",
            active_days: DEFAULT_ACTIVE_DAYS,
          },
    [selectedSender, drafts],
  );

  const uniqueDomains = useMemo(() => {
    const doms = new Set(senders.map(getSenderDomain));
    return Array.from(doms).filter((d) => d && d !== "unknown");
  }, [senders]);

  const handleSelectSender = (id: string) => {
    setSelectedSenderId(id);
    const target = senders.find((s) => s.id === id);
    if (target) {
      const dom = getSenderDomain(target);
      setSelectedDomain(dom);
      setPolicyDraft(policies[dom] ?? defaultDomainPolicy(dom));
    }
  };

  const handleSelectDomain = (dom: string) => {
    setSelectedDomain(dom);
    setPolicyDraft(policies[dom] ?? defaultDomainPolicy(dom));
  };

  const domainMetrics = useMemo(() => {
    const targetDom = selectedDomain || "default";
    const domainSenders = senders.filter((s) => getSenderDomain(s) === targetDom);
    const combinedEffective = domainSenders.reduce((sum, s) => sum + getSenderEffectiveLimit(s), 0);
    const combinedMax = domainSenders.reduce(
      (sum, s) => sum + Math.max(1, Number(s.daily_cap ?? 50)),
      0,
    );
    const ceiling = Math.max(1, Number(policyDraft.domain_daily_ceiling) || 250);
    const pct = Math.min(100, Math.round((combinedEffective / ceiling) * 100));
    return {
      senderCount: domainSenders.length,
      combinedEffective,
      combinedMax,
      ceiling,
      pct,
      exceedsCeiling: combinedEffective > ceiling,
    };
  }, [senders, selectedDomain, policyDraft.domain_daily_ceiling]);

  const metrics = useMemo(() => {
    const warming = senders.filter((s) => s.warmup_enabled);
    const totalEffective = senders.reduce((sum, s) => sum + getSenderEffectiveLimit(s), 0);
    const totalMax = senders.reduce((sum, s) => sum + Math.max(1, Number(s.daily_cap ?? 50)), 0);
    const protectedCount = Math.max(uniqueDomains.length, Object.keys(policies).length);
    return {
      warmingCount: warming.length,
      totalCount: senders.length,
      totalEffective,
      totalMax,
      protectedCount,
      bounceGuard: policyDraft.max_bounce_rate_pct,
    };
  }, [senders, uniqueDomains, policies, policyDraft.max_bounce_rate_pct]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return senders.filter((s) => {
      if (filter === "warming" && !s.warmup_enabled) return false;
      if (filter === "idle" && s.warmup_enabled) return false;
      if (!q) return true;
      const hay = `${s.label ?? ""} ${s.from_email ?? ""} ${s.host ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [senders, search, filter]);

  const senderIdentityKey = (s: Sender): string => {
    const port = Number.isFinite(Number(s.port)) && Number(s.port) > 0 ? Number(s.port) : 587;
    return [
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
  };

  const duplicateCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const s of senders) {
      const key = senderIdentityKey(s);
      if (seen.has(key)) dups += 1;
      else seen.add(key);
    }
    return dups;
  }, [senders]);

  const domainGroups = useMemo(() => {
    const grouped = new Map<string, Sender[]>();
    for (const s of filtered) {
      const dom = getSenderDomain(s);
      const bucket = grouped.get(dom);
      if (bucket) bucket.push(s);
      else grouped.set(dom, [s]);
    }
    return Array.from(grouped.entries()).map(([domain, items]) => {
      const seen = new Set<string>();
      let dupInDomain = 0;
      for (const s of items) {
        const key = senderIdentityKey(s);
        if (seen.has(key)) dupInDomain += 1;
        else seen.add(key);
      }
      return { domain, items, duplicateCount: dupInDomain };
    });
  }, [filtered]);

  const allSendersByDomain = useMemo(() => {
    const grouped = new Map<string, Sender[]>();
    for (const s of senders) {
      const dom = getSenderDomain(s);
      const bucket = grouped.get(dom);
      if (bucket) bucket.push(s);
      else grouped.set(dom, [s]);
    }
    return Array.from(grouped.entries()).map(([domain, items]) => ({ domain, items }));
  }, [senders]);

  const toggleDomainExpanded = (domain: string) => {
    setExpandedDomains((prev) => ({ ...prev, [domain]: !prev[domain] }));
  };

  const scheduleData = useMemo(
    () =>
      buildWarmupSchedule(
        selectedDraft.daily_cap,
        selectedDraft.starting_daily_limit,
        selectedDraft.daily_ramp_percentage,
        selectedDraft.min_delay_seconds,
        selectedDraft.max_delay_seconds,
        projectionDays,
        {
          rampMode: selectedDraft.ramp_mode,
          stepIncrement: selectedDraft.daily_step_increment,
          intervalDays: selectedDraft.ramp_interval_days,
          activeDays: selectedDraft.active_days,
        },
      ),
    [selectedDraft, projectionDays],
  );

  const daysToFull = useMemo(
    () =>
      estimateDaysToFullCap(
        selectedDraft.daily_cap,
        selectedDraft.starting_daily_limit,
        selectedDraft.daily_ramp_percentage,
        {
          rampMode: selectedDraft.ramp_mode,
          stepIncrement: selectedDraft.daily_step_increment,
          intervalDays: selectedDraft.ramp_interval_days,
        },
      ),
    [selectedDraft],
  );

  const updateSelectedDraft = (patch: Partial<ScheduleDraft>) => {
    if (!selectedSender) return;
    setDrafts((prev) => ({
      ...prev,
      [selectedSender.id]: {
        ...(prev[selectedSender.id] ?? toDraft(selectedSender)),
        ...patch,
      },
    }));
  };

  const toggleWeekday = (day: WeekdayKey) => {
    if (!selectedSender) return;
    const current = selectedDraft.active_days;
    if (current.includes(day)) {
      if (current.length <= 1) {
        toast.error("Select at least one active sending day");
        return;
      }
      updateSelectedDraft({ active_days: current.filter((d) => d !== day) });
    } else {
      const ordered = ALL_WEEKDAYS.map((w) => w.key).filter(
        (k) => k === day || current.includes(k),
      );
      updateSelectedDraft({ active_days: ordered });
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = RAMP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (selectedSender) {
      updateSelectedDraft(preset.draft);
    }
    setPolicyDraft((prev) => ({ ...prev, ...preset.policy }));
    toast.success(`Applied ${preset.label} preset to schedule & domain guardrails`);
  };

  const applyScheduleAction = async (
    sender: Sender,
    action: "save" | "start" | "pause" | "reset",
  ) => {
    const d = drafts[sender.id] ?? toDraft(sender);
    const minDelay = Math.max(0, Number(d.min_delay_seconds));
    const maxDelay = Math.max(minDelay, Number(d.max_delay_seconds));

    const nextEnabled =
      action === "start" || action === "reset"
        ? true
        : action === "pause"
          ? false
          : Boolean(sender.warmup_enabled);

    const nextStartedAt =
      action === "reset"
        ? new Date().toISOString()
        : action === "start"
          ? (sender.warmup_started_at ?? new Date().toISOString())
          : sender.warmup_started_at;

    setBusyId(sender.id);
    try {
      const updated = await updateSenderWarmupStrict(sender, {
        daily_cap: Math.max(1, Number(d.daily_cap)),
        starting_daily_limit: Math.max(1, Number(d.starting_daily_limit)),
        daily_ramp_percentage: Math.max(0, Number(d.daily_ramp_percentage)),
        ramp_mode: d.ramp_mode,
        daily_step_increment: Math.max(0, Number(d.daily_step_increment)),
        ramp_interval_days: Math.max(1, Number(d.ramp_interval_days)),
        min_delay_seconds: minDelay,
        max_delay_seconds: maxDelay,
        send_window_start: d.send_window_start,
        send_window_end: d.send_window_end,
        active_days: d.active_days,
        warmup_enabled: nextEnabled,
        warmup_started_at: nextStartedAt,
      });
      setSenders((prev) => prev.map((item) => (item.id === sender.id ? updated : item)));
      setDrafts((prev) => ({ ...prev, [sender.id]: toDraft(updated) }));
      setBackendConnected(true);

      if (action === "start")
        toast.success(`Warm-up schedule started for ${sender.label ?? sender.id}`);
      else if (action === "pause")
        toast.success(`Warm-up schedule paused for ${sender.label ?? sender.id}`);
      else if (action === "reset")
        toast.success(`Reset warm-up schedule to Day 0 for ${sender.label ?? sender.id}`);
      else toast.success(`Saved warm-up schedule for ${sender.label ?? sender.id}`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      const saved = await saveDomainPolicyStrict({
        ...policyDraft,
        domain: selectedDomain || "default",
      });
      setPolicies((prev) => ({ ...prev, [saved.domain]: saved }));
      setPolicyDraft(saved);
      setBackendConnected(true);
      toast.success(`Saved reputation protection settings for ${saved.domain}`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleDeduplicateSenders = async () => {
    setDeduping(true);
    try {
      const res = await deduplicateSendersStrict();
      await loadAll();
      if (res.removed > 0) {
        toast.success(
          `Removed ${res.removed} duplicate sender${res.removed === 1 ? "" : "s"} (${res.kept} unique kept).`,
        );
      } else {
        toast.info("All senders are already unique (0 duplicates found).");
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDeduping(false);
    }
  };

  return (
    <AppShell title="Warm-up Helper">
      <div className="max-w-6xl space-y-6">
        <SectionAudioExplainer sectionId="warmup" />

        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              Active Warm-Ups
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {metrics.warmingCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                / {metrics.totalCount} inboxes
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Today&apos;s Daily Limit
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
              {metrics.totalEffective}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                / {metrics.totalMax} max
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
              Domain Safety Rules
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
              {metrics.protectedCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                domains · {metrics.bounceGuard}% max bounce
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Layers
                className="h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              Schedule Sync
            </div>
            <div className="mt-1.5 font-mono text-xs text-[var(--color-text-primary)]">
              {backendConnected
                ? "Live VPS API Connected"
                : loading
                  ? "Connecting…"
                  : "VPS Offline"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
              Enforced automatically in PocketBase &amp; Policy Engine
            </div>
          </div>
        </div>

        {/* Backend Connection Error Banner */}
        {backendError && (
          <div className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error)]/10 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[var(--color-error)] flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>FastAPI Backend Offline</span>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">{backendError}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadAll}
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
              <Link
                to="/settings"
                className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <span>Backend Settings</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}

        {/* Loading or Empty Senders Onboarding */}
        {loading ? (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-6 py-10 flex items-center justify-center gap-2.5 text-sm text-[var(--color-text-secondary)]">
            <Spinner className="h-4 w-4" />
            <span>Loading live warm-up schedules from FastAPI…</span>
          </div>
        ) : !backendError && senders.length === 0 ? (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-6 py-10 text-center space-y-3">
            <div className="font-display text-base font-semibold">No email accounts added yet</div>
            <p className="text-sm text-[var(--color-text-secondary)] max-w-md mx-auto">
              Add at least one email inbox first so you can set up its daily warm-up ramp and domain
              safety rules.
            </p>
            <div>
              <Link
                to="/senders"
                className="btn-gold inline-flex items-center gap-2 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Email Account <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : senders.length > 0 ? (
          /* Two-Column Scheduler Builder & Domain Reputation Protection */
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-6 items-start">
            {/* Left: Gradual Ramp-up Schedule Builder */}
            <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-4">
                <div>
                  <h2 className="font-display text-base font-semibold flex items-center gap-2">
                    <Flame className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
                    Warm-Up Helper (Gradual Ramp)
                  </h2>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    Slowly increase daily sending so email providers trust your inbox and stay out
                    of Spam.
                  </p>
                </div>

                {selectedSender && (
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <select
                        value={selectedSender.id}
                        onChange={(e) => handleSelectSender(e.target.value)}
                        aria-label="Select sender to configure schedule"
                        className="pl-8 pr-3 py-1.5 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs font-mono focus:outline-none focus:border-[var(--color-cyan)]"
                      >
                        {allSendersByDomain.map((group) => (
                          <optgroup
                            key={group.domain}
                            label={`${group.domain} (${group.items.length} ${group.items.length === 1 ? "inbox" : "inboxes"})`}
                          >
                            {group.items.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label || s.from_email || s.id}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                    <HelpTip
                      label="Choose email account"
                      text="Pick which email inbox you want to warm up and adjust."
                    />
                  </div>
                )}
              </div>

              {/* Presets */}
              <div className="space-y-1.5">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                  One-Click Presets
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {RAMP_PRESETS.map((preset) => {
                    const PresetIcon =
                      preset.id === "conservative"
                        ? Shield
                        : preset.id === "standard"
                          ? Gauge
                          : TrendingUp;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className="text-left rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 hover:border-[var(--color-cyan)]/50 px-3 py-2 transition-colors"
                      >
                        <div className="font-mono text-xs font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                          <PresetIcon
                            className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                            aria-hidden="true"
                          />
                          {preset.label}
                        </div>
                        <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5 leading-snug">
                          {preset.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Volume & Ramp Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Day 1 Start Limit</span>
                    <HelpTip
                      label="Day 1 start limit"
                      text="How many emails this inbox sends on its very first warm-up day."
                    />
                  </span>
                  <div className="relative">
                    <Flame
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="number"
                      min={1}
                      value={selectedDraft.starting_daily_limit}
                      onChange={(e) =>
                        updateSelectedDraft({
                          starting_daily_limit: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className={`${inpCls} pl-8`}
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Max Emails / Day</span>
                    <HelpTip
                      label="Max emails per day"
                      text="The top daily limit this inbox will never go above."
                    />
                  </span>
                  <div className="relative">
                    <Gauge
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="number"
                      min={1}
                      value={selectedDraft.daily_cap}
                      onChange={(e) =>
                        updateSelectedDraft({
                          daily_cap: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className={`${inpCls} pl-8`}
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Growth Style</span>
                    <HelpTip
                      label="Growth style"
                      text="Grow your daily sending by a percentage each day or add a fixed number of emails."
                    />
                  </span>
                  <div className="relative">
                    <TrendingUp
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <select
                      value={selectedDraft.ramp_mode}
                      onChange={(e) =>
                        updateSelectedDraft({ ramp_mode: e.target.value as RampMode })
                      }
                      className={`${inpCls} pl-8`}
                    >
                      <option value="percentage">Grow by %</option>
                      <option value="linear">Add fixed emails</option>
                    </select>
                  </div>
                </label>

                {selectedDraft.ramp_mode === "percentage" ? (
                  <label className="block">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                      <span>Daily Boost (%)</span>
                      <HelpTip
                        label="Daily boost percentage"
                        text="How much bigger your daily email limit gets each step."
                      />
                    </span>
                    <div className="relative">
                      <Percent
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="number"
                        min={0}
                        value={selectedDraft.daily_ramp_percentage}
                        onChange={(e) =>
                          updateSelectedDraft({
                            daily_ramp_percentage: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inpCls} pl-8`}
                      />
                    </div>
                  </label>
                ) : (
                  <label className="block">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                      <span>Add Emails / Step</span>
                      <HelpTip
                        label="Emails added per step"
                        text="Exact number of extra emails added each time the limit goes up."
                      />
                    </span>
                    <div className="relative">
                      <Plus
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="number"
                        min={0}
                        value={selectedDraft.daily_step_increment}
                        onChange={(e) =>
                          updateSelectedDraft({
                            daily_step_increment: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inpCls} pl-8`}
                      />
                    </div>
                  </label>
                )}

                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Boost Every (Days)</span>
                    <HelpTip
                      label="Boost frequency"
                      text="How many days to wait before raising your daily email limit again."
                    />
                  </span>
                  <div className="relative">
                    <Calendar
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="number"
                      min={1}
                      max={14}
                      value={selectedDraft.ramp_interval_days}
                      onChange={(e) =>
                        updateSelectedDraft({
                          ramp_interval_days: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className={`${inpCls} pl-8`}
                    />
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                      <span>Min Wait (s)</span>
                      <HelpTip
                        label="Minimum wait seconds"
                        text="Shortest pause in seconds between emails."
                      />
                    </span>
                    <div className="relative">
                      <Clock
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="number"
                        min={0}
                        value={selectedDraft.min_delay_seconds}
                        onChange={(e) =>
                          updateSelectedDraft({
                            min_delay_seconds: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inpCls} pl-7`}
                      />
                    </div>
                  </label>
                  <label className="block">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                      <span>Max Wait (s)</span>
                      <HelpTip
                        label="Maximum wait seconds"
                        text="Longest pause in seconds between emails."
                      />
                    </span>
                    <div className="relative">
                      <Clock
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="number"
                        min={0}
                        value={selectedDraft.max_delay_seconds}
                        onChange={(e) =>
                          updateSelectedDraft({
                            max_delay_seconds: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inpCls} pl-7`}
                      />
                    </div>
                  </label>
                </div>
              </div>

              {/* Sending Window & Active Days */}
              <div className="pt-2 border-t border-[var(--color-border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Active Sending Hours</span>
                      <HelpTip
                        label="Active sending hours"
                        text="Choose the start and stop clock times when emails are allowed to go out."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        updateSelectedDraft({
                          send_window_start: optimalWindow.windowStartTime,
                          send_window_end: optimalWindow.windowEndTime,
                        });
                        toast.success(
                          `Aligned window to Optimal Send Time (${optimalWindow.windowStartTime}–${optimalWindow.windowEndTime})`,
                        );
                      }}
                      className="font-mono text-[11px] text-[var(--color-cyan)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Zap className="h-3 w-3" aria-hidden="true" />
                      Use Best Time ({optimalWindow.windowStartTime}–{optimalWindow.windowEndTime})
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="relative">
                      <Clock
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="time"
                        aria-label="Sending window start"
                        value={selectedDraft.send_window_start}
                        onChange={(e) => updateSelectedDraft({ send_window_start: e.target.value })}
                        className={`${inpCls} pl-7`}
                      />
                    </div>
                    <div className="relative">
                      <Clock
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="time"
                        aria-label="Sending window end"
                        value={selectedDraft.send_window_end}
                        onChange={(e) => updateSelectedDraft({ send_window_end: e.target.value })}
                        className={`${inpCls} pl-7`}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    Active Weekdays
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ALL_WEEKDAYS.map((wd) => {
                      const active = selectedDraft.active_days.includes(wd.key);
                      return (
                        <button
                          key={wd.key}
                          type="button"
                          onClick={() => toggleWeekday(wd.key)}
                          className={`px-2 py-1 rounded border font-mono text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? "border-[var(--color-cyan)]/60 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]"
                              : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                          }`}
                        >
                          {wd.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Schedule Action Bar */}
              {selectedSender && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--color-border-subtle)]">
                  <div className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                    {selectedSender.warmup_enabled ? (
                      <>
                        Active · Day {getWarmupDay(selectedSender.warmup_started_at)} ·{" "}
                        <span className="text-[var(--color-cyan)]">
                          {calcEffectiveLimit(
                            selectedDraft.daily_cap,
                            selectedDraft.starting_daily_limit,
                            selectedDraft.daily_ramp_percentage,
                            getWarmupDay(selectedSender.warmup_started_at),
                            {
                              rampMode: selectedDraft.ramp_mode,
                              stepIncrement: selectedDraft.daily_step_increment,
                              intervalDays: selectedDraft.ramp_interval_days,
                            },
                          )}{" "}
                          / {selectedDraft.daily_cap} today
                        </span>
                      </>
                    ) : (
                      <span>Paused / Full Cap ({selectedDraft.daily_cap}/day)</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedSender.warmup_enabled ? (
                      <button
                        type="button"
                        disabled={busyId === selectedSender.id}
                        onClick={() => applyScheduleAction(selectedSender, "pause")}
                        className="btn-outline px-3 py-1.5 text-xs text-[var(--color-gold)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Pause className="h-3.5 w-3.5" /> Pause Schedule
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === selectedSender.id}
                        onClick={() => applyScheduleAction(selectedSender, "start")}
                        className="btn-gold px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Play className="h-3.5 w-3.5" /> Start Schedule
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === selectedSender.id}
                      onClick={() => applyScheduleAction(selectedSender, "save")}
                      className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {busyId === selectedSender.id ? (
                        <Spinner className="h-3.5 w-3.5" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save Schedule
                    </button>

                    <button
                      type="button"
                      disabled={busyId === selectedSender.id}
                      onClick={() => applyScheduleAction(selectedSender, "reset")}
                      className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-xs font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset Day 0
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Right: Domain Reputation Protection Settings */}
            <form
              onSubmit={handleSavePolicy}
              className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className="h-4 w-4 text-[var(--color-success)]"
                      aria-hidden="true"
                    />
                    <h2 className="font-display text-base font-semibold">Domain Safety Rules</h2>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    Safety limits shared across all inboxes on the same website domain.
                  </p>
                </div>

                {uniqueDomains.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <Shield
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <select
                        value={selectedDomain}
                        onChange={(e) => handleSelectDomain(e.target.value)}
                        aria-label="Select domain policy"
                        className="pl-8 pr-2.5 py-1.5 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs font-mono focus:outline-none focus:border-[var(--color-cyan)]"
                      >
                        {uniqueDomains.map((dom) => (
                          <option key={dom} value={dom}>
                            {dom}
                          </option>
                        ))}
                      </select>
                    </div>
                    <HelpTip
                      label="Choose website domain"
                      text="Pick which website domain's safety rules you want to edit."
                    />
                  </div>
                )}
              </div>

              {/* Domain Load Gauge */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                  <span className="text-[var(--color-text-secondary)]">
                    {selectedDomain} ({domainMetrics.senderCount} inbox
                    {domainMetrics.senderCount === 1 ? "" : "es"})
                  </span>
                  <span
                    className={
                      domainMetrics.exceedsCeiling
                        ? "text-[var(--color-error)] font-semibold"
                        : "text-[var(--color-cyan)]"
                    }
                  >
                    {domainMetrics.combinedEffective} / {domainMetrics.ceiling} ceiling
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--color-bg-elevated)] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      domainMetrics.exceedsCeiling
                        ? "bg-[var(--color-error)]"
                        : "bg-[var(--color-cyan)]"
                    }`}
                    style={{ width: `${domainMetrics.pct}%` }}
                  />
                </div>
                {domainMetrics.exceedsCeiling && (
                  <div className="flex items-center gap-1.5 text-xs text-[var(--color-error)] font-mono">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Combined inbox caps exceed domain ceiling — lower per-inbox caps or raise
                      ceiling.
                    </span>
                  </div>
                )}
              </div>

              {/* Guardrail Threshold Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Domain Cap / Day</span>
                    <HelpTip
                      label="Domain cap per day"
                      text="Total emails allowed per day across every inbox on this website domain."
                    />
                  </span>
                  <div className="relative">
                    <Gauge
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="number"
                      min={1}
                      value={policyDraft.domain_daily_ceiling}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          domain_daily_ceiling: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className={`${inpCls} pl-8`}
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Max Bounce (%)</span>
                    <HelpTip
                      label="Max bounce rate"
                      text="If too many emails bounce back, the app pauses sending to protect you."
                    />
                  </span>
                  <div className="relative">
                    <AlertTriangle
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min={0.1}
                      max={20}
                      value={policyDraft.max_bounce_rate_pct}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          max_bounce_rate_pct: Number(e.target.value) || 0.1,
                        }))
                      }
                      className={`${inpCls} pl-8`}
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    <span>Max Spam (%)</span>
                    <HelpTip
                      label="Max spam complaints"
                      text="Maximum spam complaint rate allowed before safety warnings kick in."
                    />
                  </span>
                  <div className="relative">
                    <Shield
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      max={5}
                      value={policyDraft.max_complaint_rate_pct}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          max_complaint_rate_pct: Number(e.target.value) || 0.01,
                        }))
                      }
                      className={`${inpCls} pl-8`}
                    />
                  </div>
                </label>
              </div>

              {/* Automated Safeguard Switches */}
              <div className="space-y-2.5 pt-1 text-xs">
                <div className="flex items-start gap-2">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policyDraft.auto_pause_on_bounce}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({ ...p, auto_pause_on_bounce: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 accent-[var(--color-gold)] rounded cursor-pointer"
                    />
                    <span>
                      Auto-pause sending when bounced emails go above{" "}
                      <strong className="font-mono text-[var(--color-gold)]">
                        {policyDraft.max_bounce_rate_pct}%
                      </strong>
                    </span>
                  </label>
                  <HelpTip
                    label="Auto-pause on bounce"
                    text="Stops sending right away if too many emails fail, keeping your sender score safe."
                  />
                </div>

                <div className="flex items-start gap-2">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policyDraft.throttle_on_soft_bounce}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({ ...p, throttle_on_soft_bounce: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 accent-[var(--color-gold)] rounded cursor-pointer"
                    />
                    <span>Slow down sending automatically if inboxes ask us to wait</span>
                  </label>
                  <HelpTip
                    label="Slow down on soft bounce"
                    text="Doubles the pause between emails whenever a receiving mailbox is busy."
                  />
                </div>

                <div className="flex items-start gap-2">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policyDraft.require_dns_auth}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({ ...p, require_dns_auth: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 accent-[var(--color-gold)] rounded cursor-pointer"
                    />
                    <span>
                      Require email verification (SPF/DKIM/DMARC) before boosting daily limits
                    </span>
                  </label>
                  <HelpTip
                    label="Require DNS verification"
                    text="Makes sure your domain is properly verified before increasing how many emails you send."
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--color-border-subtle)] flex justify-end">
                <button
                  type="submit"
                  disabled={savingPolicy}
                  className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {savingPolicy ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  Save Domain Policy
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* Ramp Schedule Projection */}
        {selectedSender && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-[var(--color-gold)]" />
                  <h3 className="font-display text-base font-semibold">
                    Volume Ramp Schedule — {selectedSender.label ?? selectedSender.id}
                  </h3>
                </div>
                <p className="font-mono text-xs text-[var(--color-text-secondary)] mt-1 tabular-nums">
                  Starts {selectedDraft.starting_daily_limit}/day ·{" "}
                  {selectedDraft.ramp_mode === "linear"
                    ? `+${selectedDraft.daily_step_increment} emails`
                    : `+${selectedDraft.daily_ramp_percentage}%`}{" "}
                  every {selectedDraft.ramp_interval_days} active day
                  {selectedDraft.ramp_interval_days === 1 ? "" : "s"} · Max{" "}
                  {selectedDraft.daily_cap}/day ·{" "}
                  {daysToFull === null
                    ? "Constant starting limit"
                    : daysToFull === 0
                      ? "At max daily cap"
                      : `Reaches cap after ${daysToFull} active sending days`}
                </p>
              </div>
              <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                {([14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setProjectionDays(days)}
                    className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums ${
                      projectionDays === days
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    {days} Days
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
              <div className="h-64 w-full" aria-label="Gradual email warm-up volume chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={scheduleData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="warmupLimitFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--color-cyan)" stopOpacity={0.35} />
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
                      interval={projectionDays === 30 ? 4 : 1}
                      tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                      axisLine={{ stroke: "var(--color-border-subtle)" }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={40}
                      tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={selectedDraft.daily_cap}
                      stroke="var(--color-gold)"
                      strokeDasharray="4 4"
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
                    <Area
                      type="monotone"
                      dataKey="effectiveLimit"
                      name="Scheduled Daily Limit"
                      stroke="var(--color-cyan)"
                      fill="url(#warmupLimitFill)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-md border border-[var(--color-border-subtle)]">
                <table className="w-full text-xs font-mono">
                  <thead className="bg-[var(--color-bg-elevated)] text-left uppercase tracking-wider text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Day</th>
                      <th className="px-3 py-2 text-right">Daily Cap</th>
                      <th className="px-3 py-2 text-right">Cumulative</th>
                      <th className="px-3 py-2 text-right">Est. Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {scheduleData.map((row) => (
                      <tr
                        key={row.day}
                        className={!row.active ? "text-[var(--color-text-secondary)]/60" : ""}
                      >
                        <td className="px-3 py-1.5 tabular-nums">
                          {row.label} · {row.weekday}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-[var(--color-cyan)]">
                          {row.active ? `${row.effectiveLimit}` : "Paused"}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-[var(--color-text-secondary)]">
                          {row.cumulativeSent}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-[var(--color-text-secondary)]">
                          {row.active ? `${row.estMinMinutes}–${row.estMaxMinutes}m` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* All Inbox Schedules Directory */}
        {senders.length > 0 && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)]">
              <div className="flex items-center gap-3">
                <h2 className="font-display font-semibold flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
                  All Inbox Warm-up Schedules
                </h2>
                <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                  {domainGroups.length} domain{domainGroups.length === 1 ? "" : "s"} ·{" "}
                  {filtered.length} inbox{filtered.length === 1 ? "" : "es"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      placeholder="Search senders or domains…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                    />
                  </div>
                  <HelpTip
                    label="Filter inbox schedules"
                    text="Type an inbox name or website domain to quickly find it in the table."
                  />
                </div>
                <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                  {(
                    [
                      { key: "all", label: "All", Icon: Layers },
                      { key: "warming", label: "Warming", Icon: Flame },
                      { key: "idle", label: "Paused", Icon: Pause },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilter(tab.key)}
                      className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        filter === tab.key
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      <tab.Icon className="h-3 w-3" aria-hidden="true" />
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={deduping || loading}
                  onClick={handleDeduplicateSenders}
                  className={`rounded border px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors ${
                    duplicateCount > 0
                      ? "border-[var(--color-gold)]/70 bg-[var(--color-gold)]/10 text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20"
                      : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                  }`}
                >
                  {deduping ? (
                    <Spinner className="h-3 w-3" />
                  ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  Clean Up Duplicate Senders
                  {duplicateCount > 0 && (
                    <span className="font-mono text-[11px] tabular-nums">({duplicateCount})</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={loadAll}
                  className="text-xs font-mono text-[var(--color-cyan)] inline-flex items-center gap-1.5 px-2 py-1 whitespace-nowrap shrink-0"
                >
                  {loading ? (
                    <Spinner className="h-3 w-3" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  Refresh
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--color-bg-elevated)] text-left text-xs uppercase tracking-wider text-[var(--color-text-secondary)] font-mono">
                  <tr>
                    <th className="px-4 py-2.5">Sender &amp; Domain</th>
                    <th className="px-4 py-2.5">Ramp Rule</th>
                    <th className="px-4 py-2.5">Window &amp; Days</th>
                    <th className="px-4 py-2.5 text-right">Today&apos;s Cap</th>
                    <th className="px-4 py-2.5">Protection</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {domainGroups.flatMap((group) => {
                    const dom = group.domain;
                    const domPolicy = policies[dom] ?? defaultDomainPolicy(dom);
                    const isExpanded = Boolean(expandedDomains[dom]);
                    const warmingInGroup = group.items.filter((item) => item.warmup_enabled).length;
                    const groupEffective = group.items.reduce(
                      (sum, item) => sum + getSenderEffectiveLimit(item),
                      0,
                    );
                    const groupMax = group.items.reduce(
                      (sum, item) => sum + Math.max(1, Number(item.daily_cap ?? 50)),
                      0,
                    );
                    const primarySender = group.items[0];
                    const primaryDraft = drafts[primarySender.id] ?? toDraft(primarySender);

                    const rows = [
                      <tr
                        key={`group_${dom}`}
                        className="align-top bg-[var(--color-bg-elevated)]/30 hover:bg-[var(--color-bg-elevated)]/55 transition-colors"
                      >
                        <td className="px-4 py-3 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleDomainExpanded(dom)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-primary)] hover:text-[var(--color-cyan)] cursor-pointer text-left"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              <span className="font-mono text-[var(--color-cyan)]">{dom}</span>
                            </button>
                            <span className="rounded border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-2 py-0.5 font-mono text-[11px] text-[var(--color-cyan)] tabular-nums whitespace-nowrap">
                              {dom} ({group.items.length}{" "}
                              {group.items.length === 1 ? "inbox" : "inboxes"})
                            </span>
                            {group.duplicateCount > 0 && (
                              <span className="rounded border border-[var(--color-gold)]/50 bg-[var(--color-gold)]/10 px-1.5 py-0.5 font-mono text-[11px] text-[var(--color-gold)] tabular-nums whitespace-nowrap">
                                {group.duplicateCount} duplicate
                                {group.duplicateCount === 1 ? "" : "s"}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[var(--color-text-secondary)] pl-5">
                            {group.items.length === 1
                              ? `${primarySender.label || primarySender.from_email || primarySender.id} · ${primarySender.from_email ?? primarySender.host ?? "—"}`
                              : `${warmingInGroup} warming · ${group.items.length - warmingInGroup} paused`}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          <div>
                            Start {primaryDraft.starting_daily_limit} ·{" "}
                            {primaryDraft.ramp_mode === "linear"
                              ? `+${primaryDraft.daily_step_increment}/step`
                              : `+${primaryDraft.daily_ramp_percentage}%`}{" "}
                            q{primaryDraft.ramp_interval_days}d
                          </div>
                          <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                            {primaryDraft.min_delay_seconds}–{primaryDraft.max_delay_seconds}s
                            random delay
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          <div>
                            {primaryDraft.send_window_start}–{primaryDraft.send_window_end}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5 uppercase">
                            {primaryDraft.active_days.join(" ")}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <div className="text-[var(--color-cyan)] font-semibold">
                            {groupEffective} / {groupMax}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                            {warmingInGroup > 0
                              ? `${warmingInGroup}/${group.items.length} active`
                              : "Paused"}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                          <div>Max {domPolicy.max_bounce_rate_pct}% bounce</div>
                          <div className="text-[11px] mt-0.5">
                            Domain cap {domPolicy.domain_daily_ceiling}/day
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleDomainExpanded(dom)}
                              className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs font-mono text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isExpanded ? "Hide" : `View (${group.items.length})`}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectSender(primarySender.id)}
                              className={`rounded border px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                                selectedSender?.id === primarySender.id
                                  ? "border-[var(--color-cyan)] text-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                                  : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                              }`}
                            >
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              Configure
                            </button>
                          </div>
                        </td>
                      </tr>,
                    ];

                    if (isExpanded) {
                      for (const s of group.items) {
                        const d = drafts[s.id] ?? toDraft(s);
                        const day = getWarmupDay(s.warmup_started_at);
                        const effLimit = getSenderEffectiveLimit(s);
                        const isSelected = selectedSender?.id === s.id;
                        const busy = busyId === s.id;

                        rows.push(
                          <tr
                            key={s.id}
                            className={`align-top transition-colors ${
                              isSelected
                                ? "bg-[var(--color-cyan)]/5"
                                : "hover:bg-[var(--color-bg-elevated)]/40"
                            }`}
                          >
                            <td className="pl-10 pr-4 py-3 space-y-0.5">
                              <div className="font-medium text-[var(--color-text-primary)]">
                                {s.label || s.from_email || s.id}
                              </div>
                              <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                                {s.from_email ?? s.host ?? "—"} ·{" "}
                                <span className="text-[var(--color-cyan)]">{dom}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums">
                              <div>
                                Start {d.starting_daily_limit} ·{" "}
                                {d.ramp_mode === "linear"
                                  ? `+${d.daily_step_increment}/step`
                                  : `+${d.daily_ramp_percentage}%`}{" "}
                                q{d.ramp_interval_days}d
                              </div>
                              <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                                {d.min_delay_seconds}–{d.max_delay_seconds}s random delay
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums">
                              <div>
                                {d.send_window_start}–{d.send_window_end}
                              </div>
                              <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5 uppercase">
                                {d.active_days.join(" ")}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              <div className="text-[var(--color-cyan)] font-semibold">
                                {effLimit} / {d.daily_cap}
                              </div>
                              <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                                {s.warmup_enabled ? `Day ${day}` : "Paused"}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                              <div>Max {domPolicy.max_bounce_rate_pct}% bounce</div>
                              <div className="text-[11px] mt-0.5">
                                Domain cap {domPolicy.domain_daily_ceiling}/day
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSelectSender(s.id)}
                                  className={`rounded border px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                                    isSelected
                                      ? "border-[var(--color-cyan)] text-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                                      : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                                  }`}
                                >
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                  {isSelected ? "Editing" : "Configure"}
                                </button>
                                {s.warmup_enabled ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => applyScheduleAction(s, "pause")}
                                    className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs font-mono text-[var(--color-gold)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Pause className="h-3 w-3" aria-hidden="true" />
                                    Pause
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => applyScheduleAction(s, "start")}
                                    className="btn-gold px-2.5 py-1 text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Play className="h-3 w-3" aria-hidden="true" />
                                    Start
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>,
                        );
                      }
                    }

                    return rows;
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-sm text-[var(--color-text-secondary)]"
                      >
                        No senders match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

const inpCls =
  "w-full px-2.5 py-1.5 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs font-mono tabular-nums focus:outline-none focus:border-[var(--color-cyan)]";
