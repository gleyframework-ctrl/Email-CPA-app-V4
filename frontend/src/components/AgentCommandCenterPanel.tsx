import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Loader2,
  PauseCircle,
  Play,
  RefreshCw,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import type {
  AgentChatMessage,
  AgentGoalConfig,
  DecisionLogEntry,
  ExecutionMode,
  PendingApprovalItem,
} from "@/lib/agentApi";

interface AgentCommandCenterPanelProps {
  goal: AgentGoalConfig | null;
  loading?: boolean;
  backendError?: string | null;
  onRetry?: () => void;
  onUpdateGoal: (patch: Partial<AgentGoalConfig>) => void;
  messages: AgentChatMessage[];
  decisions: DecisionLogEntry[];
  pendingApproval: PendingApprovalItem | null;
  isThinking: boolean;
  onSendCommand: (prompt: string) => void;
  onResolveApproval: (approved: boolean) => void;
  onRunCycle: () => void;
}

const QUICK_PROMPTS = [
  {
    id: "qp_optimize",
    label: "Optimize my top offers",
    prompt: "Optimize budget and send limits across my active offers right now",
  },
  {
    id: "qp_replies",
    label: "Handle unread replies",
    prompt: "Scan unread replies, classify intent, and handle next steps",
  },
  {
    id: "qp_ab",
    label: "Promote winning A/B tests",
    prompt: "Check all A/B experiments and promote statistical winners",
  },
  {
    id: "qp_goal",
    label: "Set $6,000/mo & $45/day",
    prompt: "Set my monthly goal to $6,000/mo with a $45/day budget and rebalance",
  },
];

type LogFilter = "all" | "reply" | "ab_test" | "guardrail" | "budget";

