import { AlertTriangle, CircleDot, PauseCircle } from "lucide-react";
import { classifyOfferStatus, formatOfferStatusLabel } from "@/lib/offerStatus";
import { cn } from "@/lib/utils";

interface OfferStatusIndicatorProps {
  status?: string | null;
  dailyCap?: number;
  compact?: boolean;
  className?: string;
}

export function OfferStatusIndicator({
  status,
  dailyCap,
  compact = false,
  className,
}: OfferStatusIndicatorProps) {
  const label = formatOfferStatusLabel(status);
  const category = classifyOfferStatus(status);

  const tooltip =
    category === "active"
      ? "Offer status: Active — eligible for live waves"
      : category === "testing"
        ? "Offer status: Testing — test campaign evaluation"
        : category === "limited"
          ? `Offer status: ${label}${dailyCap && dailyCap > 0 ? ` · Daily cap ${dailyCap}/day` : " · Volume/cap restrictions apply"}`
          : category === "paused"
            ? `Offer status: ${label} — offer is currently paused`
            : `Offer status: ${label}`;

  return (
    <span
      data-offer-status={category}
      title={tooltip}
      aria-label={tooltip}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border font-mono uppercase tracking-wide select-none whitespace-nowrap",
        compact
          ? "px-1.5 py-0.5 text-[10px] font-semibold"
          : "px-2 py-0.5 text-[11px] font-semibold",
        category === "active" && "border-green-500/45 bg-green-500/12 text-green-400",
        category === "testing" && "border-amber-500/45 bg-amber-500/12 text-amber-400",
        category === "limited" && "border-orange-500/45 bg-orange-500/12 text-orange-400",
        category === "paused" && "border-zinc-500/40 bg-zinc-500/12 text-zinc-400",
        category === "other" && "border-zinc-500/35 bg-zinc-500/10 text-zinc-400",
        className,
      )}
    >
      {category === "active" && (
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-green-400" />
        </span>
      )}
      {category === "testing" && (
        <CircleDot className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
      )}
      {category === "limited" && (
        <AlertTriangle className="h-3 w-3 shrink-0 text-orange-400" aria-hidden="true" />
      )}
      {category === "paused" && (
        <PauseCircle className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
      )}
      {category === "other" && (
        <CircleDot className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
