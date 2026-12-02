import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Cpu,
  Gauge,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { appendActivityLog, getActivityLogs, subscribeActivityLogs } from "@/lib/activityLog";

type ComputeProfile = "eco" | "balanced" | "turbo";

interface TelemetrySample {
  tick: string;
  cpu: number;
  memory: number;
  apiRpm: number;
}

interface AlertThresholdConfig {
  enabled: boolean;
  maxLatencyMs: number;
  maxMemoryPct: number;
  maxCpuPct: number;
  notifyToast: boolean;
  logToActivity: boolean;
}

interface TriggeredAlertRecord {
  id: string;
  metric: string;
  observed: string;
  threshold: string;
  timestamp: string;
}

const ALERT_STORAGE_KEY = "ie_performance_alerts_v1";

const DEFAULT_ALERTS: AlertThresholdConfig = {
  enabled: true,
  maxLatencyMs: 450,
  maxMemoryPct: 75,
  maxCpuPct: 85,
  notifyToast: true,
  logToActivity: true,
};

const PROFILE_META: Record<
  ComputeProfile,
  { label: string; cpuBase: number; memBase: number; maxWorkers: number; quotaCap: number }
> = {
  eco: { label: "Eco Throttle", cpuBase: 22, memBase: 38, maxWorkers: 2, quotaCap: 1500 },
  balanced: { label: "Balanced", cpuBase: 36, memBase: 48, maxWorkers: 4, quotaCap: 2500 },
  turbo: { label: "Turbo Parallel", cpuBase: 61, memBase: 64, maxWorkers: 8, quotaCap: 5000 },
};

function buildInitialSamples(profile: ComputeProfile, logCount: number): TelemetrySample[] {
  const { cpuBase, memBase } = PROFILE_META[profile];
  const now = Date.now();
  return Array.from({ length: 12 }, (_, idx) => {
    const t = new Date(now - (11 - idx) * 15_000);
    const wave = Math.sin(idx * 0.7) * 6;
    const cpu = Math.max(8, Math.min(95, Math.round(cpuBase + wave + (idx % 3) * 2)));
    const memory = Math.max(20, Math.min(92, Math.round(memBase + (idx % 4) * 1.5)));
    const apiRpm = Math.max(4, Math.round(10 + logCount * 0.6 + (idx % 5) * 3));
    return {
      tick: t.toLocaleTimeString([], { minute: "2-digit", second: "2-digit" }),
      cpu,
      memory,
      apiRpm,
    };
  });
}

