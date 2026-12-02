import * as React from "react";
import { cn } from "@/lib/utils";
import { StatusBadge, type StatusBadgeState } from "@/components/StatusBadge";
import { SkeletonContent } from "@/components/SkeletonContent";

export interface DashboardCardMetric {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  accent?: "default" | "cyan" | "gold" | "success" | "error";
}

export interface DashboardCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  status?: StatusBadgeState;
  statusLabel?: React.ReactNode;
  metrics?: DashboardCardMetric[];
  footer?: React.ReactNode;
  loading?: boolean;
}

const METRIC_ACCENT: Record<NonNullable<DashboardCardMetric["accent"]>, string> = {
  default: "text-[var(--color-text-primary)]",
  cyan: "text-[var(--color-cyan)]",
  gold: "text-[var(--color-gold)]",
  success: "text-[var(--color-success)]",
  error: "text-[var(--color-error)]",
};

const DashboardCard = React.forwardRef<HTMLDivElement, DashboardCardProps>(
  (
    {
      title,
      subtitle,
      icon,
      status = "online",
      statusLabel,
      metrics,
      footer,
      loading = false,
      children,
      className,
      ...props
    },
    ref,
  ) => {
    return (
      <div
        ref={ref}
        className={cn("glass-panel theme-transition p-5 flex flex-col gap-4", className)}
        {...props}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/80 text-[var(--color-gold)]">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-display text-base font-semibold tracking-tight text-[var(--color-text-primary)] truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">{subtitle}</p>
              )}
            </div>
          </div>
          <StatusBadge status={status} label={statusLabel} className="shrink-0" />
        </div>

        {loading ? (
          <SkeletonContent showHeader={false} metricsCount={metrics?.length || 3} lines={2} />
        ) : (
          <>
            {metrics && metrics.length > 0 && (
              <div
                className={cn(
                  "grid gap-3",
                  metrics.length === 1
                    ? "grid-cols-1"
                    : metrics.length === 2
                      ? "grid-cols-1 sm:grid-cols-2"
                      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
                )}
              >
                {metrics.map((metric) => (
                  <div
                    key={metric.label}
                    className="theme-transition rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/55 px-3.5 py-2.5"
                  >
                    <div className="text-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                      {metric.label}
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-mono text-lg font-semibold tabular-nums",
                        METRIC_ACCENT[metric.accent ?? "default"],
                      )}
                    >
                      {metric.value}
                    </div>
                    {metric.hint && (
                      <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
                        {metric.hint}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {children}
          </>
        )}

        {footer && (
          <div className="pt-3 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-secondary)]">
            {footer}
          </div>
        )}
      </div>
    );
  },
);
DashboardCard.displayName = "DashboardCard";

export { DashboardCard };
export default DashboardCard;
