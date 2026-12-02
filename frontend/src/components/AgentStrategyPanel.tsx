import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  FlaskConical,
  GitBranch,
  Pause,
  Play,
  Plus,
  Shield,
  ShieldAlert,
  Sliders,
  Tag,
  Target,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { appendActivityLog } from "@/lib/activityLog";
import { apiCall } from "@/lib/api";

export type RuleMetric =
  "conversion_rate" | "open_rate" | "click_rate" | "reply_rate" | "roi_pct" | "bounce_rate";

export type RuleOperator = "lt" | "lte" | "gt" | "gte";

export type RuleAction =
  | "trigger_sequence_a"
  | "trigger_abandoned_recovery"
  | "promote_subject_b"
  | "scrub_bounces_pause"
  | "dispatch_promo_hot_leads"
  | "scale_sender_cap";

export interface StrategyRule {
  id: string;
  name: string;
  metric: RuleMetric;
  operator: RuleOperator;
  threshold: number;
  action: RuleAction;
  mode: "autopilot" | "supervised";
  enabled: boolean;
  lastTriggeredAt?: string;
  triggerCount: number;
}

interface ExecutionLogEntry {
  id: string;
  ruleName: string;
  conditionSummary: string;
  actionLabel: string;
  status: "executed" | "queued_approval";
  timestamp: string;
}

interface AgentStrategyPanelProps {
  openRate: number;
  clickRate: number;
  replyRate: number;
  conversionRate: number;
  roiPct: number;
  campaignId?: string;
  compact?: boolean;
}

const STORAGE_KEY = "ie_agent_strategy_rules_v1";

const METRIC_META: Record<RuleMetric, { label: string; unit: string }> = {
  conversion_rate: { label: "Conversion Rate", unit: "%" },
  open_rate: { label: "Open Rate", unit: "%" },
  click_rate: { label: "Click Intent Rate", unit: "%" },
  reply_rate: { label: "Reply Rate", unit: "%" },
  roi_pct: { label: "Net ROI", unit: "%" },
  bounce_rate: { label: "Bounce Rate", unit: "%" },
};

const OPERATOR_LABELS: Record<RuleOperator, string> = {
  lt: "drops below (<)",
  lte: "at or below (<=)",
  gt: "exceeds (>)",
  gte: "at or above (>=)",
};

const ACTION_LABELS: Record<RuleAction, string> = {
  trigger_sequence_a: "Trigger Email Sequence A (Value Recovery)",
  trigger_abandoned_recovery: "Trigger Abandoned Quote Follow-Up Flow",
  promote_subject_b: "Rotate to Subject Split Variant B",
  scrub_bounces_pause: "Pause Sender & Scrub Hard Bounces",
  dispatch_promo_hot_leads: "Dispatch Promotion Wave to Hot Clickers",
  scale_sender_cap: "Scale Active Pool Cap (+25 emails/wave)",
};

const DEFAULT_RULES: StrategyRule[] = [
  {
    id: "rule_conv_drop",
    name: "Conversion Drop Guard",
    metric: "conversion_rate",
    operator: "lt",
    threshold: 5,
    action: "trigger_sequence_a",
    mode: "autopilot",
    enabled: true,
    triggerCount: 0,
  },
  {
    id: "rule_open_fatigue",
    name: "Inbox Fatigue Subject Switch",
    metric: "open_rate",
    operator: "lt",
    threshold: 30,
    action: "promote_subject_b",
    mode: "autopilot",
    enabled: true,
    triggerCount: 0,
  },
  {
    id: "rule_hot_surge",
    name: "Hot Intent Revenue Boost",
    metric: "click_rate",
    operator: "gte",
    threshold: 18,
    action: "dispatch_promo_hot_leads",
    mode: "supervised",
    enabled: true,
    triggerCount: 1,
    lastTriggeredAt: "Today · Baseline check",
  },
];

function evaluateCondition(value: number, op: RuleOperator, threshold: number): boolean {
  switch (op) {
    case "lt":
      return value < threshold;
    case "lte":
      return value <= threshold;
    case "gt":
      return value > threshold;
    case "gte":
      return value >= threshold;
  }
}

