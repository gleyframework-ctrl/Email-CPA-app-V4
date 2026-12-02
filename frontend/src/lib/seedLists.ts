import { apiCall } from "@/lib/api";

export interface SeedList {
  id: string;
  name: string;
  emails: string[];
  active: boolean;
  auto_cc: boolean;
  total_seeded: number;
  last_seeded_at?: string;
  created_at: string;
  updated_at?: string;
}

export interface SeedListInput {
  name: string;
  emails: string[];
  active?: boolean;
  auto_cc?: boolean;
}

const STORAGE_KEY = "ie_seed_lists_v1";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function parseSeedEmails(raw: string): { valid: string[]; invalid: string[] } {
  const tokens = raw
    .split(/[\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const validSet = new Set<string>();
  const invalid: string[] = [];

  for (const token of tokens) {
    // Support "Display Name <email@domain.com>" or plain email
    const angleMatch = /<([^<>]+)>/.exec(token);
    const candidate = (angleMatch ? angleMatch[1] : token).trim().toLowerCase();
    if (EMAIL_REGEX.test(candidate)) {
      validSet.add(candidate);
    } else {
      invalid.push(token);
    }
  }

  return { valid: Array.from(validSet), invalid };
}

export function detectEmailProvider(email: string): string {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (domain === "gmail.com" || domain === "googlemail.com") return "Gmail";
  if (
    domain === "outlook.com" ||
    domain === "hotmail.com" ||
    domain === "live.com" ||
    domain === "msn.com"
  ) {
    return "Outlook";
  }
  if (domain === "yahoo.com" || domain === "ymail.com" || domain === "rocketmail.com") {
    return "Yahoo";
  }
  if (domain === "icloud.com" || domain === "me.com" || domain === "mac.com") {
    return "iCloud";
  }
  if (domain === "proton.me" || domain === "protonmail.com") return "Proton";
  return domain || "Custom";
}

export function getProviderBreakdown(emails: string[]): Array<{ provider: string; count: number }> {
  const counts = new Map<string, number>();
  for (const email of emails) {
    const provider = detectEmailProvider(email);
    counts.set(provider, (counts.get(provider) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([provider, count]) => ({ provider, count }))
    .sort((a, b) => b.count - a.count);
}

export function getActiveSeedEmails(lists: SeedList[]): string[] {
  const set = new Set<string>();
  for (const list of lists) {
    if (list.active && list.auto_cc) {
      for (const email of list.emails) {
        if (EMAIL_REGEX.test(email)) set.add(email.toLowerCase());
      }
    }
  }
  return Array.from(set);
}

function normalizeSeedList(raw: Partial<SeedList> & Record<string, unknown>): SeedList {
  let emails: string[] = [];
  if (Array.isArray(raw.emails)) {
    emails = raw.emails
      .map((item) => String(item).trim().toLowerCase())
      .filter((e) => EMAIL_REGEX.test(e));
  } else if (typeof raw.emails === "string") {
    emails = parseSeedEmails(raw.emails).valid;
  }

  return {
    id: String(raw.id ?? raw._id ?? `seed_${Date.now()}`),
    name: String(raw.name ?? "Seed List"),
    emails: Array.from(new Set(emails)),
    active: raw.active !== false,
    auto_cc: raw.auto_cc !== false,
    total_seeded: Number(raw.total_seeded ?? 0) || 0,
    last_seeded_at: raw.last_seeded_at ? String(raw.last_seeded_at) : undefined,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : undefined,
  };
}

function readLocalSeedLists(): SeedList[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeSeedList) : [];
  } catch {
    return [];
  }
}

function writeLocalSeedLists(lists: SeedList[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lists));
  } catch {
    /* ignore storage errors */
  }
}

function extractSeedListArray(res: unknown): SeedList[] {
  const arr = Array.isArray(res)
    ? res
    : res && typeof res === "object"
      ? ((res as Record<string, unknown>).seed_lists ??
        (res as Record<string, unknown>).lists ??
        (res as Record<string, unknown>).items ??
        [])
      : [];
  return (arr as Record<string, unknown>[]).map(normalizeSeedList);
}

export async function listSeedLists(): Promise<{
  lists: SeedList[];
  source: "backend" | "local";
}> {
  try {
    const res = await apiCall<unknown>("GET", "/api/seed-lists");
    const lists = extractSeedListArray(res);
    writeLocalSeedLists(lists);
    return { lists, source: "backend" };
  } catch {
    return { lists: readLocalSeedLists(), source: "local" };
  }
}

export async function createSeedList(
  input: SeedListInput,
): Promise<{ list: SeedList; source: "backend" | "local" }> {
  const payload = {
    name: input.name.trim(),
    emails: Array.from(new Set(input.emails.map((e) => e.trim().toLowerCase()))),
    active: input.active ?? true,
    auto_cc: input.auto_cc ?? true,
    total_seeded: 0,
  };
  try {
    const res = await apiCall<Record<string, unknown>>("POST", "/api/seed-lists", payload);
    const created = normalizeSeedList(
      res && typeof res === "object" && "seed_list" in res
        ? (res.seed_list as Record<string, unknown>)
        : (res ?? payload),
    );
    const local = readLocalSeedLists().filter((l) => l.id !== created.id);
    writeLocalSeedLists([created, ...local]);
    return { list: created, source: "backend" };
  } catch {
    const created = normalizeSeedList({
      ...payload,
      id: `seed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    });
    writeLocalSeedLists([created, ...readLocalSeedLists()]);
    return { list: created, source: "local" };
  }
}

export async function updateSeedList(
  id: string,
  patch: Partial<SeedList>,
): Promise<{ list: SeedList; source: "backend" | "local" }> {
  try {
    const res = await apiCall<Record<string, unknown>>("PUT", `/api/seed-lists/${id}`, patch);
    const updated = normalizeSeedList(
      res && typeof res === "object" && "seed_list" in res
        ? (res.seed_list as Record<string, unknown>)
        : { id, ...patch, ...(res ?? {}) },
    );
    const local = readLocalSeedLists();
    const exists = local.some((l) => l.id === id);
    writeLocalSeedLists(
      exists ? local.map((l) => (l.id === id ? { ...l, ...updated } : l)) : [updated, ...local],
    );
    return { list: updated, source: "backend" };
  } catch {
    const local = readLocalSeedLists();
    const existing = local.find((l) => l.id === id);
    const updated = normalizeSeedList({
      ...(existing ?? { id, name: "Seed List", emails: [] }),
      ...patch,
      id,
      updated_at: new Date().toISOString(),
    });
    writeLocalSeedLists(
      existing ? local.map((l) => (l.id === id ? updated : l)) : [updated, ...local],
    );
    return { list: updated, source: "local" };
  }
}

export async function deleteSeedList(id: string): Promise<{ source: "backend" | "local" }> {
  try {
    await apiCall("DELETE", `/api/seed-lists/${id}`);
    writeLocalSeedLists(readLocalSeedLists().filter((l) => l.id !== id));
    return { source: "backend" };
  } catch {
    writeLocalSeedLists(readLocalSeedLists().filter((l) => l.id !== id));
    return { source: "local" };
  }
}
