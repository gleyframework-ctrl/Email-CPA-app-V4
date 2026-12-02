import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  Check,
  CheckCheck,
  Layers,
  RefreshCw,
  Split,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { autoEvaluateAndPromoteExperiments, listExperiments } from "@/lib/experiments";
import {
  formatNotificationTime,
  useNotifications,
  type AppNotification,
} from "@/lib/notifications";

type DrawerFilter = "all" | "auto" | "anomalies" | "unread";

export function NotificationCenter() {
  const { notifications, unreadCount, markRead, markAllRead, remove, clearAll } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<DrawerFilter>("all");
  const [checking, setChecking] = useState(false);

  // Silent background check once on shell mount so eligible Auto-Declare Winner tests
  // log promotions even when browsing outside /experiments or /results.
  useEffect(() => {
    let active = true;
    listExperiments()
      .then((res) => autoEvaluateAndPromoteExperiments(res.experiments))
      .then(({ promoted }) => {
        if (!active || promoted.length === 0) return;
        const summary = promoted.map((p) => `"${p.name}" → Variant ${p.winner_variant}`).join(", ");
        toast.success(`Auto-Declare Winner promoted: ${summary}`);
      })
      .catch(() => {
        /* ignore background fetch failures */
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === "auto" && (n.type === "performance_anomaly" || !n.automatic)) return false;
      if (filter === "anomalies" && n.type !== "performance_anomaly") return false;
      if (filter === "unread" && n.read) return false;
      return true;
    });
  }, [notifications, filter]);

  const runEvaluationCheck = async () => {
    setChecking(true);
    try {
      const res = await listExperiments();
      const { promoted } = await autoEvaluateAndPromoteExperiments(res.experiments);
      if (promoted.length > 0) {
        toast.success(
          `Promoted ${promoted.length} winner${promoted.length === 1 ? "" : "s"} and logged metrics`,
        );
      } else {
        toast.info("No pending experiments met both timeframe and send thresholds.");
      }
    } catch {
      toast.error("Unable to evaluate experiments right now.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open Notification Center (${unreadCount} unread)`}
        className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
          unreadCount > 0
            ? "border-[var(--color-gold)]/70 bg-[var(--color-gold)]/10 text-[var(--color-gold)] hover:bg-[var(--color-gold)]/15"
            : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
        }`}
      >
        <Bell className="h-3.5 w-3.5 shrink-0" />
        <span>Notifications</span>
        <span className="tabular-nums font-semibold">{unreadCount}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55"
          onClick={() => setOpen(false)}
        >
          <aside
            role="dialog"
            aria-label="Notification Center"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
                  Notification Center
                </h2>
                <div className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums mt-0.5">
                  {notifications.length} logged · {unreadCount} unread
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/notifications"
                  onClick={() => setOpen(false)}
                  className="font-mono text-xs text-[var(--color-cyan)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Full Log <ArrowUpRight className="h-3 w-3" />
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Notification Center"
                  className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Filter & Toolbar */}
            <div className="px-5 py-2.5 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                {(
                  [
                    { id: "all", label: "All", icon: Layers },
                    { id: "auto", label: "Winners", icon: Award },
                    { id: "anomalies", label: "Drops", icon: AlertTriangle },
                    { id: "unread", label: "Unread", icon: Bell },
                  ] as { id: DrawerFilter; label: string; icon: typeof Layers }[]
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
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

              <div className="flex items-center gap-2 font-mono text-xs">
                <button
                  type="button"
                  disabled={checking}
                  onClick={runEvaluationCheck}
                  className="inline-flex items-center gap-1 text-[var(--color-cyan)] hover:underline whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${checking ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Check
                </button>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllRead()}
                    className="inline-flex items-center gap-1 text-[var(--color-gold)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCheck className="h-3 w-3" aria-hidden="true" /> Mark all read
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearAll()}
                    className="inline-flex items-center gap-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Notification List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--color-border-subtle)]">
              {filtered.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <Trophy className="h-7 w-7 text-[var(--color-text-secondary)] mx-auto opacity-60" />
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">
                    {notifications.length === 0
                      ? "No alerts logged yet"
                      : "No alerts match this filter"}
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] max-w-xs mx-auto leading-relaxed">
                    Winning subject lines and sudden drops in opens or clicks appear here
                    automatically.
                  </p>
                  <div className="pt-1 flex flex-wrap justify-center gap-2">
                    <Link
                      to="/experiments"
                      onClick={() => setOpen(false)}
                      className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Split className="h-3.5 w-3.5" aria-hidden="true" />
                      Subject A/B Tests
                    </Link>
                    <Link
                      to="/analytics"
                      onClick={() => setOpen(false)}
                      className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Drop Monitor
                    </Link>
                  </div>
                </div>
              ) : (
                filtered.map((item) => (
                  <NotificationItem
                    key={item.id}
                    item={item}
                    onMarkRead={() => markRead(item.id)}
                    onRemove={() => remove(item.id)}
                    onNavigate={() => setOpen(false)}
                  />
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function NotificationItem({
  item,
  onMarkRead,
  onRemove,
  onNavigate,
}: {
  item: AppNotification;
  onMarkRead: () => void;
  onRemove: () => void;
  onNavigate: () => void;
}) {
  if (item.type === "performance_anomaly" && item.anomaly) {
    const anom = item.anomaly;
    const isCritical = anom.severity === "critical";
    const unitSuffix = anom.unit === "%" ? "%" : "";

    return (
      <div
        className={`px-5 py-4 space-y-2.5 transition-colors ${
          item.read ? "bg-transparent" : "bg-[var(--color-error)]/5"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="font-mono text-[11px] flex flex-wrap items-center gap-1.5 text-[var(--color-text-secondary)] tabular-nums">
            <span className={isCritical ? "text-[var(--color-error)]" : "text-[var(--color-gold)]"}>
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
            {!item.read && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--color-gold)] font-medium">Unread</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!item.read && (
              <button
                type="button"
                onClick={onMarkRead}
                title="Mark as read"
                aria-label="Mark notification as read"
                className="rounded p-1 text-[var(--color-gold)] hover:bg-[var(--color-bg-elevated)]"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onRemove}
              title="Remove notification"
              aria-label="Remove notification"
              className="rounded p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <AlertTriangle
            className={`h-4 w-4 shrink-0 mt-0.5 ${
              isCritical ? "text-[var(--color-error)]" : "text-[var(--color-gold)]"
            }`}
          />
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-[var(--color-text-primary)]">
              {anom.campaignId} — {anom.metricLabel}
            </div>
            <div className="text-xs text-[var(--color-text-secondary)]">{item.message}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border-subtle)] rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 font-mono text-[11px] tabular-nums">
          <div className="px-2.5 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              Current
            </div>
            <div className="mt-0.5 text-[var(--color-error)]">
              {anom.currentValue}
              {unitSuffix}
            </div>
          </div>
          <div className="px-2.5 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              30d Rolling Avg
            </div>
            <div className="mt-0.5 text-[var(--color-text-primary)]">
              {anom.rollingAvg30}
              {unitSuffix}
            </div>
          </div>
          <div className="px-2.5 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              Drop Variance
            </div>
            <div className="mt-0.5 text-[var(--color-error)]">-{anom.dropPct}%</div>
          </div>
          <div className="px-2.5 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              Threshold
            </div>
            <div className="mt-0.5 text-[var(--color-text-primary)]">-{anom.thresholdPct}%</div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-0.5 font-mono text-[11px]">
          <span className="text-[var(--color-text-secondary)] truncate">
            {anom.recommendedAction}
          </span>
          <Link
            to="/analytics"
            onClick={onNavigate}
            className="text-[var(--color-cyan)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 ml-2"
          >
            <span>Inspect</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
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
      className={`px-5 py-4 space-y-2.5 transition-colors ${
        item.read ? "bg-transparent" : "bg-[var(--color-gold)]/5"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="font-mono text-[11px] flex flex-wrap items-center gap-1.5 text-[var(--color-text-secondary)] tabular-nums">
          <span
            className={item.automatic ? "text-[var(--color-success)]" : "text-[var(--color-cyan)]"}
          >
            {item.automatic ? "Auto-Declared Winner" : "Manual Promotion"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatNotificationTime(item.createdAt)}</span>
          {!item.read && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--color-gold)] font-medium">Unread</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!item.read && (
            <button
              type="button"
              onClick={onMarkRead}
              title="Mark as read"
              aria-label="Mark notification as read"
              className="rounded p-1 text-[var(--color-gold)] hover:bg-[var(--color-bg-elevated)]"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            title="Remove notification"
            aria-label="Remove notification"
            className="rounded p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <div className="text-sm font-semibold text-[var(--color-text-primary)]">
          {item.experimentName} — Variant {metrics.winningVariant} ({metrics.trafficAllocation}{" "}
          traffic)
        </div>
        <div className="text-xs text-[var(--color-text-primary)]">
          Promoted subject:{" "}
          <span className="font-mono text-[var(--color-cyan)]">
            &ldquo;{metrics.winningSubject}&rdquo;
          </span>
        </div>
        <div className="text-xs text-[var(--color-text-secondary)]">
          Baseline Variant {winIsA ? "B" : "A"}: &ldquo;{metrics.losingSubject}&rdquo;
        </div>
      </div>

      {/* Metrics Snapshot at Time of Promotion */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border-subtle)] rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 font-mono text-[11px] tabular-nums">
        <div className="px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Open Rate
          </div>
          <div className="mt-0.5 text-[var(--color-text-primary)]">
            {winOpen}% <span className="text-[var(--color-text-secondary)]">vs {loseOpen}%</span>
          </div>
        </div>
        <div className="px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            CTR
          </div>
          <div className="mt-0.5 text-[var(--color-text-primary)]">
            {winCtr}% <span className="text-[var(--color-text-secondary)]">vs {loseCtr}%</span>
          </div>
        </div>
        <div className="px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            {metrics.metricLabel} Lift
          </div>
          <div className="mt-0.5 text-[var(--color-success)]">
            {metrics.liftPct >= 0 ? `+${metrics.liftPct}%` : `${metrics.liftPct}%`}
          </div>
        </div>
        <div className="px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Sample / Window
          </div>
          <div className="mt-0.5 text-[var(--color-text-primary)]">
            {metrics.totalSent} · {metrics.elapsedHours}/{metrics.evaluationHours}h
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-0.5 font-mono text-[11px]">
        <span className="text-[var(--color-text-secondary)] tabular-nums">
          A: {metrics.sentA} sent ({metrics.opensA} opens, {metrics.clicksA} clicks) · B:{" "}
          {metrics.sentB} sent ({metrics.opensB} opens, {metrics.clicksB} clicks)
        </span>
        <Link
          to="/experiments"
          onClick={onNavigate}
          className="text-[var(--color-cyan)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 ml-2"
        >
          <span>View</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
