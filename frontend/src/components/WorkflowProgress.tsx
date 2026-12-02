import { Link } from "@tanstack/react-router";
import { BarChart3, Check, Send, Sparkles, Target, Upload } from "lucide-react";
import { useCampaign } from "@/context/CampaignContext";
import { cn } from "@/lib/utils";

export interface WorkflowProgressProps {
  currentStep: 1 | 2 | 3 | 4 | 5;
  className?: string;
}

export function WorkflowProgress({ currentStep, className }: WorkflowProgressProps) {
  const { state } = useCampaign();

  const steps = [
    {
      num: 1 as const,
      title: "Pick Offer",
      to: "/offer",
      icon: Target,
      done: Boolean(state.offerId),
    },
    {
      num: 2 as const,
      title: "Add Leads",
      to: "/upload",
      icon: Upload,
      done: state.mergeStatus === "complete",
    },
    {
      num: 3 as const,
      title: "Write Emails",
      to: "/pipeline",
      icon: Sparkles,
      done: Boolean(state.emails && state.emails.length > 0),
    },
    {
      num: 4 as const,
      title: "Send Emails",
      to: "/results",
      icon: Send,
      done: Boolean(state.jobId && state.emails && state.emails.length > 0 && currentStep > 4),
    },
    {
      num: 5 as const,
      title: "See Results",
      to: "/analytics",
      icon: BarChart3,
      done: false,
    },
  ];

  return (
    <nav
      aria-label="Campaign steps"
      className={cn(
        "rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3",
        className,
      )}
    >
      <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {steps.map((step) => {
          const isCurrent = step.num === currentStep;
          const isDone = step.done && !isCurrent;
          const StepIcon = step.icon;

          return (
            <li key={step.num}>
              <Link
                to={step.to}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap",
                  isCurrent
                    ? "bg-[var(--color-gold)]/15 border border-[var(--color-gold)]/60 text-[var(--color-gold)]"
                    : isDone
                      ? "bg-[var(--color-success)]/10 border border-[var(--color-success)]/35 text-[var(--color-success)] hover:bg-[var(--color-success)]/15"
                      : "bg-[var(--color-bg-elevated)]/45 border border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-border-subtle)]",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-mono font-semibold tabular-nums",
                    isCurrent
                      ? "bg-[var(--color-gold)] text-[#0f1117]"
                      : isDone
                        ? "bg-[var(--color-success)] text-[#0f1117]"
                        : "bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]",
                  )}
                >
                  {isDone ? <Check className="h-3 w-3" aria-hidden="true" /> : step.num}
                </span>
                <StepIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{step.title}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default WorkflowProgress;
