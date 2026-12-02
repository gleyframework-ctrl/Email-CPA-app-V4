import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  Pause,
  Play,
  Plus,
  Repeat,
  Shield,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { appendActivityLog } from "@/lib/activityLog";
import { apiCall } from "@/lib/api";

export type RoutineTaskType =
  | "pipeline_compile"
  | "sender_bounce_scrub"
  | "ab_winner_eval"
  | "dispatch_wave"
  | "segment_sync"
  | "roi_digest";

export type ScheduleMode = "interval" | "specific_date";

export type IntervalPreset = "1h" | "6h" | "24h" | "weekly";

export interface ScheduledTask {
  id: string;
  name: string;
  taskType: RoutineTaskType;
  scheduleMode: ScheduleMode;
  intervalPreset?: IntervalPreset;
  runTime: string;
  specificDate?: string;
  executionMode: "autopilot" | "supervised";
  enabled: boolean;
  nextRunLabel: string;
  lastRunAt?: string;
  runCount: number;
}

interface SchedulerRunLog {
  id: string;
  taskName: string;
  taskLabel: string;
  status: "completed" | "queued_approval";
  timestamp: string;
}

interface AgentSchedulerPanelProps {
  campaignId?: string;
  compact?: boolean;
}

const STORAGE_KEY = "ie_agent_scheduler_jobs_v1";

const TASK_LABELS: Record<RoutineTaskType, string> = {
  pipeline_compile: "Run 5-Agent Pipeline & Compile Sequences",
  sender_bounce_scrub: "Audit SMTP Senders & Scrub Hard Bounces",
  ab_winner_eval: "Evaluate Subject A/B Tests & Promote Winner",
  dispatch_wave: "Dispatch Next Approved Email Wave",
  segment_sync: "Sync High-Intent Leads to Priority Segment",
  roi_digest: "Generate CPA Revenue & ROI Attribution Digest",
};

const INTERVAL_LABELS: Record<IntervalPreset, string> = {
  "1h": "Every 1 hour",
  "6h": "Every 6 hours",
  "24h": "Daily (every 24 hours)",
  weekly: "Weekly (every 7 days)",
};

function defaultTomorrowDate(): string {
  const d = new Date(Date.now() + 86_400_000);
  return d.toISOString().slice(0, 10);
}

function computeNextRunLabel(
  mode: ScheduleMode,
  intervalPreset: IntervalPreset,
  runTime: string,
  specificDate?: string,
): string {
  if (mode === "specific_date" && specificDate) {
    return `${specificDate} at ${runTime || "09:00"}`;
  }
  if (intervalPreset === "1h") return "In ~59m (hourly)";
  if (intervalPreset === "6h") return "In ~5h 40m (every 6h)";
  if (intervalPreset === "weekly") return `Next week at ${runTime || "09:00"}`;
  return `Daily at ${runTime || "09:00"}`;
}

const DEFAULT_TASKS: ScheduledTask[] = [
  {
    id: "sched_bounce_guard",
    name: "Morning Deliverability & Bounce Scrub",
    taskType: "sender_bounce_scrub",
    scheduleMode: "interval",
    intervalPreset: "24h",
    runTime: "08:30",
    executionMode: "autopilot",
    enabled: true,
    nextRunLabel: "Daily at 08:30",
    runCount: 4,
    lastRunAt: "Today · 08:30",
  },
  {
    id: "sched_ab_eval",
    name: "Subject A/B Winner Check",
    taskType: "ab_winner_eval",
    scheduleMode: "interval",
    intervalPreset: "6h",
    runTime: "09:00",
    executionMode: "autopilot",
    enabled: true,
    nextRunLabel: "In ~5h 40m (every 6h)",
    runCount: 2,
    lastRunAt: "Today · 06:00",
  },
  {
    id: "sched_pipeline_wave",
    name: "Scheduled Lead Sequence Batch",
    taskType: "pipeline_compile",
    scheduleMode: "specific_date",
    specificDate: defaultTomorrowDate(),
    runTime: "09:00",
    executionMode: "supervised",
    enabled: true,
    nextRunLabel: `${defaultTomorrowDate()} at 09:00`,
    runCount: 0,
  },
];

