import * as React from "react";
import { cn } from "@/lib/utils";

export type SkeletonContentVariant = "metrics" | "card" | "list";

export interface SkeletonContentProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: SkeletonContentVariant;
  metricsCount?: number;
  lines?: number;
  showHeader?: boolean;
  label?: string;
}

const LINE_WIDTHS = ["w-full", "w-5/6", "w-2/3", "w-4/5", "w-3/4"];

const SkeletonContent = React.forwardRef<HTMLDivElement, SkeletonContentProps>(
  (
    {
      variant = "metrics",
      metricsCount = 3,
      lines = 2,
      showHeader = variant === "card",
      label = "Loading content",
      className,
      ...props
    },
    ref,
  ) => {
    const metricSlots = Array.from({ length: Math.max(0, metricsCount) }, (_, i) => i);
    const lineSlots = Array.from({ length: Math.max(0, lines) }, (_, i) => i);

    return (
      <div
        ref={ref}
        role="status"
        aria-busy="true"
        aria-label={label}
        className={cn(
          variant === "card" && "glass-panel theme-transition p-5",
          "flex flex-col gap-4",
          className,
        )}
        {...props}
      >
        <span className="sr-only">{label}</span>

        {showHeader && (
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="skeleton-pulse h-9 w-9 shrink-0 rounded-md" />
              <div className="flex-1 space-y-2 min-w-0">
                <div className="skeleton-pulse h-4 w-40 max-w-full" />
                <div className="skeleton-pulse h-3 w-56 max-w-full opacity-80" />
              </div>
            </div>
            <div className="skeleton-pulse h-5 w-16 shrink-0 rounded" />
          </div>
        )}

        {variant !== "list" && metricSlots.length > 0 && (
          <div
            className={cn(
              "grid gap-3",
              metricSlots.length === 1
                ? "grid-cols-1"
                : metricSlots.length === 2
                  ? "grid-cols-1 sm:grid-cols-2"
                  : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
            )}
          >
            {metricSlots.map((idx) => (
              <div
                key={idx}
                className="theme-transition rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-3.5 py-2.5 space-y-2"
              >
                <div className="skeleton-pulse h-3 w-20" />
                <div className="skeleton-pulse h-6 w-24" />
                <div className="skeleton-pulse h-2.5 w-28 opacity-75" />
              </div>
            ))}
          </div>
        )}

        {lineSlots.length > 0 && (
          <div className="space-y-2.5">
            {lineSlots.map((idx) => (
              <div
                key={idx}
                className={cn(
                  "skeleton-pulse",
                  variant === "list" ? "h-4" : "h-3",
                  LINE_WIDTHS[idx % LINE_WIDTHS.length],
                )}
              />
            ))}
          </div>
        )}
      </div>
    );
  },
);
SkeletonContent.displayName = "SkeletonContent";

export { SkeletonContent };
export default SkeletonContent;
