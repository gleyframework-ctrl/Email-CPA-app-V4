import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  Check,
  CheckCheck,
  Layers,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Split,
  Trash2,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { autoEvaluateAndPromoteExperiments, listExperiments } from "@/lib/experiments";
import { formatNotificationTime, useNotifications } from "@/lib/notifications";

export const Route = createFileRoute("/notifications")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Notification Center — Income Engine" },
      {
        name: "description",
        content:
          "Audit log of Auto-Declare Winner subject line promotions and 30-day anomaly alerts.",
      },
    ],
  }),
  component: NotificationsPage,
});

type LogFilter = "all" | "auto" | "anomalies" | "manual" | "unread";

function NotificationsPage() {
  const { notifications, unreadCount, markRead, markAllRead, remove, clearAll } =
    useNotifications();
  const [filter, setFilter] = useState<LogFilter>("all");
  const [search, setSearch] = useState("");
  const [checking, setChecking] = useState(false);

  const summary = useMemo(() => {
    const winnerNotes = notifications.filter((n) => n.type !== "performance_anomaly" && n.metrics);
    const autoCount = winnerNotes.filter((n) => n.automatic).length;
    const anomalyCount = notifications.filter((n) => n.type === "performance_anomaly").length;
    const avgLift =
      winnerNotes.length > 0
        ? Number(
            (
              winnerNotes.reduce((sum, n) => sum + (n.metrics?.liftPct ?? 0), 0) /
              winnerNotes.length
            ).toFixed(1),
          )
        : 0;
    return {
      total: notifications.length,
      autoCount,
      anomalyCount,
      unreadCount,
      avgLift,
    };
  }, [notifications, unreadCount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filter === "auto" && (n.type === "performance_anomaly" || !n.automatic)) return false;
      if (filter === "anomalies" && n.type !== "performance_anomaly") return false;
      if (filter === "manual" && (n.type === "performance_anomaly" || n.automatic)) return false;
      if (filter === "unread" && n.read) return false;
      if (!q) return true;
      const hay = [
        n.title,
        n.message,
        n.experimentName,
        n.metrics?.winningSubject ?? "",
        n.metrics?.losingSubject ?? "",
        n.metrics?.metricLabel ?? "",
        n.anomaly?.metricLabel ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [notifications, filter, search]);

  const handleEvaluateNow = async () => {
    setChecking(true);
    try {
      const res = await listExperiments();
      const { promoted } = await autoEvaluateAndPromoteExperiments(res.experiments);
      if (promoted.length > 0) {
        toast.success(
          `Auto-Declare Winner promoted ${promoted.length} experiment${promoted.length === 1 ? "" : "s"}.`,
        );
      } else {
        toast.info("All experiments checked — no new promotions reached thresholds.");
      }
    } catch {
      toast.error("Failed to evaluate experiments.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <AppShell title="Alerts & Winners">
      <div className="max-w-6xl space-y-6">
        <SectionAudioExplainer sectionId="notifications" />

        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div className="px-4 py-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <Bell className="h-3.5 w-3.5 text-[var(--color-text-secondary)]" aria-hidden="true" />
              <span>Total Alerts</span>
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {summary.total}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <Award className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
              <span>Auto-Picked Winners</span>
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-success)]">
              {summary.autoCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                ({summary.avgLift > 0 ? `+${summary.avgLift}%` : `${summary.avgLift}%`} avg lift)
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <AlertTriangle className="h-3.5 w-3.5 text-[var(--color-error)]" aria-hidden="true" />
              <span>Drop Warnings</span>
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-error)]">
              {summary.anomalyCount}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <Bell className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              <span>Unread Alerts</span>
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
              {summary.unreadCount}
            </div>
          </div>
        </div>

        {/* Filter & Actions Bar */}
        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold">Alerts &amp; Winner Log</h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                Every winning subject line picked automatically and any sudden drops in opens or
                clicks.
              </p>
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
                    placeholder="Search alerts or subjects…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                  />
                </div>
                <HelpTip
                  label="Search alerts"
                  text="Type any subject line or alert keyword to quickly find it in your log."
                />
              </div>
              <div className="inline-flex flex-wrap rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                {(
                  [
                    { id: "all", label: "All", icon: Layers },
                    { id: "auto", label: "Auto-Winners", icon: Award },
                    { id: "anomalies", label: "Drop Alerts", icon: AlertTriangle },
                    { id: "manual", label: "Manual", icon: SlidersHorizontal },
                    { id: "unread", label: "Unread", icon: Bell },
                  ] as { id: LogFilter; label: string; icon: typeof Layers }[]
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        filter === item.id
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      <Icon className="h-3 w-3" aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={checking}
                onClick={handleEvaluateNow}
                className="rounded border border-[var(--color-cyan)]/50 px-2.5 py-1.5 text-xs font-mono text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
              >
                {checking ? (
                  <Spinner className="h-3 w-3" />
                ) : (
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                )}
                Check Winners
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllRead()}
                  className="rounded border border-[var(--color-gold)]/50 px-2.5 py-1.5 text-xs font-mono text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCheck className="h-3 w-3" aria-hidden="true" /> Mark all read
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearAll()}
                  className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-xs font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Clear log
                </button>
              )}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-3">
              <Trophy className="h-8 w-8 text-[var(--color-text-secondary)] mx-auto opacity-60" />
              <div className="text-sm font-medium text-[var(--color-text-primary)]">
                {notifications.length === 0
                  ? "No alerts or winners logged yet"
                  : "No alerts match your current filter"}
              </div>
              <p className="text-xs text-[var(--color-text-secondary)] max-w-md mx-auto leading-relaxed">
                Winning subject lines and sudden drops in email opens or clicks will appear here
                automatically.
              </p>
              <div className="pt-1 flex flex-wrap justify-center gap-2">
                <Link
                  to="/experiments"
                  className="btn-gold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Split className="h-3.5 w-3.5" aria-hidden="true" />
                  Subject A/B Tests
                </Link>
                <Link
                  to="/analytics"
                  className="btn-outline text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  See Results
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {filtered.map((item) => {
                if (item.type === "performance_anomaly" && item.anomaly) {
                  const anom = item.anomaly;
                  const isCritical = anom.severity === "critical";
                  const unitSuffix = anom.unit === "%" ? "%" : "";

                  return (
                    <div
                      key={item.id}
                      className={`p-5 space-y-3 ${
                        item.read ? "bg-transparent" : "bg-[var(--color-error)]/5"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="font-mono text-xs flex flex-wrap items-center gap-2 text-[var(--color-text-secondary)] tabular-nums">
                            <span
                              className={
                                isCritical
                                  ? "text-[var(--color-error)]"
                                  : "text-[var(--color-gold)]"
                              }
                            >
                              {isCritical ? "Critical Anomaly" : "Performance Anomaly"}
                            </span>
                            {anom.isTestSimulation && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Diagnostic Test</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{formatNotificationTime(item.createdAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(item.createdAt).toLocaleString()}</span>
                            {!item.read && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[var(--color-gold)] font-medium">Unread</span>
                              </>
                            )}
                          </div>
                          <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                            <AlertTriangle
                              className={`h-4 w-4 ${
                                isCritical
                                  ? "text-[var(--color-error)]"
                                  : "text-[var(--color-gold)]"
                              }`}
                            />
                            {anom.campaignId} — {anom.metricLabel}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2">
                          {!item.read && (
                            <button
                              type="button"
                              onClick={() => markRead(item.id)}
                              className="rounded border border-[var(--color-gold)]/50 px-2.5 py-1 text-xs font-mono text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Check className="h-3 w-3" /> Mark read
                            </button>
                          )}
                          <Link
                            to="/analytics"
                            className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs font-mono text-[var(--color-cyan)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <span>Inspect Dashboard</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => remove(item.id)}
                            aria-label={`Delete anomaly notification ${anom.metricLabel}`}
                            className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-[var(--color-text-primary)]">{item.message}</p>

                      <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/30 font-mono text-xs tabular-nums">
                        <div className="px-3 py-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                            Today&apos;s Score
                          </div>
                          <div className="mt-0.5 text-[var(--color-error)]">
                            {anom.currentValue}
                            {unitSuffix}
                          </div>
                        </div>
                        <div className="px-3 py-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                            30-Day Normal Avg
                          </div>
                          <div className="mt-0.5 text-[var(--color-text-primary)]">
                            {anom.rollingAvg30}
                            {unitSuffix}
                          </div>
                        </div>
                        <div className="px-3 py-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                            Drop From Normal
                          </div>
                          <div className="mt-0.5 text-[var(--color-error)]">-{anom.dropPct}%</div>
                        </div>
                        <div className="px-3 py-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                            Warning Limit
                          </div>
                          <div className="mt-0.5 text-[var(--color-text-primary)]">
                            -{anom.thresholdPct}%
                          </div>
                        </div>
                        <div className="px-3 py-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                            Drop Size &amp; Date
                          </div>
                          <div className="mt-0.5 text-[var(--color-text-primary)]">
                            {anom.zScore}σ · {anom.dateLabel}
                          </div>
                        </div>
                      </div>

                      <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                        Recommended action: {anom.recommendedAction}
                      </div>
                    </div>
                  );
                }

                const metrics = item.metrics;
                if (!metrics) return null;
                const winIsA = metrics.winningVariant === "A";
                const winOpen = winIsA ? metrics.openRateA : metrics.openRateB;
                const loseOpen = winIsA ? metrics.openRateB : metrics.openRateA;
                const winCtr = winIsA ? metrics.ctrA : metrics.ctrB;
                const loseCtr = winIsA ? metrics.ctrB : metrics.ctrA;

                return (
                  <div
                    key={item.id}
                    className={`p-5 space-y-3 ${
                      item.read ? "bg-transparent" : "bg-[var(--color-gold)]/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-mono text-xs flex flex-wrap items-center gap-2 text-[var(--color-text-secondary)] tabular-nums">
                          <span
                            className={
                              item.automatic
                                ? "text-[var(--color-success)]"
                                : "text-[var(--color-cyan)]"
                            }
                          >
                            {item.automatic ? "Auto-Declared Winner" : "Manual Promotion"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatNotificationTime(item.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{new Date(item.createdAt).toLocaleString()}</span>
                          {!item.read && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--color-gold)] font-medium">Unread</span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
                          {item.experimentName} — Promoted Variant {metrics.winningVariant} (
                          {metrics.trafficAllocation} traffic)
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        {!item.read && (
                          <button
                            type="button"
                            onClick={() => markRead(item.id)}
                            className="rounded border border-[var(--color-gold)]/50 px-2.5 py-1 text-xs font-mono text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Check className="h-3 w-3" /> Mark read
                          </button>
                        )}
                        <Link
                          to="/experiments"
                          className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs font-mono text-[var(--color-cyan)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <span>View Test</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => remove(item.id)}
                          aria-label={`Delete notification for ${item.experimentName}`}
                          className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded border border-[var(--color-success)]/40 bg-[var(--color-success)]/5 px-3 py-2">
                        <div className="font-mono text-[11px] text-[var(--color-success)]">
                          Winning Subject (Variant {metrics.winningVariant} · 100% traffic)
                        </div>
                        <div className="mt-1 text-sm text-[var(--color-text-primary)]">
                          {metrics.winningSubject}
                        </div>
                      </div>
                      <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-3 py-2">
                        <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                          Retiring Subject (Variant {winIsA ? "B" : "A"} · 0% traffic)
                        </div>
                        <div className="mt-1 text-sm text-[var(--color-text-secondary)]">
                          {metrics.losingSubject}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/30 font-mono text-xs tabular-nums">
                      <div className="px-3 py-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                          Decision Rule
                        </div>
                        <div className="mt-0.5 text-[var(--color-text-primary)]">
                          {metrics.metricLabel}
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                          Open Rate (Win vs Other)
                        </div>
                        <div className="mt-0.5 text-[var(--color-text-primary)]">
                          {winOpen}% vs {loseOpen}%
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                          CTR (Win vs Other)
                        </div>
                        <div className="mt-0.5 text-[var(--color-text-primary)]">
                          {winCtr}% vs {loseCtr}%
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                          Relative Lift
                        </div>
                        <div className="mt-0.5 text-[var(--color-success)]">
                          {metrics.liftPct >= 0 ? `+${metrics.liftPct}%` : `${metrics.liftPct}%`}
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                          Sends &amp; Window
                        </div>
                        <div className="mt-0.5 text-[var(--color-text-primary)]">
                          {metrics.totalSent} sends · {metrics.elapsedHours}/
                          {metrics.evaluationHours}h
                        </div>
                      </div>
                    </div>

                    <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                      Variant A: {metrics.sentA} sent · {metrics.opensA} opens ({metrics.openRateA}
                      %) · {metrics.clicksA} clicks ({metrics.ctrA}%) | Variant B: {metrics.sentB}{" "}
                      sent · {metrics.opensB} opens ({metrics.openRateB}%) · {metrics.clicksB}{" "}
                      clicks ({metrics.ctrB}%)
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