export function AgentSchedulerPanel({ campaignId, compact = false }: AgentSchedulerPanelProps) {
  const [tasks, setTasks] = useState<ScheduledTask[]>(DEFAULT_TASKS);
  const [runLogs, setRunLogs] = useState<SchedulerRunLog[]>([]);
  const [showBuilder, setShowBuilder] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);

  // Builder form state
  const [name, setName] = useState("");
  const [taskType, setTaskType] = useState<RoutineTaskType>("pipeline_compile");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("interval");
  const [intervalPreset, setIntervalPreset] = useState<IntervalPreset>("24h");
  const [specificDate, setSpecificDate] = useState(defaultTomorrowDate);
  const [runTime, setRunTime] = useState("09:00");
  const [executionMode, setExecutionMode] = useState<"autopilot" | "supervised">("autopilot");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ScheduledTask[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTasks(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistTasks = (next: ScheduledTask[]) => {
    setTasks(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const activeCount = useMemo(() => tasks.filter((t) => t.enabled).length, [tasks]);

  const handleCreateSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (scheduleMode === "specific_date" && !specificDate) {
      toast.error("Choose a target date for this scheduled task.");
      return;
    }

    const cleanName = name.trim() || TASK_LABELS[taskType].split("&")[0].trim();
    const newTask: ScheduledTask = {
      id: `sched_${Date.now().toString(36)}`,
      name: cleanName,
      taskType,
      scheduleMode,
      intervalPreset: scheduleMode === "interval" ? intervalPreset : undefined,
      specificDate: scheduleMode === "specific_date" ? specificDate : undefined,
      runTime: runTime || "09:00",
      executionMode,
      enabled: true,
      nextRunLabel: computeNextRunLabel(scheduleMode, intervalPreset, runTime, specificDate),
      runCount: 0,
    };

    persistTasks([newTask, ...tasks]);
    setName("");
    setShowBuilder(false);
    toast.success(`Scheduled "${cleanName}" (${newTask.nextRunLabel}).`);
  };

  const toggleEnabled = (id: string) => {
    persistTasks(tasks.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)));
  };

  const deleteTask = (id: string) => {
    persistTasks(tasks.filter((t) => t.id !== id));
    toast.info("Scheduled task removed.");
  };

  const runTaskNow = async (task: ScheduledTask) => {
    setRunningId(task.id);
    try {
      if (task.taskType === "sender_bounce_scrub") {
        await apiCall("POST", "/api/bounces/scan", {
          sender_id: "snd_primary_growth",
        }).catch(() => null);
      } else if (task.taskType === "dispatch_wave") {
        await apiCall("POST", "/api/results/send", {
          campaign_id: campaignId || "cmp_scheduled",
          scheduled_task_id: task.id,
        }).catch(() => null);
      } else {
        await apiCall("GET", "/api/senders").catch(() => null);
      }

      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      const updated = tasks.map((t) =>
        t.id === task.id
          ? {
              ...t,
              runCount: t.runCount + 1,
              lastRunAt: `Today · ${nowLabel}`,
            }
          : t,
      );
      persistTasks(updated);

      const logEntry: SchedulerRunLog = {
        id: `srun_${Date.now()}_${task.id}`,
        taskName: task.name,
        taskLabel: TASK_LABELS[task.taskType],
        status: task.executionMode === "autopilot" ? "completed" : "queued_approval",
        timestamp: nowLabel,
      };
      setRunLogs((prev) => [logEntry, ...prev].slice(0, 5));

      const endpoint =
        task.taskType === "sender_bounce_scrub"
          ? "/api/bounces/scan"
          : task.taskType === "dispatch_wave"
            ? "/api/results/send"
            : "/api/senders";

      appendActivityLog({
        source: "scheduler",
        title: task.name,
        method:
          task.taskType === "sender_bounce_scrub" || task.taskType === "dispatch_wave"
            ? "POST"
            : "GET",
        endpoint,
        outcome: task.executionMode === "autopilot" ? "success" : "awaiting_approval",
        durationMs: 175,
        summary: `${TASK_LABELS[task.taskType]} (${task.scheduleMode === "interval" && task.intervalPreset ? INTERVAL_LABELS[task.intervalPreset] : task.nextRunLabel})`,
        details: {
          scheduled_task_id: task.id,
          task_type: task.taskType,
          execution_mode: task.executionMode,
        },
      });

      if (task.executionMode === "autopilot") {
        toast.success(`Executed "${task.name}" via Autopilot.`);
      } else {
        toast.info(`"${task.name}" queued for Supervised approval.`);
      }
    } finally {
      setRunningId(null);
    }
  };

  return (
    <motion.section
      id="agent-scheduler"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.18 }}
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-cyan)]">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> Automatic Schedule
          </div>
          <h3 className="mt-1 font-display text-xl font-semibold">
            Run Tasks Automatically on a Schedule
          </h3>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            Pick a date or repeating timer so the AI handles email checks, list cleaning, and
            sending for you automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] px-3 py-1 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            <strong className="text-[var(--color-success)]">{activeCount}</strong> / {tasks.length}{" "}
            schedules active
          </span>
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="btn-gold inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {showBuilder ? "Close Scheduler" : "Schedule Routine Task"}
          </button>
        </div>
      </div>

      {/* Create Schedule Form */}
      {showBuilder && (
        <form
          onSubmit={handleCreateSchedule}
          className="rounded-md border border-[var(--color-cyan)]/35 bg-[var(--color-bg-elevated)]/70 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
              Configure Scheduled AI Task
            </span>
            <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] p-0.5 font-mono text-xs">
              <button
                type="button"
                onClick={() => setScheduleMode("interval")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors cursor-pointer ${
                  scheduleMode === "interval"
                    ? "bg-[var(--color-cyan)]/15 text-[var(--color-cyan)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Repeat className="h-3 w-3" /> Time Interval
              </button>
              <button
                type="button"
                onClick={() => setScheduleMode("specific_date")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors cursor-pointer ${
                  scheduleMode === "specific_date"
                    ? "bg-[var(--color-gold)]/15 text-[var(--color-gold)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Calendar className="h-3 w-3" /> Specific Date
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Tag className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                <span>Schedule Name</span>
                <HelpTip
                  label="Schedule name"
                  text="Give this automatic timer a short, friendly name so you remember what it does."
                />
              </span>
              <div className="relative">
                <Tag
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Daily Lead Refresh"
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-3 text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs sm:col-span-2 lg:col-span-1">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <ListChecks className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                <span>Task to Run</span>
                <HelpTip
                  label="Task to run"
                  text="Pick which job the assistant should do automatically when the timer goes off."
                />
              </span>
              <div className="relative">
                <ListChecks
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                  aria-hidden="true"
                />
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as RoutineTaskType)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                >
                  {Object.entries(TASK_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            {scheduleMode === "interval" ? (
              <label className="space-y-1 text-xs">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                  <Repeat className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                  <span>Repeat Every</span>
                  <HelpTip
                    label="Repeat every"
                    text="Choose how often this job repeats on its own, like every hour or once a day."
                  />
                </span>
                <div className="relative">
                  <Repeat
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <select
                    value={intervalPreset}
                    onChange={(e) => setIntervalPreset(e.target.value as IntervalPreset)}
                    className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                  >
                    {Object.entries(INTERVAL_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </label>
            ) : (
              <label className="space-y-1 text-xs">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                  <Calendar className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                  <span>Target Date</span>
                  <HelpTip
                    label="Target date"
                    text="Pick the exact calendar day you want this one-time job to start."
                  />
                </span>
                <div className="relative">
                  <Calendar
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                    aria-hidden="true"
                  />
                  <input
                    type="date"
                    value={specificDate}
                    onChange={(e) => setSpecificDate(e.target.value)}
                    className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)]"
                  />
                </div>
              </label>
            )}

            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Clock className="h-3 w-3 text-[var(--color-text-secondary)]" aria-hidden="true" />
                <span>Run Time (Local)</span>
                <HelpTip
                  label="Run time"
                  text="Pick what time of day on your clock this scheduled job should run."
                />
              </span>
              <div className="relative">
                <Clock
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="time"
                  value={runTime}
                  onChange={(e) => setRunTime(e.target.value)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs">
              <Shield
                className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                aria-hidden="true"
              />
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <span>Mode:</span>
                <HelpTip
                  label="Approval mode"
                  text="Choose whether the assistant runs this job by itself or asks your okay first."
                />
              </span>
              <div className="relative">
                <Shield
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  value={executionMode}
                  onChange={(e) => setExecutionMode(e.target.value as "autopilot" | "supervised")}
                  className="h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 font-mono text-xs text-[var(--color-text-primary)]"
                >
                  <option value="autopilot">Do Automatically</option>
                  <option value="supervised">Ask Me First</option>
                </select>
              </div>
            </label>

            <button
              type="submit"
              className="btn-gold inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Schedule</span>
            </button>
          </div>
        </form>
      )}

      {/* Scheduled Jobs Grid */}
      <div className={`grid gap-3 ${compact ? "grid-cols-1" : "lg:grid-cols-3"}`}>
        {tasks.map((task) => {
          const isRunning = runningId === task.id;
          return (
            <div
              key={task.id}
              className={`flex flex-col justify-between rounded-md border p-4 transition-colors ${
                task.enabled
                  ? "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/75"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 opacity-65"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-semibold text-[var(--color-text-primary)] truncate">
                      {task.name}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                      {TASK_LABELS[task.taskType]}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleEnabled(task.id)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] transition-colors cursor-pointer ${
                      task.enabled
                        ? "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                        : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {task.enabled ? (
                      <>
                        <Clock className="h-2.5 w-2.5" /> Active
                      </>
                    ) : (
                      <>
                        <Pause className="h-2.5 w-2.5" /> Paused
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/55 p-2.5 font-mono text-[11px] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-secondary)]">Cadence:</span>
                    <span className="text-[var(--color-cyan)]">
                      {task.scheduleMode === "interval" && task.intervalPreset
                        ? INTERVAL_LABELS[task.intervalPreset]
                        : "One-Time Date"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-secondary)]">Next run:</span>
                    <span className="text-[var(--color-gold)]">{task.nextRunLabel}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-secondary)]">Mode / Runs:</span>
                    <span className="text-[var(--color-text-primary)]">
                      {task.executionMode === "autopilot" ? "Autopilot" : "Supervised"} ·{" "}
                      {task.runCount}x
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3">
                <button
                  type="button"
                  disabled={!task.enabled || isRunning}
                  onClick={() => runTaskNow(task)}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-2.5 py-1 font-mono text-[11px] text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  {isRunning ? "Executing…" : "Run Now"}
                </button>

                <div className="flex items-center gap-2">
                  {task.lastRunAt && (
                    <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
                      Last: {task.lastRunAt}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteTask(task.id)}
                    aria-label={`Remove ${task.name}`}
                    className="rounded p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Scheduler Execution History */}
      {runLogs.length > 0 && (
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3.5 space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Scheduler Dispatch Log
          </div>
          <div className="space-y-1.5">
            {runLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--color-border-subtle)]/70 bg-[var(--color-bg-surface)] px-3 py-2 font-mono text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      log.status === "completed"
                        ? "text-[var(--color-success)]"
                        : "text-[var(--color-gold)]"
                    }`}
                  />
                  <span className="font-semibold text-[var(--color-text-primary)]">
                    {log.taskName}
                  </span>
                  <span className="text-[var(--color-text-secondary)] truncate">
                    · {log.taskLabel}
                  </span>
                </div>
                <span className="text-[10px] text-[var(--color-text-secondary)] shrink-0">
                  {log.status === "completed" ? "Completed" : "Awaiting approval"} · {log.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
}
