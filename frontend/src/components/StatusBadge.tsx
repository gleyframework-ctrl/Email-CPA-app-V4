import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/ui/status-dot";

export type StatusBadgeConnectionState = "online" | "offline" | "busy";

export type StatusBadgeState =
  | StatusBadgeConnectionState
  | "connected"
  | "connecting"
  | "disconnected"
  | "active"
  | "processing"
  | "running"
  | "idle"
  | "pending"
  | "paused"
  | "complete"
  | "completed";

export type StatusBadgeDot = "cyan" | "gray" | "gold";

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  status: StatusBadgeState;
  label?: ReactNode;
  dot?: StatusBadgeDot;
  size?: "sm" | "md";
}

const STATUS_CONFIG: Record<StatusBadgeState, { dot: StatusBadgeDot; defaultLabel: string }> = {
  online: { dot: "cyan", defaultLabel: "Online" },
  offline: { dot: "gray", defaultLabel: "Offline" },
  busy: { dot: "gold", defaultLabel: "Busy" },
  connected: { dot: "cyan", defaultLabel: "Connected" },
  connecting: { dot: "cyan", defaultLabel: "Connecting" },
  active: { dot: "cyan", defaultLabel: "Active" },
  processing: { dot: "cyan", defaultLabel: "Processing" },
  running: { dot: "cyan", defaultLabel: "Running" },
  idle: { dot: "gray", defaultLabel: "Idle" },
  pending: { dot: "gray", defaultLabel: "Pending" },
  paused: { dot: "gray", defaultLabel: "Paused" },
  disconnected: { dot: "gray", defaultLabel: "Disconnected" },
  complete: { dot: "gold", defaultLabel: "Complete" },
  completed: { dot: "gold", defaultLabel: "Completed" },
};

const CONTAINER_VARIANT: Record<StatusBadgeDot, string> = {
  cyan: "border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]",
  gray: "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 text-[var(--color-text-secondary)]",
  gold: "border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 text-[var(--color-gold)]",
};

const SIZE_CLASSES: Record<"sm" | "md", string> = {
  sm: "px-2 py-0.5 text-[11px] gap-1.5",
  md: "px-2.5 py-1 text-xs gap-2",
};

export function StatusBadge({
  status,
  label,
  dot,
  size = "sm",
  className,
  children,
  ...props
}: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.offline;
  const resolvedDot = dot ?? config.dot;
  const content = children ?? label ?? config.defaultLabel;

  return (
    <span
      data-status={status}
      data-dot={resolvedDot}
      className={cn(
        "inline-flex items-center rounded border text-mono font-medium leading-none tracking-tight select-none",
        SIZE_CLASSES[size],
        CONTAINER_VARIANT[resolvedDot],
        className,
      )}
      {...props}
    >
      <StatusDot variant={resolvedDot} aria-hidden="true" />
      <span className="whitespace-nowrap">{content}</span>
    </span>
  );
}

export default StatusBadge;