export function AgentCommandCenterPanel({
  goal,
  loading = false,
  backendError = null,
  onRetry,
  onUpdateGoal,
  messages,
  decisions,
  pendingApproval,
  isThinking,
  onSendCommand,
  onResolveApproval,
  onRunCycle,
}: AgentCommandCenterPanelProps) {
  const [composerText, setComposerText] = useState("");
  const [showGoalEditor, setShowGoalEditor] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>("all");
  const [expandedDecisionId, setExpandedDecisionId] = useState<string | null>(null);

  // Local draft fields when editing goal/budget
  const [draftGoalText, setDraftGoalText] = useState(goal?.goalSummary ?? "");
  const [draftMonthlyTarget, setDraftMonthlyTarget] = useState(
    String(goal?.targetMonthlyProfitUsd ?? 5000),
  );
  const [draftDailyBudget, setDraftDailyBudget] = useState(String(goal?.dailyBudgetUsd ?? 40));
  const [draftMaxEmails, setDraftMaxEmails] = useState(String(goal?.maxDailyEmails ?? 200));

  const handleOpenGoalEditor = () => {
    if (!goal) return;
    setDraftGoalText(goal.goalSummary);
    setDraftMonthlyTarget(String(goal.targetMonthlyProfitUsd));
    setDraftDailyBudget(String(goal.dailyBudgetUsd));
    setDraftMaxEmails(String(goal.maxDailyEmails));
    setShowGoalEditor((prev) => !prev);
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal) return;
    const monthly = Math.max(100, Number(draftMonthlyTarget) || goal.targetMonthlyProfitUsd);
    const daily = Math.max(5, Number(draftDailyBudget) || goal.dailyBudgetUsd);
    const maxEmails = Math.max(10, Number(draftMaxEmails) || goal.maxDailyEmails);
    onUpdateGoal({
      goalSummary: draftGoalText.trim() || goal.goalSummary,
      targetMonthlyProfitUsd: monthly,
      dailyBudgetUsd: daily,
      maxDailyEmails: maxEmails,
    });
    setShowGoalEditor(false);
  };

  const handleModeSwitch = (mode: ExecutionMode) => {
    if (!goal) return;
    onUpdateGoal({ executionMode: mode });
  };

  const handleTogglePause = () => {
    if (!goal) return;
    onUpdateGoal({
      runState: goal.runState === "paused" ? "working" : "paused",
    });
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed || isThinking || !goal) return;
    setComposerText("");
    onSendCommand(trimmed);
  };

  const filteredDecisions =
    logFilter === "all" ? decisions : decisions.filter((d) => d.category === logFilter);

  if (loading && !goal) {
    return (
      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 flex items-center justify-center gap-2.5 text-sm text-[var(--color-text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--color-cyan)]" />
        <span>Connecting to FastAPI Autonomous Agent &amp; PocketBase…</span>
      </div>
    );
  }

  if (backendError && !goal) {
    return (
      <div className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error)]/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-error)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Autonomous Agent Backend Offline</span>
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">{backendError}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Run{" "}
            <code className="font-mono text-[var(--color-text-primary)]">
              python3 master_setup.py
            </code>{" "}
            on your VPS or check the Backend Server URL in Settings.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="btn-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
          <Link
            to="/settings"
            className="btn-gold inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <span>Configure Backend URL</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  if (!goal) {
    return null;
  }

  return (
    <div className="space-y-4">
      {backendError && (
        <div className="rounded-lg border border-[var(--color-error)]/40 bg-[var(--color-error)]/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[var(--color-error)]">
          <span>{backendError}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Retry sync
            </button>
          )}
        </div>
      )}
      {/* Top Bar: Calm "Agent Is Working" Summary + Execution Mode + Goal Controls */}
      <section
        aria-label="Autonomous Agent Status and Goal"
        className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden"
      >
        <div className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <Bot className="h-4 w-4 text-[var(--color-cyan)] shrink-0" aria-hidden="true" />
              <span
                className={
                  goal.runState === "paused"
                    ? "text-[var(--color-text-secondary)]"
                    : pendingApproval
                      ? "text-[var(--color-gold)]"
                      : "text-[var(--color-success)]"
                }
              >
                {goal.runState === "paused"
                  ? "Agent paused by you"
                  : pendingApproval
                    ? "Waiting for your approval"
                    : "Agent is working autonomously"}
              </span>
              <span className="text-[var(--color-text-secondary)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[var(--color-text-secondary)] tabular-nums">
                Goal: ${goal.targetMonthlyProfitUsd.toLocaleString()}/mo
              </span>
              <span className="text-[var(--color-text-secondary)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[var(--color-text-secondary)] tabular-nums">
                Budget: ${goal.dailyBudgetUsd}/day
              </span>
              <span className="text-[var(--color-text-secondary)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[var(--color-text-secondary)] tabular-nums">
                Cap: {goal.maxDailyEmails} emails/day
              </span>
            </div>

            <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--color-text-primary)]">
              {goal.goalSummary}
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)]">
              {goal.executionMode === "autopilot"
                ? "Autopilot is on: the AI writes copy, manages A/B winners, answers leads, and obeys safety caps automatically."
                : "Supervised Mode is on: the AI prepares plans and asks for your 1-click approval before scaling or sending."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Execution Mode Toggle */}
            <div
              role="group"
              aria-label="Execution Mode"
              className="inline-flex rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1"
            >
              <button
                type="button"
                onClick={() => handleModeSwitch("supervised")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  goal.executionMode === "supervised"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)] border border-[var(--color-cyan)]/40"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Supervised</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch("autopilot")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  goal.executionMode === "autopilot"
                    ? "bg-[var(--color-gold)] text-[#0f1117]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Autopilot</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenGoalEditor}
              className="btn-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Goal &amp; Budget</span>
            </button>

            <button
              type="button"
              onClick={handleTogglePause}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                goal.runState === "paused"
                  ? "border-[var(--color-success)]/50 bg-[var(--color-success)]/15 text-[var(--color-success)] hover:bg-[var(--color-success)]/25"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/50"
              }`}
            >
              {goal.runState === "paused" ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume Agent</span>
                </>
              ) : (
                <>
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause Agent</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Progressive Disclosure: Goal & Budget Editor */}
        {showGoalEditor && (
          <form
            onSubmit={handleSaveGoal}
            className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-5 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="goal-summary-input"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Your Goal (plain English)
              </label>
              <input
                id="goal-summary-input"
                type="text"
                value={draftGoalText}
                onChange={(e) => setDraftGoalText(e.target.value)}
                className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)]"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="goal-profit-input"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Monthly Profit Goal ($)
              </label>
              <input
                id="goal-profit-input"
                type="number"
                min={500}
                step={250}
                value={draftMonthlyTarget}
                onChange={(e) => setDraftMonthlyTarget(e.target.value)}
                className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-2 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-cyan)]"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="goal-budget-input"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Daily Budget ($) / Cap
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id="goal-budget-input"
                  type="number"
                  min={10}
                  max={500}
                  value={draftDailyBudget}
                  onChange={(e) => setDraftDailyBudget(e.target.value)}
                  aria-label="Daily Budget in Dollars"
                  className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-cyan)]"
                />
                <input
                  type="number"
                  min={20}
                  max={1000}
                  value={draftMaxEmails}
                  onChange={(e) => setDraftMaxEmails(e.target.value)}
                  aria-label="Max Daily Emails"
                  className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-cyan)]"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="btn-gold flex-1 px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Save Guardrails
              </button>
              <button
                type="button"
                onClick={() => setShowGoalEditor(false)}
                className="btn-outline px-3 py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Split Workspace: Clean Chat Box (Left) + Live Decision Log (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT COLUMN: Agent Chat Box */}
        <section
          aria-label="Agent Chat Box"
          className="lg:col-span-6 flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden"
        >
          <div className="border-b border-[var(--color-border-subtle)] px-5 py-3.5 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
                Talk to Your AI Marketer
              </h3>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Give a goal or ask for updates in plain English
              </p>
            </div>
            <button
              type="button"
              disabled={isThinking || goal.runState === "paused"}
              onClick={onRunCycle}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-cyan)]/45 bg-[var(--color-cyan)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isThinking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Run Optimization Cycle</span>
            </button>
          </div>

          {/* Quick Starter Prompts */}
          <div className="border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/30 px-5 py-2.5 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.id}
                type="button"
                disabled={isThinking}
                onClick={() => onSendCommand(qp.prompt)}
                className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-1 text-xs text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/60 hover:text-[var(--color-gold)] transition-colors disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                {qp.label}
              </button>
            ))}
          </div>

          {/* Chat Thread */}
          <div className="flex-1 min-h-[290px] max-h-[420px] overflow-y-auto px-5 py-4 space-y-3">
            {messages.length === 0 && !isThinking && (
              <div className="rounded-lg border border-dashed border-[var(--color-border-subtle)] p-6 text-center text-xs text-[var(--color-text-secondary)]">
                No conversation yet. Tell your AI Marketer a monthly CPA goal or click{" "}
                <strong className="text-[var(--color-text-primary)]">Run Optimization Cycle</strong>
                .
              </div>
            )}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-lg border px-4 py-3 text-sm ${
                  msg.role === "user"
                    ? "ml-8 border-[var(--color-gold)]/40 bg-[var(--color-gold)]/5"
                    : "mr-6 border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-text-secondary)] mb-1">
                  <span
                    className={`font-semibold ${
                      msg.role === "user" ? "text-[var(--color-gold)]" : "text-[var(--color-cyan)]"
                    }`}
                  >
                    {msg.role === "user" ? "You" : "AI Marketer"}
                  </span>
                  <span className="font-mono tabular-nums">{msg.timestamp}</span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--color-text-primary)]">
                  {msg.text}
                </p>
              </div>
            ))}

            {/* Inline Supervised Approval Card */}
            {pendingApproval && (
              <div className="rounded-lg border border-[var(--color-gold)]/60 bg-[var(--color-gold)]/10 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-gold)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    Approval Needed (Supervised Mode)
                  </span>
                  <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                    {pendingApproval.campaignName}
                  </span>
                </div>
                <div className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  {pendingApproval.title}
                </div>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  <strong className="text-[var(--color-text-primary)]">Why:</strong>{" "}
                  {pendingApproval.why}
                </p>
                <p className="text-xs text-[var(--color-success)]">
                  {pendingApproval.impactEstimate}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onResolveApproval(true)}
                    className="btn-gold inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Approve &amp; Execute</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveApproval(false)}
                    className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Skip</span>
                  </button>
                </div>
              </div>
            )}

            {isThinking && (
              <div className="mr-6 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-4 py-3 flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-cyan)]" />
                <span>Evaluating offers, safety rules, and replies…</span>
              </div>
            )}
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleSubmitChat}
            className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={composerText}
              disabled={isThinking}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder="e.g. Focus on Bathroom Refresh, handle replies, or set $40/day budget…"
              aria-label="Message your AI Marketer"
              className="flex-1 min-w-0 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3.5 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-cyan)]"
            />
            <button
              type="submit"
              disabled={isThinking || !composerText.trim()}
              className="btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </form>
        </section>

        {/* RIGHT COLUMN: Live Decision Log (What · Why · Result) */}
        <section
          aria-label="Live Agent Decision Log"
          className="lg:col-span-6 flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden"
        >
          <div className="border-b border-[var(--color-border-subtle)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
                Live Decision Log
              </h3>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Every action explained: what happened, why, and the result
              </p>
            </div>

            {/* Interactive Category Filter */}
            <div className="inline-flex rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "reply", label: "Replies" },
                  { id: "ab_test", label: "A/B Tests" },
                  { id: "guardrail", label: "Guardrails" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLogFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    logFilter === tab.id
                      ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 max-h-[500px] overflow-y-auto divide-y divide-[var(--color-border-subtle)]">
            {filteredDecisions.map((item) => {
              const isExpanded = expandedDecisionId === item.id;
              return (
                <article key={item.id} className="px-5 py-4 space-y-2">
                  {/* Unboxed Metadata Line (Zero-Pill Discipline) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {item.timestamp}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[var(--color-text-primary)] truncate">
                        {item.campaignName}
                      </span>
                    </div>
                    <span
                      className={`font-medium shrink-0 ${
                        item.policyStatus === "allowed"
                          ? "text-[var(--color-success)]"
                          : item.policyStatus === "modified_by_policy"
                            ? "text-[var(--color-gold)]"
                            : "text-[var(--color-error)]"
                      }`}
                    >
                      {item.policyStatus === "allowed"
                        ? "Policy: Allowed"
                        : item.policyStatus === "modified_by_policy"
                          ? "Policy: Capped"
                          : "Policy: Blocked"}
                    </span>
                  </div>

                  {/* Clean 3-Line Explanation: What / Why / Result */}
                  <div className="space-y-1 text-xs leading-relaxed">
                    <p className="text-[var(--color-text-primary)]">
                      <span className="font-semibold text-[var(--color-cyan)]">What: </span>
                      {item.what}
                    </p>
                    <p className="text-[var(--color-text-secondary)]">
                      <span className="font-semibold text-[var(--color-text-primary)]">Why: </span>
                      {item.why}
                    </p>
                    <p className="text-[var(--color-success)]">
                      <span className="font-semibold">Result: </span>
                      {item.result}
                    </p>
                  </div>

                  {/* Progressive Disclosure: Deep Policy & Tool Trace */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setExpandedDecisionId(isExpanded ? null : item.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      )}
                      <Code2 className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {isExpanded ? "Hide tool & policy trace" : "View tool & policy trace"}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="mt-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] p-3 font-mono text-[11px] space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--color-cyan)]">
                          <span>Tool: {item.toolName}()</span>
                          <span className="text-[var(--color-text-secondary)] tabular-nums">
                            {item.durationMs}ms
                          </span>
                        </div>
                        <div className="text-[var(--color-text-secondary)]">{item.policyNote}</div>
                        <pre className="overflow-x-auto text-[var(--color-text-primary)] whitespace-pre-wrap break-all pt-1 border-t border-[var(--color-border-subtle)]/60">
                          {JSON.stringify(item.rawPayload, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}

            {filteredDecisions.length === 0 && (
              <div className="px-5 py-10 text-center text-xs text-[var(--color-text-secondary)]">
                No decisions in this category yet. Ask the AI to run an optimization cycle.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
