import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Check, Download, Mail, PartyPopper, Sparkles, Wand2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmailAutomationPreview } from "@/components/EmailAutomationPreview";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { SubjectSplitPreview } from "@/components/SubjectSplitPreview";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { useCampaign } from "@/context/CampaignContext";
import { apiFetch, downloadFile, getDataMode, type DataMode } from "@/lib/api";
import { usePolling } from "@/hooks/usePolling";

export const Route = createFileRoute("/pipeline")({
  ssr: false,
  component: PipelinePage,
});

type StatusValue = "pending" | "running" | "complete" | "failed" | (string & {});

interface StatusPayload {
  status: StatusValue;
  progress?: number;
  current_step?: string;
  error?: string;
  [k: string]: unknown;
}

function unwrap(json: unknown): Record<string, unknown> {
  if (
    json &&
    typeof json === "object" &&
    "data" in json &&
    json.data !== null &&
    typeof json.data === "object"
  ) {
    return json.data as Record<string, unknown>;
  }
  return (json ?? {}) as Record<string, unknown>;
}

function pickString(obj: Record<string, unknown>, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v) return v;
  }
  return null;
}

function pickEmailCount(obj: Record<string, unknown>): number | null {
  for (const k of [
    "email_count",
    "emails_generated",
    "total_emails",
    "email_total",
    "count",
    "total",
    "generated",
  ]) {
    const v = obj[k];
    if (typeof v === "number") return v;
    if (typeof v === "string" && v && !Number.isNaN(Number(v))) return Number(v);
  }
  for (const k of ["emails", "results", "rows"]) {
    const v = obj[k];
    if (Array.isArray(v)) return v.length;
  }
  return null;
}

