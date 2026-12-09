// In-browser stand-in for the real pipeline API. Same paths, same response
// shapes, so the pages work unchanged.

import {
  PIPELINE_STEPS,
  normalizeLead,
  runCopywriter,
  runCustomerAvatar,
  runKeywordIntelligence,
  runRelevanceFilter,
  hashString,
  mulberry32,
  type EmailRow,
  type FilterResult,
  type KeywordRow,
  type Lead,
  type Offer,
} from "./agents";
import { decodeBase64, parseCsv, toCsv } from "./csv";
import { getState, newId, save, type Campaign, type Job, type StoredFile } from "./store";

export const PIPELINE_MS = 18000;
const CAMPAIGN_MS = 25000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const notFound = (message: string) => json({ error: message }, 404);

const resultsCache = new Map<string, EmailRow[]>();

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeResults(job: Job): {
  rows: EmailRow[];
  filter: FilterResult;
  keywords: KeywordRow[];
} {
  const cached = resultsCache.get(job.id);
  const state = getState();
  const file = state.files[job.file_id];
  const offer = state.offers[job.offer_id];
  if (!file || !offer) return { rows: cached ?? [], filter: emptyFilter(), keywords: [] };

  const keywords = runKeywordIntelligence(offer);
  const { avatars } = runCustomerAvatar(file.rows);
  const filter = runRelevanceFilter(file.rows);

  const rows: EmailRow[] = [];
  filter.kept.forEach((lead, i) => {
    const avatar = avatars[lead.email] ?? {
      stage: "Awareness" as const,
      reason: "No buying signal captured",
      intent_score: 52,
      recommended_touch: "Educate via niche benchmark + low-friction micro-CTA",
    };
    const keyword = keywords[i % keywords.length]?.keyword ?? "";
    rows.push(...runCopywriter(lead, offer, avatar, keyword, job.id));
  });

  resultsCache.set(job.id, rows);
  return { rows, filter, keywords };
}

function emptyFilter(): FilterResult {
  return { kept: [], removed: [], layers: [], flaggedFreeProvider: 0 };
}

function jobProgress(job: Job) {
  const elapsed = Date.now() - job.started_at;
  const ratio = Math.min(1, elapsed / PIPELINE_MS);
  const progress = Math.round(ratio * 100);
  const stepIndex = Math.min(PIPELINE_STEPS.length - 1, Math.floor(ratio * PIPELINE_STEPS.length));
  return {
    elapsed,
    progress,
    stepIndex,
    complete: elapsed >= PIPELINE_MS,
  };
}

function campaignProgress(campaign: Campaign) {
  const elapsed = Date.now() - campaign.started_at;
  const ratio = Math.min(1, elapsed / CAMPAIGN_MS);
  const sent = Math.round(campaign.limit * ratio);
  const failed = Math.round(sent * 0.04);
  return {
    sent,
    failed,
    remaining: Math.max(0, campaign.limit - sent - failed),
    done: elapsed >= CAMPAIGN_MS,
  };
}

function trackingEvents(campaign: Campaign) {
  const job = getState().jobs[campaign.job_id];
  if (!job) return [];
  const rows = computeResults(job).rows;
  const emails = [...new Set(rows.map((r) => r.email))];
  const r = mulberry32(hashString(campaign.id));
  const events: { type: string; email: string; time: string }[] = [];
  const base = campaign.started_at;

  emails.forEach((email, i) => {
    const opened = r() < 0.62;
    if (!opened) return;
    events.push({
      type: "open",
      email,
      time: new Date(base + (i * 90 + r() * 400) * 1000).toISOString(),
    });
    if (r() < 0.34) {
      events.push({
        type: "click",
        email,
        time: new Date(base + (i * 90 + 600 + r() * 900) * 1000).toISOString(),
      });
    }
    if (r() < 0.11) {
      events.push({
        type: "reply",
        email,
        time: new Date(base + (i * 90 + 1800 + r() * 1800) * 1000).toISOString(),
      });
    }
  });
  return events.sort((a, b) => a.time.localeCompare(b.time));
}

const DOWNLOAD_COLUMNS = [
  "email",
  "first_name",
  "last_name",
  "city",
  "state",
  "company",
  "buyer_stage",
  "intent_score",
  "avatar_reason",
  "keyword",
  "icebreaker",
  "landing_funnel_url",
  "sequence_number",
  "day",
  "subject_a",
  "subject_b",
  "email_body",
];

function readFileRows(body: { filename?: string; data?: string }): {
  rows: Lead[];
  filename: string;
} {
  const filename = body.filename ?? "upload.csv";
  if (!body.data) throw new Error("No file data received");
  const text = decodeBase64(body.data);
  const raw = parseCsv(text);
  if (raw.length === 0) throw new Error("That file had no readable rows");
  const rows = raw.map(normalizeLead).filter((r) => r.email !== "");
  if (rows.length === 0) throw new Error("No email column found in that file");
  return { rows, filename };
}

