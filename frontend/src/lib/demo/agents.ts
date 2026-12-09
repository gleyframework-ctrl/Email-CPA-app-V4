// The five client-facing agents, simulated in-browser so the whole flow is
// clickable without the live pipeline. Deterministic: same input, same output.

export interface Offer {
  id: string;
  name: string;
  url: string;
  tracking_url?: string;
  payout: number;
  cpa_payout_usd?: number;
  niche: string;
  network?: string;
  offer_type?: string;
  allowed_locations?: string;
  target_country?: string;
  daily_cap?: number;
  network_epc?: number;
  conversion_rate_pct?: number;
  status?: string;
  description?: string;
  notes?: string;
  offer_id_external?: string;
  landing_funnel_url?: string;
  landing_conv_rate?: number;
  upsell_payout?: number;
  lead_magnet?: string;
  traffic_angle?: string;
}

export interface Lead {
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  city: string;
  state: string;
  company: string;
  job_title: string;
  homeowner_status: string;
  last_renovate_year: string;
  source: string;
  niche?: string;
  source_url?: string;
}

export type BuyerStage = "Decision" | "Comparison" | "Awareness";

export interface Avatar {
  stage: BuyerStage;
  reason: string;
  intent_score: number;
  recommended_touch: string;
}

export interface FilterLayer {
  name: string;
  removed: number;
  flagged: number;
}

export interface FilterResult {
  kept: Lead[];
  removed: { email: string; layer: string }[];
  layers: FilterLayer[];
  flaggedFreeProvider: number;
}

export interface KeywordRow {
  keyword: string;
  intent: "High" | "Medium";
  volume: number;
  cpc: number;
  cluster: string;
}

export interface EmailRow {
  email: string;
  first_name: string;
  last_name: string;
  city: string;
  state: string;
  company: string;
  buyer_stage: string;
  avatar_reason: string;
  intent_score?: number;
  landing_funnel_url?: string;
  personalization_tokens?: string[];
  icebreaker: string;
  keyword: string;
  sequence_number: number;
  day: number;
  subject_a: string;
  subject_b: string;
  email_body: string;
}

/* ---------------------------------- prng ---------------------------------- */

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pickOne = <T>(arr: T[], r: () => number): T => arr[Math.floor(r() * arr.length) % arr.length];

/* ----------------------------- column mapping ----------------------------- */

const canon = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

const CANDIDATES: Record<keyof Lead, string[]> = {
  email: [
    "email",
    "emailaddress",
    "mail",
    "contactemail",
    "useremail",
    "workemail",
    "primaryemail",
    "email1",
    "emailaddresswork",
  ],
  first_name: ["firstname", "first", "givenname", "fname", "contactfirstname", "firstnamelastname"],
  last_name: ["lastname", "last", "surname", "lname", "contactlastname"],
  full_name: ["fullname", "name", "contactname", "displayname", "leadname"],
  city: ["city", "town", "location", "cityname", "contactcity"],
  state: ["state", "province", "region", "st", "statecode", "stateorprovince"],
  company: ["company", "companyname", "organization", "org", "accountname", "businessname"],
  job_title: ["jobtitle", "title", "position", "role", "job", "contacttitle"],
  homeowner_status: [
    "homeownerstatus",
    "homeowner",
    "ownership",
    "ownrent",
    "propertytype",
    "residencestatus",
  ],
  last_renovate_year: [
    "lastrenovateyear",
    "lastrenovated",
    "renovated",
    "renovyear",
    "projectyear",
    "lastprojectyear",
    "yearoflastrenovation",
  ],
  source: ["source", "leadsource", "channel", "origin", "campaign", "acquisitionchannel"],
  niche: ["niche", "industry", "category", "trade", "businessniche"],
  source_url: ["sourceurl", "website", "scrapedfrom", "url", "domain", "websiteurl"],
};

function pickField(raw: Record<string, string>, key: keyof Lead): string {
  const candidates = CANDIDATES[key];
  const entries = Object.entries(raw);
  for (const [k, v] of entries) {
    if (candidates.includes(canon(k)) && v && v.trim() !== "") return v.trim();
  }
  for (const [k, v] of entries) {
    const c = canon(k);
    if (!v || v.trim() === "") continue;
    if (candidates.some((cand) => c.includes(cand) || cand.includes(c))) {
      return v.trim();
    }
  }
  return "";
}

