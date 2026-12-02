import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  icon?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  action?: React.ReactNode;
}

const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    {
      icon,
      title = "No data to display yet",
      description = "Run a pipeline or connect a data source to populate metrics and activity here.",
      actionLabel,
      onAction,
      actionHref,
      action,
      children,
      className,
      ...props
    },
    ref,
  ) => {
    const resolvedActionLabel = actionLabel ?? (onAction || actionHref ? "Get started" : undefined);

    return (
      <div
        ref={ref}
        className={cn(
          "glass-panel theme-transition flex flex-col items-center justify-center px-6 py-12 text-center",
          className,
        )}
        {...props}
      >
        <div
          aria-hidden="true"
          className="theme-transition mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/80 text-[var(--color-gold)] shadow-sm"
        >
          {icon ?? <Inbox className="h-6 w-6" />}
        </div>

        <h3 className="text-display text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">
          {title}
        </h3>

        {description && (
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--color-text-secondary)]">
            {description}
          </p>
        )}

        {children && <div className="mt-4 w-full max-w-md">{children}</div>}

        {(action || actionHref || onAction || resolvedActionLabel) && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {action ? (
              action
            ) : actionHref ? (
              <Link
                to={actionHref}
                className="btn-gold inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap"
              >
                <span>{resolvedActionLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={onAction}
                className="btn-gold inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                <span>{resolvedActionLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  },
);
EmptyState.displayName = "EmptyState";

export { EmptyState };
export default EmptyState;
