import { demoFetch } from "@/lib/demo/server";

const DEFAULT_API_BASE =
  (typeof import.meta !== "undefined" &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE) ||
  "";

const API_BASE_STORAGE_KEY = "ie_api_base_url";
const MODE_STORAGE_KEY = "ie_data_mode";

export const API_BASE = DEFAULT_API_BASE;

export type DataMode = "demo" | "live";

export function getApiBase(): string {
  if (typeof window === "undefined") return DEFAULT_API_BASE;
  try {
    const stored = window.localStorage.getItem(API_BASE_STORAGE_KEY)?.trim().replace(/\/+$/, "");
    if (stored) {
      const isHttpsPage = window.location.protocol === "https:";
      if (isHttpsPage && stored.startsWith("http://")) {
        return DEFAULT_API_BASE.replace(/\/+$/, "");
      }
      return stored;
    }
  } catch {
    /* ignore storage errors */
  }
  return DEFAULT_API_BASE.replace(/\/+$/, "");
}

export function setApiBase(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, "");
  const effective = cleaned || DEFAULT_API_BASE.replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    try {
      if (cleaned) {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
      } else {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      }
      window.dispatchEvent(new CustomEvent("ie-api-base-change", { detail: effective }));
    } catch {
      /* ignore storage errors */
    }
  }
  return effective;
}

export function getDataMode(): DataMode {
  if (typeof window === "undefined") return "live";
  try {
    const stored = window.localStorage.getItem(MODE_STORAGE_KEY);
    return stored === "demo" ? "demo" : "live";
  } catch {
    return "live";
  }
}

export function setDataMode(mode: DataMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
    window.dispatchEvent(new CustomEvent("ie-data-mode-change", { detail: mode }));
  } catch {
    /* ignore storage errors */
  }
}

function buildHeaders(isFormData = false): HeadersInit {
  const token = typeof window !== "undefined" ? localStorage.getItem("sb-auth-token") : null;
  const headers: HeadersInit = {};
  if (!isFormData) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text || `API Error: ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { detail?: string; error?: string; message?: string };
      message = parsed.detail || parsed.error || parsed.message || message;
    } catch {
      /* keep raw text */
    }
    throw new Error(message);
  }

  const json = await res.json();

  if (json && typeof json === "object" && "status" in json && "data" in json) {
    if (json.status === "error") throw new Error(json.message || "API Error");
    return json.data as T;
  }

  return json as T;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Strict real-backend call: NEVER falls back to fake/mock demo data.
 * Used by the Agent Command Center, Multi-Offer Dashboard, and Warm-up UI.
 */
export async function liveApiCall<T>(
  method: HttpMethod,
  path: string,
  body?: unknown | FormData,
  isFormData = false,
): Promise<T> {
  const base = getApiBase();
  const url = path.startsWith("/api/ai/") || !base ? path : `${base}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: buildHeaders(isFormData),
      body: isFormData ? (body as FormData) : body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new Error(`Cannot reach backend${base ? ` at ${base}` : ""} (${detail})`);
  }
  return parseJsonResponse<T>(res);
}

// Workflow API wrapper (routes to demoFetch ONLY in Practice Mode; strict live backend in Live Mode).
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (path.startsWith("/api/ai/")) {
    return fetch(path, init);
  }
  if (getDataMode() === "demo") {
    return demoFetch(path, init);
  }
  const base = getApiBase();
  return fetch(base ? `${base}${path}` : path, init);
}

export async function apiCall<T>(
  method: HttpMethod,
  path: string,
  body?: unknown | FormData,
  isFormData = false,
): Promise<T> {
  const res = await apiFetch(path, {
    method,
    headers: buildHeaders(isFormData),
    body: isFormData ? (body as FormData) : body ? JSON.stringify(body) : undefined,
  });
  return parseJsonResponse<T>(res);
}

export async function downloadFile(path: string, filename: string) {
  const token = typeof window !== "undefined" ? localStorage.getItem("sb-auth-token") : null;
  const res = await apiFetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Download failed");
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.URL.revokeObjectURL(url);
}
