import { apiCall, liveApiCall } from "@/lib/api";

export type RampMode = "percentage" | "linear";
export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const ALL_WEEKDAYS: { key: WeekdayKey; label: string; jsDay: number }[] = [
  { key: "mon", label: "Mon", jsDay: 1 },
  { key: "tue", label: "Tue", jsDay: 2 },
  { key: "wed", label: "Wed", jsDay: 3 },
  { key: "thu", label: "Thu", jsDay: 4 },
  { key: "fri", label: "Fri", jsDay: 5 },
  { key: "sat", label: "Sat", jsDay: 6 },
  { key: "sun", label: "Sun", jsDay: 0 },
];

export const DEFAULT_ACTIVE_DAYS: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri"];

export interface Sender {
  id: string;
  label?: string;
  host?: string;
  port?: number;
  username?: string;
  from_email?: string;
  created_at?: string;
  created?: string;
  daily_cap?: number;
  starting_daily_limit?: number;
  daily_ramp_percentage?: number;
  ramp_mode?: RampMode;
  daily_step_increment?: number;
  ramp_interval_days?: number;
  min_delay_seconds?: number;
  max_delay_seconds?: number;
  send_window_start?: string;
  send_window_end?: string;
  active_days?: WeekdayKey[];
  warmup_enabled?: boolean;
  warmup_started_at?: string;
  effective_daily_limit?: number;
  status?: string;
  [k: string]: unknown;
}

export interface WarmupConfig {
  daily_cap: number;
  starting_daily_limit: number;
  daily_ramp_percentage: number;
  ramp_mode: RampMode;
  daily_step_increment: number;
  ramp_interval_days: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  send_window_start: string;
  send_window_end: string;
  active_days: WeekdayKey[];
  warmup_enabled: boolean;
  warmup_started_at?: string;
}

export interface DomainProtectionPolicy {
  domain: string;
  domain_daily_ceiling: number;
  max_bounce_rate_pct: number;
  max_complaint_rate_pct: number;
  auto_pause_on_bounce: boolean;
  throttle_on_soft_bounce: boolean;
  require_dns_auth: boolean;
  updated_at?: string;
}

export interface WarmupSchedulePoint {
  day: number;
  label: string;
  weekday: string;
  active: boolean;
  effectiveLimit: number;
  cumulativeSent: number;
  maxCap: number;
  estMinMinutes: number;
  estMaxMinutes: number;
}

const WARMUP_STORAGE_KEY = "ie_sender_warmup_v1";
const DOMAIN_POLICY_STORAGE_KEY = "ie_domain_protection_v1";

function readWarmupOverrides(): Record<string, Partial<WarmupConfig>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(WARMUP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, Partial<WarmupConfig>>)
      : {};
  } catch {
    return {};
  }
}

function writeWarmupOverride(senderId: string, config: Partial<WarmupConfig>): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readWarmupOverrides();
    existing[senderId] = { ...(existing[senderId] ?? {}), ...config };
    window.localStorage.setItem(WARMUP_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    /* ignore storage errors */
  }
}

function readDomainPoliciesMap(): Record<string, DomainProtectionPolicy> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DOMAIN_POLICY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, DomainProtectionPolicy>)
      : {};
  } catch {
    return {};
  }
}

function writeDomainPoliciesMap(map: Record<string, DomainProtectionPolicy>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DOMAIN_POLICY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage errors */
  }
}

export function defaultDomainPolicy(domain: string): DomainProtectionPolicy {
  return {
    domain: domain.toLowerCase() || "default",
    domain_daily_ceiling: 250,
    max_bounce_rate_pct: 2.5,
    max_complaint_rate_pct: 0.1,
    auto_pause_on_bounce: true,
    throttle_on_soft_bounce: true,
    require_dns_auth: true,
  };
}

export async function listDomainPoliciesStrict(): Promise<Record<string, DomainProtectionPolicy>> {
  const res = await liveApiCall<unknown>("GET", "/api/warmup/domain-policies");
  const arr = Array.isArray(res)
    ? res
    : res && typeof res === "object"
      ? ((res as Record<string, unknown>).policies ?? (res as Record<string, unknown>).items ?? [])
      : [];
  const policies: Record<string, DomainProtectionPolicy> = {};
  if (Array.isArray(arr)) {
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const p = item as Partial<DomainProtectionPolicy>;
      const dom = String(p.domain ?? "").toLowerCase();
      if (!dom) continue;
      policies[dom] = { ...defaultDomainPolicy(dom), ...p, domain: dom };
    }
  }
  return policies;
}