export function ResourceMonitorWidget() {
  const [profile, setProfile] = useState<ComputeProfile>("balanced");
  const [liveStreaming, setLiveStreaming] = useState(true);
  const [logCount, setLogCount] = useState(7);
  const [avgLatencyMs, setAvgLatencyMs] = useState(184);
  const [samples, setSamples] = useState<TelemetrySample[]>(() =>
    buildInitialSamples("balanced", 7),
  );

  // Performance Alerts Configuration
  const [alertConfig, setAlertConfig] = useState<AlertThresholdConfig>(DEFAULT_ALERTS);
  const [showAlertSettings, setShowAlertSettings] = useState(false);
  const [alertHistory, setAlertHistory] = useState<TriggeredAlertRecord[]>([]);
  const lastAlertKeyRef = useRef<string>("");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ALERT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AlertThresholdConfig>;
        setAlertConfig({ ...DEFAULT_ALERTS, ...parsed });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateAlertConfig = (patch: Partial<AlertThresholdConfig>) => {
    setAlertConfig((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const syncFromLogs = () => {
      const logs = getActivityLogs();
      setLogCount(logs.length);
      if (logs.length > 0) {
        const recent = logs.slice(0, 10);
        const avg = Math.round(
          recent.reduce((sum, item) => sum + (item.durationMs || 160), 0) / recent.length,
        );
        setAvgLatencyMs(avg);
      }
    };

    syncFromLogs();
    return subscribeActivityLogs(syncFromLogs);
  }, []);

  const pushSample = (targetProfile: ComputeProfile, currentLogs: number) => {
    const { cpuBase, memBase } = PROFILE_META[targetProfile];
    const nowLabel = new Date().toLocaleTimeString([], { minute: "2-digit", second: "2-digit" });
    setSamples((prev) => {
      const last = prev[prev.length - 1];
      const deltaCpu = Math.round((Math.random() - 0.48) * 10);
      const deltaMem = Math.round((Math.random() - 0.45) * 4);
      const nextCpu = Math.max(
        10,
        Math.min(94, Math.round((last?.cpu ?? cpuBase) * 0.55 + cpuBase * 0.45 + deltaCpu)),
      );
      const nextMem = Math.max(
        22,
        Math.min(90, Math.round((last?.memory ?? memBase) * 0.7 + memBase * 0.3 + deltaMem)),
      );
      const nextRpm = Math.max(
        6,
        Math.round(8 + currentLogs * 0.65 + Math.random() * (targetProfile === "turbo" ? 18 : 9)),
      );
      return [
        ...prev.slice(-11),
        { tick: nowLabel, cpu: nextCpu, memory: nextMem, apiRpm: nextRpm },
      ];
    });
  };

  useEffect(() => {
    if (!liveStreaming) return;
    const timer = window.setInterval(() => {
      pushSample(profile, logCount);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [liveStreaming, profile, logCount]);

  const handleProfileChange = (nextProfile: ComputeProfile) => {
    setProfile(nextProfile);
    setSamples(buildInitialSamples(nextProfile, logCount));
  };

  const latest = samples[samples.length - 1] ?? { tick: "now", cpu: 34, memory: 48, apiRpm: 16 };
  const profileInfo = PROFILE_META[profile];
  const memoryUsedMb = Math.round((latest.memory / 100) * 2048);
  const dailyApiUsed = Math.min(profileInfo.quotaCap, 95 + logCount * 14 + latest.apiRpm);
  const apiQuotaPct = Math.round((dailyApiUsed / profileInfo.quotaCap) * 100);

  const activeBreaches = useMemo(() => {
    if (!alertConfig.enabled) return [];
    const breaches: { metric: string; observed: string; threshold: string }[] = [];
    if (avgLatencyMs >= alertConfig.maxLatencyMs) {
      breaches.push({
        metric: "High Latency",
        observed: `${avgLatencyMs}ms`,
        threshold: `${alertConfig.maxLatencyMs}ms`,
      });
    }
    if (latest.memory >= alertConfig.maxMemoryPct) {
      breaches.push({
        metric: "Memory Spike",
        observed: `${latest.memory}%`,
        threshold: `${alertConfig.maxMemoryPct}%`,
      });
    }
    if (latest.cpu >= alertConfig.maxCpuPct) {
      breaches.push({
        metric: "CPU Spike",
        observed: `${latest.cpu}%`,
        threshold: `${alertConfig.maxCpuPct}%`,
      });
    }
    return breaches;
  }, [alertConfig, avgLatencyMs, latest.memory, latest.cpu]);

  const emitAlertEvents = (
    breaches: { metric: string; observed: string; threshold: string }[],
    simulated = false,
  ) => {
    if (breaches.length === 0) return;
    const timestamp = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    const records: TriggeredAlertRecord[] = breaches.map((b, idx) => ({
      id: `alt_${Date.now()}_${idx}`,
      metric: b.metric,
      observed: b.observed,
      threshold: b.threshold,
      timestamp,
    }));

    setAlertHistory((prev) => [...records, ...prev].slice(0, 5));

    const summaryText = breaches
      .map((b) => `${b.metric}: ${b.observed} (>= ${b.threshold})`)
      .join(" · ");

    if (alertConfig.notifyToast) {
      toast.warning(`${simulated ? "Test " : ""}Performance Alert: ${summaryText}`);
    }

    if (alertConfig.logToActivity) {
      appendActivityLog({
        source: "api_automation",
        title: simulated ? "Performance Alert Threshold Test" : "Performance Threshold Breach",
        method: "EVENT",
        endpoint: "/internal/resource-alerts",
        outcome: "error",
        durationMs: avgLatencyMs,
        summary: summaryText,
        details: { breaches, profile, simulated },
      });
    }
  };

  useEffect(() => {
    if (!alertConfig.enabled || activeBreaches.length === 0) {
      lastAlertKeyRef.current = "";
      return;
    }
    const signature = activeBreaches.map((b) => `${b.metric}:${b.threshold}`).join("|");
    if (lastAlertKeyRef.current === signature) return;
    lastAlertKeyRef.current = signature;
    emitAlertEvents(activeBreaches, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBreaches, alertConfig.enabled]);

  const simulateSpikeAlert = () => {
    const spikedLat = Math.max(avgLatencyMs, alertConfig.maxLatencyMs + 95);
    const spikedMem = Math.min(96, Math.max(latest.memory, alertConfig.maxMemoryPct + 9));
    setAvgLatencyMs(spikedLat);
    setSamples((prev) => [
      ...prev.slice(-11),
      {
        tick: new Date().toLocaleTimeString([], { minute: "2-digit", second: "2-digit" }),
        cpu: Math.min(96, Math.max(latest.cpu, alertConfig.maxCpuPct + 4)),
        memory: spikedMem,
        apiRpm: latest.apiRpm + 12,
      },
    ]);
    emitAlertEvents(
      [
        {
          metric: "High Latency",
          observed: `${spikedLat}ms`,
          threshold: `${alertConfig.maxLatencyMs}ms`,
        },
        {
          metric: "Memory Spike",
          observed: `${spikedMem}%`,
          threshold: `${alertConfig.maxMemoryPct}%`,
        },
      ],
      true,
    );
  };

  const advisory = useMemo(() => {
    if (latest.cpu >= 75 || latest.memory >= 80) {
      return {
        tone: "border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 text-[var(--color-gold)]",
        text: "High agent concurrency detected — switch to Balanced or stagger wave delays to protect response latency.",
      };
    }
    if (apiQuotaPct >= 75) {
      return {
        tone: "border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]",
        text: "API request volume climbing — batch sequence generation runs or increase scheduler intervals.",
      };
    }
    return {
      tone: "border-[var(--color-success)]/35 bg-[var(--color-success)]/10 text-[var(--color-success)]",
      text: `Optimal resource headroom (${profileInfo.maxWorkers} parallel workers, ${avgLatencyMs}ms avg API latency) — safe for Autopilot execution.`,
    };
  }, [latest.cpu, latest.memory, apiQuotaPct, profileInfo.maxWorkers, avgLatencyMs]);

  return (
    <motion.section
      id="resource-monitor"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.22 }}
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-purple)]">
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" /> System Speed &amp; Health
          </div>
          <h3 className="mt-1 font-display text-xl font-semibold">
            Computer Load &amp; Daily Usage
          </h3>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            Pick how fast the AI runs and watch CPU, memory, and daily limits in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-xs">
            {(
              [
                { id: "eco", icon: Gauge },
                { id: "balanced", icon: Scale },
                { id: "turbo", icon: Zap },
              ] as const
            ).map(({ id: p, icon: Icon }) => (
              <button
                key={p}
                type="button"
                onClick={() => handleProfileChange(p)}
                className={`rounded px-2.5 py-1 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  profile === p
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Icon className="h-3 w-3" aria-hidden="true" />
                {PROFILE_META[p].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLiveStreaming((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 font-mono text-xs transition-colors cursor-pointer ${
              liveStreaming
                ? "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]"
            }`}
          >
            {liveStreaming ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {liveStreaming ? "Live" : "Paused"}
          </button>

          <button
            type="button"
            onClick={() => pushSample(profile, logCount)}
            aria-label="Sample resource telemetry now"
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 font-mono text-xs text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[var(--color-cyan)]" />
            Sample
          </button>
        </div>
      </div>

      {/* 3 Primary Resource Gauges + Sparkline */}
      <div className="grid gap-4 lg:grid-cols-4">
        {/* CPU Card */}
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <Cpu className="h-3.5 w-3.5 text-[var(--color-cyan)]" /> CPU Utilization
            </span>
            <span className="font-mono text-xs text-[var(--color-cyan)] tabular-nums">
              {profileInfo.maxWorkers} workers
            </span>
          </div>
          <div className="font-display text-2xl font-semibold text-[var(--color-text-primary)] tabular-nums">
            {latest.cpu}%
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--color-bg-elevated)]">
            <div
              className={`h-full transition-all duration-500 ${
                latest.cpu >= alertConfig.maxCpuPct && alertConfig.enabled
                  ? "bg-[var(--color-error)]"
                  : latest.cpu >= 75
                    ? "bg-[var(--color-gold)]"
                    : "bg-[var(--color-cyan)]"
              }`}
              style={{ width: `${latest.cpu}%` }}
            />
          </div>
          <div className="font-mono text-[10px] text-[var(--color-text-secondary)]">
            Profile: {profileInfo.label} · Alert &gt;= {alertConfig.maxCpuPct}%
          </div>
        </div>

        {/* Memory Card */}
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <HardDrive className="h-3.5 w-3.5 text-[var(--color-purple)]" /> Memory Heap
            </span>
            <span className="font-mono text-xs text-[var(--color-purple)] tabular-nums">
              2,048 MB max
            </span>
          </div>
          <div className="font-display text-2xl font-semibold text-[var(--color-text-primary)] tabular-nums">
            {memoryUsedMb.toLocaleString()} MB{" "}
            <span className="font-mono text-xs font-normal text-[var(--color-text-secondary)]">
              ({latest.memory}%)
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--color-bg-elevated)]">
            <div
              className={`h-full transition-all duration-500 ${
                latest.memory >= alertConfig.maxMemoryPct && alertConfig.enabled
                  ? "bg-[var(--color-error)]"
                  : "bg-[var(--color-purple)]"
              }`}
              style={{ width: `${latest.memory}%` }}
            />
          </div>
          <div className="font-mono text-[10px] text-[var(--color-text-secondary)]">
            Sequence buffer · Alert &gt;= {alertConfig.maxMemoryPct}%
          </div>
        </div>

        {/* API Request Usage Card */}
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <Zap className="h-3.5 w-3.5 text-[var(--color-gold)]" /> API Request Usage
            </span>
            <span className="font-mono text-xs text-[var(--color-gold)] tabular-nums">
              {latest.apiRpm} req/min
            </span>
          </div>
          <div className="font-display text-2xl font-semibold text-[var(--color-text-primary)] tabular-nums">
            {dailyApiUsed.toLocaleString()}{" "}
            <span className="font-mono text-xs font-normal text-[var(--color-text-secondary)]">
              / {profileInfo.quotaCap.toLocaleString()}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--color-bg-elevated)]">
            <div
              className="h-full bg-[var(--color-gold)] transition-all duration-500"
              style={{ width: `${Math.min(100, apiQuotaPct)}%` }}
            />
          </div>
          <div className="font-mono text-[10px] text-[var(--color-text-secondary)] tabular-nums">
            {apiQuotaPct}% daily cap ·{" "}
            <span
              className={
                avgLatencyMs >= alertConfig.maxLatencyMs && alertConfig.enabled
                  ? "text-[var(--color-error)] font-semibold"
                  : ""
              }
            >
              {avgLatencyMs}ms avg latency
            </span>
          </div>
        </div>

        {/* Live Load Trend Sparkline */}
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <Activity className="h-3.5 w-3.5 text-[var(--color-success)]" /> Load Pulse
            </span>
            <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
              CPU vs Req/min
            </span>
          </div>
          <div className="mt-2 h-24 w-full" aria-label="Resource load pulse chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={samples} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                <defs>
                  <linearGradient id="cpuPulseFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-cyan)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--color-cyan)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="tick" hide />
                <Tooltip
                  contentStyle={{
                    background: "var(--color-bg-elevated)",
                    border: "1px solid var(--color-border-subtle)",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontFamily: "var(--font-mono)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cpu"
                  name="CPU %"
                  stroke="var(--color-cyan)"
                  fill="url(#cpuPulseFill)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="apiRpm"
                  name="API req/m"
                  stroke="var(--color-gold)"
                  fill="transparent"
                  strokeWidth={1.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Performance Alerts Configuration Module */}
      <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/75 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-[var(--color-text-primary)]">
              {activeBreaches.length > 0 ? (
                <BellRing className="h-4 w-4 text-[var(--color-gold)]" />
              ) : (
                <Bell className="h-4 w-4 text-[var(--color-cyan)]" />
              )}
              Performance Alerts
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
                !alertConfig.enabled
                  ? "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                  : activeBreaches.length > 0
                    ? "border-[var(--color-error)]/40 bg-[var(--color-error)]/10 text-[var(--color-error)]"
                    : "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
              }`}
            >
              {!alertConfig.enabled ? (
                "Muted"
              ) : activeBreaches.length > 0 ? (
                <>
                  <AlertTriangle className="h-3 w-3" /> {activeBreaches.length} Active Breach
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Within Thresholds
                </>
              )}
            </span>
            <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
              Latency &gt;= {alertConfig.maxLatencyMs}ms · Memory &gt;= {alertConfig.maxMemoryPct}%
              · CPU &gt;= {alertConfig.maxCpuPct}%
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={simulateSpikeAlert}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 px-2.5 font-mono text-[11px] text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20 cursor-pointer"
            >
              <AlertTriangle className="h-3 w-3" />
              Test Spike Alert
            </button>
            <button
              type="button"
              onClick={() => updateAlertConfig({ enabled: !alertConfig.enabled })}
              className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 font-mono text-[11px] whitespace-nowrap shrink-0 cursor-pointer ${
                alertConfig.enabled
                  ? "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]"
              }`}
            >
              {alertConfig.enabled ? (
                <BellRing className="h-3 w-3" aria-hidden="true" />
              ) : (
                <BellOff className="h-3 w-3" aria-hidden="true" />
              )}
              {alertConfig.enabled ? "Armed" : "Enable Alerts"}
            </button>
            <button
              type="button"
              onClick={() => setShowAlertSettings((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 font-mono text-[11px] text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
              {showAlertSettings ? "Hide Thresholds" : "Configure Thresholds"}
            </button>
          </div>
        </div>

        {showAlertSettings && (
          <div className="grid gap-3 border-t border-[var(--color-border-subtle)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <span>Max Latency (ms)</span>
                  <HelpTip
                    label="Max latency"
                    text="Warn you if replies from the server take more milliseconds than this limit."
                  />
                </span>
                <span className="text-[var(--color-cyan)]">{alertConfig.maxLatencyMs}ms</span>
              </div>
              <div className="relative">
                <Clock
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={100}
                  max={3000}
                  step={25}
                  value={alertConfig.maxLatencyMs}
                  onChange={(e) =>
                    updateAlertConfig({ maxLatencyMs: Math.max(50, Number(e.target.value) || 450) })
                  }
                  className="h-8 w-full rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 font-mono text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <span>Memory Spike (%)</span>
                  <HelpTip
                    label="Memory spike limit"
                    text="Send an alert if app memory usage goes above this percentage."
                  />
                </span>
                <span className="text-[var(--color-purple)]">{alertConfig.maxMemoryPct}%</span>
              </div>
              <div className="relative">
                <HardDrive
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-purple)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={30}
                  max={99}
                  step={5}
                  value={alertConfig.maxMemoryPct}
                  onChange={(e) =>
                    updateAlertConfig({
                      maxMemoryPct: Math.min(99, Math.max(20, Number(e.target.value) || 75)),
                    })
                  }
                  className="h-8 w-full rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 font-mono text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <span>CPU Spike (%)</span>
                  <HelpTip
                    label="CPU spike limit"
                    text="Send an alert if computer processing load climbs higher than this percentage."
                  />
                </span>
                <span className="text-[var(--color-gold)]">{alertConfig.maxCpuPct}%</span>
              </div>
              <div className="relative">
                <Cpu
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={30}
                  max={99}
                  step={5}
                  value={alertConfig.maxCpuPct}
                  onChange={(e) =>
                    updateAlertConfig({
                      maxCpuPct: Math.min(99, Math.max(20, Number(e.target.value) || 85)),
                    })
                  }
                  className="h-8 w-full rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 font-mono text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>

            <div className="flex flex-col justify-end gap-1.5 font-mono text-[11px]">
              <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertConfig.notifyToast}
                    onChange={(e) => updateAlertConfig({ notifyToast: e.target.checked })}
                    className="accent-[var(--color-cyan)]"
                  />
                  Show pop-up warning on spike
                </label>
                <HelpTip
                  label="Show pop-up warning"
                  text="Turn this on to see a quick corner pop-up whenever speed or load crosses your limit."
                />
              </div>
              <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertConfig.logToActivity}
                    onChange={(e) => updateAlertConfig({ logToActivity: e.target.checked })}
                    className="accent-[var(--color-cyan)]"
                  />
                  Save warnings in Activity Log
                </label>
                <HelpTip
                  label="Save warnings in Activity Log"
                  text="Keep a written history of every warning inside your recent activity list."
                />
              </div>
            </div>
          </div>
        )}

        {alertHistory.length > 0 && (
          <div className="border-t border-[var(--color-border-subtle)] pt-2.5 space-y-1">
            {alertHistory.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--color-gold)]"
              >
                <span>
                  ⚠ {item.metric}: {item.observed} exceeded {item.threshold} threshold
                </span>
                <span className="text-[10px] text-[var(--color-text-secondary)]">
                  {item.timestamp}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Optimization Advisory */}
      <div className={`rounded-md border px-4 py-2.5 font-mono text-xs ${advisory.tone}`}>
        {advisory.text}
      </div>
    </motion.section>
  );
}
