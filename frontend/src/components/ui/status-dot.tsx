import * as React from "react";
import { cn } from "@/lib/utils";

export type StatusDotVariant = "cyan" | "gold" | "gray";
export type StatusDotState = "active" | "complete" | "idle";
export type StatusDotKind = StatusDotVariant | StatusDotState;

export interface StatusDotProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: StatusDotKind;
  status?: StatusDotKind;
  label?: string;
}

const DOT_MAP: Record<StatusDotKind, { className: string; defaultLabel: string }> = {
  cyan: { className: "dot-cyan", defaultLabel: "active" },
  active: { className: "dot-cyan", defaultLabel: "active" },
  gold: { className: "dot-gold", defaultLabel: "complete" },
  complete: { className: "dot-gold", defaultLabel: "complete" },
  gray: { className: "dot-gray", defaultLabel: "idle" },
  idle: { className: "dot-gray", defaultLabel: "idle" },
};

const StatusDot = React.forwardRef<HTMLSpanElement, StatusDotProps>(
  (
    {
      variant,
      status,
      label,
      className,
      "aria-label": ariaLabel,
      "aria-hidden": ariaHidden,
      ...props
    },
    ref,
  ) => {
    const key = variant ?? status ?? "gray";
    const config = DOT_MAP[key] ?? DOT_MAP.gray;
    const isAriaHidden = ariaHidden === true || ariaHidden === "true";
    const resolvedAriaLabel = isAriaHidden
      ? undefined
      : (ariaLabel ?? label ?? config.defaultLabel);

    return (
      <span
        ref={ref}
        data-dot={key}
        aria-hidden={ariaHidden}
        aria-label={resolvedAriaLabel}
        className={cn("inline-block shrink-0", config.className, className)}
        {...props}
      />
    );
  },
);
StatusDot.displayName = "StatusDot";

export { StatusDot };
export default StatusDot;
