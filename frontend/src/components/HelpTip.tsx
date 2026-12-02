import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface HelpTipProps {
  text: string;
  label?: string;
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
}

export function HelpTip({ text, label, side = "top", className }: HelpTipProps) {
  const [open, setOpen] = useState(false);

  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOpen((prev) => !prev);
            }}
            aria-label={label ? `Help for ${label}` : "More info"}
            className={cn(
              "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--color-text-secondary)]/85 hover:text-[var(--color-cyan)] focus-visible:text-[var(--color-cyan)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-cyan)] transition-colors cursor-help",
              className,
            )}
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side={side}
          sideOffset={6}
          className="z-[90] max-w-[240px] rounded-md border border-[var(--color-border-subtle)] bg-[#141923] px-3 py-2 font-sans text-xs font-normal leading-relaxed text-[var(--color-text-primary)] shadow-xl"
        >
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default HelpTip;
