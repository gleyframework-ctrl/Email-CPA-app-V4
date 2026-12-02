export interface ProfitSimRequestPayload {
  inputs: {
    cpaPayout: number;
    upsellLtv: number;
    monthlyVolume: number;
    openRatePct: number;
    ctrPct: number;
    cvrPct: number;
    costPerThousand: number;
    inboxDailyCap: number;
  };
  baseline: {
    opens: number;
    clicks: number;
    conversions: number;
    grossRevenue: number;
    totalCost: number;
    netProfit: number;
    roiPct: number;
    requiredInboxes: number;
    breakEvenCvrPct: number;
  };
  whatIfPrompt: string;
  strategyContextBrief: string;
  activePatterns: Array<{
    category: string;
    patternName: string;
    finding: string;
    optimizationRule: string;
    benchmarkMetric: string;
  }>;
}

export interface AiWhatIfScenario {
  name: string;
  horizonLabel: string;
  projectedCvrPct: number;
  projectedVolume: number;
  projectedRevenue: number;
  projectedNetProfit: number;
  projectedRoiPct: number;
  keyDriver: string;
  riskNote: string;
}

export interface ProfitSimAiResult {
  model: string;
  readinessScore: number;
  executiveVerdict: string;
  bottleneckDiagnosis: string;
  scenarios: AiWhatIfScenario[];
  scalingLevers: Array<{
    title: string;
    expectedLift: string;
    actionStep: string;
  }>;
  recommendedMissionPrompt: string;
}

export interface AgentStrategizeRequestPayload {
  missionPrompt: string;
  mode: "supervised" | "autopilot";
  dailyCap: number;
  workspaceState: {
    offerName?: string;
    offerPayout?: number;
    matchedLeads?: number;
    emailsGenerated?: number;
  };
  strategyContextBrief: string;
  activePatterns: Array<{
    category: string;
    patternName: string;
    finding: string;
    optimizationRule: string;
    benchmarkMetric: string;
  }>;
}

export interface AgentStrategizeResult {
  model: string;
  strategicThesis: string;
  highestLeverageBottleneck: string;
  recommendedSubjectA: string;
  recommendedSubjectB: string;
  deliverabilityGuardrail: string;
  funnelCroAdjustment: string;
  projectedLiftSummary: string;
  tacticalSteps: string[];
  confidencePct: number;
}
