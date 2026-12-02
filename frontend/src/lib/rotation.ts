import { apiCall } from "@/lib/api";
import { getSenderDomain, getSenderEffectiveLimit, type Sender } from "@/lib/senders";

export type RotationStrategy = "round_robin" | "domain_balanced" | "least_used";

export interface RotationPool {
  id: string;
  name: string;
  strategy: RotationStrategy;
  sender_ids: string[];
  active: boolean;
  last_sender_index: number;
  total_sent: number;
  created_at: string;
  updated_at?: string;
}

export interface PoolInput {
  name: string;
  strategy: RotationStrategy;
  sender_ids: string[];
  active?: boolean;
}

export interface DomainSpread {
  domain: string;
  count: number;
  dailyCapacity: number;
  maxCapacity: number;
}

export interface PoolStats {
  members: Sender[];
  dailyCapacity: number;
  maxCapacity: number;
  domains: DomainSpread[];
  minDelay: number;
  maxDelay: number;
}

export interface SimulatedSend {
  step: number;
  sender: Sender;
  domain: string;
  senderDailyCount: number;
  senderEffectiveLimit: number;
}

export const STRATEGY_META: Record<
  RotationStrategy,
  { label: string; shortLabel: string; description: string }
> = {
  round_robin: {
    label: "Round-Robin (Per Send)",
    shortLabel: "Round-Robin",
    description: "Cycles sequentially through every inbox on each outgoing email.",
  },
  domain_balanced: {
    label: "Domain-Balanced",
    shortLabel: "Domain-Balanced",
    description: "Separates consecutive sends across distinct domains so no single domain spikes.",
  },
  least_used: {
    label: "Least-Used Capacity",
    shortLabel: "Least-Used",
    description: "Routes the next send to the inbox with the lowest share of its daily limit used.",
  },
};

const STORAGE_KEY = "ie_rotation_pools_v1";

function readLocalPools(): RotationPool[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizePool) : [];
  } catch {
    return [];
  }
}

function writeLocalPools(pools: RotationPool[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pools));
  } catch {
    /* ignore storage errors */
  }
}

function normalizePool(raw: Partial<RotationPool> & Record<string, unknown>): RotationPool {
  const strategy =
    raw.strategy === "domain_balanced" || raw.strategy === "least_used"
      ? raw.strategy
      : "round_robin";
  return {
    id: String(raw.id ?? raw._id ?? `pool_${Date.now()}`),
    name: String(raw.name ?? "Untitled Pool"),
    strategy,
    sender_ids: Array.isArray(raw.sender_ids) ? raw.sender_ids.map(String) : [],
    active: raw.active !== false,
    last_sender_index: Number.isFinite(Number(raw.last_sender_index))
      ? Number(raw.last_sender_index)
      : -1,
    total_sent: Number.isFinite(Number(raw.total_sent)) ? Number(raw.total_sent) : 0,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : undefined,
  };
}

function extractPoolArray(r: unknown): RotationPool[] {
  const arr = Array.isArray(r)
    ? r
    : r && typeof r === "object"
      ? ((r as Record<string, unknown>).pools ??
        (r as Record<string, unknown>).rotation_pools ??
        (r as Record<string, unknown>).items ??
        [])
      : [];
  return (arr as Record<string, unknown>[]).map(normalizePool);
}

export async function listPools(): Promise<{ pools: RotationPool[]; source: "backend" | "local" }> {
  try {
    const res = await apiCall<unknown>("GET", "/api/rotation-pools");
    const pools = extractPoolArray(res);
    writeLocalPools(pools);
    return { pools, source: "backend" };
  } catch {
    return { pools: readLocalPools(), source: "local" };
  }
}

