import * as React from "react";
import { Activity, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getActivityLogs,
  subscribeActivityLogs,
  type ActivityLogRecord,
  type ActivityOutcome,
  type ActivitySource,
} from "@/lib/activityLog";
import { StatusDot, type StatusDotVariant } from "@/components/ui/status-dot";
import { StatusBadge } from "@/components/StatusBadge";
import { SkeletonContent } from "@/components/SkeletonContent";
import { EmptyState } from "@/components/EmptyState";

export interface RecentActivityProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  items?: ActivityLogRecord[];
  limit?: number;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  loading?: boolean;
  showEndpoint?: boolean;
  emptyMessage?: string;
}

const SOURCE_LABELS: Record<ActivitySource, string> = {
  agent_mission: "Agent",
  strategy_rule: "Strategy",
  scheduler: "Scheduler",
  api_automation: "Automation",
};

const OUTCOME_DOT: Record<ActivityOutcome, StatusDotVariant> = {
  success: "cyan",
  awaiting_approval: "gold",
  skipped: "gray",
  error: "gray",
};

const OUTCOME_LABEL: Record<ActivityOutcome, string> = {
  success: "Completed",
  awaiting_approval: "Approval Queued",
  skipped: "Skipped",
  error: "Error",
};

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

const RecentActivity = React.forwardRef<HTMLDivElement, RecentActivityProps>(
  (
    {
      items,
      limit = 5,
      title = "Recent Activity",
      subtitle = "Latest automated actions and system events",
      loading = false,
      showEndpoint = true,
      emptyMessage = "No recent actions have been recorded yet.",
      className,
      ...props
    },
    ref,
  ) => {
    const [storedLogs, setStoredLogs] = React.useState<ActivityLogRecord[]>([]);

    React.useEffect(() => {
      if (items !== undefined) return;
      setStoredLogs(getActivityLogs());
      return subscribeActivityLogs(() => {
        setStoredLogs(getActivityLogs());
      });
    }, [items]);

    const feed = React.useMemo(() => {
      const source = items ?? storedLogs;
      return limit > 0 ? source.slice(0, limit) : source;
    }, [items, storedLogs, limit]);

    const hasPendingApproval = feed.some((entry) => entry.outcome === "awaiting_approval");

    return (
      <section
        ref={ref}
        aria-label="Recent activity feed"
        className={cn("glass-panel theme-transition p-5 flex flex-col gap-4", className)}
        {...props}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/80 text-[var(--color-cyan)]">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-display text-base font-semibold tracking-tight text-[var(--color-text-primary)] truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">{subtitle}</p>
              )}
            </div>
          </div>
          <StatusBadge
            status={loading ? "busy" : hasPendingApproval ? "busy" : "online"}
            label={
              loading ? "Syncing" : hasPendingApproval ? "Review Queued" : `${feed.length} Events`
            }
            className="shrink-0"
          />
        </div>

        {loading ? (
          <SkeletonContent variant="list" lines={Math.min(5, limit || 4)} showHeader={false} />
        ) : feed.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-5 w-5" />}
            title="No recent activity"
            description={emptyMessage}
            className="border-dashed bg-transparent shadow-none backdrop-blur-none py-8"
          />
        ) : (
          <ol className="divide-y divide-[var(--color-border-subtle)]/80">
            {feed.map((entry) => {
              const dotVariant = OUTCOME_DOT[entry.outcome] ?? "gray";
              const fullTimestamp = new Date(entry.timestamp).toLocaleString();
              return (
                <li
                  key={entry.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <StatusDot
                      variant={dotVariant}
                      label={OUTCOME_LABEL[entry.outcome]}
                      className="mt-1.5"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-[var(--color-text-primary)]">
                          {entry.title}
                        </span>
                        <span className="text-mono rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                          {SOURCE_LABELS[entry.source] ?? entry.source}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                        {entry.summary}
                      </p>
                      {showEndpoint && (
                        <div className="text-mono flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-text-secondary)]/85">
                          <span>
                            {entry.method} {entry.endpoint}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{entry.durationMs}ms</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <time
                    dateTime={entry.timestamp}
                    title={fullTimestamp}
                    className="text-mono shrink-0 text-[11px] tabular-nums text-[var(--color-text-secondary)] whitespace-nowrap pt-0.5"
                  >
                    {formatRelativeTime(entry.timestamp)}
                  </time>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    );
  },
);
RecentActivity.displayName = "RecentActivity";

export { RecentActivity };
export default RecentActivity;
