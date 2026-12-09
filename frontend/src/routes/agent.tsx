import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  Brain,
  Calculator,
  CalendarClock,
  Globe,
  Loader2,
  MoonStar,
  Shield,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AgentCommandCenterPanel } from "@/components/AgentCommandCenterPanel";
import { AgentProfitSimulator } from "@/components/AgentProfitSimulator";
import { AgentSchedulerPanel } from "@/components/AgentSchedulerPanel";
import { AgentStrategyPanel } from "@/components/AgentStrategyPanel";
import { AppShell } from "@/components/AppShell";
import { ContextAnalytics } from "@/components/ContextAnalytics";
import { HelpTip } from "@/components/HelpTip";
import { MultiOfferDashboard } from "@/components/MultiOfferDashboard";
import { ResourceMonitorWidget } from "@/components/ResourceMonitorWidget";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { StrategyTrainerPanel } from "@/components/StrategyTrainerPanel";
import { SystemActivityLogPanel } from "@/components/SystemActivityLogPanel";
import { useCampaign } from "@/context/CampaignContext";
import { appendActivityLog } from "@/lib/activityLog";
import {
  getAlwaysOnState,
  runAutopilotCycle,
  setAlwaysOnEnabled,
  subscribeAlwaysOn,
  type AlwaysOnState,
} from "@/lib/alwaysOnAgent";
import {
  fetchAgentState,
  promoteCampaignAbWinner,
  resolveAgentApproval,
  runAgentCycle,
  sendAgentCommand,
  toggleCampaignStatus,
  updateAgentGoal,
  type AgentChatMessage,
  type AgentGoalConfig,
  type AgentStateResponse,
  type DecisionLogEntry,
  type MultiOfferCampaign,
  type PendingApprovalItem,
} from "@/lib/agentApi";

export const Route = createFileRoute("/agent")({
  ssr: false,
  component: AgentCommandCenterPage,
});

