import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  Clock,
  Layers,
  ListChecks,
  Sparkles,
  Target,
  Upload,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { useCampaign } from "@/context/CampaignContext";
import { getDataMode, type DataMode } from "@/lib/api";
import { seedCompleteDemoWorkspace } from "@/lib/demo/server";

type StageTone = "complete" | "active" | "error" | "idle";

interface StageCardItem {
  key: string;
  stepLabel: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: StageTone;
  badgeText: string;
  kpiValue: string;
  detailText: string;
}

export function CommandSummaryWidget() {
  const { state, setState } = useCampaign();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    const sync = () => setDataMode(getDataMode());
    sync();
    window.addEventListener("ie-data-mode-change", sync);
    return () => window.removeEventListener("ie-data-mode-change", sync);
  }, []);

  const emailCount = Array.isArray(state.emails) ? state.emails.length : 0;
  const matchedCount = state.mergeResult?.matched ?? 0;

  const offerDone = Boolean(state.offerId);
  const uploadDone = state.mergeStatus === "complete";
  const uploadStaged =
    !uploadDone &&
    (state.mergeStatus === "processing" ||
      Boolean(state.extractedFileId) ||
      Boolean(state.validatedFileId));
  const pipelineDone = Boolean(state.jobId) && emailCount > 0;
  const pipelineActive = Boolean(state.jobId) && emailCount === 0;
  const resultsDone = emailCount > 0;
  const payout = Math.max(0, Number(state.offerPayout) || 0);
  const offerType = state.offerType || "CPA";

  const stages: StageCardItem[] = [
    {
      key: "offer",
      stepLabel: "1. Offer",
      to: "/offer",
      icon: Target,
      tone: offerDone ? "complete" : "idle",
      badgeText: offerDone ? "Ready" : "Not Set",
      kpiValue: offerDone
        ? payout > 0
          ? `$${payout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${offerType}`
          : `${offerType} Offer Ready`
        : "Pick an Offer",
      detailText: offerDone
        ? `${state.offerName || `Offer ${state.offerId?.slice(0, 8)}`}${state.subjectA && state.subjectB ? " · A/B Test" : ""}`
        : "Set what you are promoting",
    },
    {
      key: "upload",
      stepLabel: "2. Leads",
      to: "/upload",
      icon: Upload,
      tone:
        state.mergeStatus === "error"
          ? "error"
          : uploadDone
            ? "complete"
            : uploadStaged
              ? "active"
              : "idle",
      badgeText:
        state.mergeStatus === "error"
          ? "Error"
          : uploadDone
            ? "Clean"
            : uploadStaged
              ? "Loaded"
              : "Empty",
      kpiValue: uploadDone
        ? `${matchedCount.toLocaleString()} Good Leads`
        : uploadStaged
          ? "Files Ready"
          : "0 Leads",
      detailText: uploadDone
        ? `Bad emails removed · ${state.mergeResult?.unmatched ?? 0} skipped`
        : uploadStaged
          ? "Ready to match & clean"
          : "Upload your contact list",
    },
    {
      key: "pipeline",
      stepLabel: "3. Emails",
      to: "/pipeline",
      icon: Workflow,
      tone: pipelineDone ? "complete" : pipelineActive ? "active" : "idle",
      badgeText: pipelineDone ? "Done" : pipelineActive ? "Writing" : "Waiting",
      kpiValue: state.jobId ? `Batch ${state.jobId.slice(0, 8)}` : "Not Written Yet",
      detailText: pipelineDone
        ? "3-day email drafts ready"
        : pipelineActive
          ? "Writing custom emails…"
          : "Needs clean leads first",
    },
    {
      key: "results",
      stepLabel: "4. Send",
      to: "/results",
      icon: ListChecks,
      tone: resultsDone ? "complete" : pipelineActive ? "active" : "idle",
      badgeText: resultsDone ? "Ready" : pipelineActive ? "Soon" : "Empty",
      kpiValue: resultsDone ? `${emailCount.toLocaleString()} Emails` : "0 Emails",
      detailText: resultsDone
        ? payout > 0 && (state.landingConvRate || 0) > 0
          ? `Est. value $${Math.round(emailCount * ((state.landingConvRate || 0) / 100) * payout).toLocaleString()}`
          : "Ready for wave launch"
        : "Your written emails appear here",
    },
  ];

  const completedStages = stages.filter((s) => s.tone === "complete").length;

  const handleQuickPopulate = () => {
    setSeeding(true);
    try {
      const seeded = seedCompleteDemoWorkspace({ completePipeline: true });
      setState((prev) => ({
        ...prev,
        offerId: seeded.offerId,
        offerName: seeded.offer.name,
        offerPayout: seeded.offer.payout ?? 5,
        offerNiche: seeded.offer.niche,
        subjectA: seeded.subjectA,
        subjectB: seeded.subjectB,
        extractedFileId: seeded.extractedFileId,
        validatedFileId: seeded.validatedFileId,
        fileId: seeded.fileId,
        jobId: seeded.jobId,
        mergeStatus: "complete",
        mergeResult: {
          matched: seeded.matchedCount,
          unmatched: seeded.unmatchedCount,
          preview: [],
        },
        keywords: seeded.keywords,
        emails: seeded.emails,
      }));
      toast.success(
        `Loaded sample setup: ${seeded.matchedCount} leads & ${seeded.emails.length} emails ready.`,
      );
    } finally {
      setSeeding(false);
    }
  };

  return (
    <section
      aria-label="Campaign Checklist"
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 px-4 py-3.5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-cyan)]">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" /> Campaign Checklist
          </span>
          <span className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] px-2 py-0.5 font-mono text-[10px] text-[var(--color-text-secondary)] tabular-nums">
            {completedStages}/4 steps ready
          </span>
        </div>

        {dataMode === "demo" && completedStages < 4 && (
          <button
            type="button"
            onClick={handleQuickPopulate}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 px-2.5 py-1 font-mono text-[11px] text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{seeding ? "Loading…" : "Fill With Sample Data"}</span>
          </button>
        )}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {stages.map((stage) => {
          const Icon = stage.icon;
          const badgeStyle =
            stage.tone === "complete"
              ? "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
              : stage.tone === "active"
                ? "border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]"
                : stage.tone === "error"
                  ? "border-[var(--color-error)]/40 bg-[var(--color-error)]/10 text-[var(--color-error)]"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]";

          const cardBorder =
            stage.tone === "complete"
              ? "border-[var(--color-success)]/25 hover:border-[var(--color-success)]/50"
              : stage.tone === "active"
                ? "border-[var(--color-cyan)]/35 hover:border-[var(--color-cyan)]/60"
                : "border-[var(--color-border-subtle)] hover:border-[var(--color-gold)]/40";

          return (
            <Link
              key={stage.key}
              to={stage.to}
              className={`group flex flex-col justify-between rounded-md border bg-[var(--color-bg-primary)]/70 px-3.5 py-2.5 transition-colors ${cardBorder}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)] group-hover:text-[var(--color-text-primary)]">
                  <Icon className="h-3 w-3" />
                  {stage.stepLabel}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${badgeStyle}`}
                >
                  {stage.tone === "complete" ? (
                    <CheckCircle2 className="h-2.5 w-2.5" />
                  ) : stage.tone === "active" ? (
                    <Clock className="h-2.5 w-2.5" />
                  ) : null}
                  {stage.badgeText}
                </span>
              </div>

              <div className="mt-1.5 font-display text-sm font-semibold text-[var(--color-text-primary)] tabular-nums truncate">
                {stage.kpiValue}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)] truncate">
                {stage.detailText}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