export function AgentStrategyPanel({
  openRate,
  clickRate,
  replyRate,
  conversionRate,
  roiPct,
  campaignId,
  compact = false,
}: AgentStrategyPanelProps) {
  const [rules, setRules] = useState<StrategyRule[]>(DEFAULT_RULES);
  const [logs, setLogs] = useState<ExecutionLogEntry[]>([]);
  const [showBuilder, setShowBuilder] = useState(false);
  const [simulateDrop, setSimulateDrop] = useState(false);
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null);

  // Builder form state
  const [name, setName] = useState("");
  const [metric, setMetric] = useState<RuleMetric>("conversion_rate");
  const [operator, setOperator] = useState<RuleOperator>("lt");
  const [threshold, setThreshold] = useState("4");
  const [action, setAction] = useState<RuleAction>("trigger_sequence_a");
  const [mode, setMode] = useState<"autopilot" | "supervised">("autopilot");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as StrategyRule[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRules(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistRules = (next: StrategyRule[]) => {
    setRules(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const liveMetrics = useMemo<Record<RuleMetric, number>>(() => {
    if (simulateDrop) {
      return {
        conversion_rate: 2.1,
        open_rate: 24.5,
        click_rate: 19.4,
        reply_rate: 1.8,
        roi_pct: 145,
        bounce_rate: 3.4,
      };
    }
    return {
      conversion_rate: Number(conversionRate.toFixed(1)),
      open_rate: Number(openRate.toFixed(1)),
      click_rate: Number(clickRate.toFixed(1)),
      reply_rate: Number(replyRate.toFixed(1)),
      roi_pct: Math.round(roiPct),
      bounce_rate: 1.2,
    };
  }, [simulateDrop, conversionRate, openRate, clickRate, replyRate, roiPct]);

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const numericThreshold = Number(threshold);
    if (!Number.isFinite(numericThreshold)) {
      toast.error("Enter a valid numeric threshold.");
      return;
    }
    const cleanName =
      name.trim() || `${METRIC_META[metric].label} ${OPERATOR_LABELS[operator].split(" ")[0]} rule`;
    const newRule: StrategyRule = {
      id: `rule_${Date.now().toString(36)}`,
      name: cleanName,
      metric,
      operator,
      threshold: numericThreshold,
      action,
      mode,
      enabled: true,
      triggerCount: 0,
    };
    persistRules([newRule, ...rules]);
    setName("");
    setShowBuilder(false);
    toast.success(`Strategy rule "${cleanName}" armed.`);
  };

  const toggleRule = (id: string) => {
    persistRules(rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const deleteRule = (id: string) => {
    persistRules(rules.filter((r) => r.id !== id));
    toast.info("Strategy rule removed.");
  };

  const executeRule = async (rule: StrategyRule) => {
    setRunningRuleId(rule.id);
    const currentValue = liveMetrics[rule.metric];
    try {
      // Notify backend/demo tracker of strategy dispatch so simulated API logs stay consistent
      await apiCall("POST", "/api/results/send", {
        campaign_id: campaignId || "cmp_strategy",
        strategy_rule_id: rule.id,
        strategy_action: rule.action,
        mode: rule.mode,
      }).catch(() => null);

      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      const nextRules = rules.map((r) =>
        r.id === rule.id
          ? {
              ...r,
              triggerCount: r.triggerCount + 1,
              lastTriggeredAt: nowLabel,
            }
          : r,
      );
      persistRules(nextRules);

      const entry: ExecutionLogEntry = {
        id: `log_${Date.now()}_${rule.id}`,
        ruleName: rule.name,
        conditionSummary: `${METRIC_META[rule.metric].label} (${currentValue}${METRIC_META[rule.metric].unit}) ${OPERATOR_LABELS[rule.operator]} ${rule.threshold}${METRIC_META[rule.metric].unit}`,
        actionLabel: ACTION_LABELS[rule.action],
        status: rule.mode === "autopilot" ? "executed" : "queued_approval",
        timestamp: nowLabel,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 6));

      appendActivityLog({
        source: "strategy_rule",
        title: rule.name,
        method: "POST",
        endpoint: "/api/results/send",
        outcome: rule.mode === "autopilot" ? "success" : "awaiting_approval",
        durationMs: 135,
        summary: `${entry.conditionSummary} → ${entry.actionLabel}`,
        details: {
          rule_id: rule.id,
          metric: rule.metric,
          observed: currentValue,
          threshold: rule.threshold,
          action: rule.action,
        },
      });

      if (rule.mode === "autopilot") {
        toast.success(`Autopilot triggered: ${ACTION_LABELS[rule.action]}`);
      } else {
        toast.info(`Supervised alert queued: ${ACTION_LABELS[rule.action]}`);
      }
    } finally {
      setRunningRuleId(null);
    }
  };

  const evaluateAllRules = async () => {
    const matched = rules.filter(
      (r) => r.enabled && evaluateCondition(liveMetrics[r.metric], r.operator, r.threshold),
    );
    if (matched.length === 0) {
      toast.info("All active strategy conditions are healthy — no triggers fired.");
      return;
    }
    for (const rule of matched) {
      await executeRule(rule);
    }
  };

  const matchedCount = useMemo(
    () =>
      rules.filter(
        (r) => r.enabled && evaluateCondition(liveMetrics[r.metric], r.operator, r.threshold),
      ).length,
    [rules, liveMetrics],
  );

  return (
    <motion.section
      id="agent-strategy"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.16 }}
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-purple)]">
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" /> Smart Auto-Rules
          </div>
          <h3 className="mt-1 font-display text-xl font-semibold">
            Automatic &ldquo;If This Happens, Do That&rdquo; Rules
          </h3>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            Set simple safety and growth rules so the AI automatically fixes drops or sends to hot
            buyers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSimulateDrop((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 font-mono text-xs transition-colors cursor-pointer ${
              simulateDrop
                ? "border-[var(--color-gold)]/60 bg-[var(--color-gold)]/15 text-[var(--color-gold)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            {simulateDrop ? "Simulated Drop Active" : "Simulate Metric Drop"}
          </button>

          <button
            type="button"
            onClick={evaluateAllRules}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-3 font-mono text-xs text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 transition-colors cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            Evaluate Rules ({matchedCount} Ready)
          </button>

          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="btn-gold inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {showBuilder ? "Close Builder" : "New Trigger Rule"}
          </button>
        </div>
      </div>

      {/* Live Metric Snapshot Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 px-4 py-2.5 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
            <Activity className="h-3.5 w-3.5 text-[var(--color-cyan)]" />
            {simulateDrop ? "Simulated Signal:" : "Live Signal:"}
          </span>
          <span>
            Conv:{" "}
            <strong
              className={
                liveMetrics.conversion_rate < 5
                  ? "text-[var(--color-gold)]"
                  : "text-[var(--color-success)]"
              }
            >
              {liveMetrics.conversion_rate}%
            </strong>
          </span>
          <span>
            Open:{" "}
            <strong
              className={
                liveMetrics.open_rate < 30
                  ? "text-[var(--color-gold)]"
                  : "text-[var(--color-text-primary)]"
              }
            >
              {liveMetrics.open_rate}%
            </strong>
          </span>
          <span>
            Click Intent:{" "}
            <strong className="text-[var(--color-cyan)]">{liveMetrics.click_rate}%</strong>
          </span>
          <span>
            ROI: <strong className="text-[var(--color-success)]">{liveMetrics.roi_pct}%</strong>
          </span>
        </div>

        <Link
          to="/agent"
          className="inline-flex items-center gap-1 text-[var(--color-cyan)] hover:underline whitespace-nowrap"
        >
          <Bot className="h-3.5 w-3.5" /> Open Agent Console <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {/* Add Rule Builder */}
      {showBuilder && (
        <form
          onSubmit={handleAddRule}
          className="rounded-md border border-[var(--color-cyan)]/35 bg-[var(--color-bg-elevated)]/70 p-4 space-y-4"
        >
          <div className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
            Create Conditional Strategy Rule
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Tag className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                <span>Rule Name</span>
                <HelpTip
                  label="Rule name"
                  text="Type a short name for this automatic rule so you can spot it quickly."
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
                  placeholder="e.g. Low Conversion Sequence A"
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-3 text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <BarChart3 className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                <span>IF Number</span>
                <HelpTip
                  label="Watched number"
                  text="Choose which campaign score the assistant should watch, like opens, clicks, or sales."
                />
              </span>
              <div className="relative">
                <BarChart3
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                  aria-hidden="true"
                />
                <select
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as RuleMetric)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                >
                  {Object.entries(METRIC_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label} ({meta.unit})
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Sliders
                  className="h-3 w-3 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <span>Condition</span>
                <HelpTip
                  label="Rule condition"
                  text="Pick whether this rule wakes up when the number goes above or drops below your target."
                />
              </span>
              <div className="relative">
                <Sliders
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  value={operator}
                  onChange={(e) => setOperator(e.target.value as RuleOperator)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                >
                  {Object.entries(OPERATOR_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Target className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                <span>Goal ({METRIC_META[metric].unit})</span>
                <HelpTip
                  label="Target threshold"
                  text="Enter the exact percentage or number that triggers this rule into action."
                />
              </span>
              <div className="relative">
                <Target
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  step="0.1"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)]"
                />
              </div>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_220px_auto] sm:items-end">
            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Zap className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                <span>THEN Do This Automatically</span>
                <HelpTip
                  label="Automatic action"
                  text="Pick what helpful step the assistant takes right away when your rule triggers."
                />
              </span>
              <div className="relative">
                <Zap
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                  aria-hidden="true"
                />
                <select
                  value={action}
                  onChange={(e) => setAction(e.target.value as RuleAction)}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
                >
                  {Object.entries(ACTION_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                <Shield className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                <span>Approval Mode</span>
                <HelpTip
                  label="Approval mode"
                  text="Decide if this rule runs automatically or waits for you to say yes first."
                />
              </span>
              <div className="relative">
                <Shield
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                  aria-hidden="true"
                />
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "autopilot" | "supervised")}
                  className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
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
              <span>Save Rule</span>
            </button>
          </div>
        </form>
      )}

      {/* Strategy Rules List */}
      <div className={`grid gap-3 ${compact ? "grid-cols-1" : "lg:grid-cols-3"}`}>
        {rules.map((rule) => {
          const currentMetricValue = liveMetrics[rule.metric];
          const conditionMet =
            rule.enabled && evaluateCondition(currentMetricValue, rule.operator, rule.threshold);
          const isRunning = runningRuleId === rule.id;

          return (
            <div
              key={rule.id}
              className={`flex flex-col justify-between rounded-md border p-4 transition-colors ${
                !rule.enabled
                  ? "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 opacity-65"
                  : conditionMet
                    ? "border-[var(--color-gold)]/55 bg-[var(--color-gold)]/5"
                    : "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/75"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm font-semibold text-[var(--color-text-primary)] truncate">
                        {rule.name}
                      </span>
                      {conditionMet && (
                        <span className="inline-flex items-center gap-1 rounded border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/15 px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--color-gold)]">
                          <ShieldAlert className="h-2.5 w-2.5" /> Trigger Ready
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                      {rule.mode === "autopilot" ? "Autopilot" : "Supervised"} · {rule.triggerCount}{" "}
                      run{rule.triggerCount === 1 ? "" : "s"}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleRule(rule.id)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] transition-colors cursor-pointer ${
                      rule.enabled
                        ? "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                        : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {rule.enabled ? (
                      <>
                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>Armed</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>Paused</span>
                      </>
                    )}
                  </button>
                </div>

                {/* IF / THEN Expression */}
                <div className="space-y-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/55 p-2.5 font-mono text-[11px]">
                  <div>
                    <span className="text-[var(--color-cyan)]">IF </span>
                    <span className="text-[var(--color-text-primary)]">
                      {METRIC_META[rule.metric].label} {OPERATOR_LABELS[rule.operator]}{" "}
                      {rule.threshold}
                      {METRIC_META[rule.metric].unit}
                    </span>
                    <span className="ml-1.5 text-[10px] text-[var(--color-text-secondary)]">
                      (now {currentMetricValue}
                      {METRIC_META[rule.metric].unit})
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--color-gold)]">THEN </span>
                    <span className="text-[var(--color-text-secondary)]">
                      {ACTION_LABELS[rule.action]}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3">
                <button
                  type="button"
                  disabled={!rule.enabled || isRunning}
                  onClick={() => executeRule(rule)}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-2.5 py-1 font-mono text-[11px] text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  {isRunning ? "Running…" : "Trigger Now"}
                </button>

                <div className="flex items-center gap-2">
                  {rule.lastTriggeredAt && (
                    <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
                      {rule.lastTriggeredAt}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteRule(rule.id)}
                    aria-label={`Delete ${rule.name}`}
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

      {/* Strategy Execution Log */}
      {logs.length > 0 && (
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3.5 space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Recent Strategy Executions
          </div>
          <div className="space-y-1.5">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--color-border-subtle)]/70 bg-[var(--color-bg-surface)] px-3 py-2 font-mono text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      entry.status === "executed"
                        ? "text-[var(--color-success)]"
                        : "text-[var(--color-gold)]"
                    }`}
                  />
                  <span className="font-semibold text-[var(--color-text-primary)]">
                    {entry.ruleName}:
                  </span>
                  <span className="text-[var(--color-text-secondary)] truncate">
                    {entry.conditionSummary} → {entry.actionLabel}
                  </span>
                </div>
                <span className="text-[10px] text-[var(--color-text-secondary)] shrink-0">
                  {entry.status === "executed" ? "Auto-executed" : "Awaiting approval"} ·{" "}
                  {entry.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
}