function titleCase(s: string): string {
  return s
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function nameFromEmail(email: string): { first: string; last: string } {
  const local = (email.split("@")[0] ?? "").toLowerCase();
  const parts = local.split(/[._\-+\d]+/).filter((p) => /^[a-z]{2,}$/.test(p));
  return {
    first: parts[0] ? titleCase(parts[0]) : "",
    last: parts[1] ? titleCase(parts[1]) : "",
  };
}

export function normalizeLead(raw: Record<string, string>): Lead {
  const email = pickField(raw, "email").toLowerCase();
  let first = pickField(raw, "first_name");
  let last = pickField(raw, "last_name");
  if (!first || !last) {
    const fromEmail = nameFromEmail(email);
    first = first || fromEmail.first;
    last = last || fromEmail.last;
  }
  const full = pickField(raw, "full_name") || [first, last].filter(Boolean).join(" ");
  return {
    email,
    first_name: first,
    last_name: last,
    full_name: full,
    city: pickField(raw, "city"),
    state: pickField(raw, "state"),
    company: pickField(raw, "company"),
    job_title: pickField(raw, "job_title"),
    homeowner_status: pickField(raw, "homeowner_status"),
    last_renovate_year: pickField(raw, "last_renovate_year"),
    source: pickField(raw, "source"),
    niche: pickField(raw, "niche"),
    source_url: pickField(raw, "source_url"),
  };
}

/* ------------------------- 1. Keyword Intelligence ------------------------ */

const NICHE_KEYWORDS: Record<string, string[]> = {
  bathroom: [
    "bathroom remodel cost",
    "walk in tub installation",
    "tub to shower conversion",
    "small bathroom renovation ideas",
    "bathroom remodel near me",
    "luxury bathroom refresh",
  ],
  window: [
    "window replacement cost",
    "energy efficient windows",
    "double pane window prices",
    "bay window installation",
    "window replacement near me",
    "vinyl window frames",
  ],
  roof: [
    "roof replacement cost",
    "emergency roof repair",
    "shingle roof lifespan",
    "roof inspection near me",
    "metal roofing prices",
    "storm damage roof repair",
  ],
  kitchen: [
    "kitchen remodel cost",
    "kitchen cabinet refacing",
    "small kitchen renovation ideas",
    "kitchen island installation",
    "countertop replacement cost",
    "kitchen remodel near me",
  ],
  solar: [
    "solar panel cost",
    "solar tax credit eligibility",
    "home battery backup",
    "solar lease vs buy",
    "solar installers near me",
    "reduce electric bill solar",
  ],
  siding: [
    "house siding cost",
    "vinyl siding replacement",
    "fiber cement siding",
    "siding repair near me",
    "exterior remodel ideas",
    "insulated siding benefits",
  ],
  flooring: [
    "hardwood floor installation",
    "luxury vinyl plank cost",
    "flooring replacement near me",
    "waterproof flooring options",
    "carpet removal cost",
    "flooring before and after",
  ],
  hvac: [
    "hvac system replacement cost",
    "ductless mini split install",
    "furnace repair near me",
    "heat pump tax credit",
    "central air installation",
    "smart thermostat upgrade",
  ],
  plumbing: [
    "water heater replacement",
    "tankless water heater cost",
    "whole house repiping",
    "leak detection service",
    "drain camera inspection",
    "plumber near me",
  ],
  painting: [
    "interior painting cost",
    "exterior house painting",
    "cabinet painting services",
    "painter near me",
    "whole home repaint estimate",
    "popcorn ceiling removal",
  ],
};

const HIGH_INTENT = ["cost", "near me", "quotes", "pricing", "installation", "for sale"];
const MED_INTENT = ["ideas", "reviews", "before and after", "best", "how to", "checklist"];

export function runKeywordIntelligence(offer: Offer): KeywordRow[] {
  const niche = (offer.niche || "").toLowerCase();
  const key = Object.keys(NICHE_KEYWORDS).find((k) => niche.includes(k));
  const base = key ? NICHE_KEYWORDS[key] : buildFromNiche(niche || "home improvement");

  const r = mulberry32(hashString(offer.id + offer.niche));
  return base.map((keyword, i) => {
    const high = HIGH_INTENT.some((m) => keyword.includes(m));
    return {
      keyword,
      intent: (high ? "High" : "Medium") as "High" | "Medium",
      volume: 400 + Math.floor(r() * 14000),
      cpc: Math.round((1.1 + r() * 13.4) * 100) / 100,
      cluster: i < 3 ? "Buyer stage" : i < 5 ? "Consideration" : "Local intent",
    };
  });
}

function buildFromNiche(niche: string): string[] {
  const clean = niche.replace(/[^a-z ]/g, "").trim() || "home improvement";
  return MED_INTENT.map((m) => `${clean} ${m}`);
}

/* --------------------------- 2. Customer Avatar --------------------------- */

export function classifyLead(lead: Lead, nowYear = new Date().getFullYear()): Avatar {
  const year = parseInt(lead.last_renovate_year, 10);
  const hasCompany = Boolean(lead.company && lead.company.trim());
  const hasRole = Boolean(lead.job_title && lead.job_title.trim());
  const hasCity = Boolean(lead.city && lead.city.trim());

  if (!Number.isNaN(year) && year >= nowYear - 2 && year <= nowYear + 1) {
    return {
      stage: "Decision",
      reason: `Active project window (${year})`,
      intent_score: Math.min(98, 86 + (hasCompany ? 6 : 0) + (hasCity ? 4 : 0)),
      recommended_touch: "Fast-Track Funnel + Day 0 Offer",
    };
  }
  const src = lead.source.toLowerCase();
  if (/(quote|pricing|estimate|buy|order|request|consult)/.test(src)) {
    return {
      stage: "Decision",
      reason: "Explicit quote/pricing intent captured",
      intent_score: Math.min(97, 84 + (hasRole ? 7 : 0) + (hasCompany ? 4 : 0)),
      recommended_touch: "Fast-Track Funnel + Priority Slot",
    };
  }
  if (/(compare|research|review|webinar|guide|newsletter|comparison)/.test(src)) {
    return {
      stage: "Comparison",
      reason: "Active vendor comparison signal",
      intent_score: Math.min(82, 66 + (hasCompany ? 8 : 0) + (hasCity ? 5 : 0)),
      recommended_touch: "3-Touch Social Proof + Benchmark",
    };
  }
  if (lead.company || lead.job_title) {
    return {
      stage: "Comparison",
      reason: `Verified B2B role (${lead.job_title || lead.company})`,
      intent_score: Math.min(79, 62 + (hasRole ? 9 : 0) + (hasCity ? 5 : 0)),
      recommended_touch: "Role-Tailored Icebreaker + Case Study",
    };
  }
  if (/own/i.test(lead.homeowner_status)) {
    return {
      stage: "Awareness",
      reason: "Verified property owner · Warm nurture",
      intent_score: 52 + (hasCity ? 6 : 0),
      recommended_touch: "Local Diagnostic Hook + Funnel Lead Magnet",
    };
  }
  return {
    stage: "Awareness",
    reason: "Early discovery cohort",
    intent_score: 41 + (hasCity ? 5 : 0),
    recommended_touch: "Curiosity Hook + Low-Friction Question",
  };
}

export function runCustomerAvatar(leads: Lead[]): {
  avatars: Record<string, Avatar>;
  distribution: Record<BuyerStage, number>;
} {
  const avatars: Record<string, Avatar> = {};
  const distribution: Record<BuyerStage, number> = {
    Decision: 0,
    Comparison: 0,
    Awareness: 0,
  };
  for (const lead of leads) {
    const a = classifyLead(lead);
    avatars[lead.email] = a;
    distribution[a.stage] += 1;
  }
  return { avatars, distribution };
}

/* -------------------------- 3. Relevance Filter --------------------------- */

const ROLE_PREFIXES = [
  "info",
  "admin",
  "sales",
  "support",
  "hello",
  "contact",
  "no-reply",
  "noreply",
  "postmaster",
  "abuse",
  "webmaster",
  "help",
  "office",
  "reception",
  "billing",
  "service",
  "team",
  "hr",
  "jobs",
  "careers",
  "marketing",
  "accounts",
];

const DISPOSABLE = [
  "mailinator.com",
  "tempmail.com",
  "10minutemail.com",
  "guerrillamail.com",
  "yopmail.com",
  "throwawaymail.com",
  "sharklasers.com",
  "getnada.com",
  "trashmail.com",
  "fakeinbox.com",
];

const FREE_PROVIDERS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "aol.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "live.com",
  "msn.com",
];