export async function createPool(
  input: PoolInput,
): Promise<{ pool: RotationPool; source: "backend" | "local" }> {
  const payload = {
    name: input.name.trim(),
    strategy: input.strategy,
    sender_ids: input.sender_ids,
    active: input.active ?? true,
    last_sender_index: -1,
    total_sent: 0,
  };
  try {
    const res = await apiCall<Record<string, unknown>>("POST", "/api/rotation-pools", payload);
    const created = normalizePool(
      res && typeof res === "object" && "pool" in res
        ? (res.pool as Record<string, unknown>)
        : (res ?? payload),
    );
    const local = readLocalPools().filter((p) => p.id !== created.id);
    writeLocalPools([created, ...local]);
    return { pool: created, source: "backend" };
  } catch {
    const created = normalizePool({
      ...payload,
      id: `pool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    });
    const local = readLocalPools();
    writeLocalPools([created, ...local]);
    return { pool: created, source: "local" };
  }
}

export async function updatePool(
  id: string,
  patch: Partial<RotationPool>,
): Promise<{ pool: RotationPool; source: "backend" | "local" }> {
  try {
    const res = await apiCall<Record<string, unknown>>("PUT", `/api/rotation-pools/${id}`, patch);
    const updated = normalizePool(
      res && typeof res === "object" && "pool" in res
        ? (res.pool as Record<string, unknown>)
        : { id, ...patch, ...(res ?? {}) },
    );
    const local = readLocalPools();
    const exists = local.some((p) => p.id === id);
    writeLocalPools(
      exists ? local.map((p) => (p.id === id ? { ...p, ...updated } : p)) : [updated, ...local],
    );
    return { pool: updated, source: "backend" };
  } catch {
    const local = readLocalPools();
    const existing = local.find((p) => p.id === id);
    const updated = normalizePool({
      ...(existing ?? { id, name: "Pool", sender_ids: [], strategy: "round_robin" }),
      ...patch,
      id,
      updated_at: new Date().toISOString(),
    });
    writeLocalPools(existing ? local.map((p) => (p.id === id ? updated : p)) : [updated, ...local]);
    return { pool: updated, source: "local" };
  }
}

export async function deletePool(id: string): Promise<{ source: "backend" | "local" }> {
  try {
    await apiCall("DELETE", `/api/rotation-pools/${id}`);
    writeLocalPools(readLocalPools().filter((p) => p.id !== id));
    return { source: "backend" };
  } catch {
    writeLocalPools(readLocalPools().filter((p) => p.id !== id));
    return { source: "local" };
  }
}

export function resolvePoolSenders(pool: RotationPool, allSenders: Sender[]): Sender[] {
  const byId = new Map(allSenders.map((s) => [s.id, s]));
  return pool.sender_ids.map((id) => byId.get(id)).filter((s): s is Sender => Boolean(s));
}

export function getPoolStats(pool: RotationPool, allSenders: Sender[]): PoolStats {
  const members = resolvePoolSenders(pool, allSenders);
  const domainMap = new Map<string, DomainSpread>();
  let dailyCapacity = 0;
  let maxCapacity = 0;
  let minDelay = Number.POSITIVE_INFINITY;
  let maxDelay = 0;

  for (const s of members) {
    const eff = getSenderEffectiveLimit(s);
    const cap = Math.max(1, Number(s.daily_cap ?? 50));
    const domain = getSenderDomain(s);
    dailyCapacity += eff;
    maxCapacity += cap;
    minDelay = Math.min(minDelay, Number(s.min_delay_seconds ?? 45));
    maxDelay = Math.max(maxDelay, Number(s.max_delay_seconds ?? 120));

    const prev = domainMap.get(domain);
    if (prev) {
      prev.count += 1;
      prev.dailyCapacity += eff;
      prev.maxCapacity += cap;
    } else {
      domainMap.set(domain, { domain, count: 1, dailyCapacity: eff, maxCapacity: cap });
    }
  }

  return {
    members,
    dailyCapacity,
    maxCapacity,
    domains: Array.from(domainMap.values()).sort((a, b) => b.dailyCapacity - a.dailyCapacity),
    minDelay: Number.isFinite(minDelay) ? minDelay : 45,
    maxDelay: maxDelay > 0 ? maxDelay : 120,
  };
}

export function buildRotationSequence(
  pool: RotationPool,
  allSenders: Sender[],
  count: number,
): SimulatedSend[] {
  const members = resolvePoolSenders(pool, allSenders);
  if (members.length === 0 || count <= 0) return [];

  const sentCounts = new Map<string, number>(members.map((m) => [m.id, 0]));
  const lastDomainStep = new Map<string, number>();
  const sequence: SimulatedSend[] = [];
  let rrCursor = pool.last_sender_index >= 0 ? pool.last_sender_index : -1;
  let prevDomain = "";

  for (let step = 1; step <= count; step++) {
    let chosen: Sender;

    if (pool.strategy === "round_robin") {
      rrCursor = (rrCursor + 1) % members.length;
      chosen = members[rrCursor];
    } else if (pool.strategy === "domain_balanced") {
      // Prefer a sender from a different domain than the previous send,
      // prioritizing the least recently used domain, then lowest send count.
      const sorted = [...members].sort((a, b) => {
        const domA = getSenderDomain(a);
        const domB = getSenderDomain(b);
        const samePrevA = domA === prevDomain ? 1 : 0;
        const samePrevB = domB === prevDomain ? 1 : 0;
        if (samePrevA !== samePrevB) return samePrevA - samePrevB;

        const lastA = lastDomainStep.get(domA) ?? 0;
        const lastB = lastDomainStep.get(domB) ?? 0;
        if (lastA !== lastB) return lastA - lastB;

        const countA = sentCounts.get(a.id) ?? 0;
        const countB = sentCounts.get(b.id) ?? 0;
        return countA - countB;
      });
      chosen = sorted[0];
    } else {
      // least_used: lowest ratio of sent / effectiveLimit, tie-broken by avoiding prevDomain
      const sorted = [...members].sort((a, b) => {
        const effA = getSenderEffectiveLimit(a);
        const effB = getSenderEffectiveLimit(b);
        const ratioA = (sentCounts.get(a.id) ?? 0) / effA;
        const ratioB = (sentCounts.get(b.id) ?? 0) / effB;
        if (Math.abs(ratioA - ratioB) > 1e-6) return ratioA - ratioB;

        const samePrevA = getSenderDomain(a) === prevDomain ? 1 : 0;
        const samePrevB = getSenderDomain(b) === prevDomain ? 1 : 0;
        return samePrevA - samePrevB;
      });
      chosen = sorted[0];
    }

    const domain = getSenderDomain(chosen);
    const nextCount = (sentCounts.get(chosen.id) ?? 0) + 1;
    sentCounts.set(chosen.id, nextCount);
    lastDomainStep.set(domain, step);
    prevDomain = domain;

    sequence.push({
      step,
      sender: chosen,
      domain,
      senderDailyCount: nextCount,
      senderEffectiveLimit: getSenderEffectiveLimit(chosen),
    });
  }

  return sequence;
}

export async function advancePoolRotation(
  pool: RotationPool,
  allSenders: Sender[],
  batchSize = 1,
): Promise<{ nextSender: Sender | null; updatedPool: RotationPool }> {
  const members = resolvePoolSenders(pool, allSenders);
  if (members.length === 0) {
    return { nextSender: null, updatedPool: pool };
  }
  const preview = buildRotationSequence(pool, allSenders, 1);
  const nextSender = preview[0]?.sender ?? members[0];
  const nextIndex = Math.max(
    0,
    members.findIndex((m) => m.id === nextSender.id),
  );
  const { pool: updatedPool } = await updatePool(pool.id, {
    last_sender_index: nextIndex,
    total_sent: (pool.total_sent ?? 0) + Math.max(1, batchSize),
  });
  return { nextSender, updatedPool };
}
