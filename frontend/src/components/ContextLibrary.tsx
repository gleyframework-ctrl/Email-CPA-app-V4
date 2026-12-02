import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Briefcase,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  FileText,
  Filter,
  Gauge,
  Layers,
  Pencil,
  Power,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/EmptyState";
import { HelpTip } from "@/components/HelpTip";
import { SearchBar } from "@/components/SearchBar";
import { StatusBadge } from "@/components/StatusBadge";
import { StatusDot } from "@/components/ui/status-dot";
import type { LearningCategory } from "@/lib/agentIntelligence";
import {
  getTrainingContexts,
  removeTrainingContext,
  subscribeStrategyTrainer,
  syncEntryToLearningHub,
  toggleTrainingContextActive,
  updateTrainingContext,
  type ExtractedPattern,
  type TrainingContextEntry,
  type TrainingSourceFormat,
} from "@/lib/strategyTrainer";
import { cn } from "@/lib/utils";

const LEARNING_CATEGORIES: LearningCategory[] = [
  "Funnel CRO",
  "Personalization",
  "Deliverability",
  "Subject A/B",
  "Revenue Routing",
];

const SOURCE_FORMATS: { value: TrainingSourceFormat; label: string }[] = [
  { value: "case_study", label: "Case Study" },
  { value: "csv", label: "CSV" },
  { value: "json", label: "JSON" },
  { value: "markdown", label: "Markdown" },
];

type StatusFilter = "all" | "active" | "paused";

interface EditDraft {
  title: string;
  niche: string;
  sourceName: string;
  format: TrainingSourceFormat;
  category: LearningCategory;
  summary: string;
  rawContent: string;
  reanalyzeFromRaw: boolean;
  patterns: ExtractedPattern[];
}

export interface ContextLibraryProps {
  entries?: TrainingContextEntry[];
  defaultExpandedIds?: Record<string, boolean>;
  onRequestAddSample?: () => void;
  className?: string;
}