const BAD_TLDS = [".test", ".invalid", ".example", ".local", ".localhost"];

const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const GENERIC_LOCAL = /^(user|customer|client|lead|contact|person|admin|test|dev|sample)\d*$/i;

export const FILTER_LAYERS = [
  "Layer 1 — syntax check",
  "Layer 2 — role & shared mailboxes",
  "Layer 3 — disposable domains",
  "Layer 4 — free-provider flag",
  "Layer 5 — duplicates",
  "Layer 6 — unusable contact name",
  "Layer 7 — unverifiable domain",
];

export function runRelevanceFilter(leads: Lead[]): FilterResult {
  const removed: { email: string; layer: string }[] = [];
  const counts: Record<string, { removed: number; flagged: number }> = {};
  for (const l of FILTER_LAYERS) counts[l] = { removed: 0, flagged: 0 };

  const seen = new Set<string>();
  const kept: Lead[] = [];

  for (const lead of leads) {
    const email = lead.email.trim();
    const domain = (email.split("@")[1] ?? "").toLowerCase();
    const local = (email.split("@")[0] ?? "").toLowerCase();

    if (!EMAIL_RE.test(email)) {
      counts[FILTER_LAYERS[0]].removed++;
      removed.push({ email: email || "(blank)", layer: FILTER_LAYERS[0] });
      continue;
    }
    if (ROLE_PREFIXES.includes(local)) {
      counts[FILTER_LAYERS[1]].removed++;
      removed.push({ email, layer: FILTER_LAYERS[1] });
      continue;
    }
    if (DISPOSABLE.includes(domain)) {
      counts[FILTER_LAYERS[2]].removed++;
      removed.push({ email, layer: FILTER_LAYERS[2] });
      continue;
    }
    if (FREE_PROVIDERS.includes(domain)) counts[FILTER_LAYERS[3]].flagged++;
    if (seen.has(email)) {
      counts[FILTER_LAYERS[4]].removed++;
      removed.push({ email, layer: FILTER_LAYERS[4] });
      continue;
    }
    if (!lead.first_name || GENERIC_LOCAL.test(local)) {
      counts[FILTER_LAYERS[5]].removed++;
      removed.push({ email, layer: FILTER_LAYERS[5] });
      continue;
    }
    if (BAD_TLDS.some((t) => domain.endsWith(t))) {
      counts[FILTER_LAYERS[6]].removed++;
      removed.push({ email, layer: FILTER_LAYERS[6] });
      continue;
    }

    seen.add(email);
    kept.push(lead);
  }

  return {
    kept,
    removed,
    layers: FILTER_LAYERS.map((name) => ({
      name,
      removed: counts[name].removed,
      flagged: counts[name].flagged,
    })),
    flaggedFreeProvider: counts[FILTER_LAYERS[3]].flagged,
  };
}