export async function demoFetch(path: string, init?: RequestInit): Promise<Response> {
  const [rawPath, query] = path.split("?");
  const method = (init?.method ?? "GET").toUpperCase();
  const params = new URLSearchParams(query ?? "");

  let body: Record<string, unknown> = {};
  if (typeof init?.body === "string" && init.body.trim() !== "") {
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  await delay(120 + Math.random() * 180);

  const p = rawPath.replace(/\/+$/, "") || "/";

  /* ------------------------------- offers ------------------------------- */
  const parseDemoPayout = (raw: unknown): number => {
    if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, raw);
    const m = /(\d+(?:,\d{3})*(?:\.\d+)?)/.exec(String(raw ?? ""));
    return m ? Math.max(0, Number(m[1].replace(/,/g, "")) || 0) : 0;
  };

  if (method === "GET" && p === "/api/offers") {
    return json({ offers: Object.values(getState().offers) });
  }

  if (method === "POST" && p === "/api/offers") {
    const id = newId("off");
    const payout = parseDemoPayout(body.cpa_payout_usd ?? body.payout);
    const trackingUrl = String(body.tracking_url ?? body.url ?? "");
    const allowedLocations = String(body.allowed_locations ?? body.target_country ?? "US");
    const convRate = Number(body.conversion_rate_pct ?? body.landing_conv_rate ?? 0) || 0;
    const offer: Offer = {
      id,
      name: String(body.name ?? ""),
      url: trackingUrl,
      tracking_url: trackingUrl,
      payout,
      cpa_payout_usd: payout,
      niche: String(body.niche ?? ""),
      network: String(body.network ?? "MaxBounty"),
      offer_type: String(body.offer_type ?? "CPL").toUpperCase(),
      allowed_locations: allowedLocations,
      target_country: allowedLocations,
      daily_cap: Number(body.daily_cap ?? 0) || 0,
      network_epc: Number(body.network_epc ?? 0) || 0,
      conversion_rate_pct: convRate,
      landing_conv_rate: convRate,
      status: String(body.status ?? "Active"),
      description: String(body.description ?? body.notes ?? ""),
      notes: String(body.notes ?? ""),
      offer_id_external: String(body.offer_id_external ?? ""),
      ...(body.landing_funnel_url ? { landing_funnel_url: String(body.landing_funnel_url) } : {}),
      ...(body.upsell_payout !== undefined ? { upsell_payout: Number(body.upsell_payout) } : {}),
      ...(body.lead_magnet ? { lead_magnet: String(body.lead_magnet) } : {}),
      ...(body.traffic_angle ? { traffic_angle: String(body.traffic_angle) } : {}),
    };
    getState().offers[id] = offer;
    save();
    return json(offer);
  }

  if (method === "POST" && p === "/api/offers/cleanup") {
    const st = getState();
    let deletedCount = 0;
    const kept: Offer[] = [];
    for (const [id, off] of Object.entries(st.offers)) {
      const niche = String(off.niche ?? "")
        .trim()
        .toLowerCase();
      const payout = parseDemoPayout(off.cpa_payout_usd ?? off.payout);
      const offerType = String(off.offer_type ?? "").trim();
      if ((niche === "" || niche === "general") && payout === 0 && offerType === "") {
        delete st.offers[id];
        deletedCount += 1;
      } else {
        kept.push(off);
      }
    }
    save();
    return json({
      deleted_count: deletedCount,
      kept_count: kept.length,
      kept_examples: kept.slice(0, 5),
    });
  }

  if (method === "POST" && p === "/api/offers/import-pds") {
    let csvText = "";
    if (typeof FormData !== "undefined" && init?.body instanceof FormData) {
      const f = init.body.get("file");
      if (f && typeof f !== "string" && "text" in f) csvText = await f.text();
    } else {
      csvText = String(body.csv_text ?? body.data ?? "");
    }
    if (!csvText.trim()) return json({ detail: "Empty CSV" }, 400);
    const st = getState();
    const normalizeDemoStatus = (raw: unknown): string => {
      const text = String(raw ?? "").trim();
      if (!text) return "Active";
      const low = text.toLowerCase();
      if (["active", "live", "approved", "enabled", "running"].includes(low)) return "Active";
      if (
        ["paused", "inactive", "stopped", "disabled", "suspended", "expired", "offline"].includes(
          low,
        )
      ) {
        return low === "paused" ? "Paused" : text.replace(/\b\w/g, (c) => c.toUpperCase());
      }
      if (
        [
          "limited",
          "capped",
          "cap reached",
          "daily cap reached",
          "throttle",
          "throttled",
          "restricted",
          "pending",
        ].includes(low)
      ) {
        return low === "limited" ? "Limited" : text.replace(/\b\w/g, (c) => c.toUpperCase());
      }
      return text;
    };
    const existingByExt = new Map<string, Offer>();
    for (const o of Object.values(st.offers)) {
      const extKey = String(o.offer_id_external ?? "")
        .trim()
        .toLowerCase();
      if (extKey && !existingByExt.has(extKey)) existingByExt.set(extKey, o);
    }
    const colVal = (row: Record<string, string>, ...names: string[]): string => {
      const m: Record<string, string> = {};
      for (const [k, v] of Object.entries(row))
        m[k.toLowerCase().replace(/[^a-z0-9]/g, "")] = v ?? "";
      for (const n of names) {
        const key = n.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (m[key]?.trim()) return m[key].trim();
      }
      return "";
    };
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    const statusChanges: string[] = [];
    for (const row of parseCsv(csvText)) {
      const ext = colVal(row, "Offer ID", "offer_id_external");
      const name = colVal(row, "Product/Service Name", "Offer Name", "Name");
      if (!name && !ext) continue;
      const rawPayout = colVal(row, "Payout");
      const payout = parseDemoPayout(rawPayout);
      const status = normalizeDemoStatus(colVal(row, "Status"));
      const dailyCap = Number(colVal(row, "Daily Cap") || 0) || 0;
      const networkEpc = parseDemoPayout(colVal(row, "Network EPC"));
      const convRate = parseDemoPayout(colVal(row, "Conversion rate %"));
      const trackingUrl = colVal(row, "Affiliate Link", "Tracking URL");
      const allowedLoc = colVal(row, "Allowed Locations") || "US";
      if (ext) {
        const prev = existingByExt.get(ext.toLowerCase());
        if (prev) {
          const prevStatus = normalizeDemoStatus(prev.status);
          const changed =
            prevStatus !== status ||
            Number(prev.cpa_payout_usd ?? prev.payout ?? 0) !== payout ||
            Number(prev.daily_cap ?? 0) !== dailyCap ||
            Number(prev.network_epc ?? 0) !== networkEpc ||
            Number(prev.conversion_rate_pct ?? prev.landing_conv_rate ?? 0) !== convRate ||
            String(prev.tracking_url ?? prev.url ?? "") !== trackingUrl ||
            String(prev.allowed_locations ?? "") !== allowedLoc;
          if (changed) {
            const nextOffer: Offer = {
              ...prev,
              name: name || prev.name,
              url: trackingUrl,
              tracking_url: trackingUrl,
              payout,
              cpa_payout_usd: payout,
              network: colVal(row, "Network") || prev.network || "MaxBounty",
              offer_type: (colVal(row, "Offer Type") || prev.offer_type || "CPL").toUpperCase(),
              allowed_locations: allowedLoc,
              daily_cap: dailyCap,
              network_epc: networkEpc,
              conversion_rate_pct: convRate,
              status,
              description: rawPayout ? `Payout: ${rawPayout}` : prev.description,
              offer_id_external: ext,
            };
            st.offers[prev.id] = nextOffer;
            existingByExt.set(ext.toLowerCase(), nextOffer);
            updated += 1;
            if (prevStatus !== status) {
              statusChanges.push(`${nextOffer.name}: ${prevStatus} -> ${status}`);
            }
          } else {
            skipped += 1;
          }
          continue;
        }
      }
      const id = newId("off");
      const created: Offer = {
        id,
        name: name || `Offer ${ext}`,
        url: trackingUrl,
        tracking_url: trackingUrl,
        payout,
        cpa_payout_usd: payout,
        niche: name.toLowerCase().includes("bath")
          ? "Bathroom Remodeling"
          : name.toLowerCase().includes("window")
            ? "Window Replacement"
            : "Home Services & Repair",
        network: colVal(row, "Network") || "MaxBounty",
        offer_type: (colVal(row, "Offer Type") || "CPL").toUpperCase(),
        allowed_locations: allowedLoc,
        daily_cap: dailyCap,
        network_epc: networkEpc,
        conversion_rate_pct: convRate,
        status,
        description: rawPayout ? `Payout: ${rawPayout}` : "",
        offer_id_external: ext,
      };
      st.offers[id] = created;
      if (ext) existingByExt.set(ext.toLowerCase(), created);
      imported += 1;
    }
    save();
    return json({
      imported,
      updated,
      skipped_duplicates: skipped,
      status_changes: statusChanges,
      offers: Object.values(st.offers),
    });
  }

  if (method === "POST" && p === "/api/offers/seed-pds") {
    const st = getState();
    const seeds: Array<Omit<Offer, "id">> = [
      {
        offer_id_external: "mb_haven_bathroom",
        name: "HavenRenovate Bathroom",
        niche: "Bathroom Remodeling",
        network: "MaxBounty",
        offer_type: "CPL",
        payout: 5,
        cpa_payout_usd: 5,
        url: "https://www.mb103.com/lnk.asp?o=havenrenovate-bathroom",
        tracking_url: "https://www.mb103.com/lnk.asp?o=havenrenovate-bathroom",
        allowed_locations: "US",
        daily_cap: 100,
        network_epc: 0.45,
        conversion_rate_pct: 12,
        landing_conv_rate: 12,
        status: "Active",
        description:
          "Raw Payout: $5.00 per lead · HavenRenovate Bathroom Remodel homeowner quote CPL.",
      },
      {
        offer_id_external: "mb_haven_window",
        name: "HavenRenovate Window",
        niche: "Window Replacement",
        network: "MaxBounty",
        offer_type: "CPL",
        payout: 5,
        cpa_payout_usd: 5,
        url: "https://www.mb103.com/lnk.asp?o=havenrenovate-window",
        tracking_url: "https://www.mb103.com/lnk.asp?o=havenrenovate-window",
        allowed_locations: "US",
        daily_cap: 100,
        network_epc: 0.42,
        conversion_rate_pct: 11.5,
        landing_conv_rate: 11.5,
        status: "Active",
        description:
          "Raw Payout: $5.00 per lead · HavenRenovate Window Replacement homeowner quote CPL.",
      },
      {
        offer_id_external: "mb_homefix_expert",
        name: "HomeFix.Expert",
        niche: "Home Services & Repair",
        network: "MaxBounty",
        offer_type: "CPS",
        payout: 27.75,
        cpa_payout_usd: 27.75,
        url: "https://www.mb103.com/lnk.asp?o=homefix-expert",
        tracking_url: "https://www.mb103.com/lnk.asp?o=homefix-expert",
        allowed_locations: "US",
        daily_cap: 50,
        network_epc: 0.88,
        conversion_rate_pct: 4.5,
        landing_conv_rate: 4.5,
        status: "Active",
        description:
          "Raw Payout: $22.50 / $27.75 / $31.50 per conversion · HomeFix.Expert CPS offer.",
      },
    ];
    const seen = new Set(
      Object.values(st.offers).map((o) => String(o.offer_id_external ?? "").toLowerCase()),
    );
    let seeded = 0;
    let skipped = 0;
    for (const s of seeds) {
      if (seen.has(String(s.offer_id_external).toLowerCase())) {
        skipped += 1;
        continue;
      }
      const id = newId("off");
      st.offers[id] = { id, ...s };
      seeded += 1;
    }
    save();
    return json({ seeded, skipped_duplicates: skipped, offers: Object.values(st.offers) });
  }

  const offerMatch = /^\/api\/offers\/([^/]+)$/.exec(p);
  if (method === "PATCH" && offerMatch) {
    const state = getState();
    const existing = state.offers[offerMatch[1]];
    if (!existing) return notFound("Offer not found");
    state.offers[offerMatch[1]] = {
      ...existing,
      ...(body.status !== undefined ? { status: String(body.status || "Active").trim() } : {}),
      ...(body.daily_cap !== undefined ? { daily_cap: Number(body.daily_cap) || 0 } : {}),
    };
    save();
    return json(state.offers[offerMatch[1]]);
  }

  if (method === "DELETE" && offerMatch) {
    const state = getState();
    if (!state.offers[offerMatch[1]]) return notFound("Offer not found");
    delete state.offers[offerMatch[1]];
    save();
    return json({ deleted: true, id: offerMatch[1] });
  }

  /* ------------------------------- upload ------------------------------- */
  if (method === "POST" && p === "/api/upload-json") {
    try {
      const { rows, filename } = readFileRows(body as { filename?: string; data?: string });
      const id = newId("file");
      const file: StoredFile = {
        id,
        filename,
        rows,
        created_at: new Date().toISOString(),
      };
      getState().files[id] = file;
      save();
      return json({
        file_id: id,
        filename,
        row_count: rows.length,
        status: "stored",
      });
    } catch (err) {
      return json({ error: (err as Error).message }, 400);
    }
  }

  /* -------------------------------- merge -------------------------------- */
  if (method === "POST" && p === "/api/merge") {
    const state = getState();
    const a = state.files[String(body.extracted_file_id ?? "")];
    const b = state.files[String(body.validated_file_id ?? "")];
    if (!a || !b) return notFound("One of the two lists is missing");

    const validated = new Map(b.rows.map((r) => [r.email.toLowerCase(), r]));
    const matched: Lead[] = [];
    const seen = new Set<string>();
    for (const row of a.rows) {
      const key = row.email.toLowerCase();
      if (seen.has(key)) continue;
      const hit = validated.get(key);
      if (hit) {
        seen.add(key);
        matched.push({ ...row, ...hit });
      }
    }
    const unmatched = a.rows.length - matched.length;
    const id = newId("merged");
    state.files[id] = {
      id,
      filename: "merged_final.csv",
      rows: matched,
      created_at: new Date().toISOString(),
    };
    save();
    return json({
      file_id: id,
      matched: matched.length,
      unmatched,
      filename: "merged_final.csv",
    });
  }

  /* ------------------------------- process ------------------------------- */
  if (method === "POST" && p.startsWith("/api/process/")) {
    const fileId = p.slice("/api/process/".length);
    const state = getState();
    const file = state.files[fileId];
    const offerId = params.get("offer_id") ?? "";
    const offer = state.offers[offerId];
    if (!file) return notFound("Merged file not found");
    if (!offer) return notFound("Offer not found — create one first");

    const id = newId("job");
    state.jobs[id] = {
      id,
      file_id: fileId,
      offer_id: offerId,
      started_at: Date.now(),
    };
    save();
    return json({ job_id: id, status: "pending", file_id: fileId });
  }

  /* -------------------------------- status ------------------------------- */
  if (method === "GET" && p.startsWith("/api/status/")) {
    const job = getState().jobs[p.slice("/api/status/".length)];
    if (!job) return notFound("Job not found");
    const { progress, stepIndex, complete } = jobProgress(job);
    const { rows, filter, keywords } = computeResults(job);
    const done = complete;

    return json({
      status: done ? "complete" : "running",
      progress,
      current_step: done ? "Complete" : PIPELINE_STEPS[stepIndex],
      current_step_index: stepIndex,
      steps: PIPELINE_STEPS.map((name, i) => ({
        name,
        state: done || i < stepIndex ? "complete" : i === stepIndex ? "active" : "pending",
      })),
      email_count: done ? rows.length : undefined,
      leads_in: filter.kept.length + filter.removed.length,
      leads_kept: filter.kept.length,
      leads_removed: filter.removed.length,
      keywords_found: keywords.length,
    });
  }

  /* ------------------------------- results ------------------------------- */
  if (method === "GET" && p.startsWith("/api/results/")) {
    const job = getState().jobs[p.slice("/api/results/".length)];
    if (!job) return notFound("Job not found");
    const { progress, complete } = jobProgress(job);
    if (!complete) {
      return json(
        {
          error: `Pipeline still running (${progress}%). Wait for it to finish.`,
        },
        409,
      );
    }
    return json(computeResults(job).rows);
  }

  /* ------------------------------- download ------------------------------ */
  if (method === "GET" && p.startsWith("/api/download/")) {
    const job = getState().jobs[p.slice("/api/download/".length)];
    if (!job) return notFound("Job not found");
    const rows = computeResults(job).rows;
    const csv = toCsv(rows, DOWNLOAD_COLUMNS);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="results_${job.id}.csv"`,
      },
    });
  }

  /* -------------------------------- senders ------------------------------ */
  if (method === "GET" && p === "/api/senders") {
    const state = getState();
    if (state.senders.length === 0) {
      state.senders.push(
        {
          id: "snd_primary_growth",
          label: "Primary Growth Inbox",
          host: "smtp.postmarkapp.com",
          port: 587,
          username: "growth@northstar-outreach.com",
          from_email: "maya@northstar-outreach.com",
          from_name: "Maya · Northstar",
          daily_cap: 150,
          status: "active",
          created_at: new Date(Date.now() - 12 * 86_400_000).toISOString(),
        },
        {
          id: "snd_pool_relay",
          label: "Secondary Warmed Relay",
          host: "smtp.mailgun.org",
          port: 587,
          username: "relay@harborline-mail.com",
          from_email: "team@harborline-mail.com",
          from_name: "Harborline Team",
          daily_cap: 100,
          status: "active",
          created_at: new Date(Date.now() - 6 * 86_400_000).toISOString(),
        },
      );
      save();
    }
    return json(state.senders);
  }

  if (method === "POST" && p === "/api/senders") {
    const state = getState();
    const id = newId("snd");
    state.senders.push({
      id,
      label: String(body.label ?? "Sender"),
      host: String(body.host ?? ""),
      port: Number(body.port ?? 587),
      username: String(body.username ?? ""),
      from_email: String(body.from_email ?? ""),
      from_name: String(body.from_name ?? ""),
      daily_cap: Number(body.daily_cap ?? 50),
      status: "active",
      created_at: new Date().toISOString(),
    });
    save();
    return json({ id, status: "active" });
  }

  if (method === "POST" && p === "/api/senders/deduplicate") {
    const state = getState();
    const withIdx = state.senders.map((s, idx) => ({ s, idx }));
    withIdx.sort((a, b) => {
      const ta = String(a.s.created_at ?? "9999-12-31T23:59:59Z");
      const tb = String(b.s.created_at ?? "9999-12-31T23:59:59Z");
      if (ta !== tb) return ta.localeCompare(tb);
      return a.idx - b.idx;
    });
    const seen = new Set<string>();
    const kept: typeof state.senders = [];
    const deletedIds: string[] = [];
    for (const { s } of withIdx) {
      const key = [
        String(s.host ?? "")
          .trim()
          .toLowerCase(),
        String(Number(s.port || 587)),
        String(s.from_email ?? "")
          .trim()
          .toLowerCase(),
        String(s.username ?? "")
          .trim()
          .toLowerCase(),
      ].join("|");
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(s);
      } else {
        deletedIds.push(s.id);
      }
    }
    state.senders = kept;
    save();
    return json({
      ok: true,
      removed: deletedIds.length,
      kept: kept.length,
      deleted_ids: deletedIds,
      senders: kept,
    });
  }

  const senderUpdate = /^\/api\/senders\/([^/]+)$/.exec(p);
  if (method === "PUT" && senderUpdate) {
    const state = getState();
    const idx = state.senders.findIndex((s) => s.id === senderUpdate[1]);
    if (idx === -1) return notFound("Sender not found");
    state.senders[idx] = { ...state.senders[idx], ...body };
    save();
    return json(state.senders[idx]);
  }

  const senderTest = /^\/api\/senders\/([^/]+)\/test$/.exec(p);
  if (method === "POST" && senderTest) {
    const sender = getState().senders.find((s) => s.id === senderTest[1]);
    if (!sender) return notFound("Sender not found");
    return json({ ok: true, host: sender.host, port: sender.port });
  }

  /* ------------------------------- settings ------------------------------ */
  if (method === "POST" && p === "/api/settings") {
    getState().settings = body;
    save();
    return json({ status: "saved" });
  }

  /* ------------------------------- campaigns ----------------------------- */
  if (method === "POST" && p === "/api/campaigns/send_day") {
    const state = getState();
    const job = state.jobs[String(body.job_id ?? "")];
    if (!job) return notFound("Job not found");
    const id = newId("camp");
    const campaign: Campaign = {
      id,
      job_id: job.id,
      sender_id: String(body.sender_id ?? ""),
      day: Number(body.day ?? 1),
      limit: Number(body.limit ?? 50),
      started_at: Date.now(),
    };
    state.campaigns[id] = campaign;
    save();
    return json({ campaign_id: id, status: "sending", day: campaign.day });
  }

  const campaignStatus = /^\/api\/campaigns\/([^/]+)\/status$/.exec(p);
  if (method === "GET" && campaignStatus) {
    const campaign = getState().campaigns[campaignStatus[1]];
    if (!campaign) return notFound("Campaign not found");
    const { sent, failed, remaining, done } = campaignProgress(campaign);
    return json({
      status: done ? "complete" : "sending",
      sent,
      failed,
      remaining,
      current_step: done
        ? `Day ${campaign.day} delivered`
        : `Delivering day ${campaign.day} emails…`,
    });
  }

  /* ------------------------------- tracking ------------------------------ */
  if (method === "GET" && p.startsWith("/api/tracking/")) {
    const campaign = getState().campaigns[decodeURIComponent(p.slice("/api/tracking/".length))];
    if (!campaign) return notFound("Campaign not found");
    return json({ events: trackingEvents(campaign) });
  }

  if (method === "GET" && p === "/api/analytics/maturity") {
    const campaignId = (params.get("campaign_id") ?? "").trim();
    const state = getState();
    const campaignsList = Object.values(state.campaigns);
    const campaign = campaignId ? state.campaigns[campaignId] : campaignsList[0];

    if (campaign) {
      const evs = trackingEvents(campaign);
      const uniqueEmails = [...new Set(evs.map((e) => e.email))];
      const totalSent = Math.max(uniqueEmails.length, campaign.limit || 24);
      const totalOpened = new Set(evs.filter((e) => e.type === "open").map((e) => e.email)).size;
      const totalClicked = new Set(evs.filter((e) => e.type === "click").map((e) => e.email)).size;
      const c2o = Math.round(totalOpened * 0.48);
      const c6o = Math.round(totalOpened * 0.81);
      const c12o = totalOpened;
      const c2c = Math.round(totalClicked * 0.38);
      const c6c = Math.round(totalClicked * 0.78);
      const c12c = totalClicked;
      const mkCohort = (hours: number, opens: number, clicks: number) => ({
        window: `${hours}h`,
        hours,
        eligible: totalSent,
        opens,
        clicks,
        open_rate_pct: totalSent > 0 ? Number(((opens / totalSent) * 100).toFixed(1)) : 0,
        click_rate_pct: totalSent > 0 ? Number(((clicks / totalSent) * 100).toFixed(1)) : 0,
        ctor_pct: opens > 0 ? Number(((clicks / opens) * 100).toFixed(1)) : 0,
      });
      const cohorts = [mkCohort(2, c2o, c2c), mkCohort(6, c6o, c6c), mkCohort(12, c12o, c12c)];
      return json({
        campaign_id: campaign.id,
        total_sent: totalSent,
        total_opened: totalOpened,
        total_clicked: totalClicked,
        overall_open_rate_pct: cohorts[2].open_rate_pct,
        overall_click_rate_pct: cohorts[2].click_rate_pct,
        cohorts,
        peak_window: "6h",
        recommendation: `Peak engagement velocity settles by the 6h mark (${cohorts[0].open_rate_pct}% at 2h -> ${cohorts[1].open_rate_pct}% at 6h -> ${cohorts[2].open_rate_pct}% at 12h). Wait 6h–12h before declaring A/B winners.`,
        source: "demo",
      });
    }

    const totalSent = 64;
    const cohorts = [
      {
        window: "2h",
        hours: 2,
        eligible: totalSent,
        opens: 17,
        clicks: 4,
        open_rate_pct: 26.6,
        click_rate_pct: 6.3,
        ctor_pct: 23.5,
      },
      {
        window: "6h",
        hours: 6,
        eligible: totalSent,
        opens: 31,
        clicks: 9,
        open_rate_pct: 48.4,
        click_rate_pct: 14.1,
        ctor_pct: 29.0,
      },
      {
        window: "12h",
        hours: 12,
        eligible: totalSent,
        opens: 39,
        clicks: 13,
        open_rate_pct: 60.9,
        click_rate_pct: 20.3,
        ctor_pct: 33.3,
      },
    ];
    return json({
      campaign_id: campaignId,
      total_sent: totalSent,
      total_opened: 39,
      total_clicked: 13,
      overall_open_rate_pct: 60.9,
      overall_click_rate_pct: 20.3,
      cohorts,
      peak_window: "6h",
      recommendation:
        "Representative maturity curve: opens accelerate between 2h and 6h before plateauing around 12h.",
      source: "demo",
    });
  }

  /* ---------------------------- rotation pools --------------------------- */
  if (method === "GET" && p === "/api/rotation-pools") {
    const state = getState();
    return json(state.rotationPools ?? []);
  }

  if (method === "POST" && p === "/api/rotation-pools") {
    const state = getState();
    const id = newId("pool");
    const created = {
      id,
      name: String(body.name ?? "Untitled Pool"),
      strategy: String(body.strategy ?? "round_robin"),
      sender_ids: Array.isArray(body.sender_ids) ? body.sender_ids.map(String) : [],
      active: body.active !== false,
      last_sender_index: Number(body.last_sender_index ?? -1),
      total_sent: Number(body.total_sent ?? 0),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    state.rotationPools = [created, ...(state.rotationPools ?? [])];
    save();
    return json(created);
  }

  const poolMatch = /^\/api\/rotation-pools\/([^/]+)$/.exec(p);
  if (poolMatch && (method === "PUT" || method === "PATCH")) {
    const id = decodeURIComponent(poolMatch[1]);
    const state = getState();
    const list = state.rotationPools ?? [];
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) return notFound("Rotation pool not found");
    const updated = {
      ...list[idx],
      ...body,
      id,
      updated_at: new Date().toISOString(),
    };
    list[idx] = updated;
    state.rotationPools = list;
    save();
    return json(updated);
  }

  if (poolMatch && method === "DELETE") {
    const id = decodeURIComponent(poolMatch[1]);
    const state = getState();
    state.rotationPools = (state.rotationPools ?? []).filter((item) => item.id !== id);
    save();
    return json({ ok: true, deleted: true, id });
  }

  /* --------------------------------- scans ------------------------------- */
  if (method === "POST" && (p === "/api/bounces/scan" || p === "/api/replies/scan")) {
    const state = getState();
    const sender = state.senders.find((s) => s.id === String(body.sender_id ?? ""));
    if (!sender) return notFound("Sender not found");
    const r = mulberry32(hashString(sender.id + p + Math.floor(Date.now() / 60000)));
    if (p === "/api/bounces/scan") {
      return json({
        suppressed: Math.floor(r() * 6),
        auto_paused: Math.floor(r() * 3),
        scanned: sender.daily_cap,
      });
    }
    return json({
      replied: Math.floor(r() * 5) + 1,
      auto_paused: Math.floor(r() * 3) + 1,
      scanned: sender.daily_cap,
    });
  }

  /* --------------------------------- leads ------------------------------- */
  const collectDemoLeads = () => {
    const state = getState();
    const files = Object.values(state.files).sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
    const byEmail = new Map<string, { lead: Lead; created: string }>();
    for (const file of files) {
      for (const row of file.rows) {
        const addr = (row.email || "").trim().toLowerCase();
        if (!addr || !addr.includes("@")) continue;
        const existing = byEmail.get(addr);
        if (!existing) {
          byEmail.set(addr, { lead: row, created: file.created_at });
        } else {
          byEmail.set(addr, {
            lead: {
              ...existing.lead,
              first_name: existing.lead.first_name || row.first_name,
              last_name: existing.lead.last_name || row.last_name,
              company: existing.lead.company || row.company,
              niche: existing.lead.niche || row.niche,
              source_url: existing.lead.source_url || row.source_url,
            },
            created: existing.created,
          });
        }
      }
    }

    const overrides = state.leadOverrides ?? {};
    const allRows = Array.from(byEmail.values());
    const filterCheck = runRelevanceFilter(allRows.map((x) => x.lead));
    const skippedSet = new Set(filterCheck.removed.map((r) => r.email.toLowerCase()));
    const { avatars } = runCustomerAvatar(allRows.map((x) => x.lead));

    const inferDemoNiche = (lead: Lead): string => {
      if (lead.niche && lead.niche.trim()) return lead.niche.trim();
      const hay = `${lead.email} ${lead.company} ${lead.source_url ?? ""}`.toLowerCase();
      if (hay.includes("paint")) return "Residential Painting";
      if (hay.includes("roof")) return "Roofing";
      if (hay.includes("remodel") || hay.includes("bath") || hay.includes("cedar"))
        return "Home Remodeling";
      if (hay.includes("realty") || hay.includes("property") || hay.includes("vantagere"))
        return "Real Estate & Property";
      if (hay.includes("contractor") || hay.includes("builders")) return "General Contracting";
      if (hay.includes("design")) return "Interior Design";
      if (hay.includes("home")) return "Home Services";
      return "";
    };

    return allRows.map(({ lead, created }, idx) => {
      const addr = lead.email.toLowerCase();
      const id = `lead_${hashString(addr).toString(36)}_${idx}`;
      const ov = overrides[id] ?? overrides[addr];
      const defaultSkipped = skippedSet.has(addr);
      const seqStatus = ov?.sequence_status ?? (defaultSkipped ? "skipped" : "new");
      const seqPaused = ov?.sequence_paused ?? defaultSkipped;
      const isSkipped =
        seqPaused ||
        seqStatus === "skipped" ||
        seqStatus === "paused" ||
        seqStatus === "suppressed";
      const avatar = avatars[addr];
      return {
        id,
        email: addr,
        first_name: lead.first_name || "",
        last_name: lead.last_name || "",
        company: lead.company || "",
        niche: ov?.niche ?? inferDemoNiche(lead),
        source_url: lead.source_url || "",
        buyer_stage: ov?.buyer_stage ?? avatar?.stage ?? "Awareness",
        sequence_step: ov?.sequence_step ?? 0,
        max_sequence_steps: ov?.max_sequence_steps ?? 7,
        sequence_paused: seqPaused,
        sequence_status: seqStatus,
        status: isSkipped ? "skipped" : "active",
        created,
        updated: created,
      };
    });
  };

  if (method === "GET" && p === "/api/leads") {
    return json(collectDemoLeads());
  }

  if (method === "POST" && p === "/api/leads/classify") {
    const state = getState();
    const targetNiche = String(body.offer_niche ?? "")
      .trim()
      .toLowerCase();
    const items = collectDemoLeads();
    state.leadOverrides = state.leadOverrides ?? {};
    let activeCount = 0;
    let skippedCount = 0;

    const targetTokens = targetNiche
      .replace(/[/&-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    for (const item of items) {
      const inferredNiche = item.niche || "Home Services";
      const hay = `${inferredNiche} ${item.company} ${item.source_url} ${item.email}`.toLowerCase();
      const matchesTarget =
        !targetNiche || targetNiche === "general" || targetTokens.some((tok) => hay.includes(tok));
      const nextSkipped = !matchesTarget || item.sequence_status === "suppressed";
      state.leadOverrides[item.id] = {
        ...(state.leadOverrides[item.id] ?? {}),
        niche: inferredNiche,
        buyer_stage: item.buyer_stage || "Awareness",
        sequence_status: nextSkipped ? "skipped" : "new",
        sequence_paused: nextSkipped,
      };
      if (nextSkipped) skippedCount += 1;
      else activeCount += 1;
    }
    save();
    return json({
      ok: true,
      offer_niche: String(body.offer_niche ?? "General"),
      scanned: items.length,
      active: activeCount,
      skipped: skippedCount,
      leads: collectDemoLeads(),
    });
  }

  const leadPatch = /^\/api\/leads\/([^/]+)$/.exec(p);
  if (method === "PATCH" && leadPatch) {
    const id = decodeURIComponent(leadPatch[1]);
    const state = getState();
    state.leadOverrides = state.leadOverrides ?? {};
    const prev = state.leadOverrides[id] ?? {};
    const next = { ...prev };
    if (body.status === "skipped") {
      next.sequence_status = "skipped";
      next.sequence_paused = true;
    } else if (body.status === "active") {
      next.sequence_status = "new";
      next.sequence_paused = false;
    }
    if (typeof body.sequence_status === "string") {
      next.sequence_status = body.sequence_status;
    }
    if (typeof body.sequence_paused === "boolean") {
      next.sequence_paused = body.sequence_paused;
    }
    if (typeof body.niche === "string") {
      next.niche = body.niche;
    }
    if (typeof body.buyer_stage === "string") {
      next.buyer_stage = body.buyer_stage;
    }
    state.leadOverrides[id] = next;
    save();
    return json({
      id,
      ...next,
      status: next.sequence_paused || next.sequence_status === "skipped" ? "skipped" : "active",
    });
  }

  /* ------------------------------ health ping ---------------------------- */
  if (p === "/" || p === "/api/health") {
    return json({ status: "ok", mode: "sample-data" });
  }

  return notFound(`Sample backend has no handler for ${method} ${p}`);
}

export async function seedCompleteDemoWorkspace(options?: {
  completePipeline?: boolean;
  offerName?: string;
  offerUrl?: string;
  payout?: number;
  niche?: string;
  subjectA?: string;
  subjectB?: string;
}) {
  const { buildSampleLists, buildSampleOffer } = await import("./sampleLists");
  const sampleOffer = buildSampleOffer();
  const state = getState();

  const offerId = newId("off");
  const offer: Offer = {
    id: offerId,
    name: options?.offerName ?? sampleOffer.name,
    url: options?.offerUrl ?? sampleOffer.url,
    payout: options?.payout ?? sampleOffer.payout,
    niche: options?.niche ?? sampleOffer.niche,
    landing_funnel_url: "https://example.com/bathroom-refresh/funnel",
    landing_conv_rate: 18.5,
    upsell_payout: 350,
    lead_magnet: "Free 15-Minute Quote & Rebate Checklist",
  };
  state.offers[offerId] = offer;

  const { extractedCsv, validatedCsv, extractedFilename, validatedFilename } = buildSampleLists();
  const extractedRows = parseCsv(extractedCsv)
    .map(normalizeLead)
    .filter((r) => r.email !== "");
  const validatedRows = parseCsv(validatedCsv)
    .map(normalizeLead)
    .filter((r) => r.email !== "");

  const extractedFileId = newId("file");
  state.files[extractedFileId] = {
    id: extractedFileId,
    filename: extractedFilename,
    rows: extractedRows,
    created_at: new Date().toISOString(),
  };

  const validatedFileId = newId("file");
  state.files[validatedFileId] = {
    id: validatedFileId,
    filename: validatedFilename,
    rows: validatedRows,
    created_at: new Date().toISOString(),
  };

  const validatedMap = new Map(validatedRows.map((r) => [r.email.toLowerCase(), r]));
  const matched: Lead[] = [];
  const seen = new Set<string>();
  for (const row of extractedRows) {
    const key = row.email.toLowerCase();
    if (seen.has(key)) continue;
    const hit = validatedMap.get(key);
    if (hit) {
      seen.add(key);
      matched.push({ ...row, ...hit });
    }
  }

  const mergedFileId = newId("merged");
  state.files[mergedFileId] = {
    id: mergedFileId,
    filename: "merged_final.csv",
    rows: matched,
    created_at: new Date().toISOString(),
  };

  const jobId = newId("job");
  const completePipeline = options?.completePipeline !== false;
  state.jobs[jobId] = {
    id: jobId,
    file_id: mergedFileId,
    offer_id: offerId,
    started_at: completePipeline ? Date.now() - PIPELINE_MS - 1000 : Date.now(),
  };

  save();

  const computed = computeResults(state.jobs[jobId]);
  return {
    offer,
    offerId,
    extractedFileId,
    validatedFileId,
    fileId: mergedFileId,
    jobId,
    extractedCount: extractedRows.length,
    validatedCount: validatedRows.length,
    matchedCount: matched.length,
    unmatchedCount: extractedRows.length - matched.length,
    filter: computed.filter,
    keywords: computed.keywords,
    emails: computed.rows,
    subjectA: options?.subjectA ?? `Quick question about {{company}} (${offer.niche})`,
    subjectB: options?.subjectB ?? `{{first_name}}, 2-minute ${offer.niche} plan for {{city}}`,
  };
}

export function seedMultiOfferPortfolio(): Offer[] {
  const state = getState();
  const existing = Object.values(state.offers);
  const templates: Omit<Offer, "id">[] = [
    {
      name: "Bathroom Refresh Partner Program",
      url: "https://example.com/bathroom-refresh",
      payout: 1250,
      niche: "bathroom renovation",
      landing_funnel_url: "https://example.com/bathroom-refresh/funnel",
      landing_conv_rate: 18.5,
      upsell_payout: 350,
      lead_magnet: "Free 15-Minute Quote & Rebate Checklist",
      traffic_angle: "Direct homeowner consultation",
    },
    {
      name: "Zero-Trust Cloud Audit",
      url: "https://example.com/cloud-audit",
      payout: 850,
      niche: "B2B cloud security",
      landing_funnel_url: "https://example.com/cloud-audit/soc2-funnel",
      landing_conv_rate: 16.0,
      upsell_payout: 250,
      lead_magnet: "SOC 2 Gap Scorecard",
      traffic_angle: "Executive risk briefing",
    },
    {
      name: "Commercial Solar Incentive Pilot",
      url: "https://example.com/solar-pilot",
      payout: 1400,
      niche: "commercial solar",
      landing_funnel_url: "https://example.com/solar-pilot/tax-credit-funnel",
      landing_conv_rate: 21.0,
      upsell_payout: 500,
      lead_magnet: "2026 Commercial Tax Credit Calculator",
      traffic_angle: "CFO utility savings benchmark",
    },
  ];

  for (const tpl of templates) {
    if (!existing.some((o) => o.name.toLowerCase() === tpl.name.toLowerCase())) {
      const id = newId("off");
      state.offers[id] = { id, ...tpl };
    }
  }
  save();
  return Object.values(state.offers);
}