export async function saveDomainPolicyStrict(
  policy: DomainProtectionPolicy,
): Promise<DomainProtectionPolicy> {
  const normalized: DomainProtectionPolicy = {
    domain: policy.domain.trim().toLowerCase() || "default",
    domain_daily_ceiling: Math.max(1, Number(policy.domain_daily_ceiling) || 250),
    max_bounce_rate_pct: Math.min(20, Math.max(0.1, Number(policy.max_bounce_rate_pct) || 2.5)),
    max_complaint_rate_pct: Math.min(
      5,
      Math.max(0.01, Number(policy.max_complaint_rate_pct) || 0.1),
    ),
    auto_pause_on_bounce: Boolean(policy.auto_pause_on_bounce),
    throttle_on_soft_bounce: Boolean(policy.throttle_on_soft_bounce),
    require_dns_auth: Boolean(policy.require_dns_auth),
    updated_at: new Date().toISOString(),
  };

  await liveApiCall("PUT", `/api/warmup/domain-policies/${encodeURIComponent(normalized.domain)}`, {
    ...normalized,
  });
  return normalized;
}

export async function listDomainPolicies(): Promise<{
  policies: Record<string, DomainProtectionPolicy>;
  source: "backend" | "local";
}> {
  const local = readDomainPoliciesMap();
  try {
    const res = await apiCall<unknown>("GET", "/api/warmup/domain-policies");
    const arr = Array.isArray(res)
      ? res
      : res && typeof res === "object"
        ? ((res as Record<string, unknown>).policies ??
          (res as Record<string, unknown>).items ??
          [])
        : [];
    if (Array.isArray(arr) && arr.length > 0) {
      const merged: Record<string, DomainProtectionPolicy> = { ...local };
      for (const item of arr) {
        if (!item || typeof item !== "object") continue;
        const p = item as Partial<DomainProtectionPolicy>;
        const dom = String(p.domain ?? "").toLowerCase();
        if (!dom) continue;
        merged[dom] = { ...defaultDomainPolicy(dom), ...p, domain: dom };
      }
      writeDomainPoliciesMap(merged);
      return { policies: merged, source: "backend" };
    }
    return { policies: local, source: "local" };
  } catch {
    return { policies: local, source: "local" };
  }
}

export async function saveDomainPolicy(
  policy: DomainProtectionPolicy,
): Promise<{ policy: DomainProtectionPolicy; source: "backend" | "local" }> {
  const normalized: DomainProtectionPolicy = {
    domain: policy.domain.trim().toLowerCase() || "default",
    domain_daily_ceiling: Math.max(1, Number(policy.domain_daily_ceiling) || 250),
    max_bounce_rate_pct: Math.min(20, Math.max(0.1, Number(policy.max_bounce_rate_pct) || 2.5)),
    max_complaint_rate_pct: Math.min(
      5,
      Math.max(0.01, Number(policy.max_complaint_rate_pct) || 0.1),
    ),
    auto_pause_on_bounce: Boolean(policy.auto_pause_on_bounce),
    throttle_on_soft_bounce: Boolean(policy.throttle_on_soft_bounce),
    require_dns_auth: Boolean(policy.require_dns_auth),
    updated_at: new Date().toISOString(),
  };

  const map = readDomainPoliciesMap();
  map[normalized.domain] = normalized;
  writeDomainPoliciesMap(map);

  try {
    await apiCall("PUT", `/api/warmup/domain-policies/${encodeURIComponent(normalized.domain)}`, {
      ...normalized,
    });
    return { policy: normalized, source: "backend" };
  } catch {
    return { policy: normalized, source: "local" };
  }
}

