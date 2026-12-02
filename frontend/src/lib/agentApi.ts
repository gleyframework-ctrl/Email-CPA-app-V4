import { liveApiCall } from "@/lib/api";

export type ExecutionMode = "supervised" | "autopilot";
export type AgentRunState = "working" | "awaiting_approval" | "paused";
export type CampaignCardStatus = "running" | "warming" | "protected";
export type PolicyOutcome = "allowed" | "modified_by_policy" | "blocked_by_policy";
export type ReplyClassification =
  "interested" | "question" | "not_interested" | "out_of_office" | "bounce";

export interface AgentGoalConfig {
  id?: string;
  goalSummary: string;
  targetMonthlyProfitUsd: number;
  dailyBudgetUsd: number;
  maxDailyEmails: number;
  executionMode: ExecutionMode;
  runState: AgentRunState;
}

export interface DecisionLogEntry {
  id: string;
  timestamp: string;
  campaignId?: string;
  campaignName: string;
  category: "reply" | "ab_test" | "budget" | "guardrail" | "personalization";
  toolName: string;
  policyStatus: PolicyOutcome;
  policyNote: string;
  what: string;
  why: string;
  result: string;
  durationMs: number;
  rawPayload: Record<string, unknown>;
}

export interface CampaignReplyItem {
  id: string;
  leadName: string;
  leadEmail: string;
  company: string;
  classification: ReplyClassification;
  snippet: string;
  aiAction: string;
  timeAgo: string;
}

export interface CampaignTagSummary {
  tag: string;
  count: number;
  routeTo: string;
}

export interface CampaignAbTest {
  dimension: "Subject Line" | "CTA" | "Body Hook" | "Send Time";
  variantA: string;
  variantB: string;
  ctrA: number;
  ctrB: number;
  openA: number;
  openB: number;
  winner: "A" | "B" | "Testing";
  liftPct: number;
  sampleSize: number;
  minSample: number;
}

export interface MultiOfferCampaign {
  id: string;
  offerId?: string;
  offerName: string;
  niche: string;
  cpaPayoutUsd: number;
  status: CampaignCardStatus;
  statusReason: string;
  senderLabel: string;
  senderEmail: string;
  warmupDay: number;
  sentToday: number;
  todayLimit: number;
  bounceRatePct: number;
  openRatePct: number;
  replyCounts: {
    total: number;
    interested: number;
    question: number;
    notInterested: number;
    outOfOffice: number;
  };
  abTest: CampaignAbTest;
  smartTags: CampaignTagSummary[];
  recentReplies: CampaignReplyItem[];
  optimalSendWindow: string;
  estMonthlyRevenueUsd: number;
  verifiedConversions: number;
  verifiedRevenueUsd: number;
  avgIntentScore: number;
}

export interface PendingApprovalItem {
  id: string;
  campaignId: string;
  campaignName: string;
  title: string;
  what: string;
  why: string;
  impactEstimate: string;
  toolName: string;
  rawPayload: Record<string, unknown>;
}

export interface AgentChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  timestamp: string;
}

export interface AgentStateResponse {
  goal: AgentGoalConfig;
  campaigns: MultiOfferCampaign[];
  decisions: DecisionLogEntry[];
  messages: AgentChatMessage[];
  pendingApproval: PendingApprovalItem | null;
  suppressionCount: number;
  verifiedRevenueUsd: number;
}

export interface AgentCommandResponse {
  replyText: string;
  state: AgentStateResponse;
}

export async function fetchAgentState(): Promise<AgentStateResponse> {
  return liveApiCall<AgentStateResponse>("GET", "/api/agent/state");
}

export async function updateAgentGoal(patch: Partial<AgentGoalConfig>): Promise<AgentGoalConfig> {
  return liveApiCall<AgentGoalConfig>("PUT", "/api/agent/goal", patch);
}

export async function sendAgentCommand(prompt: string): Promise<AgentCommandResponse> {
  return liveApiCall<AgentCommandResponse>("POST", "/api/agent/command", { prompt });
}

export async function runAgentCycle(): Promise<AgentCommandResponse> {
  return liveApiCall<AgentCommandResponse>("POST", "/api/agent/cycle", {});
}

export async function resolveAgentApproval(
  approvalId: string,
  approved: boolean,
): Promise<AgentCommandResponse> {
  return liveApiCall<AgentCommandResponse>(
    "POST",
    `/api/agent/approvals/${encodeURIComponent(approvalId)}`,
    { approved },
  );
}

export async function toggleCampaignStatus(campaignId: string): Promise<AgentStateResponse> {
  return liveApiCall<AgentStateResponse>(
    "POST",
    `/api/campaigns/${encodeURIComponent(campaignId)}/toggle`,
    {},
  );
}

export async function promoteCampaignAbWinner(
  campaignId: string,
  variant: "A" | "B",
): Promise<AgentStateResponse> {
  return liveApiCall<AgentStateResponse>(
    "POST",
    `/api/campaigns/${encodeURIComponent(campaignId)}/ab/promote`,
    { variant },
  );
}