export function ContextLibrary({
  entries: controlledEntries,
  defaultExpandedIds,
  onRequestAddSample,
  className,
}: ContextLibraryProps) {
  const [internalEntries, setInternalEntries] = useState<TrainingContextEntry[]>(() =>
    getTrainingContexts(),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"All" | LearningCategory>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(defaultExpandedIds ?? {});
  const [sourcePreviewIds, setSourcePreviewIds] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (controlledEntries !== undefined) return;
    setInternalEntries(getTrainingContexts());
    return subscribeStrategyTrainer(() => {
      setInternalEntries(getTrainingContexts());
    });
  }, [controlledEntries]);

  useEffect(() => {
    if (!defaultExpandedIds) return;
    setExpandedIds((prev) => ({ ...prev, ...defaultExpandedIds }));
  }, [defaultExpandedIds]);

  const entries = controlledEntries ?? internalEntries;

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (statusFilter === "active" && !entry.active) return false;
      if (statusFilter === "paused" && entry.active) return false;

      if (categoryFilter !== "All") {
        const matchesCat =
          entry.category === categoryFilter ||
          entry.patterns.some((p) => p.category === categoryFilter);
        if (!matchesCat) return false;
      }

      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.niche.toLowerCase().includes(q) ||
        entry.sourceName.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        (entry.rawContent ?? entry.rawExcerpt).toLowerCase().includes(q) ||
        entry.patterns.some(
          (p) =>
            p.patternName.toLowerCase().includes(q) ||
            p.finding.toLowerCase().includes(q) ||
            p.optimizationRule.toLowerCase().includes(q),
        )
      );
    });
  }, [entries, statusFilter, categoryFilter, searchQuery]);

  const beginEdit = (entry: TrainingContextEntry) => {
    setConfirmDeleteId(null);
    setEditingId(entry.id);
    setEditDraft({
      title: entry.title,
      niche: entry.niche,
      sourceName: entry.sourceName,
      format: entry.format,
      category: entry.category,
      summary: entry.summary,
      rawContent: entry.rawContent ?? entry.rawExcerpt,
      reanalyzeFromRaw: false,
      patterns: entry.patterns.map((p) => ({ ...p })),
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft(null);
  };

  const handleSaveEdit = (entry: TrainingContextEntry) => {
    if (!editDraft) return;
    if (!editDraft.title.trim()) {
      toast.error("Case study title cannot be empty.");
      return;
    }

    const updated = updateTrainingContext(entry.id, {
      title: editDraft.title,
      niche: editDraft.niche,
      sourceName: editDraft.sourceName,
      format: editDraft.format,
      category: editDraft.category,
      summary: editDraft.summary,
      rawContent: editDraft.rawContent,
      patterns: editDraft.patterns,
      reanalyzeFromRaw: editDraft.reanalyzeFromRaw,
    });

    if (updated) {
      setExpandedIds((prev) => ({ ...prev, [entry.id]: true }));
      toast.success(
        editDraft.reanalyzeFromRaw
          ? `Updated "${updated.title}" and re-extracted ${updated.patterns.length} pattern(s).`
          : `Saved changes to "${updated.title}".`,
      );
    }
    setEditingId(null);
    setEditDraft(null);
  };

  const handleUpdateDraftPattern = (
    patternId: string,
    field: "patternName" | "finding" | "optimizationRule" | "benchmarkMetric",
    value: string,
  ) => {
    setEditDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        patterns: prev.patterns.map((pat) =>
          pat.id === patternId ? { ...pat, [field]: value } : pat,
        ),
      };
    });
  };

  const handleToggleActive = (entry: TrainingContextEntry) => {
    toggleTrainingContextActive(entry.id);
    toast.info(
      entry.active
        ? `Paused "${entry.title}" in Agent context.`
        : `Activated "${entry.title}" in Agent context.`,
    );
  };

  const handleDeleteConfirm = (entry: TrainingContextEntry) => {
    removeTrainingContext(entry.id);
    setConfirmDeleteId(null);
    if (editingId === entry.id) {
      cancelEdit();
    }
    toast.info(`Deleted "${entry.title}" from Context Library.`);
  };

  const handleSyncToHub = (entry: TrainingContextEntry) => {
    syncEntryToLearningHub(entry);
    toast.success(`Synced ${entry.patterns.length} pattern(s) to Agent Learning Logs.`);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSourcePreview = (id: string) => {
    setSourcePreviewIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeCount = entries.filter((e) => e.active).length;

  return (
    <div className={cn("space-y-4", className)} aria-label="Context Library">
      {/* Search & Status Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchBar
          value={searchQuery}
          onValueChange={setSearchQuery}
          resultCount={filteredEntries.length}
          totalCount={entries.length}
          placeholder="Search case studies, raw data, or learned rules…"
          helpLabel="Search saved files"
          helpText="Type any word to filter your saved files, case studies, or AI rules."
          containerClassName="flex-1"
        />

        <div
          role="group"
          aria-label="Filter by context status"
          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 p-1 font-mono text-[11px] shrink-0"
        >
          {(
            [
              { key: "all", label: `All (${entries.length})`, Icon: Layers },
              { key: "active", label: `Armed (${activeCount})`, Icon: Check },
              { key: "paused", label: `Paused (${entries.length - activeCount})`, Icon: Power },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === item.key
                  ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)] font-semibold"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              <item.Icon className="h-3 w-3" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Category Filter Bar */}
      <div
        role="group"
        aria-label="Filter trained context by category"
        className="flex flex-wrap items-center gap-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 p-1 font-mono text-[11px]"
      >
        {(["All", ...LEARNING_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
              categoryFilter === cat
                ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)] font-semibold"
                : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <Filter className="h-2.5 w-2.5" aria-hidden="true" />
            <span>{cat}</span>
          </button>
        ))}
      </div>

      {/* Empty State or Entry List */}
      {filteredEntries.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={
            entries.length === 0
              ? "Context Library is empty"
              : "No trained contexts match your filter"
          }
          description={
            entries.length === 0
              ? "Upload a campaign CSV, JSON telemetry file, or case study note so the AI Agent can learn your business patterns."
              : "Adjust your search query, status, or category filter to view uploaded case studies."
          }
          actionLabel={
            entries.length === 0 && onRequestAddSample ? "Train Sample Case Study" : "Clear Filters"
          }
          onAction={() => {
            if (entries.length === 0 && onRequestAddSample) {
              onRequestAddSample();
            } else {
              setSearchQuery("");
              setCategoryFilter("All");
              setStatusFilter("all");
            }
          }}
        />
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => {
            const isExpanded = Boolean(expandedIds[entry.id]);
            const isSourceVisible = Boolean(sourcePreviewIds[entry.id]);
            const isEditing = editingId === entry.id && editDraft !== null;
            const isConfirmingDelete = confirmDeleteId === entry.id;
            const rawText = entry.rawContent ?? entry.rawExcerpt;

            return (
              <article
                key={entry.id}
                className={cn(
                  "glass-panel theme-transition p-4 space-y-3",
                  !entry.active && !isEditing && "opacity-70",
                  isEditing && "border-[var(--color-cyan)]/60",
                )}
              >
                {isEditing && editDraft ? (
                  /* Inline Edit Mode */
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2.5">
                      <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-cyan)]">
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Editing Case Study Context</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(entry)}
                          className="btn-gold inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <Tag className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                          <span>Title</span>
                          <HelpTip
                            label="Context title"
                            text="Give this saved note or file a clear name so you can find it easily."
                          />
                        </span>
                        <div className="relative">
                          <Tag
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft((prev) =>
                                prev ? { ...prev, title: e.target.value } : prev,
                              )
                            }
                            className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 text-xs text-[var(--color-text-primary)]"
                          />
                        </div>
                      </label>
                      <label className="space-y-1">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <Briefcase
                            className="h-3 w-3 text-[var(--color-cyan)]"
                            aria-hidden="true"
                          />
                          <span>Offer / Business Type</span>
                          <HelpTip
                            label="Business type"
                            text="Write what kind of business or product this example is for."
                          />
                        </span>
                        <div className="relative">
                          <Briefcase
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={editDraft.niche}
                            onChange={(e) =>
                              setEditDraft((prev) =>
                                prev ? { ...prev, niche: e.target.value } : prev,
                              )
                            }
                            className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 text-xs text-[var(--color-text-primary)]"
                          />
                        </div>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          <span>Source Filename</span>
                          <HelpTip
                            label="Source filename"
                            text="Name of the file or note this tip originally came from."
                          />
                        </span>
                        <div className="relative">
                          <FileText
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={editDraft.sourceName}
                            onChange={(e) =>
                              setEditDraft((prev) =>
                                prev ? { ...prev, sourceName: e.target.value } : prev,
                              )
                            }
                            className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)]"
                          />
                        </div>
                      </label>
                      <label className="space-y-1">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <FileCode2 className="h-3 w-3" aria-hidden="true" />
                          <span>Format</span>
                          <HelpTip
                            label="File format"
                            text="Choose what style of data this is, like a story, table, or note."
                          />
                        </span>
                        <div className="relative">
                          <FileCode2
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          />
                          <select
                            value={editDraft.format}
                            onChange={(e) =>
                              setEditDraft((prev) =>
                                prev
                                  ? { ...prev, format: e.target.value as TrainingSourceFormat }
                                  : prev,
                              )
                            }
                            className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                          >
                            {SOURCE_FORMATS.map((fmt) => (
                              <option key={fmt.value} value={fmt.value}>
                                {fmt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </label>
                      <label className="space-y-1">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          <span>Primary Category</span>
                          <HelpTip
                            label="Primary category"
                            text="Pick the main skill area this lesson helps the assistant improve."
                          />
                        </span>
                        <div className="relative">
                          <Layers
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                            aria-hidden="true"
                          />
                          <select
                            value={editDraft.category}
                            onChange={(e) =>
                              setEditDraft((prev) =>
                                prev
                                  ? { ...prev, category: e.target.value as LearningCategory }
                                  : prev,
                              )
                            }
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
                    </div>

                    <label className="block space-y-1 text-xs">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                        <BookOpen className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                        <span>Summary</span>
                        <HelpTip
                          label="Summary"
                          text="Write one or two quick sentences describing the main takeaway."
                        />
                      </span>
                      <div className="relative">
                        <BookOpen
                          className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                          aria-hidden="true"
                        />
                        <textarea
                          rows={2}
                          value={editDraft.summary}
                          onChange={(e) =>
                            setEditDraft((prev) =>
                              prev ? { ...prev, summary: e.target.value } : prev,
                            )
                          }
                          className="w-full rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 py-2 text-xs text-[var(--color-text-primary)]"
                        />
                      </div>
                    </label>

                    <div className="space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <Code2 className="h-3 w-3" aria-hidden="true" />
                          <span>Uploaded Case Study / Historical Data</span>
                          <HelpTip
                            label="Uploaded source data"
                            text="Edit the raw notes or numbers the assistant uses to learn from this item."
                          />
                        </span>
                        <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-cyan)]">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={editDraft.reanalyzeFromRaw}
                              onChange={(e) =>
                                setEditDraft((prev) =>
                                  prev ? { ...prev, reanalyzeFromRaw: e.target.checked } : prev,
                                )
                              }
                              className="accent-[var(--color-cyan)] cursor-pointer"
                            />
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            <span>Re-extract patterns on save</span>
                          </label>
                          <HelpTip
                            label="Re-extract patterns"
                            text="Turn this on if you changed the text below and want the AI to re-read it for new lessons."
                          />
                        </div>
                      </div>
                      <div className="relative">
                        <Code2
                          className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                          aria-hidden="true"
                        />
                        <textarea
                          rows={4}
                          value={editDraft.rawContent}
                          onChange={(e) =>
                            setEditDraft((prev) =>
                              prev ? { ...prev, rawContent: e.target.value } : prev,
                            )
                          }
                          className="w-full rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/80 pl-8 pr-3 py-2 font-mono text-[11px] text-[var(--color-text-primary)]"
                        />
                      </div>
                    </div>

                    {!editDraft.reanalyzeFromRaw && editDraft.patterns.length > 0 && (
                      <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
                        <div className="font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          Edit Learned Optimization Rules
                        </div>
                        <div className="space-y-2">
                          {editDraft.patterns.map((pat) => (
                            <div
                              key={pat.id}
                              className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-2.5 space-y-2 text-xs"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="flex items-center gap-1.5">
                                  <div className="relative flex-1">
                                    <Tag
                                      className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                                      aria-hidden="true"
                                    />
                                    <input
                                      type="text"
                                      value={pat.patternName}
                                      onChange={(e) =>
                                        handleUpdateDraftPattern(
                                          pat.id,
                                          "patternName",
                                          e.target.value,
                                        )
                                      }
                                      aria-label="Pattern name"
                                      className="w-full h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2.5 text-xs font-semibold text-[var(--color-text-primary)]"
                                    />
                                  </div>
                                  <HelpTip
                                    label="Pattern name"
                                    text="Short title for this learned lesson."
                                  />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <div className="relative flex-1">
                                    <Gauge
                                      className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-gold)]"
                                      aria-hidden="true"
                                    />
                                    <input
                                      type="text"
                                      value={pat.benchmarkMetric}
                                      onChange={(e) =>
                                        handleUpdateDraftPattern(
                                          pat.id,
                                          "benchmarkMetric",
                                          e.target.value,
                                        )
                                      }
                                      aria-label="Benchmark metric"
                                      className="w-full h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2.5 font-mono text-xs text-[var(--color-gold)]"
                                    />
                                  </div>
                                  <HelpTip
                                    label="Target score"
                                    text="The winning result number seen in this example."
                                  />
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <div className="relative flex-1">
                                  <ShieldCheck
                                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-success)]"
                                    aria-hidden="true"
                                  />
                                  <input
                                    type="text"
                                    value={pat.optimizationRule}
                                    onChange={(e) =>
                                      handleUpdateDraftPattern(
                                        pat.id,
                                        "optimizationRule",
                                        e.target.value,
                                      )
                                    }
                                    aria-label="Optimization rule"
                                    className="w-full h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2.5 font-mono text-[11px] text-[var(--color-success)]"
                                  />
                                </div>
                                <HelpTip
                                  label="Learned rule"
                                  text="The exact tip the assistant follows when writing your next emails."
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Standard View Mode */
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusDot variant={entry.active ? "cyan" : "gray"} aria-hidden="true" />
                          <h4 className="text-display text-sm font-semibold text-[var(--color-text-primary)]">
                            {entry.title}
                          </h4>
                          <span className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--color-cyan)]">
                            {entry.format.replace("_", " ")}
                          </span>
                          <StatusBadge
                            status={entry.active ? "active" : "paused"}
                            label={entry.active ? "In Agent Context" : "Paused"}
                            size="sm"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[var(--color-text-secondary)]">
                          <span>{entry.niche}</span>
                          <span>·</span>
                          <span>{entry.sourceName}</span>
                          <span>·</span>
                          <span>{entry.patterns.length} pattern(s)</span>
                          <span>·</span>
                          <span>{new Date(entry.uploadedAt).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSyncToHub(entry)}
                          title="Push extracted patterns to Intelligence Hub"
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-2 py-1 font-mono text-[11px] text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>Sync</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(entry)}
                          aria-label={entry.active ? "Pause context" : "Activate context"}
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                        >
                          <Power className="h-3 w-3" aria-hidden="true" />
                          <span>{entry.active ? "Pause" : "Arm"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => beginEdit(entry)}
                          aria-label={`Edit ${entry.title}`}
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--color-text-secondary)] hover:border-[var(--color-gold)]/50 hover:text-[var(--color-gold)] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteConfirm(entry)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--color-error)]/60 bg-[var(--color-error)]/15 px-2 py-1 font-mono text-[11px] font-semibold text-[var(--color-error)] hover:bg-[var(--color-error)]/25 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Confirm</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer whitespace-nowrap"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              <span>Cancel</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            aria-label={`Delete ${entry.title}`}
                            className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      {entry.summary}
                    </p>

                    {/* Extracted Metric Highlights */}
                    {(entry.metricsSnapshot.avgOpenRate !== undefined ||
                      entry.metricsSnapshot.avgCtr !== undefined ||
                      entry.metricsSnapshot.avgCvr !== undefined ||
                      entry.metricsSnapshot.avgRoiPct !== undefined) && (
                      <div className="flex flex-wrap gap-3 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 px-3 py-2 font-mono text-[11px] tabular-nums">
                        {entry.metricsSnapshot.avgOpenRate !== undefined && (
                          <span>
                            Open:{" "}
                            <strong className="text-[var(--color-text-primary)]">
                              {entry.metricsSnapshot.avgOpenRate}%
                            </strong>
                          </span>
                        )}
                        {entry.metricsSnapshot.avgCtr !== undefined && (
                          <span>
                            CTR:{" "}
                            <strong className="text-[var(--color-cyan)]">
                              {entry.metricsSnapshot.avgCtr}%
                            </strong>
                          </span>
                        )}
                        {entry.metricsSnapshot.avgCvr !== undefined && (
                          <span>
                            CVR:{" "}
                            <strong className="text-[var(--color-success)]">
                              {entry.metricsSnapshot.avgCvr}%
                            </strong>
                          </span>
                        )}
                        {entry.metricsSnapshot.avgRoiPct !== undefined && (
                          <span>
                            ROI:{" "}
                            <strong className="text-[var(--color-gold)]">
                              {entry.metricsSnapshot.avgRoiPct}%
                            </strong>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Pattern & Source Data Toggles */}
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <button
                        type="button"
                        onClick={() => toggleExpand(entry.id)}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-cyan)] hover:underline cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isExpanded ? "Hide" : "View"} {entry.patterns.length} Learned Business
                          Pattern{entry.patterns.length === 1 ? "" : "s"}
                        </span>
                      </button>

                      {rawText && (
                        <button
                          type="button"
                          onClick={() => toggleSourcePreview(entry.id)}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-gold)] cursor-pointer"
                        >
                          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isSourceVisible ? "Hide Source Data" : "View Source Data"}</span>
                        </button>
                      )}
                    </div>

                    {isSourceVisible && rawText && (
                      <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/90 p-3 space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                          <span>Uploaded Source Content · {entry.sourceName}</span>
                          <span>{entry.recordCount} record(s)</span>
                        </div>
                        <pre className="max-h-48 overflow-auto font-mono text-[11px] leading-relaxed text-[var(--color-text-primary)] whitespace-pre-wrap break-words">
                          {rawText}
                        </pre>
                      </div>
                    )}

                    {isExpanded && (
                      <div className="mt-2 space-y-2 border-t border-[var(--color-border-subtle)] pt-2.5">
                        {entry.patterns.map((pattern) => (
                          <div
                            key={pattern.id}
                            className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/75 p-3 space-y-1.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[10px] uppercase text-[var(--color-cyan)]">
                                  [{pattern.category}]
                                </span>
                                <span className="font-semibold text-[var(--color-text-primary)]">
                                  {pattern.patternName}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-[var(--color-gold)] tabular-nums">
                                {pattern.benchmarkMetric} · {pattern.confidencePct}% conf
                              </span>
                            </div>
                            <p className="text-[var(--color-text-secondary)] leading-relaxed">
                              {pattern.finding}
                            </p>
                            <div className="font-mono text-[11px] text-[var(--color-success)]">
                              Rule: {pattern.optimizationRule}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ContextLibrary;