function mergeSenderWarmup(raw: Sender, override?: Partial<WarmupConfig>): Sender {
  const daily_cap = Number(
    raw.daily_cap != null && Number.isFinite(Number(raw.daily_cap))
      ? raw.daily_cap
      : (override?.daily_cap ?? 50),
  );
  const starting_daily_limit = Number(
    raw.starting_daily_limit != null && Number.isFinite(Number(raw.starting_daily_limit))
      ? raw.starting_daily_limit
      : (override?.starting_daily_limit ?? 20),
  );
  const daily_ramp_percentage = Number(
    raw.daily_ramp_percentage != null && Number.isFinite(Number(raw.daily_ramp_percentage))
      ? raw.daily_ramp_percentage
      : (override?.daily_ramp_percentage ?? 20),
  );
  const ramp_mode: RampMode =
    raw.ramp_mode === "linear" || override?.ramp_mode === "linear" ? "linear" : "percentage";
  const daily_step_increment = Number(
    raw.daily_step_increment != null && Number.isFinite(Number(raw.daily_step_increment))
      ? raw.daily_step_increment
      : (override?.daily_step_increment ?? 5),
  );
  const ramp_interval_days = Math.max(
    1,
    Number(
      raw.ramp_interval_days != null && Number.isFinite(Number(raw.ramp_interval_days))
        ? raw.ramp_interval_days
        : (override?.ramp_interval_days ?? 1),
    ),
  );
  const min_delay_seconds = Number(
    raw.min_delay_seconds != null && Number.isFinite(Number(raw.min_delay_seconds))
      ? raw.min_delay_seconds
      : (override?.min_delay_seconds ?? 45),
  );
  const max_delay_seconds = Number(
    raw.max_delay_seconds != null && Number.isFinite(Number(raw.max_delay_seconds))
      ? raw.max_delay_seconds
      : (override?.max_delay_seconds ?? 120),
  );
  const send_window_start =
    typeof raw.send_window_start === "string" && raw.send_window_start
      ? raw.send_window_start
      : (override?.send_window_start ?? "08:00");
  const send_window_end =
    typeof raw.send_window_end === "string" && raw.send_window_end
      ? raw.send_window_end
      : (override?.send_window_end ?? "17:00");
  const active_days =
    Array.isArray(raw.active_days) && raw.active_days.length > 0
      ? (raw.active_days as WeekdayKey[])
      : Array.isArray(override?.active_days) && override.active_days.length > 0
        ? override.active_days
        : DEFAULT_ACTIVE_DAYS;
  const warmup_enabled =
    typeof raw.warmup_enabled === "boolean"
      ? raw.warmup_enabled
      : Boolean(override?.warmup_enabled ?? false);
  const warmup_started_at =
    typeof raw.warmup_started_at === "string" && raw.warmup_started_at
      ? raw.warmup_started_at
      : override?.warmup_started_at;

  return {
    ...raw,
    id: String(raw.id ?? (raw as Record<string, unknown>)._id ?? ""),
    daily_cap,
    starting_daily_limit,
    daily_ramp_percentage,
    ramp_mode,
    daily_step_increment,
    ramp_interval_days,
    min_delay_seconds,
    max_delay_seconds,
    send_window_start,
    send_window_end,
    active_days,
    warmup_enabled,
    warmup_started_at,
  };
}

export async function listSendersStrict(): Promise<Sender[]> {
  const r = await liveApiCall<unknown>("GET", "/api/senders");
  const arr = Array.isArray(r)
    ? r
    : r && typeof r === "object"
      ? ((r as Record<string, unknown>).senders ?? (r as Record<string, unknown>).items ?? [])
      : [];
  return (arr as Sender[]).map((s) => mergeSenderWarmup(s));
}

export interface DeduplicateSendersResult {
  ok: boolean;
  removed: number;
  kept: number;
  deleted_ids?: string[];
  senders?: Sender[];
}

export async function deduplicateSendersStrict(): Promise<DeduplicateSendersResult> {
  return liveApiCall<DeduplicateSendersResult>("POST", "/api/senders/deduplicate", {});
}

export async function updateSenderWarmupStrict(
  sender: Sender,
  patch: Partial<WarmupConfig>,
): Promise<Sender> {
  const nextMinDelay = Math.max(
    0,
    Number(patch.min_delay_seconds ?? sender.min_delay_seconds ?? 45),
  );
  const nextMaxDelay = Math.max(
    nextMinDelay,
    Number(patch.max_delay_seconds ?? sender.max_delay_seconds ?? 120),
  );
  const payload: WarmupConfig = {
    daily_cap: Math.max(1, Number(patch.daily_cap ?? sender.daily_cap ?? 50)),
    starting_daily_limit: Math.max(
      1,
      Number(patch.starting_daily_limit ?? sender.starting_daily_limit ?? 20),
    ),
    daily_ramp_percentage: Math.max(
      0,
      Number(patch.daily_ramp_percentage ?? sender.daily_ramp_percentage ?? 20),
    ),
    ramp_mode: patch.ramp_mode ?? sender.ramp_mode ?? "percentage",
    daily_step_increment: Math.max(
      0,
      Number(patch.daily_step_increment ?? sender.daily_step_increment ?? 5),
    ),
    ramp_interval_days: Math.max(
      1,
      Number(patch.ramp_interval_days ?? sender.ramp_interval_days ?? 1),
    ),
    min_delay_seconds: nextMinDelay,
    max_delay_seconds: nextMaxDelay,
    send_window_start: patch.send_window_start ?? sender.send_window_start ?? "08:00",
    send_window_end: patch.send_window_end ?? sender.send_window_end ?? "17:00",
    active_days:
      patch.active_days && patch.active_days.length > 0
        ? patch.active_days
        : (sender.active_days ?? DEFAULT_ACTIVE_DAYS),
    warmup_enabled:
      typeof patch.warmup_enabled === "boolean"
        ? patch.warmup_enabled
        : Boolean(sender.warmup_enabled),
    warmup_started_at:
      patch.warmup_started_at !== undefined ? patch.warmup_started_at : sender.warmup_started_at,
  };

  const res = await liveApiCall<Sender>("PUT", `/api/senders/${sender.id}`, payload);
  return mergeSenderWarmup({ ...sender, ...(res ?? {}), ...payload }, payload);
}

