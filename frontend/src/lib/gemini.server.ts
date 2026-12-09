import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type {
  AgentStrategizeRequestPayload,
  AgentStrategizeResult,
  ProfitSimAiResult,
  ProfitSimRequestPayload,
} from "./aiTypes";

export type {
  AgentStrategizeRequestPayload,
  AgentStrategizeResult,
  ProfitSimAiResult,
  ProfitSimRequestPayload,
};

const MODEL_NAME = "gemini-4-hydrogen";

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      "GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable live AI scenario projections and deep agent reasoning.",
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

function rethrowIfInvalidApiKey(error: unknown): never {
  if (error instanceof GeminiConfigError) throw error;
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (
    msg.includes("API_KEY_INVALID") ||
    msg.includes("API key not valid") ||
    msg.includes("API key expired")
  ) {
    throw new GeminiConfigError(
      "GEMINI_API_KEY is missing or invalid in this environment. Set a valid Gemini API key in Secrets to enable live Gemini AI scenario projections.",
    );
  }
  throw error instanceof Error ? error : new Error(msg || "Gemini request failed.");
}

export async function runAiProfitSimulation(
  payload: ProfitSimRequestPayload,
): Promise<ProfitSimAiResult> {
  const ai = getClient();

  const prompt = [
    "Analyze these CPA outbound & funnel scaling parameters and project realistic 'what-if' scenarios.",
    `Inputs: ${JSON.stringify(payload.inputs)}`,
    `Deterministic Baseline: ${JSON.stringify(payload.baseline)}`,
    `User What-If Question: ${payload.whatIfPrompt || "Project conservative, AI-optimized, and aggressive scaling scenarios with ROI and bottleneck analysis."}`,
    `Active Strategy Trainer Brief: ${payload.strategyContextBrief}`,
    `Learned Case Study Patterns: ${JSON.stringify(payload.activePatterns.slice(0, 8))}`,
    "Requirements:",
    "- Account for diminishing returns, inbox warmup ceilings (requiredInboxes vs dailyCap), bounce risk, and funnel CRO leverage.",
    "- Ground recommendations in the provided Learned Case Study Patterns whenever relevant.",
    "- Provide 3 distinct scenarios: Conservative Risk-Adjusted, AI-Optimized Target, and Aggressive Scale.",
    "- Keep numbers mathematically consistent with CPA payout + upsell LTV, conversion rates, and volume.",
    "- Output concise, executive-grade text without fluff.",
  ].join("\n");

  let response;
  try {
    response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          "You are a principal quantitative CPA revenue architect and outbound deliverability strategist. Return strictly valid JSON matching the schema.",
        thinkingConfig: { thinkingLevel: ThinkingLevel.XHIGH },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            readinessScore: { type: Type.INTEGER },
            executiveVerdict: { type: Type.STRING },
            bottleneckDiagnosis: { type: Type.STRING },
            scenarios: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  horizonLabel: { type: Type.STRING },
                  projectedCvrPct: { type: Type.NUMBER },
                  projectedVolume: { type: Type.INTEGER },
                  projectedRevenue: { type: Type.NUMBER },
                  projectedNetProfit: { type: Type.NUMBER },
                  projectedRoiPct: { type: Type.NUMBER },
                  keyDriver: { type: Type.STRING },
                  riskNote: { type: Type.STRING },
                },
                required: [
                  "name",
                  "horizonLabel",
                  "projectedCvrPct",
                  "projectedVolume",
                  "projectedRevenue",
                  "projectedNetProfit",
                  "projectedRoiPct",
                  "keyDriver",
                  "riskNote",
                ],
              },
            },
            scalingLevers: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  expectedLift: { type: Type.STRING },
                  actionStep: { type: Type.STRING },
                },
                required: ["title", "expectedLift", "actionStep"],
              },
            },
            recommendedMissionPrompt: { type: Type.STRING },
          },
          required: [
            "readinessScore",
            "executiveVerdict",
            "bottleneckDiagnosis",
            "scenarios",
            "scalingLevers",
            "recommendedMissionPrompt",
          ],
        },
      },
    });
  } catch (error) {
    rethrowIfInvalidApiKey(error);
  }

  const rawText = (response.text ?? "").trim();
  if (!rawText) {
    throw new Error("Gemini returned an empty simulation payload.");
  }

  const parsed = JSON.parse(rawText) as Omit<ProfitSimAiResult, "model">;
  return {
    ...parsed,
    model: MODEL_NAME,
  };
}

export async function runAiAgentStrategize(
  payload: AgentStrategizeRequestPayload,
): Promise<AgentStrategizeResult> {
  const ai = getClient();

  const prompt = [
    "Generate a deep autonomous execution strategy for the Income Engine AI Agent.",
    `Mission Prompt: ${payload.missionPrompt}`,
    `Execution Mode: ${payload.mode}, Daily Cap per Sender Wave: ${payload.dailyCap}`,
    `Workspace State: ${JSON.stringify(payload.workspaceState)}`,
    `Strategy Trainer Context: ${payload.strategyContextBrief}`,
    `Learned Case Study Patterns: ${JSON.stringify(payload.activePatterns.slice(0, 10))}`,
    "Requirements:",
    "- Synthesize the learned case study patterns into concrete, testable subject lines (using {{first_name}}, {{company}}, {{city}} tokens where helpful), deliverability guardrails, and landing funnel CRO adjustments.",
    "- Identify the single highest-leverage bottleneck before execution.",
    "- Keep tacticalSteps concise and actionable (3-5 items).",
  ].join("\n");

  let response;
  try {
    response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          "You are an autonomous multi-agent CPA & outbound growth strategist. Synthesize case studies, deliverability constraints, and funnel conversion economics into sharp tactical decisions.",
        thinkingConfig: { thinkingLevel: ThinkingLevel.XHIGH },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            strategicThesis: { type: Type.STRING },
            highestLeverageBottleneck: { type: Type.STRING },
            recommendedSubjectA: { type: Type.STRING },
            recommendedSubjectB: { type: Type.STRING },
            deliverabilityGuardrail: { type: Type.STRING },
            funnelCroAdjustment: { type: Type.STRING },
            projectedLiftSummary: { type: Type.STRING },
            tacticalSteps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            confidencePct: { type: Type.INTEGER },
          },
          required: [
            "strategicThesis",
            "highestLeverageBottleneck",
            "recommendedSubjectA",
            "recommendedSubjectB",
            "deliverabilityGuardrail",
            "funnelCroAdjustment",
            "projectedLiftSummary",
            "tacticalSteps",
            "confidencePct",
          ],
        },
      },
    });
  } catch (error) {
    rethrowIfInvalidApiKey(error);
  }

  const rawText = (response.text ?? "").trim();
  if (!rawText) {
    throw new Error("Gemini returned an empty strategy payload.");
  }

  const parsed = JSON.parse(rawText) as Omit<AgentStrategizeResult, "model">;
  return {
    ...parsed,
    model: MODEL_NAME,
  };
}
