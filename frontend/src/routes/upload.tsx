import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Flame,
  PartyPopper,
  RefreshCw,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { useCampaign } from "@/context/CampaignContext";
import { apiFetch, getDataMode, type DataMode } from "@/lib/api";
import { buildPriorityListCsv, useSmartSegments } from "@/lib/smartSegments";

export const Route = createFileRoute("/upload")({
  ssr: false,
  component: UploadPage,
});

type CardStatus =
  | { phase: "idle" }
  | { phase: "waking" }
  | { phase: "uploading" }
  | { phase: "success"; filename: string; rowCount: number | null; fileId: string }
  | { phase: "error"; message: string };

const idle: CardStatus = { phase: "idle" };

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip the "data:...;base64," prefix
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

function pickString(json: Record<string, unknown>, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = json[k];
    if (typeof v === "string" && v) return v;
  }
  return null;
}

function pickNumber(json: Record<string, unknown>, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = json[k];
    if (typeof v === "number") return v;
  }
  return null;
}

async function postUpload(filename: string, data: string): Promise<Response> {
  return apiFetch("/api/upload-json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, data }),
  });
}

function UploadPage() {
  const { state, setState } = useCampaign();
  const { priorityContacts } = useSmartSegments();
  const navigate = useNavigate();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const [extracted, setExtracted] = useState<CardStatus>(idle);
  const [validated, setValidated] = useState<CardStatus>(idle);
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeDone, setMergeDone] = useState<{
    matched: number | null;
    unmatched: number | null;
    fileId: string | null;
  } | null>(null);

  useEffect(() => {
    const syncMode = () => setDataMode(getDataMode());
    syncMode();
    window.addEventListener("ie-data-mode-change", syncMode);
    return () => window.removeEventListener("ie-data-mode-change", syncMode);
  }, []);

  const loadSampleOfferAndLists = async () => {
    if (!state.offerId) {
      const { buildSampleOffer } = await import("@/lib/demo/sampleLists");
      const sample = buildSampleOffer();
      const res = await apiFetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sample),
      });
      if (res.ok) {
        const created = (await res.json()) as { id?: string };
        if (created.id) {
          setState((s) => ({
            ...s,
            offerId: created.id!,
            offerName: sample.name,
            offerPayout: sample.payout,
            offerNiche: sample.niche,
          }));
        }
      }
    }
    await loadSampleLists();
  };

  const upload = async (file: File, setCard: React.Dispatch<React.SetStateAction<CardStatus>>) => {
    setMergeDone(null);
    setMergeError(null);
    setCard({ phase: "waking" });
    // Wake-up ping — ignore all errors
    try {
      await apiFetch("/");
    } catch {
      /* server may be cold; ignore */
    }

    let base64: string;
    try {
      base64 = await fileToBase64(file);
    } catch (err) {
      setCard({ phase: "error", message: (err as Error).message });
      return;
    }

    setCard({ phase: "uploading" });

    const attempt = async (): Promise<{ fileId: string; rowCount: number | null }> => {
      let lastError: Error | null = null;
      for (let i = 0; i < 2; i++) {
        if (i === 1) await new Promise((r) => setTimeout(r, 2500));
        try {
          const res = await postUpload(file.name, base64);
          if (res.status === 502) {
            lastError = new Error("Server is still waking up (502)");
            continue;
          }
          if (!res.ok) {
            const text = await res.text().catch(() => "");
            throw new Error(text || `Upload failed (${res.status})`);
          }
          const json = (await res.json()) as Record<string, unknown>;
          const payload =
            json && typeof json.data === "object" && json.data !== null
              ? (json.data as Record<string, unknown>)
              : json;
          const fileId = pickString(payload, "file_id", "fileId", "id");
          if (!fileId) throw new Error("Upload succeeded but no file id was returned");
          return { fileId, rowCount: pickNumber(payload, "row_count", "rowCount", "rows") };
        } catch (err) {
          // Network errors get one retry too; other errors rethrow
          if (err instanceof TypeError) {
            lastError = new Error("Network error — server unreachable");
            continue;
          }
          throw err;
        }
      }
      throw lastError ?? new Error("Upload failed");
    };

    try {
      const { fileId, rowCount } = await attempt();
      setCard({ phase: "success", filename: file.name, rowCount, fileId });
    } catch (err) {
      setCard({ phase: "error", message: (err as Error).message });
    }
  };

  const bothReady = extracted.phase === "success" && validated.phase === "success";

  const loadSampleLists = async () => {
    const { buildSampleLists } = await import("@/lib/demo/sampleLists");
    const { extractedCsv, validatedCsv, extractedFilename, validatedFilename } = buildSampleLists();
    const toFile = (csv: string, name: string) => new File([csv], name, { type: "text/csv" });
    await upload(toFile(extractedCsv, extractedFilename), setExtracted);
    await upload(toFile(validatedCsv, validatedFilename), setValidated);
  };

  const loadPrioritySegmentList = async () => {
    if (priorityContacts.length === 0) return;
    const csv = buildPriorityListCsv(priorityContacts);
    const toFile = (content: string, name: string) =>
      new File([content], name, { type: "text/csv" });
    await upload(toFile(csv, "priority_segment_extracted.csv"), setExtracted);
    await upload(toFile(csv, "priority_segment_validated.csv"), setValidated);
  };

  const merge = async () => {
    if (extracted.phase !== "success" || validated.phase !== "success") return;
    setMerging(true);
    setMergeError(null);
    setMergeDone(null);
    try {
      const res = await apiFetch("/api/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extracted_file_id: extracted.fileId,
          validated_file_id: validated.fileId,
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Merge failed (${res.status})`);
      }
      const json = (await res.json()) as Record<string, unknown>;
      const payload =
        json && typeof json.data === "object" && json.data !== null
          ? (json.data as Record<string, unknown>)
          : json;
      const fileId = pickString(payload, "file_id", "fileId", "merged_file_id", "id");
      const matched = pickNumber(payload, "matched", "leads_matched", "matched_count");
      const unmatched = pickNumber(payload, "unmatched", "leads_unmatched", "unmatched_count");
      setMergeDone({ matched, unmatched, fileId });
      setState((s) => ({
        ...s,
        extractedFileId: extracted.fileId,
        validatedFileId: validated.fileId,
        fileId: fileId ?? s.fileId,
        mergeStatus: "complete",
        mergeResult: { matched: matched ?? 0, unmatched: unmatched ?? 0, preview: [] },
      }));
    } catch (err) {
      setMergeError((err as Error).message);
    } finally {
      setMerging(false);
    }
  };

  const busy =
    extracted.phase === "waking" ||
    extracted.phase === "uploading" ||
    validated.phase === "waking" ||
    validated.phase === "uploading" ||
    merging;

  return (
    <AppShell title="Step 2 — Add Your Leads">
      <div className="max-w-3xl space-y-6">
        <WorkflowProgress currentStep={2} />
        <SectionAudioExplainer sectionId="upload" />

        {dataMode === "demo" && !state.offerId && (
          <div className="rounded-lg border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--color-text-primary)]">
              <span className="font-semibold text-[var(--color-cyan)]">
                Practice Mode Quick Start:
              </span>{" "}
              No offer picked yet. Load a sample offer &amp; leads in 1 click, or{" "}
              <Link to="/offer" className="text-[var(--color-gold)] hover:underline">
                pick your own offer first
              </Link>
              .
            </div>
            <button
              type="button"
              onClick={loadSampleOfferAndLists}
              disabled={busy}
              className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Load Sample Offer &amp; Leads
            </button>
          </div>
        )}

        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--color-text-secondary)]">
            {dataMode === "demo"
              ? "Add your two contact files below (or try the sample list). We automatically remove bad or broken emails so only real people stay."
              : "Upload your two CSV contact files below. We match validated addresses and remove invalid emails automatically."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {dataMode === "demo" && (
              <button
                onClick={loadSampleLists}
                disabled={busy}
                className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Use Sample Leads (1 Click)
              </button>
            )}
            {priorityContacts.length > 0 && (
              <button
                onClick={loadPrioritySegmentList}
                disabled={busy}
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border-[var(--color-gold)]/50 text-[var(--color-gold)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                Use Hot Leads ({priorityContacts.length})
              </button>
            )}
          </div>
        </div>

        <UploadCard
          title="1. All Leads File (CSV)"
          hint="Your full spreadsheet of contacts (name, company, city, email)."
          helpText="Pick the spreadsheet CSV file that holds the names, companies, and emails you want to reach."
          status={extracted}
          disabled={busy}
          onFile={(f) => upload(f, setExtracted)}
        />
        <UploadCard
          title="2. Verified Emails File (CSV)"
          hint="Your clean email check list so bounced or fake addresses get removed."
          helpText="Pick your clean-email check file so broken or fake addresses get dropped before sending."
          status={validated}
          disabled={busy}
          onFile={(f) => upload(f, setValidated)}
        />

        {bothReady && !mergeDone && (
          <button
            onClick={merge}
            disabled={merging}
            className="btn-gold inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {merging ? (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                Cleaning &amp; Combining…
              </span>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Clean &amp; Combine Both Lists
              </>
            )}
          </button>
        )}

        {mergeError && (
          <div className="rounded-lg border border-[var(--color-error)]/50 bg-[var(--color-error)]/10 p-4 text-sm text-[var(--color-error)]">
            {mergeError}
          </div>
        )}

        {mergeDone && (
          <div className="rounded-lg border border-green-500/40 bg-green-500/10 p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-green-400">
              <PartyPopper className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Lists Combined!
                {mergeDone.matched !== null && ` — ${mergeDone.matched} clean people ready`}
              </span>
            </div>
            {mergeDone.matched !== null && (
              <div className="grid grid-cols-3 gap-3 font-mono text-xs tabular-nums">
                <div className="rounded border border-green-500/30 bg-[var(--color-bg-surface)]/70 p-2.5">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Clean Contacts
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-green-400">
                    {mergeDone.matched}
                  </div>
                </div>
                <div className="rounded border border-green-500/30 bg-[var(--color-bg-surface)]/70 p-2.5">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Invalid Removed
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--color-text-primary)]">
                    {mergeDone.unmatched ?? 0}
                  </div>
                </div>
                <div className="rounded border border-green-500/30 bg-[var(--color-bg-surface)]/70 p-2.5">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Est. Potential Payout
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--color-gold)]">
                    $
                    {(
                      Math.round(mergeDone.matched * 0.045) * (state.offerPayout || 0)
                    ).toLocaleString()}
                  </div>
                </div>
              </div>
            )}
            <button
              className="inline-flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-semibold text-green-50 hover:bg-green-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              onClick={() => navigate({ to: "/pipeline" })}
            >
              Next: Step 3 (Write Emails)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function UploadCard({
  title,
  hint,
  helpText,
  status,
  disabled,
  onFile,
}: {
  title: string;
  hint: string;
  helpText: string;
  status: CardStatus;
  disabled: boolean;
  onFile: (f: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const succeeded = status.phase === "success";
  const working = status.phase === "waking" || status.phase === "uploading";

  return (
    <div
      className={`rounded-lg border border-dashed p-6 ${
        succeeded
          ? "border-green-500/50 bg-green-500/5"
          : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-display font-semibold">
            <FileSpreadsheet className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
            <span>{title}</span>
            <HelpTip label={title} text={helpText} />
          </div>
          <p className="text-xs text-[var(--color-text-secondary)] mt-1">{hint}</p>

          {status.phase === "waking" && (
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
              <Sun className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              Waking server…
            </div>
          )}
          {status.phase === "uploading" && (
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
              <Upload className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Uploading…
            </div>
          )}
          {status.phase === "success" && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-green-500/40 bg-green-500/10 px-3 py-2 text-xs text-green-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {status.filename}
                {status.rowCount !== null && ` — ${status.rowCount} rows`}
              </span>
            </div>
          )}
          {status.phase === "error" && (
            <div className="mt-2 rounded-md border border-[var(--color-error)]/50 bg-[var(--color-error)]/10 px-3 py-2 text-xs text-[var(--color-error)]">
              {status.message} — please try again.
            </div>
          )}
        </div>

        <button
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
          className="btn-outline inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
        >
          {succeeded ? (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {working ? "Working…" : succeeded ? "Replace" : "Choose file"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
