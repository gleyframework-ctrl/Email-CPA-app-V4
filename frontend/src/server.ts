import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { handleBackendApiRequest } from "./lib/backend.server";
import { renderErrorPage } from "./lib/error-page";
import {
  GeminiConfigError,
  runAiAgentStrategize,
  runAiProfitSimulation,
  type AgentStrategizeRequestPayload,
  type ProfitSimRequestPayload,
} from "./lib/gemini.server";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function handleAiEndpoint(request: Request, pathname: string): Promise<Response | null> {
  if (pathname !== "/api/ai/simulate" && pathname !== "/api/ai/strategize") {
    return null;
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object") {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    if (pathname === "/api/ai/simulate") {
      const result = await runAiProfitSimulation(body as ProfitSimRequestPayload);
      return jsonResponse(result, 200);
    }

    const result = await runAiAgentStrategize(body as AgentStrategizeRequestPayload);
    return jsonResponse(result, 200);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return jsonResponse({ error: error.message, code: "MISSING_API_KEY" }, 503);
    }
    const message = error instanceof Error ? error.message : "AI reasoning request failed.";
    const status = message.includes("429") || message.includes("RESOURCE_EXHAUSTED") ? 429 : 500;
    return jsonResponse({ error: message, code: "GEMINI_ERROR" }, status);
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);
      const aiResponse = await handleAiEndpoint(request, url.pathname);
      if (aiResponse) {
        return aiResponse;
      }

      const apiResponse = await handleBackendApiRequest(request, url);
      if (apiResponse) {
        return apiResponse;
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