export async function listSenders(): Promise<Sender[]> {
  const r = await apiCall<unknown>("GET", "/api/senders");
  const arr = Array.isArray(r)
    ? r
    : r && typeof r === "object"
      ? ((r as Record<string, unknown>).senders ?? (r as Record<string, unknown>).items ?? [])
      : [];
  const overrides = readWarmupOverrides();
  return (arr as Sender[]).map((s) => {
    const id = String(s.id ?? (s as Record<string, unknown>)._id ?? "");
    return mergeSenderWarmup(s, overrides[id]);
  });
}

export async function updateSenderWarmup(
  sender: Sender,
  patch: Partial<WarmupConfig>,
): Promise<{ sender: Sender; source: "backend" | "local" }> {
  const nextMinDelay = Math.max(
    0,
    Number(patch.min_delay_seconds ?? sender.min_delay_seconds ?? 45),
  );
  const nextMaxDelay = Math.max(
    nextMinDelay,
    Number(patch.max_delay_seconds ?? sender.max_delay_seconds ?? 120),
  );
  const payload: WarmupConfig = {
    daily_cap: Math.max(1, Number(patch.daily_cap ?? sender.daily_cap ?? 50)),
    starting_daily_limit: Math.max(
      1,
      Number(patch.starting_daily_limit ?? sender.starting_daily_limit ?? 20),
    ),
    daily_ramp_percentage: Math.max(
      0,
      Number(patch.daily_ramp_percentage ?? sender.daily_ramp_percentage ?? 20),
    ),
    ramp_mode: patch.ramp_mode ?? sender.ramp_mode ?? "percentage",
    daily_step_increment: Math.max(
      0,
      Number(patch.daily_step_increment ?? sender.daily_step_increment ?? 5),
    ),
    ramp_interval_days: Math.max(
      1,
      Number(patch.ramp_interval_days ?? sender.ramp_interval_days ?? 1),
    ),
    min_delay_seconds: nextMinDelay,
    max_delay_seconds: nextMaxDelay,
    send_window_start: patch.send_window_start ?? sender.send_window_start ?? "08:00",
    send_window_end: patch.send_window_end ?? sender.send_window_end ?? "17:00",
    active_days:
      patch.active_days && patch.active_days.length > 0
        ? patch.active_days
        : (sender.active_days ?? DEFAULT_ACTIVE_DAYS),
    warmup_enabled:
      typeof patch.warmup_enabled === "boolean"
        ? patch.warmup_enabled
        : Boolean(sender.warmup_enabled),
    warmup_started_at:
      patch.warmup_started_at !== undefined ? patch.warmup_started_at : sender.warmup_started_at,
  };

  writeWarmupOverride(sender.id, payload);

  try {
    const res = await apiCall<Sender>("PUT", `/api/senders/${sender.id}`, payload);
    const merged = mergeSenderWarmup({ ...sender, ...(res ?? {}), ...payload }, payload);
    return { sender: merged, source: "backend" };
  } catch {
    const merged = mergeSenderWarmup({ ...sender, ...payload }, payload);
    return { sender: merged, source: "local" };
  }
}

export function getWarmupDay(startedAt?: string): number {
  if (!startedAt) return 0;
  const ms = Date.now() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.floor(ms / 86_400_000);
}

export function calcEffectiveLimit(
  dailyCap: number,
  startCap: number,
  rampPct: number,
  day: number,
  options?: {
    rampMode?: RampMode;
    stepIncrement?: number;
    intervalDays?: number;
  },
): number {
  const cap = Math.max(1, Number(dailyCap) || 50);
  const start = Math.max(1, Number(startCap) || 20);
  const interval = Math.max(1, Number(options?.intervalDays ?? 1));
  const stepIndex = Math.floor(Math.max(0, day) / interval);

  if (options?.rampMode === "linear") {
    const inc = Math.max(0, Number(options.stepIncrement ?? 5));
    return Math.min(cap, Math.round(start + inc * stepIndex));
  }

  const ramp = Math.max(0, Number(rampPct) || 0);
  return Math.min(cap, Math.round(start * Math.pow(1 + ramp / 100, stepIndex)));
}