/* ----------------------------- 4. Icebreaker ------------------------------ */

export function runIcebreaker(lead: Lead, offer: Offer, seedSalt = ""): string {
  const r = mulberry32(hashString(lead.email + offer.id + seedSalt));
  const first = lead.first_name || "there";
  const city = lead.city ? `${lead.city}${lead.state ? `, ${lead.state}` : ""}` : "your market";
  const niche = offer.niche || "your pipeline";
  const year = lead.last_renovate_year || "this season";
  const company = lead.company;
  const role = lead.job_title;
  const leadMagnet = offer.lead_magnet || `${niche} benchmark`;
  const ownerNote = /own/i.test(lead.homeowner_status) ? "property owners" : "local teams";

  const templates = [
    role && company
      ? `Hi ${first} — seeing your role as ${role} at ${company}, I put together a quick ${city} ${leadMagnet} tailored to ${niche}.`
      : `Hi ${first} — I saw your recent ${niche} activity around ${city} and flagged a margin gap most ${ownerNote} miss.`,
    company
      ? `Hi ${first}, we benchmarked ${niche} conversion economics for teams like ${company} in ${city} — the ${year} shift stood out right away.`
      : `Hi ${first}, ${ownerNote} across ${city} have been asking about ${niche} timelines since ${year} — thought our numbers might save you hours.`,
    `Hi ${first} — ${city} has seen a surge in verified ${niche} demand this quarter, and your profile matched our priority tier.`,
    company
      ? `Hi ${first}, quick note while reviewing ${company}: are you scaling ${niche} capacity in ${city} before next quarter?`
      : `Hi ${first}, no pitch yet — just checking if ${niche} in ${city} is still active on your priority list.`,
    `Hi ${first}, our last ${niche} funnel rollout in ${city} beat baseline ROI within 14 days — reminded me of your inquiry.`,
  ];
  return pickOne(templates, r);
}

/* ---------------------------- 5. AI Copywriter ---------------------------- */

