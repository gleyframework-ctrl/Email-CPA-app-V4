import { r as __exportAll } from "../_runtime.mjs";
import { n as ThinkingLevel, r as Type, t as GoogleGenAI } from "../_libs/@google/genai.mjs";
// node_modules/.nitro/vite/services/ssr/index.js
var ssr_exports = /* @__PURE__ */ __exportAll({
	default: () => server_default,
	t: () => renderErrorPage
});
var lastCapturedError;
var TTL_MS = 5e3;
function record(error) {
	lastCapturedError = {
		error,
		at: Date.now()
	};
}
if (typeof globalThis.addEventListener === "function") {
	globalThis.addEventListener("error", (event) => record(event.error ?? event));
	globalThis.addEventListener("unhandledrejection", (event) => record(event.reason));
}
function consumeLastCapturedError() {
	if (!lastCapturedError) return void 0;
	if (Date.now() - lastCapturedError.at > TTL_MS) {
		lastCapturedError = void 0;
		return;
	}
	const { error } = lastCapturedError;
	lastCapturedError = void 0;
	return error;
}
function renderErrorPage() {
	return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.5 system-ui, -apple-system, sans-serif; background: #fafafa; color: #111; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
      p { color: #4b5563; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #111; color: #fff; }
      .secondary { background: #fff; color: #111; border-color: #d1d5db; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>This page didn't load</h1>
      <p>Something went wrong on our end. You can try refreshing or head back home.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
    </div>
  </body>
</html>`;
}
var MODEL_NAME = "gemini-4-hydrogen";
function getClient() {
	const apiKey = process.env.GEMINI_API_KEY?.trim();
	if (!apiKey) throw new GeminiConfigError("GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable live AI scenario projections and deep agent reasoning.");
	return new GoogleGenAI({
		apiKey,
		httpOptions: { headers: { "User-Agent": "aistudio-build" } }
	});
}
var GeminiConfigError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "GeminiConfigError";
	}
};
async function runAiProfitSimulation(payload) {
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
		"- Output concise, executive-grade text without fluff."
	].join("\n");
	const rawText = ((await ai.models.generateContent({
		model: MODEL_NAME,
		contents: prompt,
		config: {
			systemInstruction: "You are a principal quantitative CPA revenue architect and outbound deliverability strategist. Return strictly valid JSON matching the schema.",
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
								riskNote: { type: Type.STRING }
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
								"riskNote"
							]
						}
					},
					scalingLevers: {
						type: Type.ARRAY,
						items: {
							type: Type.OBJECT,
							properties: {
								title: { type: Type.STRING },
								expectedLift: { type: Type.STRING },
								actionStep: { type: Type.STRING }
							},
							required: [
								"title",
								"expectedLift",
								"actionStep"
							]
						}
					},
					recommendedMissionPrompt: { type: Type.STRING }
				},
				required: [
					"readinessScore",
					"executiveVerdict",
					"bottleneckDiagnosis",
					"scenarios",
					"scalingLevers",
					"recommendedMissionPrompt"
				]
			}
		}
	})).text ?? "").trim();
	if (!rawText) throw new Error("Gemini returned an empty simulation payload.");
	return {
		...JSON.parse(rawText),
		model: MODEL_NAME
	};
}
async function runAiAgentStrategize(payload) {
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
		"- Keep tacticalSteps concise and actionable (3-5 items)."
	].join("\n");
	const rawText = ((await ai.models.generateContent({
		model: MODEL_NAME,
		contents: prompt,
		config: {
			systemInstruction: "You are an autonomous multi-agent CPA & outbound growth strategist. Synthesize case studies, deliverability constraints, and funnel conversion economics into sharp tactical decisions.",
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
						items: { type: Type.STRING }
					},
					confidencePct: { type: Type.INTEGER }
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
					"confidencePct"
				]
			}
		}
	})).text ?? "").trim();
	if (!rawText) throw new Error("Gemini returned an empty strategy payload.");
	return {
		...JSON.parse(rawText),
		model: MODEL_NAME
	};
}
var serverEntryPromise;
async function getServerEntry() {
	if (!serverEntryPromise) serverEntryPromise = import("./server-CoHqkgl2.mjs").then((n) => n.t).then((m) => m.default ?? m);
	return serverEntryPromise;
}
async function normalizeCatastrophicSsrResponse(response) {
	if (response.status < 500) return response;
	if (!(response.headers.get("content-type") ?? "").includes("application/json")) return response;
	const body = await response.clone().text();
	if (!isH3SwallowedErrorBody(body)) return response;
	console.error(consumeLastCapturedError() ?? /* @__PURE__ */ new Error(`h3 swallowed SSR error: ${body}`));
	return new Response(renderErrorPage(), {
		status: 500,
		headers: { "content-type": "text/html; charset=utf-8" }
	});
}
function isH3SwallowedErrorBody(body) {
	try {
		const payload = JSON.parse(body);
		return payload.unhandled === true && payload.message === "HTTPError";
	} catch {
		return false;
	}
}
function jsonResponse(payload, status = 200) {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { "content-type": "application/json; charset=utf-8" }
	});
}
async function handleAiEndpoint(request, pathname) {
	if (pathname !== "/api/ai/simulate" && pathname !== "/api/ai/strategize") return null;
	if (request.method !== "POST") return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
	try {
		const body = await request.json();
		if (!body || typeof body !== "object") return jsonResponse({ error: "Invalid JSON request body." }, 400);
		if (pathname === "/api/ai/simulate") return jsonResponse(await runAiProfitSimulation(body), 200);
		return jsonResponse(await runAiAgentStrategize(body), 200);
	} catch (error) {
		if (error instanceof GeminiConfigError) return jsonResponse({
			error: error.message,
			code: "MISSING_API_KEY"
		}, 503);
		const message = error instanceof Error ? error.message : "AI reasoning request failed.";
		const status = message.includes("429") || message.includes("RESOURCE_EXHAUSTED") ? 429 : 500;
		return jsonResponse({
			error: message,
			code: "GEMINI_ERROR"
		}, status);
	}
}
var server_default = { async fetch(request, env, ctx) {
	try {
		const aiResponse = await handleAiEndpoint(request, new URL(request.url).pathname);
		if (aiResponse) return aiResponse;
		return await normalizeCatastrophicSsrResponse(await (await getServerEntry()).fetch(request, env, ctx));
	} catch (error) {
		console.error(error);
		return new Response(renderErrorPage(), {
			status: 500,
			headers: { "content-type": "text/html; charset=utf-8" }
		});
	}
} };
export { server_default as default, ssr_exports as n, renderErrorPage as t };
