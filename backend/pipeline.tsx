import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useCampaign } from "@/context/CampaignContext";
import { apiCall } from "@/lib/api";
import { usePolling } from "@/hooks/usePolling";

export const Route = createFileRoute("/pipeline")({
  ssr: false,
  component: PipelinePage,
});

// Backend returns snake_case job_id and a raw status string.
interface StartResult {
  job_id?: string;
  jobId?: string;
  status?: string;
}

// Backend statuses are "processing" / "complete" / "failed".
// Accept those AND the camel/word variants so polling always terminates.
interface JobStatus {
  status: string;
  progress: number;
  current_step: string;
}

const isRunning = (s?: string) =>
  s === "pending" || s === "running" || s === "processing";
const isDone = (s?: string) => s === "completed" || s === "complete";
const labelFor = (s?: string) =>
  s === "complete" ? "completed" : s || "pending";

function PipelinePage() {
  const { state, setState } = useCampaign();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // The merged (email+url) file is what the pipeline must process.
  // It lives in state.mergeResult as file_id (snake_case) at runtime.
  const mergedFileId =
    (state.mergeResult as unknown as
      | { file_id?: string; fileId?: string }
      | null)?.file_id ??
    (state.mergeResult as unknown as
      | { file_id?: string; fileId?: string }
      | null)?.fileId ??
    null;

  useEffect(() => {
    if (!state.offerId || state.mergeStatus !== "complete") {
      navigate({ to: "/upload", replace: true });
    }
  }, [state.offerId, state.mergeStatus, navigate]);

  // Real polling route is /api/status/{job_id} (NOT /api/jobs/...).
  const fetchStatus = useCallback(async () => {
    if (!state.jobId) throw new Error("no job");
    return apiCall<JobStatus>("GET", `/api/status/${state.jobId}`);
  }, [state.jobId]);

  const shouldContinue = useCallback(
    (d: JobStatus) => isRunning(d.status),
    [],
  );

  const onComplete = useCallback(
    (d: JobStatus) => {
      if (isDone(d.status)) navigate({ to: "/results" });
    },
    [navigate],
  );

  const { data, isPolling, start } = usePolling<JobStatus>(
    fetchStatus,
    shouldContinue,
    onComplete,
    2000,
  );

  useEffect(() => {
    if (state.jobId && !isPolling) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.jobId]);

  const startPipeline = async () => {
    if (!mergedFileId) {
      setError(
        "No merged file found in state. Go back to Upload and click Merge lists again.",
      );
      return;
    }
    setStarting(true);
    setError(null);
    try {
      // Pass offer_id so backend can fetch per-offer business fields for footer
      const processUrl = state.offerId
        ? `/api/process/${mergedFileId}?offer_id=${state.offerId}`
        : `/api/process/${mergedFileId}`;

      const result = await apiCall<StartResult>("POST", processUrl);
      console.log("PIPELINE START RESPONSE:", JSON.stringify(result));

      const jid = result?.job_id ?? result?.jobId ?? null;
      const st = result?.status ?? "";

      if (!jid) {
        setError(
          "Pipeline returned 200 but no job id. Open the Console and send the PIPELINE START RESPONSE line.",
        );
        return;
      }

      setState((s) => ({ ...s, jobId: jid }));

      // This backend runs the agent synchronously, so the start response is
      // usually already "complete" → go straight to Results. Otherwise poll.
      if (isDone(st)) {
        navigate({ to: "/results" });
      } else {
        start();
      }
    } catch (err) {
      console.log("PIPELINE START ERROR:", (err as Error).message);
      setError((err as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const progress = data?.progress ?? 0;
  const step = data?.current_step ?? "Waiting to start…";

  return (
    <AppShell title="Step 3 — Run pipeline">
      <div className="max-w-2xl space-y-6">
        {!state.jobId ? (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6">
            <div className="font-display font-semibold">Ready to process</div>
            <div className="text-sm text-[var(--color-text-secondary)] mt-1">
              Merge is complete ({state.mergeResult?.matched ?? 0} matched
              rows). Kick off the enrichment pipeline.
            </div>
            <button
              onClick={startPipeline}
              disabled={starting || !mergedFileId}
              className="btn-gold mt-4"
            >
              {starting ? "Starting…" : "Start pipeline"}
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6">
            <div className="flex items-center justify-between">
              <div className="font-display font-semibold">
                Job {state.jobId.slice(0, 8)}
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-text-secondary)]">
                {isPolling && <span className="dot-cyan" />}
                {labelFor(data?.status)}
              </div>
            </div>
            <div className="mt-4 h-2 rounded-full bg-[var(--color-bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-gold)] transition-all duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, progress))}%`,
                }}
              />
            </div>
            <div className="mt-2 font-mono text-xs text-[var(--color-text-secondary)]">
              {progress}% · {step}
            </div>
            {data?.status === "failed" && (
              <div className="mt-4 text-sm text-[var(--color-error)]">
                Pipeline failed.
              </div>
            )}
          </div>
        )}
        {error && (
          <div className="text-sm text-[var(--color-error)]">{error}</div>
        )}
      </div>
    </AppShell>
  );
}