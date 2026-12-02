import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Link2,
  MessageSquareText,
  Sparkles,
  Tag,
  Target,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { ContextLibrary } from "@/components/ContextLibrary";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { StatusBadge } from "@/components/StatusBadge";
import type { LearningCategory } from "@/lib/agentIntelligence";
import {
  buildActiveStrategySummary,
  detectFormatFromFilename,
  getTrainingContexts,
  ingestTrainingSource,
  SAMPLE_TRAINING_TEMPLATES,
  subscribeStrategyTrainer,
  type SampleTrainingTemplate,
  type TrainingContextEntry,
} from "@/lib/strategyTrainer";

const LEARNING_CATEGORIES: LearningCategory[] = [
  "Funnel CRO",
  "Personalization",
  "Deliverability",
  "Subject A/B",
  "Revenue Routing",
];

type InputTab = "upload" | "manual";

export function StrategyTrainerPanel() {
  const [entries, setEntries] = useState<TrainingContextEntry[]>(() => getTrainingContexts());
  const [activeTab, setActiveTab] = useState<InputTab>("upload");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [isDragging, setIsDragging] = useState(false);

  // Shared / Manual form fields
  const [title, setTitle] = useState("");
  const [niche, setNiche] = useState("");
  const [category, setCategory] = useState<LearningCategory>("Funnel CRO");
  const [rawText, setRawText] = useState("");
  const [syncToHub, setSyncToHub] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEntries(getTrainingContexts());
    return subscribeStrategyTrainer(() => {
      setEntries(getTrainingContexts());
    });
  }, []);

  const summary = useMemo(() => buildActiveStrategySummary(entries), [entries]);

  const processUploadedFile = async (file: File) => {
    const maxBytes = 2 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error("File exceeds 2 MB limit. Trim rows or upload a summary extract.");
      return;
    }

    try {
      const text = await file.text();
      if (!text.trim()) {
        toast.error("Uploaded file is empty.");
        return;
      }
      const format = detectFormatFromFilename(file.name);
      const baseTitle =
        title.trim() ||
        file.name.replace(/\.(csv|json|txt|md|markdown)$/i, "").replace(/[-_]+/g, " ");
      const created = ingestTrainingSource({
        title: baseTitle,
        sourceName: file.name,
        format,
        niche: niche.trim() || "Uploaded Campaign History",
        category,
        rawText: text,
        syncToLearningLog: syncToHub,
      });
      setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
      setTitle("");
      toast.success(
        `Trained Agent on "${created.title}" (${created.patterns.length} pattern${
          created.patterns.length === 1 ? "" : "s"
        } extracted).`,
      );
    } catch {
      toast.error(
        `Could not read "${file.name}". Please upload UTF-8 CSV, JSON, Markdown, or TXT.`,
      );
    }
  };

  const handleFileInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      await processUploadedFile(file);
    }
    event.target.value = "";
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      await processUploadedFile(file);
    }
  };

  const handleManualSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!rawText.trim()) {
      toast.error("Paste case study insights or historical campaign data first.");
      return;
    }
    const trimmed = rawText.trim();
    const guessedFormat =
      trimmed.startsWith("{") || trimmed.startsWith("[")
        ? "json"
        : trimmed.includes(",") &&
            trimmed.split("\n").length > 1 &&
            trimmed.split("\n")[0].includes(",")
          ? "csv"
          : "case_study";

    const created = ingestTrainingSource({
      title: title.trim() || "Custom Case Study Context",
      sourceName: `manual-entry.${guessedFormat === "csv" ? "csv" : guessedFormat === "json" ? "json" : "md"}`,
      format: guessedFormat,
      niche: niche.trim() || "Custom Business Vertical",
      category,
      rawText: trimmed,
      syncToLearningLog: syncToHub,
    });

    setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
    setTitle("");
    setNiche("");
    setRawText("");
    toast.success(`Extracted ${created.patterns.length} pattern(s) and armed Agent context.`);
  };

  const handleTrainSample = (tpl: SampleTrainingTemplate) => {
    const created = ingestTrainingSource({
      title: tpl.title,
      sourceName: tpl.sourceName,
      format: tpl.format,
      niche: tpl.niche,
      category: tpl.category,
      rawText: tpl.rawText,
      syncToLearningLog: syncToHub,
    });
    setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
    toast.success(`Trained "${created.title}" (${created.patterns.length} patterns added).`);
  };

  const handleDownloadSampleCsv = () => {
    const csvSample = SAMPLE_TRAINING_TEMPLATES[0];
    if (!csvSample || typeof window === "undefined") return;
    const blob = new Blob([csvSample.rawText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = csvSample.sourceName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.info(`Downloaded ${csvSample.sourceName}`);
  };

  return (
    <section
      id="strategy-trainer"
      aria-label="Strategy Trainer"
      className="glass-panel theme-transition p-5 space-y-5"
    >
      {/* Header & Readiness Strip */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-gold)]">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Teach Your AI · Step 1: Drop a file or note · Step 2: AI learns what works</span>
          </div>
          <h3 className="text-display text-xl font-semibold text-[var(--color-text-primary)]">
            Teach the AI using your past wins &amp; notes
          </h3>
          <p className="text-xs text-[var(--color-text-secondary)] max-w-2xl">
            Upload a past campaign spreadsheet or paste a quick summary of what worked well. The AI
            remembers these winning rules automatically for future emails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <StatusBadge
            status={summary.activeDatasets > 0 ? "active" : "idle"}
            label={
              summary.activeDatasets > 0
                ? `${summary.activeDatasets} Saved · ${summary.totalPatterns} Rules Learned`
                : "Nothing Learned Yet"
            }
            size="md"
          />
          <Link
            to="/intelligence"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 px-3 py-1.5 font-mono text-xs text-[var(--color-cyan)] hover:border-[var(--color-cyan)]/50 transition-colors whitespace-nowrap"
          >
            <span>Learning Hub</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <SectionAudioExplainer sectionId="teach" />

      {/* Main 2-Column Layout: Ingest Panel + Active Context Library */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Upload / Paste Case Study Form */}
        <div className="xl:col-span-5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Training Input Method"
              className="inline-flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1 font-mono text-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "upload"}
                onClick={() => setActiveTab("upload")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 cursor-pointer transition-colors ${
                  activeTab === "upload"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)] font-semibold"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload File</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "manual"}
                onClick={() => setActiveTab("manual")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 cursor-pointer transition-colors ${
                  activeTab === "manual"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)] font-semibold"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Paste Case Study</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-cyan)] cursor-pointer"
              title="Download a sample CSV file to test uploading"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span>Sample CSV</span>
            </button>
          </div>

          {/* Metadata Controls (shared for both upload & manual) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Tag className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                <span>Note or File Title</span>
                <HelpTip
                  label="Note or file title"
                  text="Give this lesson a clear name so you can find it easily later."
                />
              </span>
              <div className="relative">
                <Tag
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Q4 Solar Winners"
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/60"
                />
              </div>
            </label>
            <label className="space-y-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Briefcase className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                <span>Offer or Business Type</span>
                <HelpTip
                  label="Offer or business type"
                  text="Tell the AI what kind of product or service these past wins came from."
                />
              </span>
              <div className="relative">
                <Briefcase
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="e.g. Commercial Solar ($1,400)"
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/60"
                />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-end">
            <label className="space-y-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Target className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                <span>What Area to Improve</span>
                <HelpTip
                  label="Area to improve"
                  text="Choose which part of your emails should learn from this file or note."
                />
              </span>
              <div className="relative">
                <Target
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                  aria-hidden="true"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as LearningCategory)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                >
                  {LEARNING_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <div className="flex items-center gap-1.5">
              <label className="flex-1 flex items-center gap-2 h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 px-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncToHub}
                  onChange={(e) => setSyncToHub(e.target.checked)}
                  className="accent-[var(--color-cyan)] cursor-pointer"
                />
                <Link2
                  className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                  aria-hidden="true"
                />
                <span className="font-mono text-[11px] text-[var(--color-text-primary)]">
                  Save to AI Tips &amp; Goals
                </span>
              </label>
              <HelpTip
                label="Save to AI Tips and Goals"
                text="When checked, the AI saves what it learns here into your Learning Hub right away."
              />
            </div>
          </div>

          {activeTab === "upload" ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,.txt,.md,.markdown"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`theme-transition rounded-lg border border-dashed p-6 text-center cursor-pointer ${
                  isDragging
                    ? "border-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                    : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 hover:border-[var(--color-gold)]/60"
                }`}
              >
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-cyan)]">
                  <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="text-sm font-medium text-[var(--color-text-primary)]">
                  Drop case study or historical export here
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--color-text-secondary)]">
                  Supports .csv, .json, .md, and .txt (up to 2 MB)
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded border border-[var(--color-gold)]/50 bg-[var(--color-gold)]/10 px-3 py-1 font-mono text-xs text-[var(--color-gold)]">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Browse Files</span>
                </span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                  <MessageSquareText
                    className="h-3 w-3 text-[var(--color-cyan)]"
                    aria-hidden="true"
                  />
                  <span>Paste What Worked (Winning Copy or Results)</span>
                  <HelpTip
                    label="Paste winning notes"
                    text="Paste examples of great subject lines, numbers, or notes so the AI copies your winning style."
                  />
                </span>
                <div className="relative">
                  <MessageSquareText
                    className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <textarea
                    rows={5}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste historical results, winning subject lines, conversion metrics (e.g., 46% open rate, 11.4% CTR, 6.2% CVR), or notes…"
                    className="w-full rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-9 pr-3 py-2.5 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/65 focus:outline-none focus:border-[var(--color-cyan)]"
                  />
                </div>
              </label>
              <button
                type="submit"
                className="btn-gold w-full inline-flex items-center justify-center gap-2 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Learn From This Note</span>
              </button>
            </form>
          )}

          {/* Quick Sample Training Templates */}
          <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              Quick-Train Sample Case Studies
            </div>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_TRAINING_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleTrainSample(tpl)}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 px-2.5 py-1 font-mono text-[11px] text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/60 hover:text-[var(--color-cyan)] transition-colors cursor-pointer"
                >
                  <Layers className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Context Library (View, Edit, Delete) */}
        <div className="xl:col-span-7">
          <ContextLibrary
            entries={entries}
            defaultExpandedIds={expandedIds}
            onRequestAddSample={() => handleTrainSample(SAMPLE_TRAINING_TEMPLATES[0])}
          />
        </div>
      </div>
    </section>
  );
}

export default StrategyTrainerPanel;
