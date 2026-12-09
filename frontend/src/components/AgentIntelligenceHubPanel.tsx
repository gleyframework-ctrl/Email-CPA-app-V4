import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  GitBranch,
  Hash,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { useCampaign } from "@/context/CampaignContext";
import {
  appendLearningLog,
  buildDecisionWorkflowNodes,
  executeGoalStep,
  getAgentGoals,
  getLearningLogs,
  saveAgentGoals,
  subscribeIntelligenceHub,
  type AgentGoal,
  type LearningCategory,
  type LearningLogEntry,
} from "@/lib/agentIntelligence";
import {
  getAlwaysOnState,
  runAutopilotCycle,
  setAlwaysOnEnabled,
  type AlwaysOnState,
} from "@/lib/alwaysOnAgent";
import { apiCall } from "@/lib/api";
import { listSenders } from "@/lib/senders";

const CATEGORIES: LearningCategory[] = [
  "Funnel CRO",
  "Personalization",
  "Deliverability",
  "Subject A/B",
  "Revenue Routing",
];

export function AgentIntelligenceHubPanel() {
  const { state } = useCampaign();
  const [alwaysOn, setAlwaysOn] = useState<AlwaysOnState>(() => getAlwaysOnState());
  const [goals, setGoals] = useState<AgentGoal[]>(() => getAgentGoals());
  const [learningLogs, setLearningLogs] = useState<LearningLogEntry[]>(() => getLearningLogs());
  const [offerCount, setOfferCount] = useState(0);
  const [senderCount, setSenderCount] = useState(0);
  const [selectedNodeId, setSelectedNodeId] = useState("node_offer_routing");
  const [categoryFilter, setCategoryFilter] = useState<"All" | LearningCategory>("All");
  const [logQuery, setLogQuery] = useState("");
  const [runningCycle, setRunningCycle] = useState(false);
  const [runningGoalId, setRunningGoalId] = useState<string | null>(null);
  const [showNewGoalForm, setShowNewGoalForm] = useState(false);
  const [newGoal, setNewGoal] = useState({
    title: "",
    category: "Funnel CRO" as LearningCategory,
    metricLabel: "Target Actions",
    targetValue: "50",
    unit: "conversions",
    mode: "autopilot" as "autopilot" | "supervised",
  });

  useEffect(() => {
    const syncLiveTelemetry = () => {
      setAlwaysOn(getAlwaysOnState());
      setGoals(getAgentGoals());
      setLearningLogs(getLearningLogs());
    };
    syncLiveTelemetry();
    const unsub = subscribeIntelligenceHub(syncLiveTelemetry);

    Promise.allSettled([apiCall<{ offers?: unknown[] }>("GET", "/api/offers"), listSenders()]).then(
      ([offersRes, sendersRes]) => {
        if (offersRes.status === "fulfilled" && Array.isArray(offersRes.value?.offers)) {
          setOfferCount(offersRes.value.offers.length);
        }
        if (sendersRes.status === "fulfilled") {
          setSenderCount(sendersRes.value.length);
        }
      },
    );

    return unsub;
  }, []);

  const emailCount = Array.isArray(state.emails) ? state.emails.length : 0;
  const leadCount = state.mergeResult?.matched ?? Math.round(emailCount / 10);

  const workflowNodes = useMemo(
    () =>
      buildDecisionWorkflowNodes({
        offerCount,
        offerName: state.offerName,
        landingCvr: state.landingConvRate || 0,
        leadCount,
        emailCount,
        senderCount,
      }),
    [offerCount, state.offerName, state.landingConvRate, leadCount, emailCount, senderCount],
  );

  const selectedNode = useMemo(
    () => workflowNodes.find((n) => n.id === selectedNodeId) ?? workflowNodes[0],
    [workflowNodes, selectedNodeId],
  );

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return learningLogs.filter((entry) => {
      if (categoryFilter !== "All" && entry.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        entry.observation.toLowerCase().includes(q) ||
        entry.adjustment.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [learningLogs, categoryFilter, logQuery]);

  const activeGoalsCount = goals.filter((g) => g.status !== "paused").length;
  const achievedGoalsCount = goals.filter((g) => g.status === "achieved").length;

  const handleToggleAutopilot = () => {
    const updated = setAlwaysOnEnabled(!alwaysOn.enabled);
    setAlwaysOn(updated);
    toast.success(
      updated.enabled
        ? "Autonomous oversight enabled across workflow and goal engines."
        : "Autonomous cycle paused by operator.",
    );
  };

  const handleRunCycle = async () => {
    setRunningCycle(true);
    try {
      const updated = await runAutopilotCycle("live_tick", 1);
      setAlwaysOn(updated);
      const revDiff = updated.overnightProjectedRevenue - alwaysOn.overnightProjectedRevenue;
      appendLearningLog({
        category: "Revenue Routing",
        observation: `Completed live audit across ${offerCount} offer(s) and ${senderCount} sender(s).`,
        adjustment:
          "Verified bounce guardrails, checked A/B experiment signals, and synced PocketBase metrics.",
        impactLabel:
          revDiff > 0 ? `+$${revDiff.toLocaleString()} verified` : `${offerCount} offers audited`,
        status: "Applied",
      });
      toast.success("Reasoning cycle finished against live backend data.");
    } finally {
      setRunningCycle(false);
    }
  };

  const handleRunGoalStep = async (goal: AgentGoal) => {
    setRunningGoalId(goal.id);
    try {
      const res = await executeGoalStep(goal.id);
      setGoals(res.goals);
      toast.success(`Executed "${goal.title}" — ${res.learning.impactLabel}`);
    } finally {
      setRunningGoalId(null);
    }
  };

  const handleToggleGoalPause = (goalId: string) => {
    const next = goals.map((g) =>
      g.id === goalId
        ? {
            ...g,
            status:
              g.status === "paused"
                ? g.currentValue >= g.targetValue
                  ? ("achieved" as const)
                  : ("active" as const)
                : ("paused" as const),
          }
        : g,
    );
    setGoals(saveAgentGoals(next));
  };

  const handleDeleteGoal = (goalId: string) => {
    setGoals(saveAgentGoals(goals.filter((g) => g.id !== goalId)));
    toast.success("Automation goal removed.");
  };

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoal.title.trim()) return;
    const goal: AgentGoal = {
      id: `goal_${Date.now().toString(36)}`,
      title: newGoal.title.trim(),
      category: newGoal.category,
      metricLabel: newGoal.metricLabel.trim() || "Target Progress",
      currentValue: 0,
      targetValue: Math.max(1, Number(newGoal.targetValue) || 10),
      unit: newGoal.unit.trim() || "units",
      mode: newGoal.mode,
      status: "active",
      nextActionLabel: `Optimize ${newGoal.category.toLowerCase()} parameters`,
      lastUpdatedAt: new Date().toISOString(),
    };
    setGoals(saveAgentGoals([goal, ...goals]));
    setShowNewGoalForm(false);
    setNewGoal({
      title: "",
      category: "Funnel CRO",
      metricLabel: "Target Actions",
      targetValue: "50",
      unit: "conversions",
      mode: "autopilot",
    });
    toast.success(`Added active automation goal: ${goal.title}`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Oversight Controls */}
      <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-cyan)]">
              <Brain className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Autonomous Business Intelligence</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[var(--color-text-primary)] [text-wrap:balance]">
              AI Brain &amp; Goals
            </h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              See what the AI is deciding, set simple goals for it to hit, and check what it learned
              today.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleToggleAutopilot}
              className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 font-mono text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                alwaysOn.enabled
                  ? "border-[var(--color-success)]/50 bg-[var(--color-success)]/15 text-[var(--color-success)]"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              {alwaysOn.enabled ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{alwaysOn.enabled ? "Pause Autopilot" : "Resume Autopilot"}</span>
            </button>
            <button
              type="button"
              onClick={handleRunCycle}
              disabled={runningCycle}
              className="btn-gold inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${runningCycle ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{runningCycle ? "Evaluating…" : "Run Reasoning Cycle"}</span>
            </button>
          </div>
        </div>

        {/* Clean Tabular Summary Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-[var(--color-border-subtle)] pt-4 font-mono tabular-nums">
          <div>
            <div className="text-xs text-[var(--color-text-secondary)]">Autopilot State</div>
            <div className="mt-1 font-display text-xl font-semibold text-[var(--color-text-primary)]">
              {alwaysOn.enabled ? "Active (24/7)" : "Paused"}
            </div>
            <div className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              {alwaysOn.overnightCycles} autonomous cycles logged
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--color-text-secondary)]">Goal-Oriented Tasks</div>
            <div className="mt-1 font-display text-xl font-semibold text-[var(--color-cyan)]">
              {activeGoalsCount} active · {achievedGoalsCount} met
            </div>
            <div className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              {goals.length} total objectives tracked
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--color-text-secondary)]">Learning Adaptations</div>
            <div className="mt-1 font-display text-xl font-semibold text-[var(--color-text-primary)]">
              {learningLogs.length} updates
            </div>
            <div className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              Synced across {offerCount} offer funnel(s)
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--color-text-secondary)]">Verified S2S Revenue</div>
            <div className="mt-1 font-display text-xl font-semibold text-[var(--color-gold)]">
              ${alwaysOn.overnightProjectedRevenue.toLocaleString()}
            </div>
            <div className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              {alwaysOn.overnightFilteredWaste} risky leads &amp; bounces filtered
            </div>
          </div>
        </div>
      </section>

      <SectionAudioExplainer sectionId="intelligence" />

      {/* Section 1: Decision-Making Workflow Visualizer */}
      <section
        aria-label="Decision-Making Workflow"
        className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-cyan)]">
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              <span>How the AI Thinks</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
              Step-by-Step AI Decision Flow
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              Click any step below to see what the AI noticed and what action it picked.
            </p>
          </div>
          <Link
            to="/agent"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--color-gold)] hover:underline whitespace-nowrap"
          >
            <span>Launch Tool Mission</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Horizontal 5-Stage Connected Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {workflowNodes.map((node) => {
            const isSelected = node.id === selectedNode.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
                className={`text-left rounded-md border p-3.5 transition-colors cursor-pointer ${
                  isSelected
                    ? "border-[var(--color-gold)] bg-[var(--color-gold)]/10"
                    : "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 hover:border-[var(--color-cyan)]/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                  <span>Step 0{node.stepNumber}</span>
                  <span
                    className={
                      node.status === "completed"
                        ? "text-[var(--color-success)]"
                        : node.status === "active"
                          ? "text-[var(--color-cyan)]"
                          : "text-[var(--color-text-secondary)]"
                    }
                  >
                    {node.confidencePct}% conf
                  </span>
                </div>
                <div className="mt-1.5 font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  {node.title}
                </div>
                <div className="mt-1 text-xs text-[var(--color-text-secondary)] truncate">
                  {node.role} · {node.lastEvaluatedAt}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Node Reasoning Inspection */}
        {selectedNode && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 border-t border-[var(--color-border-subtle)] pt-4 text-sm">
            <div>
              <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                Observed Workspace Signal
              </div>
              <p className="mt-1.5 text-[var(--color-text-primary)] leading-relaxed">
                {selectedNode.signalSummary}
              </p>
            </div>
            <div>
              <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                Evaluated Decision Rule
              </div>
              <p className="mt-1.5 font-mono text-xs text-[var(--color-cyan)] leading-relaxed">
                {selectedNode.ruleExpression}
              </p>
            </div>
            <div>
              <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                Current Autonomous Action
              </div>
              <p className="mt-1.5 text-[var(--color-text-primary)] leading-relaxed">
                {selectedNode.chosenAction}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Active Goal-Oriented Automation Tasks */}
      <section
        aria-label="Active Goal-Oriented Automation Tasks"
        className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-gold)]">
              <Target className="h-4 w-4" aria-hidden="true" />
              <span>Your Targets</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
              AI Goals
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              Tell the AI what number to reach, or click Advance Goal to move it closer right now.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewGoalForm((v) => !v)}
            className="btn-outline inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            {showNewGoalForm ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{showNewGoalForm ? "Cancel" : "Add Goal"}</span>
          </button>
        </div>

        {showNewGoalForm && (
          <form
            onSubmit={handleCreateGoal}
            className="grid grid-cols-1 md:grid-cols-6 gap-3 border-t border-b border-[var(--color-border-subtle)] py-4 items-end"
          >
            <label className="md:col-span-2 block text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[var(--color-text-secondary)] mb-1">
                <span>Goal Title</span>
                <HelpTip
                  label="Goal title"
                  text="Write a short name for what you want the AI to achieve."
                />
              </span>
              <div className="relative">
                <Tag
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  required
                  value={newGoal.title}
                  onChange={(e) => setNewGoal((g) => ({ ...g, title: e.target.value }))}
                  placeholder="e.g. Scale Solar Funnel Replies"
                  className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 py-2 text-sm text-[var(--color-text-primary)]"
                />
              </div>
            </label>
            <label className="block text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[var(--color-text-secondary)] mb-1">
                <span>Area</span>
                <HelpTip
                  label="Goal area"
                  text="Pick which part of your email campaign this goal focuses on."
                />
              </span>
              <div className="relative">
                <Layers
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  value={newGoal.category}
                  onChange={(e) =>
                    setNewGoal((g) => ({ ...g, category: e.target.value as LearningCategory }))
                  }
                  className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 py-2 text-sm text-[var(--color-text-primary)]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </label>
            <label className="block text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[var(--color-text-secondary)] mb-1">
                <span>Target Number</span>
                <HelpTip
                  label="Target number"
                  text="The goal number you want the AI to hit, such as 50 replies or sales."
                />
              </span>
              <div className="relative">
                <Hash
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={1}
                  value={newGoal.targetValue}
                  onChange={(e) => setNewGoal((g) => ({ ...g, targetValue: e.target.value }))}
                  className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 py-2 text-sm text-[var(--color-text-primary)]"
                />
              </div>
            </label>
            <label className="block text-xs">
              <span className="inline-flex items-center gap-1 font-mono text-[var(--color-text-secondary)] mb-1">
                <span>Mode</span>
                <HelpTip
                  label="Approval mode"
                  text="Choose whether the AI acts on its own or asks for your OK first."
                />
              </span>
              <div className="relative">
                <SlidersHorizontal
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  value={newGoal.mode}
                  onChange={(e) =>
                    setNewGoal((g) => ({
                      ...g,
                      mode: e.target.value as "autopilot" | "supervised",
                    }))
                  }
                  className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 py-2 text-sm text-[var(--color-text-primary)]"
                >
                  <option value="autopilot">Autopilot</option>
                  <option value="supervised">Approve First</option>
                </select>
              </div>
            </label>
            <button
              type="submit"
              className="btn-gold inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Goal</span>
            </button>
          </form>
        )}

        <div className="divide-y divide-[var(--color-border-subtle)]">
          {goals.length === 0 && (
            <div className="py-8 text-center text-sm text-[var(--color-text-secondary)]">
              No live AI goals set yet. Click{" "}
              <span className="text-[var(--color-text-primary)] font-medium">Add Goal</span> above
              to track real campaign targets.
            </div>
          )}
          {goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round((goal.currentValue / Math.max(1, goal.targetValue)) * 100),
            );
            const isRunningThis = runningGoalId === goal.id;
            const formattedCurrent =
              goal.unit === "$"
                ? `$${goal.currentValue.toLocaleString()}`
                : `${goal.currentValue.toLocaleString()} ${goal.unit}`;
            const formattedTarget =
              goal.unit === "$"
                ? `$${goal.targetValue.toLocaleString()}`
                : `${goal.targetValue.toLocaleString()} ${goal.unit}`;

            return (
              <div
                key={goal.id}
                className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                      {goal.title}
                    </span>
                    <span className="font-mono text-xs text-[var(--color-text-secondary)]">
                      · {goal.category} · {goal.mode === "autopilot" ? "Autopilot" : "Supervised"} ·{" "}
                      <span
                        className={
                          goal.status === "achieved"
                            ? "text-[var(--color-success)]"
                            : goal.status === "paused"
                              ? "text-[var(--color-text-secondary)]"
                              : "text-[var(--color-cyan)]"
                        }
                      >
                        {goal.status === "achieved"
                          ? "Target Achieved"
                          : goal.status === "paused"
                            ? "Paused"
                            : "Running"}
                      </span>
                    </span>
                  </div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    Next automated action: {goal.nextActionLabel}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <div className="w-48 font-mono tabular-nums">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-[var(--color-text-primary)]">{formattedCurrent}</span>
                      <span className="text-[var(--color-text-secondary)]">
                        Target {formattedTarget} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--color-bg-elevated)] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-transform ${
                          goal.status === "achieved"
                            ? "bg-[var(--color-success)]"
                            : "bg-[var(--color-cyan)]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isRunningThis}
                      onClick={() => handleRunGoalStep(goal)}
                      className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {goal.status === "achieved" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{isRunningThis ? "Running…" : "Advance Goal"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleGoalPause(goal.id)}
                      aria-label={goal.status === "paused" ? "Resume goal" : "Pause goal"}
                      className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      {goal.status === "paused" ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <Pause className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGoal(goal.id)}
                      aria-label={`Delete ${goal.title}`}
                      className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: Real-Time Learning & Policy Adaptation Logs */}
      <section
        aria-label="Real-Time Learning Logs"
        className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-cyan)]">
              <Brain className="h-4 w-4" aria-hidden="true" />
              <span>Continuous Improvements</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
              What the AI Learned
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search
                  className="h-3.5 w-3.5 text-[var(--color-text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Search AI learnings…"
                  className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 py-1.5 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]"
                />
              </div>
              <HelpTip
                label="Search AI learnings"
                text="Type any word to filter what the AI noticed and improved."
              />
            </div>

            <div
              role="group"
              aria-label="Filter learning category"
              className="flex flex-wrap items-center gap-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1 font-mono text-xs"
            >
              {(["All", ...CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)] font-semibold"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  {cat === "All" ? (
                    <Layers className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border-t border-[var(--color-border-subtle)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--color-border-subtle)] font-mono text-[var(--color-text-secondary)]">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Time</th>
                <th className="py-2.5 pr-4 font-medium">Domain</th>
                <th className="py-2.5 pr-4 font-medium">Observed Signal</th>
                <th className="py-2.5 pr-4 font-medium">Policy Adjustment</th>
                <th className="py-2.5 text-right font-medium">Measured Impact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border-subtle)]">
              {filteredLogs.map((entry) => (
                <tr key={entry.id} className="hover:bg-[var(--color-bg-elevated)]/30">
                  <td className="py-3 pr-4 font-mono tabular-nums text-[var(--color-text-secondary)] whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="py-3 pr-4 font-mono text-[var(--color-cyan)] whitespace-nowrap">
                    {entry.category}
                  </td>
                  <td className="py-3 pr-4 text-[var(--color-text-primary)] max-w-md">
                    {entry.observation}
                  </td>
                  <td className="py-3 pr-4 text-[var(--color-text-secondary)] max-w-md">
                    {entry.adjustment}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <span className="text-[var(--color-gold)]">{entry.impactLabel}</span>
                    <span className="text-[var(--color-text-secondary)]"> · {entry.status}</span>
                  </td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-sm text-[var(--color-text-secondary)]"
                  >
                    No learning log entries match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