interface Ctx {
  first: string;
  city: string;
  company: string;
  role: string;
  niche: string;
  offer: string;
  payout: string;
  url: string;
  funnelUrl: string;
  leadMagnet: string;
  icebreaker: string;
  keyword: string;
  stage: string;
  intentScore: number;
}

const BEATS = [
  { day: 0, angle: "Direct offer" },
  { day: 2, angle: "Social proof" },
  { day: 4, angle: "Cost objection" },
  { day: 7, angle: "Case study" },
  { day: 10, angle: "Availability" },
  { day: 14, angle: "What to check" },
  { day: 18, angle: "Financing" },
  { day: 23, angle: "Personal check-in" },
  { day: 29, angle: "Deadline" },
  { day: 36, angle: "Breakup" },
];

function subjectFor(ctx: Ctx, i: number): { a: string; b: string } {
  const { first, city, niche, offer } = ctx;
  const pairs = [
    { a: `${first}, quick question on ${niche}`, b: `${niche} in ${city}` },
    { a: `3 ${city} homes did this last month`, b: `Is ${niche} still on your list?` },
    { a: `${niche}: what it actually costs`, b: `${first}, before you get 3 quotes` },
    { a: `The ${city} job that finished early`, b: `Worth 4 minutes, ${first}?` },
    { a: `Two ${niche} slots left this month`, b: `${first}, can I hold one?` },
    { a: `5 things to check before hiring`, b: `${niche} checklist — ${city}` },
    { a: `No upfront cost, ${first}`, b: `Financing ${niche} in ${city}` },
    { a: `${first} — still thinking it over?`, b: `Did my last note land?` },
    { a: `Closes Friday: ${offer}`, b: `${first}, last call on this` },
    { a: `Should I stop emailing you?`, b: `Closing your file, ${first}` },
  ];
  return pairs[i] ?? pairs[0];
}

function bodyFor(ctx: Ctx, i: number): string {
  const {
    first,
    city,
    company,
    niche,
    offer,
    payout,
    funnelUrl,
    leadMagnet,
    icebreaker,
    keyword,
    intentScore,
  } = ctx;
  const targetLabel = company ? `${company} in ${city}` : city;
  const funnelNote = funnelUrl ? `\n\nInteractive funnel breakdown: ${funnelUrl}` : "";

  switch (i) {
    case 0:
      return `${icebreaker}

We built ${offer} specifically around "${keyword || niche}" intent for ${targetLabel}. Because verified partner actions settle at ${payout}, we pre-qualify every inquiry through our ${leadMagnet} funnel before routing it to you.${funnelNote}

Want me to hold a priority ${city} test slot? Just reply "yes" and I'll send two times.`;
    case 1:
      return `${first}, three partners within your ${city} corridor went live on ${offer} last month (averaging ${intentScore >= 80 ? "decision-ready" : "high-intent"} inbound velocity).

The difference wasn't more ad spend — it was matching "${keyword || niche}" searchers directly to a pre-framed ${leadMagnet} funnel.${funnelNote}`;
    case 2:
      return `Most teams hesitate on CPA programs because of lead quality — fair concern.

That's why our ${niche} filter strips role accounts, disposable domains, and low-intent clicks across 7 verification layers before anyone ever hits ${funnelUrl || "your calendar"}.

Reply "range" and I'll send our ${city} conversion & cost band.`;
    case 3:
      return `Quick benchmark for ${first}:

A ${city} operator came to us after paying 2.4x too much per qualified lead. After plugging into ${offer} with personalized ${leadMagnet} follow-ups, net ROI jumped within 14 days.${funnelNote}`;
    case 4:
      return `${first}, we still have two priority ${niche} territory allocations open around ${city} this month.

Want me to reserve one for ${company || "your team"} while you review ${funnelUrl || offer}? Reply "hold" for a 48-hour lock.`;
    case 5:
      return `Before scaling ${niche} outbound or paid traffic in ${city}, check these five conversion levers:

1. Personalized local icebreaker matching buyer stage
2. Disposable & role-inbox bounce protection
3. 50/50 subject split promotion by CTR
4. Dedicated landing funnel (${funnelUrl || offer})
5. Automatic pause the second a prospect replies

Want me to run this checklist against ${company || "your current funnel"}?`;
    case 6:
      return `${first}, scaling shouldn't stall on upfront risk.

With ${offer} (${payout} CPA benchmark), our automated multi-touch sequence plus ${leadMagnet} funnel pre-sells prospects before they ever book.${funnelNote}

Want the projected unit economics for ${city}?`;
    case 7:
      return `Hi ${first}, keeping this brief so I don't crowd your inbox.

If ${niche} isn't a focus for ${company || "you"} this quarter, just let me know and I'll close the thread. Otherwise, grab the funnel preview here: ${funnelUrl || ctx.url}`;
    case 8:
      return `${first}, this week's priority territory window for ${offer} closes Friday.

After Friday, ${city} partner slots rotate to the waitlist. Reply "in" or review ${funnelUrl || ctx.url} if you want first-wave routing locked in.`;
    default:
      return `${first}, closing your file today so you don't receive unwanted follow-ups.

If ${niche} around ${city} comes back onto your roadmap, reply directly to this thread and it will route straight to me.`;
  }
}