export function getSenderEffectiveLimit(s: Sender): number {
  const maxCap = Math.max(1, Number(s.daily_cap ?? 50));
  if (!s.warmup_enabled) return maxCap;
  if (s.effective_daily_limit != null && Number.isFinite(Number(s.effective_daily_limit))) {
    return Math.min(maxCap, Math.max(1, Number(s.effective_daily_limit)));
  }
  return calcEffectiveLimit(
    maxCap,
    Number(s.starting_daily_limit ?? 20),
    Number(s.daily_ramp_percentage ?? 20),
    getWarmupDay(s.warmup_started_at),
    {
      rampMode: s.ramp_mode ?? "percentage",
      stepIncrement: Number(s.daily_step_increment ?? 5),
      intervalDays: Number(s.ramp_interval_days ?? 1),
    },
  );
}

export function estimateDaysToFullCap(
  dailyCap: number,
  startCap: number,
  rampPct: number,
  options?: {
    rampMode?: RampMode;
    stepIncrement?: number;
    intervalDays?: number;
  },
): number | null {
  const cap = Math.max(1, Number(dailyCap) || 50);
  const start = Math.max(1, Number(startCap) || 20);
  if (start >= cap) return 0;
  if (options?.rampMode === "linear") {
    if ((options.stepIncrement ?? 0) <= 0) return null;
  } else if ((Number(rampPct) || 0) <= 0) {
    return null;
  }
  for (let d = 0; d <= 365; d++) {
    if (calcEffectiveLimit(cap, start, rampPct, d, options) >= cap) return d;
  }
  return null;
}

export function buildWarmupSchedule(
  dailyCap: number,
  startCap: number,
  rampPct: number,
  minDelaySec: number,
  maxDelaySec: number,
  days = 14,
  options?: {
    rampMode?: RampMode;
    stepIncrement?: number;
    intervalDays?: number;
    activeDays?: WeekdayKey[];
    startDate?: Date;
  },
): WarmupSchedulePoint[] {
  const cap = Math.max(1, Number(dailyCap) || 50);
  const minD = Math.max(0, Number(minDelaySec) || 0);
  const maxD = Math.max(minD, Number(maxDelaySec) || minD);
  const allowedDays = new Set<WeekdayKey>(
    options?.activeDays && options.activeDays.length > 0
      ? options.activeDays
      : ALL_WEEKDAYS.map((w) => w.key),
  );
  const baseDate = options?.startDate ? new Date(options.startDate) : new Date();
  let cumulativeSent = 0;
  let activeStepDay = 0;

  return Array.from({ length: days }, (_, day) => {
    const dt = new Date(baseDate.getTime() + day * 86_400_000);
    const meta = ALL_WEEKDAYS.find((w) => w.jsDay === dt.getDay()) ?? ALL_WEEKDAYS[0];
    const active = allowedDays.has(meta.key);
    const effectiveLimit = active
      ? calcEffectiveLimit(cap, startCap, rampPct, activeStepDay++, options)
      : 0;
    cumulativeSent += effectiveLimit;
    const transitions = Math.max(0, effectiveLimit - 1);
    return {
      day,
      label: `Day ${day}`,
      weekday: meta.label,
      active,
      effectiveLimit,
      cumulativeSent,
      maxCap: cap,
      estMinMinutes: Math.round((transitions * minD) / 60),
      estMaxMinutes: Math.round((transitions * maxD) / 60),
    };
  });
}

export function getSenderDomain(s: Sender): string {
  const email = (s.from_email ?? "").trim();
  const atIdx = email.lastIndexOf("@");
  if (atIdx !== -1 && atIdx < email.length - 1) {
    return email.slice(atIdx + 1).toLowerCase();
  }
  if (s.host && s.host.trim()) {
    return s.host.trim().toLowerCase();
  }
  return "unknown";
}

export function errMsg(err: unknown): string {
  const raw = (err as Error)?.message ?? String(err);
  try {
    const j = JSON.parse(raw);
    if (typeof j.detail === "string") return j.detail;
    if (j.detail) return JSON.stringify(j.detail);
    if (j.message) return j.message;
    if (j.error) return j.error;
  } catch {
    /* not json */
  }
  return raw;
}
