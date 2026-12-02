import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Filter,
  GitBranch,
  Layers,
  RotateCcw,
  ScrollText,
  Search,
  SkipForward,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import {
  clearActivityLogs,
  getActivityLogs,
  resetDemoActivityLogs,
  subscribeActivityLogs,
  type ActivityLogRecord,
  type ActivityOutcome,
  type ActivitySource,
} from "@/lib/activityLog";

const SOURCE_LABELS: Record<ActivitySource, string> = {
  agent_mission: "Agent Tool Call",
  strategy_rule: "Strategy Trigger",
  scheduler: "Scheduler",
  api_automation: "API Automation",
};

const OUTCOME_META: Record<
  ActivityOutcome,
  {
    label: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  success: {
    label: "Success",
    badgeClass:
      "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]",
    icon: CheckCircle2,
  },
  awaiting_approval: {
    label: "Approval Queued",
    badgeClass: "border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 text-[var(--color-gold)]",
    icon: Clock,
  },
  skipped: {
    label: "Skipped",
    badgeClass:
      "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]",
    icon: SkipForward,
  },
  error: {
    label: "Error",
    badgeClass:
      "border-[var(--color-error)]/40 bg-[var(--color-error)]/10 text-[var(--color-error)]",
    icon: AlertTriangle,
  },
};

export function SystemActivityLogPanel() {
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | ActivitySource>("all");
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | ActivityOutcome>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setLogs(getActivityLogs());
    return subscribeActivityLogs(() => {
      setLogs(getActivityLogs());
    });
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((item) => {
      if (sourceFilter !== "all" && item.source !== sourceFilter) return false;
      if (outcomeFilter !== "all" && item.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.endpoint.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        SOURCE_LABELS[item.source].toLowerCase().includes(q)
      );
    });
  }, [logs, query, sourceFilter, outcomeFilter]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `system-activity-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} activity record(s).`);
  };

  return (
    <motion.section
      id="system-activity-log"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-cyan)]">
            <ScrollText className="h-3.5 w-3.5" aria-hidden="true" /> Activity History
          </div>
          <h3 className="mt-1 font-display text-xl font-semibold">
            What the AI Did &amp; Task History
          </h3>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            Search every automated action, smart rule, and scheduled task that has run so far.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] px-3 py-1 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            {filtered.length} of {logs.length} records
          </span>
          <button
            type="button"
            onClick={exportJson}
            disabled={filtered.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 font-mono text-xs text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[var(--color-cyan)]" /> Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              resetDemoActivityLogs();
              toast.info("Restored baseline activity log history.");
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 font-mono text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Restore Demo
          </button>
          <button
            type="button"
            onClick={() => {
              clearActivityLogs();
              toast.info("Cleared activity log history.");
            }}
            disabled={logs.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 font-mono text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-error)] disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-1.5 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-secondary)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by tool call, endpoint, or outcome…"
              className="h-9 w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-9 pr-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:border-[var(--color-cyan)]"
            />
          </div>
          <HelpTip
            label="Search activity log"
            text="Type any task name or word to search through what the AI has done."
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-[11px]">
            {(
              [
                { key: "all", label: "All Sources", Icon: Layers },
                { key: "agent_mission", label: "AI Tasks", Icon: Bot },
                { key: "strategy_rule", label: "Auto Rules", Icon: GitBranch },
                { key: "scheduler", label: "Schedule", Icon: CalendarClock },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSourceFilter(tab.key)}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 transition-colors whitespace-nowrap cursor-pointer ${
                  sourceFilter === tab.key
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <tab.Icon className="h-3 w-3" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Filter
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by outcome"
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value as "all" | ActivityOutcome)}
                className="h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2.5 font-mono text-[11px] text-[var(--color-text-primary)]"
              >
                <option value="all">All Outcomes</option>
                <option value="success">Success</option>
                <option value="awaiting_approval">Waiting for OK</option>
                <option value="skipped">Skipped</option>
                <option value="error">Error</option>
              </select>
            </div>
            <HelpTip
              label="Filter by outcome"
              text="Show only tasks that succeeded, need your approval, or ran into an error."
            />
          </div>
        </div>
      </div>

      {/* Historical Log List */}
      <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 divide-y divide-[var(--color-border-subtle)] max-h-[420px] overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs text-[var(--color-text-secondary)]">
            {logs.length === 0
              ? "No activity recorded yet. Run an AI agent mission, strategy trigger, or scheduled task to log outcomes here."
              : "No activity records match your current search or filters."}
          </div>
        ) : (
          filtered.map((entry) => {
            const outcome = OUTCOME_META[entry.outcome];
            const OutcomeIcon = outcome.icon;
            const expanded = expandedId === entry.id;
            const timeLabel = new Date(entry.timestamp).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });

            return (
              <div key={entry.id} className="px-4 py-3 transition-colors hover:bg-white/[0.02]">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${outcome.badgeClass}`}
                      >
                        <OutcomeIcon className="h-2.5 w-2.5" />
                        {outcome.label}
                      </span>
                      <span className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                        {entry.title}
                      </span>
                      <span className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]">
                        {SOURCE_LABELS[entry.source]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                      <span className="text-[var(--color-cyan)]">
                        {entry.method} {entry.endpoint}
                      </span>
                      <span className="font-sans text-xs text-[var(--color-text-secondary)]">
                        {entry.summary}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                    <span>{entry.durationMs}ms</span>
                    <span>{timeLabel}</span>
                    {entry.details !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId((prev) => (prev === entry.id ? null : entry.id))
                        }
                        className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 cursor-pointer"
                      >
                        {expanded ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                        Payload
                      </button>
                    )}
                  </div>
                </div>

                {expanded && entry.details !== undefined && (
                  <pre className="mt-2.5 overflow-x-auto rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 font-mono text-[11px] text-[var(--color-cyan)]">
                    {JSON.stringify(entry.details, null, 2)}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </motion.section>
  );
}