export function runCopywriter(
  lead: Lead,
  offer: Offer,
  avatar: Avatar,
  keyword: string,
  seedSalt = "",
): EmailRow[] {
  const icebreaker = runIcebreaker(lead, offer, seedSalt);
  const funnelUrl = offer.landing_funnel_url?.trim() || offer.url || "https://example.com/funnel";
  const tokens = [
    lead.first_name ? "first_name" : "",
    lead.city ? "city" : "",
    lead.company ? "company" : "",
    lead.job_title ? "job_title" : "",
    lead.last_renovate_year ? "project_year" : "",
    keyword ? "intent_keyword" : "",
    offer.lead_magnet ? "lead_magnet" : "",
  ].filter(Boolean);

  const ctx: Ctx = {
    first: lead.first_name || "there",
    city: lead.city || "your area",
    company: lead.company || "",
    role: lead.job_title || "",
    niche: offer.niche || "your project",
    offer: offer.name || "the offer",
    payout: offer.payout ? `$${offer.payout.toLocaleString()}` : "a set payout",
    url: offer.url || "https://example.com/offer",
    funnelUrl,
    leadMagnet: offer.lead_magnet?.trim() || `${offer.niche || "partner"} ROI calculator`,
    icebreaker,
    keyword,
    stage: avatar.stage,
    intentScore: avatar.intent_score,
  };

  return BEATS.map((beat, i) => {
    const s = subjectFor(ctx, i);
    return {
      email: lead.email,
      first_name: lead.first_name,
      last_name: lead.last_name,
      city: lead.city,
      state: lead.state,
      company: lead.company,
      buyer_stage: avatar.stage,
      avatar_reason: `${avatar.reason} · ${avatar.intent_score}/100 intent`,
      intent_score: avatar.intent_score,
      landing_funnel_url: funnelUrl,
      personalization_tokens: tokens,
      icebreaker,
      keyword,
      sequence_number: i + 1,
      day: beat.day,
      subject_a: s.a,
      subject_b: s.b,
      email_body: bodyFor(ctx, i),
    };
  });
}

export function computeBatchPredictiveForecast(leads: Lead[], offer: Offer) {
  const { avatars, distribution } = runCustomerAvatar(leads);
  const scores = leads.map((l) => avatars[l.email]?.intent_score ?? 50);
  const avgIntentScore =
    scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 55;
  const expectedOpenRate = Math.min(0.68, Math.max(0.28, 0.24 + avgIntentScore * 0.0045));
  const expectedEmailCtr = Math.min(0.28, Math.max(0.08, 0.06 + avgIntentScore * 0.0022));
  const landingConvRate = Math.min(
    0.45,
    Math.max(0.04, (offer.conversion_rate_pct ?? offer.landing_conv_rate ?? 18.5) / 100),
  );
  const totalUnitValue = (offer.cpa_payout_usd ?? offer.payout ?? 0) + (offer.upsell_payout ?? 0);

  const expectedClicks =
    leads.length === 0 ? 0 : Math.round(leads.length * expectedOpenRate * expectedEmailCtr);
  const expectedConversions = leads.length === 0 ? 0 : Math.round(expectedClicks * landingConvRate);
  const expectedRevenue = expectedConversions * totalUnitValue;

  return {
    leadCount: leads.length,
    avgIntentScore,
    distribution,
    expectedOpenPct: Number((expectedOpenRate * 100).toFixed(1)),
    expectedCtrPct: Number((expectedEmailCtr * 100).toFixed(1)),
    landingConvPct: Number((landingConvRate * 100).toFixed(1)),
    expectedClicks,
    expectedConversions,
    expectedRevenue,
  };
}

export const PIPELINE_STEPS = [
  "Keyword Intelligence",
  "Customer Avatar",
  "Relevance Filter",
  "Icebreaker",
  "AI Copywriter",
];