function PipelinePage() {
  const { state, setState } = useCampaign();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [finalStatus, setFinalStatus] = useState<StatusPayload | null>(null);

  useEffect(() => {
    const syncMode = () => setDataMode(getDataMode());
    syncMode();
    window.addEventListener("ie-data-mode-change", syncMode);
    return () => window.removeEventListener("ie-data-mode-change", syncMode);
  }, []);

  const seedAndRunDemoPipeline = async () => {
    setStarting(true);
    setError(null);
    setFinalStatus(null);
    try {
      const { seedCompleteDemoWorkspace } = await import("@/lib/demo/server");
      const seeded = await seedCompleteDemoWorkspace({ completePipeline: false });
      setState((s) => ({
        ...s,
        offerId: seeded.offerId,
        offerName: seeded.offer.name,
        offerPayout: seeded.offer.payout,
        offerNiche: seeded.offer.niche,
        extractedFileId: seeded.extractedFileId,
        validatedFileId: seeded.validatedFileId,
        fileId: seeded.fileId,
        mergeStatus: "complete",
        mergeResult: {
          matched: seeded.matchedCount,
          unmatched: seeded.unmatchedCount,
          preview: [],
        },
        jobId: seeded.jobId,
        subjectA: seeded.subjectA,
        subjectB: seeded.subjectB,
      }));
      start();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const fetchStatus = useCallback(async (): Promise<StatusPayload> => {
    if (!state.jobId) throw new Error("no job");
    const res = await apiFetch(`/api/status/${state.jobId}`);
    if (!res.ok) throw new Error(`Status check failed (${res.status})`);
    return unwrap(await res.json()) as StatusPayload;
  }, [state.jobId]);

  const shouldContinue = useCallback((d: StatusPayload) => {
    const s = (d.status ?? "").toLowerCase();
    return s === "pending" || s === "running";
  }, []);

  const onComplete = useCallback((d: StatusPayload) => {
    setFinalStatus(d);
  }, []);

  const { data, isPolling, start } = usePolling<StatusPayload>(
    fetchStatus,
    shouldContinue,
    onComplete,
    1200,
  );

  // Resume polling if we already have a job (e.g. page refresh).
  useEffect(() => {
    if (state.jobId && !isPolling && !finalStatus) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.jobId]);

  const startPipeline = async () => {
    if (!state.fileId || !state.offerId) return;
    setStarting(true);
    setError(null);
    setFinalStatus(null);
    try {
      const res = await apiFetch(
        `/api/process/${state.fileId}?offer_id=${encodeURIComponent(state.offerId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      const payload = unwrap(await res.json().catch(() => ({})));
      if (!res.ok) {
        throw new Error(
          (typeof payload.error === "string" && payload.error) ||
            (typeof payload.message === "string" && payload.message) ||
            `Failed to start pipeline (${res.status})`,
        );
      }
      const jobId = pickString(payload, "job_id", "jobId", "id");
      if (!jobId) throw new Error("Pipeline started but no job id was returned");
      setState((s) => ({ ...s, jobId }));
      start();
    } catch (err) {
      setError(
        err instanceof TypeError ? "Network error — server unreachable" : (err as Error).message,
      );
    } finally {
      setStarting(false);
    }
  };

  const status = finalStatus ?? data;
  const statusValue = (status?.status ?? "").toLowerCase();
  const isComplete = statusValue === "complete";
  const isFailed = statusValue === "failed";
  const progress = Math.min(100, Math.max(0, status?.progress ?? 0));
  const step = status?.current_step ?? "Waiting to start…";
  const emailCount = status ? pickEmailCount(status) : null;
  const matched = state.mergeResult?.matched ?? null;

  const failureMessage =
    (status && typeof status.error === "string" && status.error) ||
    (status && typeof status.message === "string" && status.message) ||
    error;

  const download = () => {
    if (state.jobId) {
      downloadFile(`/api/download/${state.jobId}`, `results_${state.jobId}.csv`).catch((err) =>
        setError((err as Error).message),
      );
    }
  };

  return (
    <AppShell title="Step 3 — Write Your Emails">
      <div className="max-w-4xl space-y-6">
        <WorkflowProgress currentStep={3} />
        <SectionAudioExplainer sectionId="pipeline" />

        {dataMode === "demo" &&
          (!state.offerId || state.mergeStatus !== "complete") &&
          !state.jobId && (
            <div className="rounded-lg border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[var(--color-text-primary)]">
                <span className="font-semibold text-[var(--color-cyan)]">
                  Practice Mode Quick Start:
                </span>{" "}
                Run with sample data in 1 click or{" "}
                <Link to="/upload" className="text-[var(--color-gold)] hover:underline">
                  add your own list first
                </Link>
                .
              </div>
              <button
                type="button"
                onClick={seedAndRunDemoPipeline}
                disabled={starting}
                className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {starting ? "Starting…" : "Try with Sample Data"}
              </button>
            </div>
          )}

        {!state.jobId ? (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6">
            <div className="flex items-center gap-2 font-display text-lg font-semibold">
              <Mail className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
              <span>Ready to write your personalized emails</span>
              <HelpTip
                label="Write My Emails"
                text="Tapping Write My Emails turns your offer and lead list into friendly 3-day messages for every person."
              />
            </div>
            <div className="text-sm text-[var(--color-text-secondary)] mt-1">
              {state.fileId && state.offerId
                ? `You have ${matched !== null ? matched : "your"} clean contacts ready. Click below and we will write a 3-day email series for each person.`
                : dataMode === "demo"
                  ? "Click 'Try with Sample Data' above or finish Steps 1 & 2 first."
                  : "Finish Step 1 (Pick Your Offer) and Step 2 (Add Leads) before writing your live emails."}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={startPipeline}
                disabled={starting || !state.fileId || !state.offerId}
                className="btn-gold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {starting ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Writing Emails…
                  </span>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" aria-hidden="true" />
                    Write My Emails
                  </>
                )}
              </button>
              {dataMode === "demo" && (!state.fileId || !state.offerId) && (
                <button
                  type="button"
                  onClick={seedAndRunDemoPipeline}
                  disabled={starting}
                  className="btn-outline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
                  Try with Sample Data
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6">
            <div className="flex items-center justify-between">
              <div className="font-display font-semibold">
                {isComplete ? "Emails Finished!" : "Writing Your Emails…"}
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-text-secondary)]">
                {isPolling && <span className="dot-cyan" />}
                {isComplete ? "Ready" : statusValue || "Working"}
              </div>
            </div>
            <div className="mt-4 h-2 rounded-full bg-[var(--color-bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-gold)] transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-2 font-mono text-xs text-[var(--color-text-secondary)]">
              {progress}% · {step}
            </div>
          </div>
        )}

        {state.jobId && (
          <PipelineStepper status={status} progress={progress} complete={isComplete} />
        )}

        {isComplete && (
          <div className="rounded-lg border border-green-500/50 bg-green-500/10 p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-green-500/40 bg-green-500/15 text-green-400">
              <PartyPopper className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="font-display text-2xl font-semibold text-green-400">
              All emails are ready!
            </div>
            <div className="text-sm text-[var(--color-text-primary)]">
              {emailCount !== null
                ? `${emailCount} personalized emails written and ready to review or send.`
                : "Your emails are ready to read and send."}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/results"
                className="btn-gold inline-flex items-center gap-2 px-6 py-3 text-base font-semibold whitespace-nowrap shrink-0"
              >
                Next: Step 4 (Read &amp; Send Emails)
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                onClick={download}
                className="inline-flex items-center gap-2 rounded-md bg-green-600 px-6 py-3 text-base font-semibold text-green-50 hover:bg-green-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download CSV
              </button>
            </div>
          </div>
        )}

        {/* 3-Email Follow-Up Plan */}
        <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
                Your 3-Email Follow-Up Plan
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                Each person gets up to 3 friendly, personal emails — and we stop automatically as
                soon as they reply.
              </p>
            </div>
            <span className="font-mono text-xs text-[var(--color-cyan)]">
              Auto-pauses on reply · Tests 2 subject lines
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
            <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3 space-y-1">
              <div className="text-[var(--color-gold)] font-semibold">Day 1 · Friendly Hello</div>
              <p className="font-sans text-xs text-[var(--color-text-secondary)]">
                Starts with their city and company name plus a quick, easy question.
              </p>
            </div>
            <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3 space-y-1">
              <div className="text-[var(--color-cyan)] font-semibold">Day 3 · Helpful Proof</div>
              <p className="font-sans text-xs text-[var(--color-text-secondary)]">
                Shares a quick real-world example of results other teams in their area saw.
              </p>
            </div>
            <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3 space-y-1">
              <div className="text-[var(--color-success)] font-semibold">Day 6 · Direct Link</div>
              <p className="font-sans text-xs text-[var(--color-text-secondary)]">
                Gives them your main link with a simple 1-click unsubscribe option.
              </p>
            </div>
          </div>
        </section>

        <SubjectSplitPreview
          subjectA={state.subjectA}
          subjectB={state.subjectB}
          offerName={state.offerName}
          niche={state.offerNiche}
        />

        <EmailAutomationPreview />

        {isFailed && (
          <div className="rounded-lg border border-[var(--color-error)]/50 bg-[var(--color-error)]/10 p-4 text-sm text-[var(--color-error)]">
            Pipeline failed{failureMessage ? `: ${failureMessage}` : "."}
          </div>
        )}

        {!isFailed && error && <div className="text-sm text-[var(--color-error)]">{error}</div>}
      </div>
    </AppShell>
  );
}

const AGENT_STEPS = [
  { label: "Topics", match: "keyword" },
  { label: "Buyers", match: "avatar" },
  { label: "Clean List", match: "filter" },
  { label: "Personalize", match: "icebreaker" },
  { label: "Write Emails", match: "copywriter" },
];

function currentStepIndex(status: StatusPayload | null, progress: number) {
  const steps = status?.steps as { state?: string; name?: string }[] | undefined;
  if (Array.isArray(steps) && steps.length > 0) {
    const active = steps.findIndex((s) => s?.state === "active");
    if (active >= 0) return active;
    const done = steps.filter((s) => s?.state === "complete").length;
    if (done > 0) return Math.min(done, steps.length - 1);
  }
  const name = String(status?.current_step ?? "").toLowerCase();
  const byName = AGENT_STEPS.findIndex((s) => name.includes(s.match));
  if (byName >= 0) return byName;
  return Math.min(AGENT_STEPS.length - 1, Math.floor(progress / (100 / AGENT_STEPS.length)));
}

function PipelineStepper({
  status,
  progress,
  complete,
}: {
  status: StatusPayload | null;
  progress: number;
  complete: boolean;
}) {
  const current = currentStepIndex(status, progress);

  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {AGENT_STEPS.map((step, i) => {
        const kind = complete || i < current ? "complete" : i === current ? "active" : "pending";
        return (
          <li
            key={step.label}
            className={`flex items-center gap-2 rounded-md border px-3 py-2 font-mono text-xs ${
              kind === "complete"
                ? "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                : kind === "active"
                  ? "border-[var(--color-cyan)]/50 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)]"
            }`}
          >
            {kind === "complete" ? (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : kind === "active" ? (
              <span className="dot-cyan" />
            ) : (
              <span className="dot-gray" />
            )}
            <span>
              {i + 1}. {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