function AgentCommandCenterPage() {
  const { state } = useCampaign();
  const [activeTab, setActiveTab] = useState<"command" | "simulator" | "teach" | "schedule">(
    "command",
  );

  // Live Backend State: Autonomous Agent Command Center + Multi-Offer Portfolio
  const [goal, setGoal] = useState<AgentGoalConfig | null>(null);
  const [campaigns, setCampaigns] = useState<MultiOfferCampaign[]>([]);
  const [decisions, setDecisions] = useState<DecisionLogEntry[]>([]);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalItem | null>(null);
  const [suppressionCount, setSuppressionCount] = useState(0);
  const [verifiedRevenueUsd, setVerifiedRevenueUsd] = useState(0);
  const [loadingAgentState, setLoadingAgentState] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);

  // Existing 24/7 Background Helper state (for Schedule & Logs tab)
  const [alwaysOn, setAlwaysOn] = useState<AlwaysOnState>(() => getAlwaysOnState());
  const [simulatingSleep, setSimulatingSleep] = useState(false);

  const applyAgentState = (res: AgentStateResponse) => {
    setGoal(res.goal);
    setCampaigns(res.campaigns);
    setDecisions(res.decisions);
    setMessages(res.messages);
    setPendingApproval(res.pendingApproval);
    setSuppressionCount(res.suppressionCount ?? 0);
    setVerifiedRevenueUsd(res.verifiedRevenueUsd ?? 0);
    setBackendError(null);
  };

  const loadAgentState = async () => {
    setLoadingAgentState(true);
    try {
      const res = await fetchAgentState();
      applyAgentState(res);
    } catch (err) {
      setBackendError(err instanceof Error ? err.message : "Failed to reach FastAPI backend");
    } finally {
      setLoadingAgentState(false);
    }
  };

  useEffect(() => {
    loadAgentState();
    setAlwaysOn(getAlwaysOnState());
    const unsub = subscribeAlwaysOn(() => setAlwaysOn(getAlwaysOnState()));
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateGoal = async (patch: Partial<AgentGoalConfig>) => {
    const prevGoal = goal;
    try {
      const updatedGoal = await updateAgentGoal(patch);
      setGoal(updatedGoal);
      setBackendError(null);
      if (patch.executionMode && patch.executionMode !== prevGoal?.executionMode) {
        toast.success(
          patch.executionMode === "autopilot"
            ? "Switched to Autopilot — Groq agent executes safe optimizations automatically."
            : "Switched to Supervised Mode — AI asks for approval before scaling or sending.",
        );
      } else if (patch.runState && patch.runState !== prevGoal?.runState) {
        toast.success(
          patch.runState === "paused"
            ? "Autonomous agent paused."
            : "Autonomous agent resumed across active offers.",
        );
      } else {
        toast.success("Saved agent goal and daily budget guardrails to PocketBase.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save agent goal";
      toast.error(msg);
    }
  };

  const handleSendCommand = async (prompt: string) => {
    if (isThinking) return;
    const optimisticMsg: AgentChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: "user",
      text: prompt,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    setIsThinking(true);
    try {
      const res = await sendAgentCommand(prompt);
      applyAgentState(res.state);
      appendActivityLog({
        source: "agent_mission",
        title: "Groq Agent Command",
        method: "POST",
        endpoint: "/api/agent/command",
        outcome: "success",
        durationMs: 0,
        summary: prompt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Agent command failed";
      toast.error(msg);
      setBackendError(msg);
    } finally {
      setIsThinking(false);
    }
  };

  const handleRunCycle = async () => {
    if (isThinking) return;
    setIsThinking(true);
    try {
      const res = await runAgentCycle();
      applyAgentState(res.state);
      toast.success("Completed live Groq autonomous optimization cycle.");
      appendActivityLog({
        source: "agent_mission",
        title: "Autonomous Optimization Cycle",
        method: "POST",
        endpoint: "/api/agent/cycle",
        outcome: "success",
        durationMs: 0,
        summary: res.replyText,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Optimization cycle failed";
      toast.error(msg);
      setBackendError(msg);
    } finally {
      setIsThinking(false);
    }
  };

  const handleResolveApproval = async (approved: boolean) => {
    if (!pendingApproval || isThinking) return;
    const item = pendingApproval;
    setIsThinking(true);
    try {
      const res = await resolveAgentApproval(item.id, approved);
      applyAgentState(res.state);
      appendActivityLog({
        source: "agent_mission",
        title: `${approved ? "Approved" : "Skipped"}: ${item.title}`,
        method: "POST",
        endpoint: `/api/agent/approvals/${item.id}`,
        outcome: "success",
        durationMs: 0,
        summary: item.what,
      });
      toast.success(approved ? "Action approved and executed." : "Action skipped.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to resolve approval";
      toast.error(msg);
    } finally {
      setIsThinking(false);
    }
  };

  const handleToggleCampaignStatus = async (campaignId: string) => {
    try {
      const nextState = await toggleCampaignStatus(campaignId);
      applyAgentState(nextState);
      toast.success("Updated campaign status in PocketBase.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to toggle campaign status");
    }
  };

  const handlePromoteAbWinner = async (campaignId: string, variant: "A" | "B") => {
    try {
      const nextState = await promoteCampaignAbWinner(campaignId, variant);
      applyAgentState(nextState);
      toast.success(`Promoted Variant ${variant} to 100% traffic.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to promote A/B winner");
    }
  };

  const handleToggleSleepMode = () => {
    const next = setAlwaysOnEnabled(!alwaysOn.enabled);
    setAlwaysOn(next);
    toast.success(
      next.enabled
        ? "24/7 Sleep Mode enabled — autonomous optimization runs continuously."
        : "24/7 Sleep Mode paused.",
    );
  };

  const handleSimulateSleepRun = async () => {
    setSimulatingSleep(true);
    try {
      const updated = await runAutopilotCycle("manual_sleep_sim", 8);
      setAlwaysOn(updated);
      toast.success("Completed 8-hour overnight sleep simulation — Activity Log updated.");
    } finally {
      setSimulatingSleep(false);
    }
  };

  return (
    <AppShell title="Agent Command Center">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Clean Top Switcher: Keeps New Command Center + Existing Deep Tools Intact */}
        <div
          role="tablist"
          aria-label="Agent Workspace Areas"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-1.5"
        >
          {(
            [
              {
                id: "command",
                label: "1. Command Center & Offers",
                hint: "Chat, Decision Log & Multi-Offer Cards",
                Icon: Bot,
              },
              {
                id: "simulator",
                label: "2. Profit Simulator",
                hint: "Test what-if earnings",
                Icon: Calculator,
              },
              {
                id: "teach",
                label: "3. Teach AI",
                hint: "Upload past wins",
                Icon: BookOpen,
              },
              {
                id: "schedule",
                label: "4. Schedule & Audit Log",
                hint: "24/7 helper & history",
                Icon: CalendarClock,
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            const TabIcon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-w-[165px] rounded-lg px-4 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--color-gold)] text-[#0f1117]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold whitespace-nowrap">
                  <TabIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </div>
                <div
                  className={`mt-0.5 text-[11px] truncate ${
                    active ? "text-[#0f1117]/80" : "text-[var(--color-text-secondary)]"
                  }`}
                >
                  {tab.hint}
                </div>
              </button>
            );
          })}
        </div>

        {/* TAB 1: AGENT COMMAND CENTER + MULTI-OFFER DASHBOARD */}
        {activeTab === "command" && (
          <div className="space-y-8">
            <SectionAudioExplainer sectionId="agent" />

            {goal && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--color-text-secondary)] border-b border-[var(--color-border-subtle)] pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[var(--color-success)]">Live FastAPI + PocketBase</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {suppressionCount.toLocaleString()} globally suppressed emails
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-[var(--color-gold)]">
                    ${verifiedRevenueUsd.toLocaleString()} verified S2S revenue
                  </span>
                </div>
                <span className="text-[11px]">14-day cross-offer cooldown enforced</span>
              </div>
            )}

            <AgentCommandCenterPanel
              goal={goal}
              loading={loadingAgentState}
              backendError={backendError}
              onRetry={loadAgentState}
              onUpdateGoal={handleUpdateGoal}
              messages={messages}
              decisions={decisions}
              pendingApproval={pendingApproval}
              isThinking={isThinking}
              onSendCommand={handleSendCommand}
              onResolveApproval={handleResolveApproval}
              onRunCycle={handleRunCycle}
            />

            <MultiOfferDashboard
              campaigns={campaigns}
              loading={loadingAgentState}
              onToggleCampaignStatus={handleToggleCampaignStatus}
              onPromoteAbWinner={handlePromoteAbWinner}
            />
          </div>
        )}

        {/* TAB 2: PROFIT SIMULATOR (Existing Tool Preserved) */}
        {activeTab === "simulator" && (
          <div className="space-y-6">
            <AgentProfitSimulator
              initialCpaPayout={state.offerPayout || 5}
              onApplyMissionPrompt={(promptText) => {
                setActiveTab("command");
                handleSendCommand(promptText);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
            {(() => {
              const campCount = campaigns.length;
              const avgOpen =
                campCount > 0
                  ? campaigns.reduce((sum, c) => sum + (c.openRatePct || 0), 0) / campCount
                  : 0;
              const avgClick =
                campCount > 0
                  ? campaigns.reduce(
                      (sum, c) => sum + Math.max(c.abTest?.ctrA || 0, c.abTest?.ctrB || 0),
                      0,
                    ) / campCount
                  : 0;
              const totalSent = campaigns.reduce((sum, c) => sum + (c.sentToday || 0), 0);
              const totalReplies = campaigns.reduce(
                (sum, c) => sum + (c.replyCounts?.total || 0),
                0,
              );
              const replyRate = totalSent > 0 ? (totalReplies / totalSent) * 100 : 0;
              return (
                <AgentStrategyPanel
                  openRate={Number(avgOpen.toFixed(1))}
                  clickRate={Number(avgClick.toFixed(1))}
                  replyRate={Number(replyRate.toFixed(1))}
                  conversionRate={0}
                  roiPct={verifiedRevenueUsd > 0 ? 100 : 0}
                  campaignId={state.jobId || campaigns[0]?.id || undefined}
                />
              );
            })()}
          </div>
        )}

        {/* TAB 3: TEACH AI (Existing Tool Preserved) */}
        {activeTab === "teach" && (
          <div id="strategy-trainer" className="space-y-6">
            <StrategyTrainerPanel />
            <ContextAnalytics />
          </div>
        )}

        {/* TAB 4: SCHEDULE & AUDIT LOG (Existing Tool Preserved) */}
        {activeTab === "schedule" && (
          <div className="space-y-6">
            <SectionAudioExplainer sectionId="schedule" />
            <section
              aria-label="24/7 Background Helper"
              className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-4">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-cyan)]">
                    <MoonStar className="h-4 w-4" aria-hidden="true" />
                    <span>24/7 Background Helper</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[var(--color-text-primary)] mt-1">
                    Keep improving campaigns while you are away
                  </h3>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    Automatically checks bounces, picks better subject lines, and keeps your score
                    safe overnight.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleSleepMode}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 font-sans text-xs font-semibold cursor-pointer ${
                      alwaysOn.enabled
                        ? "border-[var(--color-success)]/50 bg-[var(--color-success)]/15 text-[var(--color-success)]"
                        : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]"
                    }`}
                  >
                    <MoonStar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Background Helper: {alwaysOn.enabled ? "ON" : "PAUSED"}</span>
                  </button>
                  <HelpTip
                    label="Background Helper"
                    text="When turned ON, the app keeps checking for bad emails and better subject lines while you are away."
                  />
                  <button
                    type="button"
                    disabled={simulatingSleep}
                    onClick={handleSimulateSleepRun}
                    className="btn-gold inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {simulatingSleep ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Test Overnight Run</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                {[
                  {
                    role: "Offer Helper",
                    skill: "Picks top paying offers",
                    icon: Globe,
                    tone: "text-[var(--color-cyan)]",
                  },
                  {
                    role: "Profit Forecaster",
                    skill: "Estimates likely buyers",
                    icon: Brain,
                    tone: "text-[var(--color-gold)]",
                  },
                  {
                    role: "Email Writer",
                    skill: "Tailors each message",
                    icon: Sparkles,
                    tone: "text-[var(--color-purple)]",
                  },
                  {
                    role: "Safety Guard",
                    skill: "Blocks bad emails",
                    icon: Shield,
                    tone: "text-[var(--color-success)]",
                  },
                  {
                    role: "Overnight Runs",
                    skill: `${alwaysOn.overnightCycles} runs · $${alwaysOn.overnightProjectedRevenue.toLocaleString()} protected`,
                    icon: MoonStar,
                    tone: "text-[var(--color-cyan)]",
                  },
                ].map((specialist) => {
                  const Icon = specialist.icon;
                  return (
                    <div
                      key={specialist.role}
                      className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3"
                    >
                      <div className={`flex items-center gap-1.5 font-semibold ${specialist.tone}`}>
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{specialist.role}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--color-text-secondary)] truncate">
                        {specialist.skill}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[var(--color-text-primary)]">
                  {alwaysOn.lastOvernightReport}
                </span>
                <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums shrink-0">
                  {alwaysOn.overnightActionsCount} actions · {alwaysOn.overnightFilteredWaste}{" "}
                  bounces blocked
                </span>
              </div>
            </section>

            <AgentSchedulerPanel campaignId={state.jobId || undefined} />
            <SystemActivityLogPanel />
            <ResourceMonitorWidget />
          </div>
        )}
      </div>
    </AppShell>
  );
}
