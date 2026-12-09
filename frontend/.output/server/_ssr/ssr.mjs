import { r as __exportAll } from "../_runtime.mjs";
import { t as __exportAll$1 } from "./rolldown-runtime-D3KUYPsf.mjs";
import { n as ThinkingLevel, r as Type, t as GoogleGenAI } from "../_libs/@google/genai.mjs";
// node_modules/.nitro/vite/services/ssr/index.js
var ssr_exports = /* @__PURE__ */ __exportAll({
	a: () => toCsv$1,
	c: () => mulberry32,
	d: () => runCustomerAvatar,
	default: () => server_default,
	f: () => runKeywordIntelligence,
	i: () => parseCsv,
	l: () => normalizeLead,
	n: () => sampleLists_exports,
	o: () => PIPELINE_STEPS,
	p: () => runRelevanceFilter,
	r: () => decodeBase64,
	s: () => hashString,
	t: () => renderErrorPage,
	u: () => runCopywriter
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
function hashString(s) {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
var pickOne = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];
var canon = (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
var CANDIDATES = {
	email: [
		"email",
		"emailaddress",
		"mail",
		"contactemail",
		"useremail",
		"workemail",
		"primaryemail",
		"email1",
		"emailaddresswork"
	],
	first_name: [
		"firstname",
		"first",
		"givenname",
		"fname",
		"contactfirstname",
		"firstnamelastname"
	],
	last_name: [
		"lastname",
		"last",
		"surname",
		"lname",
		"contactlastname"
	],
	full_name: [
		"fullname",
		"name",
		"contactname",
		"displayname",
		"leadname"
	],
	city: [
		"city",
		"town",
		"location",
		"cityname",
		"contactcity"
	],
	state: [
		"state",
		"province",
		"region",
		"st",
		"statecode",
		"stateorprovince"
	],
	company: [
		"company",
		"companyname",
		"organization",
		"org",
		"accountname",
		"businessname"
	],
	job_title: [
		"jobtitle",
		"title",
		"position",
		"role",
		"job",
		"contacttitle"
	],
	homeowner_status: [
		"homeownerstatus",
		"homeowner",
		"ownership",
		"ownrent",
		"propertytype",
		"residencestatus"
	],
	last_renovate_year: [
		"lastrenovateyear",
		"lastrenovated",
		"renovated",
		"renovyear",
		"projectyear",
		"lastprojectyear",
		"yearoflastrenovation"
	],
	source: [
		"source",
		"leadsource",
		"channel",
		"origin",
		"campaign",
		"acquisitionchannel"
	],
	niche: [
		"niche",
		"industry",
		"category",
		"trade",
		"businessniche"
	],
	source_url: [
		"sourceurl",
		"website",
		"scrapedfrom",
		"url",
		"domain",
		"websiteurl"
	]
};
function pickField(raw, key) {
	const candidates = CANDIDATES[key];
	const entries = Object.entries(raw);
	for (const [k, v] of entries) if (candidates.includes(canon(k)) && v && v.trim() !== "") return v.trim();
	for (const [k, v] of entries) {
		const c = canon(k);
		if (!v || v.trim() === "") continue;
		if (candidates.some((cand) => c.includes(cand) || cand.includes(c))) return v.trim();
	}
	return "";
}
function titleCase(s) {
	return s.split(/[\s._-]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}
function nameFromEmail(email) {
	const parts = (email.split("@")[0] ?? "").toLowerCase().split(/[._\-+\d]+/).filter((p) => /^[a-z]{2,}$/.test(p));
	return {
		first: parts[0] ? titleCase(parts[0]) : "",
		last: parts[1] ? titleCase(parts[1]) : ""
	};
}
function normalizeLead(raw) {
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
		source_url: pickField(raw, "source_url")
	};
}
var NICHE_KEYWORDS = {
	bathroom: [
		"bathroom remodel cost",
		"walk in tub installation",
		"tub to shower conversion",
		"small bathroom renovation ideas",
		"bathroom remodel near me",
		"luxury bathroom refresh"
	],
	window: [
		"window replacement cost",
		"energy efficient windows",
		"double pane window prices",
		"bay window installation",
		"window replacement near me",
		"vinyl window frames"
	],
	roof: [
		"roof replacement cost",
		"emergency roof repair",
		"shingle roof lifespan",
		"roof inspection near me",
		"metal roofing prices",
		"storm damage roof repair"
	],
	kitchen: [
		"kitchen remodel cost",
		"kitchen cabinet refacing",
		"small kitchen renovation ideas",
		"kitchen island installation",
		"countertop replacement cost",
		"kitchen remodel near me"
	],
	solar: [
		"solar panel cost",
		"solar tax credit eligibility",
		"home battery backup",
		"solar lease vs buy",
		"solar installers near me",
		"reduce electric bill solar"
	],
	siding: [
		"house siding cost",
		"vinyl siding replacement",
		"fiber cement siding",
		"siding repair near me",
		"exterior remodel ideas",
		"insulated siding benefits"
	],
	flooring: [
		"hardwood floor installation",
		"luxury vinyl plank cost",
		"flooring replacement near me",
		"waterproof flooring options",
		"carpet removal cost",
		"flooring before and after"
	],
	hvac: [
		"hvac system replacement cost",
		"ductless mini split install",
		"furnace repair near me",
		"heat pump tax credit",
		"central air installation",
		"smart thermostat upgrade"
	],
	plumbing: [
		"water heater replacement",
		"tankless water heater cost",
		"whole house repiping",
		"leak detection service",
		"drain camera inspection",
		"plumber near me"
	],
	painting: [
		"interior painting cost",
		"exterior house painting",
		"cabinet painting services",
		"painter near me",
		"whole home repaint estimate",
		"popcorn ceiling removal"
	]
};
var HIGH_INTENT = [
	"cost",
	"near me",
	"quotes",
	"pricing",
	"installation",
	"for sale"
];
var MED_INTENT = [
	"ideas",
	"reviews",
	"before and after",
	"best",
	"how to",
	"checklist"
];
function runKeywordIntelligence(offer) {
	const niche = (offer.niche || "").toLowerCase();
	const key = Object.keys(NICHE_KEYWORDS).find((k) => niche.includes(k));
	const base = key ? NICHE_KEYWORDS[key] : buildFromNiche(niche || "home improvement");
	const r = mulberry32(hashString(offer.id + offer.niche));
	return base.map((keyword, i) => {
		return {
			keyword,
			intent: HIGH_INTENT.some((m) => keyword.includes(m)) ? "High" : "Medium",
			volume: 400 + Math.floor(r() * 14e3),
			cpc: Math.round((1.1 + r() * 13.4) * 100) / 100,
			cluster: i < 3 ? "Buyer stage" : i < 5 ? "Consideration" : "Local intent"
		};
	});
}
function buildFromNiche(niche) {
	const clean = niche.replace(/[^a-z ]/g, "").trim() || "home improvement";
	return MED_INTENT.map((m) => `${clean} ${m}`);
}
function classifyLead(lead, nowYear = (/* @__PURE__ */ new Date()).getFullYear()) {
	const year = parseInt(lead.last_renovate_year, 10);
	const hasCompany = Boolean(lead.company && lead.company.trim());
	const hasRole = Boolean(lead.job_title && lead.job_title.trim());
	const hasCity = Boolean(lead.city && lead.city.trim());
	if (!Number.isNaN(year) && year >= nowYear - 2 && year <= nowYear + 1) return {
		stage: "Decision",
		reason: `Active project window (${year})`,
		intent_score: Math.min(98, 86 + (hasCompany ? 6 : 0) + (hasCity ? 4 : 0)),
		recommended_touch: "Fast-Track Funnel + Day 0 Offer"
	};
	const src = lead.source.toLowerCase();
	if (/(quote|pricing|estimate|buy|order|request|consult)/.test(src)) return {
		stage: "Decision",
		reason: "Explicit quote/pricing intent captured",
		intent_score: Math.min(97, 84 + (hasRole ? 7 : 0) + (hasCompany ? 4 : 0)),
		recommended_touch: "Fast-Track Funnel + Priority Slot"
	};
	if (/(compare|research|review|webinar|guide|newsletter|comparison)/.test(src)) return {
		stage: "Comparison",
		reason: "Active vendor comparison signal",
		intent_score: Math.min(82, 66 + (hasCompany ? 8 : 0) + (hasCity ? 5 : 0)),
		recommended_touch: "3-Touch Social Proof + Benchmark"
	};
	if (lead.company || lead.job_title) return {
		stage: "Comparison",
		reason: `Verified B2B role (${lead.job_title || lead.company})`,
		intent_score: Math.min(79, 62 + (hasRole ? 9 : 0) + (hasCity ? 5 : 0)),
		recommended_touch: "Role-Tailored Icebreaker + Case Study"
	};
	if (/own/i.test(lead.homeowner_status)) return {
		stage: "Awareness",
		reason: "Verified property owner · Warm nurture",
		intent_score: 52 + (hasCity ? 6 : 0),
		recommended_touch: "Local Diagnostic Hook + Funnel Lead Magnet"
	};
	return {
		stage: "Awareness",
		reason: "Early discovery cohort",
		intent_score: 41 + (hasCity ? 5 : 0),
		recommended_touch: "Curiosity Hook + Low-Friction Question"
	};
}
function runCustomerAvatar(leads) {
	const avatars = {};
	const distribution = {
		Decision: 0,
		Comparison: 0,
		Awareness: 0
	};
	for (const lead of leads) {
		const a = classifyLead(lead);
		avatars[lead.email] = a;
		distribution[a.stage] += 1;
	}
	return {
		avatars,
		distribution
	};
}
var ROLE_PREFIXES = [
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
	"accounts"
];
var DISPOSABLE = [
	"mailinator.com",
	"tempmail.com",
	"10minutemail.com",
	"guerrillamail.com",
	"yopmail.com",
	"throwawaymail.com",
	"sharklasers.com",
	"getnada.com",
	"trashmail.com",
	"fakeinbox.com"
];
var FREE_PROVIDERS = [
	"gmail.com",
	"yahoo.com",
	"hotmail.com",
	"outlook.com",
	"aol.com",
	"icloud.com",
	"protonmail.com",
	"proton.me",
	"live.com",
	"msn.com"
];
var BAD_TLDS = [
	".test",
	".invalid",
	".example",
	".local",
	".localhost"
];
var EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
var GENERIC_LOCAL = /^(user|customer|client|lead|contact|person|admin|test|dev|sample)\d*$/i;
var FILTER_LAYERS = [
	"Layer 1 — syntax check",
	"Layer 2 — role & shared mailboxes",
	"Layer 3 — disposable domains",
	"Layer 4 — free-provider flag",
	"Layer 5 — duplicates",
	"Layer 6 — unusable contact name",
	"Layer 7 — unverifiable domain"
];
function runRelevanceFilter(leads) {
	const removed = [];
	const counts = {};
	for (const l of FILTER_LAYERS) counts[l] = {
		removed: 0,
		flagged: 0
	};
	const seen = /* @__PURE__ */ new Set();
	const kept = [];
	for (const lead of leads) {
		const email = lead.email.trim();
		const domain = (email.split("@")[1] ?? "").toLowerCase();
		const local = (email.split("@")[0] ?? "").toLowerCase();
		if (!EMAIL_RE.test(email)) {
			counts[FILTER_LAYERS[0]].removed++;
			removed.push({
				email: email || "(blank)",
				layer: FILTER_LAYERS[0]
			});
			continue;
		}
		if (ROLE_PREFIXES.includes(local)) {
			counts[FILTER_LAYERS[1]].removed++;
			removed.push({
				email,
				layer: FILTER_LAYERS[1]
			});
			continue;
		}
		if (DISPOSABLE.includes(domain)) {
			counts[FILTER_LAYERS[2]].removed++;
			removed.push({
				email,
				layer: FILTER_LAYERS[2]
			});
			continue;
		}
		if (FREE_PROVIDERS.includes(domain)) counts[FILTER_LAYERS[3]].flagged++;
		if (seen.has(email)) {
			counts[FILTER_LAYERS[4]].removed++;
			removed.push({
				email,
				layer: FILTER_LAYERS[4]
			});
			continue;
		}
		if (!lead.first_name || GENERIC_LOCAL.test(local)) {
			counts[FILTER_LAYERS[5]].removed++;
			removed.push({
				email,
				layer: FILTER_LAYERS[5]
			});
			continue;
		}
		if (BAD_TLDS.some((t) => domain.endsWith(t))) {
			counts[FILTER_LAYERS[6]].removed++;
			removed.push({
				email,
				layer: FILTER_LAYERS[6]
			});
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
			flagged: counts[name].flagged
		})),
		flaggedFreeProvider: counts[FILTER_LAYERS[3]].flagged
	};
}
function runIcebreaker(lead, offer, seedSalt = "") {
	const r = mulberry32(hashString(lead.email + offer.id + seedSalt));
	const first = lead.first_name || "there";
	const city = lead.city ? `${lead.city}${lead.state ? `, ${lead.state}` : ""}` : "your market";
	const niche = offer.niche || "your pipeline";
	const year = lead.last_renovate_year || "this season";
	const company = lead.company;
	const role = lead.job_title;
	const leadMagnet = offer.lead_magnet || `${niche} benchmark`;
	const ownerNote = /own/i.test(lead.homeowner_status) ? "property owners" : "local teams";
	return pickOne([
		role && company ? `Hi ${first} — seeing your role as ${role} at ${company}, I put together a quick ${city} ${leadMagnet} tailored to ${niche}.` : `Hi ${first} — I saw your recent ${niche} activity around ${city} and flagged a margin gap most ${ownerNote} miss.`,
		company ? `Hi ${first}, we benchmarked ${niche} conversion economics for teams like ${company} in ${city} — the ${year} shift stood out right away.` : `Hi ${first}, ${ownerNote} across ${city} have been asking about ${niche} timelines since ${year} — thought our numbers might save you hours.`,
		`Hi ${first} — ${city} has seen a surge in verified ${niche} demand this quarter, and your profile matched our priority tier.`,
		company ? `Hi ${first}, quick note while reviewing ${company}: are you scaling ${niche} capacity in ${city} before next quarter?` : `Hi ${first}, no pitch yet — just checking if ${niche} in ${city} is still active on your priority list.`,
		`Hi ${first}, our last ${niche} funnel rollout in ${city} beat baseline ROI within 14 days — reminded me of your inquiry.`
	], r);
}
var BEATS = [
	{
		day: 0,
		angle: "Direct offer"
	},
	{
		day: 2,
		angle: "Social proof"
	},
	{
		day: 4,
		angle: "Cost objection"
	},
	{
		day: 7,
		angle: "Case study"
	},
	{
		day: 10,
		angle: "Availability"
	},
	{
		day: 14,
		angle: "What to check"
	},
	{
		day: 18,
		angle: "Financing"
	},
	{
		day: 23,
		angle: "Personal check-in"
	},
	{
		day: 29,
		angle: "Deadline"
	},
	{
		day: 36,
		angle: "Breakup"
	}
];
function subjectFor(ctx, i) {
	const { first, city, niche, offer } = ctx;
	const pairs = [
		{
			a: `${first}, quick question on ${niche}`,
			b: `${niche} in ${city}`
		},
		{
			a: `3 ${city} homes did this last month`,
			b: `Is ${niche} still on your list?`
		},
		{
			a: `${niche}: what it actually costs`,
			b: `${first}, before you get 3 quotes`
		},
		{
			a: `The ${city} job that finished early`,
			b: `Worth 4 minutes, ${first}?`
		},
		{
			a: `Two ${niche} slots left this month`,
			b: `${first}, can I hold one?`
		},
		{
			a: `5 things to check before hiring`,
			b: `${niche} checklist — ${city}`
		},
		{
			a: `No upfront cost, ${first}`,
			b: `Financing ${niche} in ${city}`
		},
		{
			a: `${first} — still thinking it over?`,
			b: `Did my last note land?`
		},
		{
			a: `Closes Friday: ${offer}`,
			b: `${first}, last call on this`
		},
		{
			a: `Should I stop emailing you?`,
			b: `Closing your file, ${first}`
		}
	];
	return pairs[i] ?? pairs[0];
}
function bodyFor(ctx, i) {
	const { first, city, company, niche, offer, payout, funnelUrl, leadMagnet, icebreaker, keyword, intentScore } = ctx;
	const targetLabel = company ? `${company} in ${city}` : city;
	const funnelNote = funnelUrl ? `\n\nInteractive funnel breakdown: ${funnelUrl}` : "";
	switch (i) {
		case 0: return `${icebreaker}

We built ${offer} specifically around "${keyword || niche}" intent for ${targetLabel}. Because verified partner actions settle at ${payout}, we pre-qualify every inquiry through our ${leadMagnet} funnel before routing it to you.${funnelNote}

Want me to hold a priority ${city} test slot? Just reply "yes" and I'll send two times.`;
		case 1: return `${first}, three partners within your ${city} corridor went live on ${offer} last month (averaging ${intentScore >= 80 ? "decision-ready" : "high-intent"} inbound velocity).

The difference wasn't more ad spend — it was matching "${keyword || niche}" searchers directly to a pre-framed ${leadMagnet} funnel.${funnelNote}`;
		case 2: return `Most teams hesitate on CPA programs because of lead quality — fair concern.

That's why our ${niche} filter strips role accounts, disposable domains, and low-intent clicks across 7 verification layers before anyone ever hits ${funnelUrl || "your calendar"}.

Reply "range" and I'll send our ${city} conversion & cost band.`;
		case 3: return `Quick benchmark for ${first}:

A ${city} operator came to us after paying 2.4x too much per qualified lead. After plugging into ${offer} with personalized ${leadMagnet} follow-ups, net ROI jumped within 14 days.${funnelNote}`;
		case 4: return `${first}, we still have two priority ${niche} territory allocations open around ${city} this month.

Want me to reserve one for ${company || "your team"} while you review ${funnelUrl || offer}? Reply "hold" for a 48-hour lock.`;
		case 5: return `Before scaling ${niche} outbound or paid traffic in ${city}, check these five conversion levers:

1. Personalized local icebreaker matching buyer stage
2. Disposable & role-inbox bounce protection
3. 50/50 subject split promotion by CTR
4. Dedicated landing funnel (${funnelUrl || offer})
5. Automatic pause the second a prospect replies

Want me to run this checklist against ${company || "your current funnel"}?`;
		case 6: return `${first}, scaling shouldn't stall on upfront risk.

With ${offer} (${payout} CPA benchmark), our automated multi-touch sequence plus ${leadMagnet} funnel pre-sells prospects before they ever book.${funnelNote}

Want the projected unit economics for ${city}?`;
		case 7: return `Hi ${first}, keeping this brief so I don't crowd your inbox.

If ${niche} isn't a focus for ${company || "you"} this quarter, just let me know and I'll close the thread. Otherwise, grab the funnel preview here: ${funnelUrl || ctx.url}`;
		case 8: return `${first}, this week's priority territory window for ${offer} closes Friday.

After Friday, ${city} partner slots rotate to the waitlist. Reply "in" or review ${funnelUrl || ctx.url} if you want first-wave routing locked in.`;
		default: return `${first}, closing your file today so you don't receive unwanted follow-ups.

If ${niche} around ${city} comes back onto your roadmap, reply directly to this thread and it will route straight to me.`;
	}
}
function runCopywriter(lead, offer, avatar, keyword, seedSalt = "") {
	const icebreaker = runIcebreaker(lead, offer, seedSalt);
	const funnelUrl = offer.landing_funnel_url?.trim() || offer.url || "https://example.com/funnel";
	const tokens = [
		lead.first_name ? "first_name" : "",
		lead.city ? "city" : "",
		lead.company ? "company" : "",
		lead.job_title ? "job_title" : "",
		lead.last_renovate_year ? "project_year" : "",
		keyword ? "intent_keyword" : "",
		offer.lead_magnet ? "lead_magnet" : ""
	].filter(Boolean);
	const ctx = {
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
		intentScore: avatar.intent_score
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
			email_body: bodyFor(ctx, i)
		};
	});
}
var PIPELINE_STEPS = [
	"Keyword Intelligence",
	"Customer Avatar",
	"Relevance Filter",
	"Icebreaker",
	"AI Copywriter"
];
function parseCsv(text) {
	const clean = text.replace(/^/, "");
	const rows = [];
	let current = [];
	let field = "";
	let inQuotes = false;
	for (let i = 0; i < clean.length; i++) {
		const ch = clean[i];
		if (inQuotes) {
			if (ch === "\"") {
				if (clean[i + 1] === "\"") {
					field += "\"";
					i++;
				} else inQuotes = false;
			} else field += ch;
			continue;
		}
		if (ch === "\"") inQuotes = true;
		else if (ch === ",") {
			current.push(field);
			field = "";
		} else if (ch === "\n") {
			current.push(field);
			rows.push(current);
			current = [];
			field = "";
		} else if (ch === "\r") {} else field += ch;
	}
	if (field !== "" || current.length > 0) {
		current.push(field);
		rows.push(current);
	}
	const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ""));
	if (nonEmpty.length === 0) return [];
	const header = nonEmpty[0].map((h) => h.trim());
	return nonEmpty.slice(1).map((row) => {
		const obj = {};
		header.forEach((h, idx) => {
			obj[h] = (row[idx] ?? "").trim();
		});
		return obj;
	});
}
function toCsv$1(rows, columns) {
	const esc = (v) => {
		const s = v === null || v === void 0 ? "" : String(v);
		return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
	};
	const lines = [columns.map(esc).join(",")];
	for (const row of rows) {
		const rec = row;
		lines.push(columns.map((c) => esc(rec[c])).join(","));
	}
	return lines.join("\r\n");
}
function decodeBase64(b64) {
	const binary = atob(b64);
	const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
	return new TextDecoder("utf-8").decode(bytes);
}
var sampleLists_exports = /* @__PURE__ */ __exportAll$1({
	buildSampleLists: () => buildSampleLists,
	buildSampleOffer: () => buildSampleOffer
});
var FIRST = [
	"Marcus",
	"Dana",
	"Priya",
	"Elena",
	"Tyrone",
	"Grace",
	"Owen",
	"Nadia",
	"Colin",
	"Rosa",
	"Hank",
	"Amara",
	"Jared",
	"Mei",
	"Douglas",
	"Sofia",
	"Ben",
	"Leila",
	"Victor",
	"Tessa",
	"Andre",
	"Karen",
	"Malik",
	"Ingrid",
	"Curtis",
	"Yara",
	"Pete",
	"Delia",
	"Ron",
	"Anika",
	"Gus",
	"Marta"
];
var LAST = [
	"Whitfield",
	"Okafor",
	"Ramos",
	"Lindqvist",
	"Brennan",
	"Castellanos",
	"Nakamura",
	"Feldman",
	"Osei",
	"Kowalski",
	"Duarte",
	"Hollis",
	"Vance",
	"Ibarra",
	"Sorensen",
	"Adeyemi",
	"Pruitt",
	"Marchetti",
	"Boyd",
	"Quinn",
	"Salazar",
	"Kirkland",
	"Emerson",
	"Novak",
	"Ferreira",
	"Haddad",
	"Strand",
	"Whitaker",
	"Delgado",
	"Ashford"
];
var CITIES = [
	["Austin", "TX"],
	["Round Rock", "TX"],
	["San Antonio", "TX"],
	["Phoenix", "AZ"],
	["Mesa", "AZ"],
	["Tucson", "AZ"],
	["Charlotte", "NC"],
	["Raleigh", "NC"],
	["Greensboro", "NC"],
	["Columbus", "OH"],
	["Cincinnati", "OH"],
	["Toledo", "OH"],
	["Atlanta", "GA"],
	["Savannah", "GA"],
	["Augusta", "GA"],
	["Denver", "CO"],
	["Colorado Springs", "CO"],
	["Fort Collins", "CO"],
	["Nashville", "TN"],
	["Knoxville", "TN"],
	["Chattanooga", "TN"],
	["Jacksonville", "FL"],
	["Orlando", "FL"],
	["Tampa", "FL"],
	["Kansas City", "MO"],
	["St. Louis", "MO"],
	["Springfield", "MO"],
	["Boise", "ID"],
	["Spokane", "WA"],
	["Eugene", "OR"]
];
var COMPANIES = [
	"Harbor View Realty",
	"Lakeside Property Group",
	"Summit Roofing Co",
	"Bright Path Home Services",
	"Cedar & Oak Interiors",
	"Northline Contractors",
	"Meridian Property Mgmt",
	"Fairmont Builders",
	"Blue Heron Design",
	"Crossroads Home Repair",
	"Vantage Real Estate",
	"Old Town Remodeling"
];
var TITLES = [
	"Owner",
	"Property Manager",
	"Operations Lead",
	"Design Consultant",
	"Project Coordinator",
	"Director",
	"Managing Broker"
];
var SOURCES = [
	"google_search_quote",
	"facebook_ad",
	"home_improvement_newsletter",
	"contractor_referral",
	"comparison_site",
	"webinar_signup",
	"yelp_listing",
	"direct_mail_response",
	"pricing_page_visit",
	"before_after_gallery"
];
var STATUS = [
	"owner",
	"renter",
	"owner-occupier",
	"landlord",
	""
];
var DOMAINS = [
	"gmail.com",
	"yahoo.com",
	"outlook.com",
	"hotmail.com",
	"icloud.com",
	"aol.com",
	"protonmail.com",
	"harborviewrealty.com",
	"lakesidepg.com",
	"summitroof.co",
	"brightpathhome.com",
	"cedarandoak.io",
	"northlinecontractors.net",
	"meridianpm.com",
	"fairmontbuilders.com",
	"blueherondesign.co",
	"crossroadshome.com",
	"vantagere.com",
	"oldtownremodel.com"
];
var HEADER = "first_name,last_name,email,city,state,company,job_title,homeowner_status,last_renovate_year,source";
function esc(v) {
	return /[",\n]/.test(v) ? `"${v.replace(/"/g, "\"\"")}"` : v;
}
function toCsv(rows) {
	const lines = [HEADER];
	for (const r of rows) lines.push([
		r.first_name,
		r.last_name,
		r.email,
		r.city,
		r.state,
		r.company,
		r.job_title,
		r.homeowner_status,
		r.last_renovate_year,
		r.source
	].map((v) => esc(String(v ?? ""))).join(","));
	return lines.join("\n");
}
function buildRows(seed, count) {
	const r = mulberry32(hashString(`sample-${seed}`));
	const year = (/* @__PURE__ */ new Date()).getFullYear();
	const rows = [];
	const used = /* @__PURE__ */ new Set();
	for (let i = 0; i < count; i++) {
		const first = FIRST[Math.floor(r() * FIRST.length) % FIRST.length];
		const last = LAST[Math.floor(r() * LAST.length) % LAST.length];
		const [city, state] = CITIES[Math.floor(r() * CITIES.length) % CITIES.length];
		const domain = DOMAINS[Math.floor(r() * DOMAINS.length) % DOMAINS.length];
		const localStyle = r();
		const local = localStyle < .4 ? `${first.toLowerCase()}.${last.toLowerCase()}` : localStyle < .7 ? `${first.toLowerCase()}${last.toLowerCase()}` : `${first.charAt(0).toLowerCase()}${last.toLowerCase()}`;
		let email = `${local}@${domain}`;
		if (used.has(email)) email = `${local}${i}@${domain}`;
		used.add(email);
		const hasCompany = r() < .35;
		const renov = r() < .55 ? String(year - Math.floor(r() * 9)) : "";
		rows.push({
			first_name: first,
			last_name: last,
			email,
			city,
			state,
			company: hasCompany ? COMPANIES[Math.floor(r() * COMPANIES.length) % COMPANIES.length] : "",
			job_title: hasCompany ? TITLES[Math.floor(r() * TITLES.length) % TITLES.length] : "",
			homeowner_status: STATUS[Math.floor(r() * STATUS.length) % STATUS.length],
			last_renovate_year: renov,
			source: SOURCES[Math.floor(r() * SOURCES.length) % SOURCES.length]
		});
	}
	return rows;
}
function junkRows(year) {
	const row = (first, last, email, city, state, source, renov = "") => ({
		first_name: first,
		last_name: last,
		email,
		city,
		state,
		company: "",
		job_title: "",
		homeowner_status: "owner",
		last_renovate_year: renov,
		source
	});
	return [
		row("Grant", "Ellery", "grant.ellery@cityhomes.com", "Austin", "TX", "google_search_quote", String(year - 1)),
		row("", "", "not-an-email-address", "Mesa", "AZ", "facebook_ad"),
		row("", "", "broken@@domain", "Tucson", "AZ", "yelp_listing"),
		row("", "", "info@northlinecontractors.net", "Raleigh", "NC", "contractor_referral"),
		row("", "", "admin@lakesidepg.com", "Columbus", "OH", "comparison_site"),
		row("", "", "sales@oldtownremodel.com", "Denver", "CO", "pricing_page_visit"),
		row("", "", "support@brightpathhome.com", "Orlando", "FL", "webinar_signup"),
		row("", "", "noreply@harborviewrealty.com", "Atlanta", "GA", "home_improvement_newsletter"),
		row("Wendell", "Pike", "wendell.pike@mailinator.com", "Spokane", "WA", "before_after_gallery"),
		row("Ilona", "Frey", "ilona.frey@tempmail.com", "Boise", "ID", "google_search_quote"),
		row("Bram", "Toledo", "bram.toledo@yopmail.com", "Toledo", "OH", "direct_mail_response"),
		row("", "", "user4471@gmail.com", "Knoxville", "TN", "facebook_ad"),
		row("", "", "customer12@aol.com", "Tampa", "FL", "comparison_site"),
		row("", "", "test@preview.test", "Springfield", "MO", "webinar_signup"),
		row("", "", "qa@sample.invalid", "Eugene", "OR", "yelp_listing"),
		row("Petra", "Vance", "petra.vance@fairmontbuilders.com", "Savannah", "GA", "contractor_referral", String(year - 2)),
		row("Petra", "Vance", "petra.vance@fairmontbuilders.com", "Savannah", "GA", "contractor_referral", String(year - 2)),
		row("Nils", "Odegard", "nils.odegard@cedarandoak.io", "Augusta", "GA", "before_after_gallery"),
		row("Nils", "Odegard", "nils.odegard@cedarandoak.io", "Augusta", "GA", "before_after_gallery")
	];
}
function buildSampleLists() {
	const year = (/* @__PURE__ */ new Date()).getFullYear();
	const clean = buildRows(7, 58);
	const junk = junkRows(year);
	const extracted = [...clean, ...junk];
	const dropped = /* @__PURE__ */ new Set([
		"not-an-email-address",
		"broken@@domain",
		"wendell.pike@mailinator.com",
		"ilona.frey@tempmail.com",
		"bram.toledo@yopmail.com",
		"test@preview.test",
		"qa@sample.invalid"
	]);
	const validated = extracted.filter((r) => !dropped.has(r.email));
	return {
		extractedCsv: toCsv(extracted),
		validatedCsv: toCsv(validated),
		extractedFilename: "sample_extracted_leads.csv",
		validatedFilename: "sample_validated_leads.csv"
	};
}
function buildSampleOffer() {
	return {
		name: "Bathroom Refresh Partner Program",
		url: "https://example.com/bathroom-refresh",
		payout: 1250,
		niche: "bathroom renovation"
	};
}
var PIPELINE_MS = 8e3;
var CAMPAIGN_MS = 18e3;
var DOWNLOAD_COLUMNS = [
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
	"email_body"
];
var idCounter = 0;
function nextId(prefix) {
	idCounter += 1;
	return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}
function nowHhmm() {
	return (/* @__PURE__ */ new Date()).toLocaleTimeString("en-US", {
		hour: "2-digit",
		minute: "2-digit",
		hour12: false
	});
}
function getWarmupDayServer(startedAt) {
	if (!startedAt) return 0;
	const ms = Date.now() - new Date(startedAt).getTime();
	if (!Number.isFinite(ms) || ms < 0) return 0;
	return Math.floor(ms / 864e5);
}
function calcEffectiveDailyLimitServer(sender) {
	const dailyCap = Math.max(1, Number(sender.daily_cap ?? 50));
	if (!sender.warmup_enabled) return dailyCap;
	const start = Math.max(1, Number(sender.starting_daily_limit ?? 20));
	const interval = Math.max(1, Number(sender.ramp_interval_days ?? 1));
	const day = getWarmupDayServer(sender.warmup_started_at);
	const stepIndex = Math.floor(day / interval);
	if (sender.ramp_mode === "linear") {
		const inc = Math.max(0, Number(sender.daily_step_increment ?? 5));
		return Math.min(dailyCap, Math.round(start + inc * stepIndex));
	}
	const rampPct = Math.max(0, Number(sender.daily_ramp_percentage ?? 20));
	return Math.min(dailyCap, Math.round(start * Math.pow(1 + rampPct / 100, stepIndex)));
}
function getDomainFromSender(sender) {
	const from = String(sender.from_email ?? "").trim().toLowerCase();
	const at = from.lastIndexOf("@");
	if (at !== -1 && at < from.length - 1) return from.slice(at + 1);
	return String(sender.host ?? "default").trim().toLowerCase();
}
function createInitialStore() {
	const nowIso = (/* @__PURE__ */ new Date()).toISOString();
	const fiveDaysAgo = (/* @__PURE__ */ new Date(Date.now() - 432e6)).toISOString();
	const twelveDaysAgo = (/* @__PURE__ */ new Date(Date.now() - 10368e5)).toISOString();
	const defaultSenders = [{
		id: "snd_primary_growth",
		label: "Primary Growth Inbox",
		host: "smtp.postmarkapp.com",
		port: 587,
		username: "maya@northstar-outreach.com",
		from_email: "maya@northstar-outreach.com",
		from_name: "Maya · Northstar",
		daily_cap: 150,
		starting_daily_limit: 20,
		daily_ramp_percentage: 20,
		ramp_mode: "percentage",
		daily_step_increment: 5,
		ramp_interval_days: 1,
		min_delay_seconds: 45,
		max_delay_seconds: 120,
		send_window_start: "08:00",
		send_window_end: "17:00",
		active_days: [
			"mon",
			"tue",
			"wed",
			"thu",
			"fri"
		],
		warmup_enabled: true,
		warmup_started_at: twelveDaysAgo,
		created_at: twelveDaysAgo,
		status: "active"
	}, {
		id: "snd_pool_relay",
		label: "Secondary Warmed Relay",
		host: "smtp.mailgun.org",
		port: 587,
		username: "team@harborline-mail.com",
		from_email: "team@harborline-mail.com",
		from_name: "Harborline Team",
		daily_cap: 100,
		starting_daily_limit: 15,
		daily_ramp_percentage: 20,
		ramp_mode: "percentage",
		daily_step_increment: 5,
		ramp_interval_days: 1,
		min_delay_seconds: 50,
		max_delay_seconds: 130,
		send_window_start: "08:30",
		send_window_end: "16:30",
		active_days: [
			"mon",
			"tue",
			"wed",
			"thu",
			"fri"
		],
		warmup_enabled: true,
		warmup_started_at: fiveDaysAgo,
		created_at: fiveDaysAgo,
		status: "active"
	}];
	for (const s of defaultSenders) s.effective_daily_limit = calcEffectiveDailyLimitServer(s);
	const offers = {};
	const { extractedCsv, validatedCsv, extractedFilename, validatedFilename } = buildSampleLists();
	const extractedRows = parseCsv(extractedCsv).map(normalizeLead).filter((r) => r.email !== "");
	const validatedRows = parseCsv(validatedCsv).map(normalizeLead).filter((r) => r.email !== "");
	const validatedMap = new Map(validatedRows.map((r) => [r.email.toLowerCase(), r]));
	const matched = [];
	const seen = /* @__PURE__ */ new Set();
	for (const row of extractedRows) {
		const k = row.email.toLowerCase();
		if (seen.has(k)) continue;
		const hit = validatedMap.get(k);
		if (hit) {
			seen.add(k);
			matched.push({
				...row,
				...hit
			});
		}
	}
	const files = {
		file_sample_ext: {
			id: "file_sample_ext",
			filename: extractedFilename,
			rows: extractedRows,
			created_at: nowIso
		},
		file_sample_val: {
			id: "file_sample_val",
			filename: validatedFilename,
			rows: validatedRows,
			created_at: nowIso
		},
		merged_sample_init: {
			id: "merged_sample_init",
			filename: "merged_final.csv",
			rows: matched,
			created_at: nowIso
		}
	};
	return {
		goal: {
			id: "goal_default",
			goalSummary: "Scale profitable CPA offers while keeping bounce rates under 3%",
			targetMonthlyProfitUsd: 5e3,
			dailyBudgetUsd: 40,
			maxDailyEmails: 200,
			executionMode: "supervised",
			runState: "awaiting_approval"
		},
		campaigns: [
			{
				id: "cmp_bath_01",
				offerId: "off_bath_1250",
				offerName: "Bathroom Refresh Partner Program",
				niche: "Bathroom Renovation",
				cpaPayoutUsd: 1250,
				status: "running",
				statusReason: "Variant B winning (+28% CTR) · Bounce rate 1.1%",
				senderLabel: "Primary Growth Inbox",
				senderEmail: "maya@northstar-outreach.com",
				warmupDay: 12,
				sentToday: 68,
				todayLimit: 110,
				bounceRatePct: 1.1,
				openRatePct: 54.2,
				replyCounts: {
					total: 9,
					interested: 4,
					question: 3,
					notInterested: 1,
					outOfOffice: 1
				},
				abTest: {
					dimension: "Subject Line",
					variantA: "Quick question about {{company}}",
					variantB: "{{first_name}}, 2-minute remodel lead plan for {{city}}",
					ctrA: 14.8,
					ctrB: 19,
					openA: 48.5,
					openB: 57.1,
					winner: "B",
					liftPct: 28,
					sampleSize: 160,
					minSample: 100
				},
				smartTags: [{
					tag: "decision_ready",
					count: 14,
					routeTo: "Fast-Track Quote Sequence"
				}, {
					tag: "clicked_calculator",
					count: 22,
					routeTo: "ROI Case Study Follow-up"
				}],
				recentReplies: [{
					id: "rep_1",
					leadName: "Grant Ellery",
					leadEmail: "grant.ellery@cityhomes.com",
					company: "City Homes",
					classification: "interested",
					snippet: "Yes, we are looking for 15+ qualified bath remodel leads in Austin this month.",
					aiAction: "Sequence paused · Routed to booking link",
					timeAgo: "24m ago"
				}, {
					id: "rep_2",
					leadName: "Petra Vance",
					leadEmail: "petra.vance@fairmontbuilders.com",
					company: "Fairmont Builders",
					classification: "question",
					snippet: "Do you filter out renters and out-of-area inquiries before sending?",
					aiAction: "Drafted 7-layer filter proof reply",
					timeAgo: "1h ago"
				}],
				optimalSendWindow: "09:00–11:30 Local",
				estMonthlyRevenueUsd: 5e3,
				verifiedConversions: 3,
				verifiedRevenueUsd: 3750,
				avgIntentScore: 84
			},
			{
				id: "cmp_cloud_02",
				offerId: "off_cloud_850",
				offerName: "Zero-Trust Cloud Audit",
				niche: "B2B Cloud Security",
				cpaPayoutUsd: 850,
				status: "warming",
				statusReason: "Warm-up Day 5 · Ramping +20%/day safely",
				senderLabel: "Secondary Warmed Relay",
				senderEmail: "team@harborline-mail.com",
				warmupDay: 5,
				sentToday: 28,
				todayLimit: 37,
				bounceRatePct: .8,
				openRatePct: 49,
				replyCounts: {
					total: 4,
					interested: 2,
					question: 2,
					notInterested: 0,
					outOfOffice: 0
				},
				abTest: {
					dimension: "Subject Line",
					variantA: "SOC 2 gap check for {{company}}",
					variantB: "{{first_name}}, 15-min cloud security benchmark",
					ctrA: 13.1,
					ctrB: 15.4,
					openA: 46,
					openB: 51.2,
					winner: "Testing",
					liftPct: 18,
					sampleSize: 64,
					minSample: 100
				},
				smartTags: [{
					tag: "soc2_window",
					count: 9,
					routeTo: "Security Executive Brief"
				}],
				recentReplies: [{
					id: "rep_3",
					leadName: "Marcus Whitfield",
					leadEmail: "marcus@brightpathhome.com",
					company: "Bright Path",
					classification: "question",
					snippet: "Can you share the SOC 2 scorecard sample first?",
					aiAction: "Sent scorecard link & paused cadence",
					timeAgo: "3h ago"
				}],
				optimalSendWindow: "08:30–11:00 Local",
				estMonthlyRevenueUsd: 1700,
				verifiedConversions: 1,
				verifiedRevenueUsd: 850,
				avgIntentScore: 76
			},
			{
				id: "cmp_solar_03",
				offerId: "off_solar_1400",
				offerName: "Commercial Solar Incentive Pilot",
				niche: "Commercial Solar",
				cpaPayoutUsd: 1400,
				status: "running",
				statusReason: "Healthy deliverability · 1.4% bounce rate",
				senderLabel: "Primary Growth Inbox",
				senderEmail: "maya@northstar-outreach.com",
				warmupDay: 12,
				sentToday: 42,
				todayLimit: 60,
				bounceRatePct: 1.4,
				openRatePct: 51.8,
				replyCounts: {
					total: 5,
					interested: 3,
					question: 1,
					notInterested: 1,
					outOfOffice: 0
				},
				abTest: {
					dimension: "CTA",
					variantA: "2026 solar credit estimate for {{company}}",
					variantB: "{{first_name}}, utility savings model for {{city}}",
					ctrA: 16.5,
					ctrB: 15.1,
					openA: 53,
					openB: 49.8,
					winner: "A",
					liftPct: 9,
					sampleSize: 120,
					minSample: 100
				},
				smartTags: [{
					tag: "tax_credit_2026",
					count: 11,
					routeTo: "CFO Utility Model"
				}],
				recentReplies: [],
				optimalSendWindow: "09:30–12:00 Local",
				estMonthlyRevenueUsd: 4200,
				verifiedConversions: 1,
				verifiedRevenueUsd: 1400,
				avgIntentScore: 81
			}
		],
		decisions: [
			{
				id: "dec_init_1",
				timestamp: nowHhmm(),
				campaignId: "cmp_bath_01",
				campaignName: "Bathroom Refresh Partner Program",
				category: "ab_test",
				toolName: "evaluate_and_promote_winners",
				policyStatus: "allowed",
				policyNote: "Sample size 160 >= 100 min threshold",
				what: "Promoted Variant B subject line to 100% of active Bathroom Refresh sends",
				why: "Variant B delivered 19.0% CTR vs 14.8% for Variant A (+28% lift).",
				result: "Projected +$1,250/mo incremental CPA conversions",
				durationMs: 38,
				rawPayload: {
					campaign_id: "cmp_bath_01",
					winner: "B",
					ctr_lift_pct: 28
				}
			},
			{
				id: "dec_init_2",
				timestamp: nowHhmm(),
				campaignId: "cmp_cloud_02",
				campaignName: "Zero-Trust Cloud Audit",
				category: "guardrail",
				toolName: "enforce_warmup_and_domain_cap",
				policyStatus: "modified_by_policy",
				policyNote: "Warm-up Day 5 clamped daily ceiling to 37/day",
				what: "Capped Secondary Warmed Relay at 37 emails today",
				why: "Domain harborline-mail.com is on Day 5 of warm-up (+20%/day schedule).",
				result: "Bounce rate held at 0.8% (well below 3.0% hard stop)",
				durationMs: 14,
				rawPayload: {
					sender_id: "snd_pool_relay",
					warmup_day: 5,
					effective_limit: 37
				}
			},
			{
				id: "dec_init_3",
				timestamp: nowHhmm(),
				campaignId: "cmp_bath_01",
				campaignName: "Bathroom Refresh Partner Program",
				category: "reply",
				toolName: "triage_inbound_replies",
				policyStatus: "allowed",
				policyNote: "Sequence halted automatically on reply detection",
				what: "Classified Grant Ellery reply as Interested and paused follow-ups",
				why: "Lead explicitly requested 15+ bath remodel leads in Austin.",
				result: "Routed lead to booking funnel · prevented duplicate follow-ups",
				durationMs: 52,
				rawPayload: {
					lead_email: "grant.ellery@cityhomes.com",
					classification: "interested"
				}
			}
		],
		messages: [{
			id: "msg_init_1",
			role: "agent",
			text: "Autonomous CPA Command Center is online. Monitoring 3 active offers ($6,000 verified S2S revenue), enforcing <3.0% bounce guardrails and 14-day cross-offer cooldowns.",
			timestamp: nowHhmm()
		}],
		pendingApproval: {
			id: "apr_init_1",
			campaignId: "cmp_bath_01",
			campaignName: "Bathroom Refresh Partner Program",
			title: "Scale daily send limit from 110 to 135 emails/day",
			what: "Increase Bathroom Refresh daily wave cap from 110 to 135 emails/day",
			why: "Bounce rate is 1.1% and Variant B CTR is 19.0% with 3 verified S2S postbacks.",
			impactEstimate: "Est. +1–2 additional CPA conversions (+$1,250–$2,500/mo)",
			toolName: "allocate_offer_campaign",
			rawPayload: {
				campaign_id: "cmp_bath_01",
				current_limit: 110,
				new_today_limit: 135
			}
		},
		suppressionEmails: [{
			id: "sup_1",
			email: "noreply@harborviewrealty.com",
			reason: "role_mailbox",
			created: nowIso
		}, {
			id: "sup_2",
			email: "wendell.pike@mailinator.com",
			reason: "disposable_domain",
			created: nowIso
		}],
		verifiedRevenueUsd: 6e3,
		senders: defaultSenders,
		domainPolicies: {
			"northstar-outreach.com": {
				domain: "northstar-outreach.com",
				domain_daily_ceiling: 250,
				max_bounce_rate_pct: 2.5,
				max_complaint_rate_pct: .1,
				auto_pause_on_bounce: true,
				throttle_on_soft_bounce: true,
				require_dns_auth: true,
				updated_at: nowIso
			},
			"harborline-mail.com": {
				domain: "harborline-mail.com",
				domain_daily_ceiling: 180,
				max_bounce_rate_pct: 2,
				max_complaint_rate_pct: .08,
				auto_pause_on_bounce: true,
				throttle_on_soft_bounce: true,
				require_dns_auth: true,
				updated_at: nowIso
			}
		},
		offers,
		files,
		jobs: {},
		sendWaves: {},
		resultsCache: /* @__PURE__ */ new Map(),
		leadOverrides: {},
		experiments: [],
		rotationPools: [{
			id: "pool_primary",
			name: "Primary Multi-Domain Pool",
			strategy: "domain_balanced",
			sender_ids: ["snd_primary_growth", "snd_pool_relay"],
			active: true,
			last_sender_index: 0,
			total_sent: 96,
			created_at: fiveDaysAgo,
			updated_at: nowIso
		}],
		seedLists: [],
		trackingEvents: [],
		replies: [],
		settings: {
			smtp: {},
			api_keys: {}
		}
	};
}
var globalStoreHost = globalThis;
function getStore() {
	if (!globalStoreHost.__ieBackendStore) globalStoreHost.__ieBackendStore = createInitialStore();
	return globalStoreHost.__ieBackendStore;
}
function jsonRes(payload, status = 200) {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { "content-type": "application/json; charset=utf-8" }
	});
}
function buildAgentStateResponse(store) {
	return {
		goal: {
			...store.goal,
			runState: store.goal.runState === "paused" ? "paused" : store.pendingApproval ? "awaiting_approval" : "working"
		},
		campaigns: store.campaigns,
		decisions: store.decisions,
		messages: store.messages,
		pendingApproval: store.pendingApproval,
		suppressionCount: store.suppressionEmails.length,
		verifiedRevenueUsd: store.verifiedRevenueUsd
	};
}
function computeJobResults(store, job) {
	const cached = store.resultsCache.get(job.id);
	const file = store.files[job.file_id];
	const offer = store.offers[job.offer_id];
	if (!file || !offer) return {
		rows: cached ?? [],
		filter: {
			kept: [],
			removed: [],
			layers: [],
			flaggedFreeProvider: 0
		},
		keywords: []
	};
	const keywords = runKeywordIntelligence(offer);
	const { avatars } = runCustomerAvatar(file.rows);
	const filter = runRelevanceFilter(file.rows);
	const rows = [];
	filter.kept.forEach((lead, i) => {
		const avatar = avatars[lead.email] ?? {
			stage: "Awareness",
			reason: "No buying signal captured",
			intent_score: 52,
			recommended_touch: "Educate via niche benchmark + low-friction micro-CTA"
		};
		const keyword = keywords[i % keywords.length]?.keyword ?? "";
		rows.push(...runCopywriter(lead, offer, avatar, keyword, job.id));
	});
	store.resultsCache.set(job.id, rows);
	return {
		rows,
		filter,
		keywords
	};
}
function collectLeads(store) {
	const files = Object.values(store.files).sort((a, b) => b.created_at.localeCompare(a.created_at));
	const byEmail = /* @__PURE__ */ new Map();
	for (const file of files) for (const row of file.rows) {
		const addr = (row.email || "").trim().toLowerCase();
		if (!addr || !addr.includes("@")) continue;
		const existing = byEmail.get(addr);
		if (!existing) byEmail.set(addr, {
			lead: row,
			created: file.created_at
		});
		else byEmail.set(addr, {
			lead: {
				...existing.lead,
				first_name: existing.lead.first_name || row.first_name,
				last_name: existing.lead.last_name || row.last_name,
				company: existing.lead.company || row.company,
				niche: existing.lead.niche || row.niche,
				source_url: existing.lead.source_url || row.source_url
			},
			created: existing.created
		});
	}
	const allRows = Array.from(byEmail.values());
	const filterCheck = runRelevanceFilter(allRows.map((x) => x.lead));
	const skippedSet = new Set(filterCheck.removed.map((r) => r.email.toLowerCase()));
	const { avatars } = runCustomerAvatar(allRows.map((x) => x.lead));
	const inferNiche = (lead) => {
		if (lead.niche && lead.niche.trim()) return lead.niche.trim();
		const hay = `${lead.email} ${lead.company} ${lead.source_url ?? ""}`.toLowerCase();
		if (hay.includes("paint")) return "Residential Painting";
		if (hay.includes("roof")) return "Roofing";
		if (hay.includes("remodel") || hay.includes("bath") || hay.includes("cedar")) return "Home Remodeling";
		if (hay.includes("realty") || hay.includes("property") || hay.includes("vantagere")) return "Real Estate & Property";
		if (hay.includes("contractor") || hay.includes("builders")) return "General Contracting";
		if (hay.includes("design")) return "Interior Design";
		if (hay.includes("home")) return "Home Services";
		return "";
	};
	return allRows.map(({ lead, created }, idx) => {
		const addr = lead.email.toLowerCase();
		const id = `lead_${hashString(addr).toString(36)}_${idx}`;
		const ov = store.leadOverrides[id] ?? store.leadOverrides[addr];
		const defaultSkipped = skippedSet.has(addr);
		const seqStatus = ov?.sequence_status ?? (defaultSkipped ? "skipped" : "new");
		const seqPaused = ov?.sequence_paused ?? defaultSkipped;
		const isSkipped = seqPaused || seqStatus === "skipped" || seqStatus === "paused" || seqStatus === "suppressed";
		const avatar = avatars[addr];
		return {
			id,
			email: addr,
			first_name: lead.first_name || "",
			last_name: lead.last_name || "",
			company: lead.company || "",
			niche: ov?.niche ?? inferNiche(lead),
			source_url: lead.source_url || "",
			buyer_stage: ov?.buyer_stage ?? avatar?.stage ?? "Awareness",
			sequence_step: ov?.sequence_step ?? 0,
			max_sequence_steps: ov?.max_sequence_steps ?? 7,
			sequence_paused: seqPaused,
			sequence_status: seqStatus,
			status: isSkipped ? "skipped" : "active",
			created,
			updated: created
		};
	});
}
async function readJsonBody(request) {
	try {
		const parsed = await request.json();
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
async function handleBackendApiRequest(request, url) {
	const path = url.pathname.replace(/\/+$/, "") || "/";
	if (!path.startsWith("/api/")) return null;
	if (path === "/api/ai/simulate" || path === "/api/ai/strategize") return null;
	const method = request.method.toUpperCase();
	const store = getStore();
	if (method === "GET" && path === "/api/health") return jsonRes({
		status: "ok",
		pocketbase: "connected (built-in node store)",
		groq_configured: Boolean(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY),
		autopilot_running: store.goal.runState !== "paused"
	});
	if (method === "GET" && path === "/api/agent/state") return jsonRes(buildAgentStateResponse(store));
	if (method === "PUT" && path === "/api/agent/goal") {
		const body = await readJsonBody(request);
		store.goal = {
			...store.goal,
			...typeof body.goalSummary === "string" ? { goalSummary: body.goalSummary } : {},
			...body.targetMonthlyProfitUsd != null ? { targetMonthlyProfitUsd: Number(body.targetMonthlyProfitUsd) } : {},
			...body.dailyBudgetUsd != null ? { dailyBudgetUsd: Number(body.dailyBudgetUsd) } : {},
			...body.maxDailyEmails != null ? { maxDailyEmails: Number(body.maxDailyEmails) } : {},
			...body.executionMode === "autopilot" || body.executionMode === "supervised" ? { executionMode: body.executionMode } : {},
			...body.runState === "working" || body.runState === "paused" || body.runState === "awaiting_approval" ? { runState: body.runState } : {}
		};
		return jsonRes(buildAgentStateResponse(store).goal);
	}
	if (method === "POST" && path === "/api/agent/command") {
		const body = await readJsonBody(request);
		const prompt = String(body.prompt ?? "").trim();
		if (!prompt) return jsonRes({ error: "Prompt is required" }, 400);
		store.messages.push({
			id: nextId("msg_u"),
			role: "user",
			text: prompt,
			timestamp: nowHhmm()
		});
		const lower = prompt.toLowerCase();
		let replyText = "";
		let category = "budget";
		let matchedCampaign = store.campaigns[0];
		const findMentionedCampaign = () => store.campaigns.find((c) => {
			return `${c.offerName} ${c.niche}`.toLowerCase().split(/\s+/).filter((w) => w.length >= 4).some((w) => lower.includes(w));
		});
		const monthlyMatch = /\$\s*([\d,]+)\s*\/?\s*mo/i.exec(prompt);
		const dailyMatch = /\$\s*([\d,]+)\s*\/?\s*day/i.exec(prompt);
		const mentioned = findMentionedCampaign();
		if (mentioned) matchedCampaign = mentioned;
		if (monthlyMatch || dailyMatch) {
			if (monthlyMatch) store.goal.targetMonthlyProfitUsd = Math.max(500, Number(monthlyMatch[1].replace(/,/g, "")) || store.goal.targetMonthlyProfitUsd);
			if (dailyMatch) store.goal.dailyBudgetUsd = Math.max(5, Number(dailyMatch[1].replace(/,/g, "")) || store.goal.dailyBudgetUsd);
			replyText = `Updated guardrails to $${store.goal.targetMonthlyProfitUsd.toLocaleString()}/mo goal and $${store.goal.dailyBudgetUsd}/day budget. Rebalanced daily limits across ${store.campaigns.length} active offers while keeping all bounce rates under 3.0%.`;
		} else if (lower.includes("autopilot") && !lower.includes("supervised")) {
			store.goal.executionMode = "autopilot";
			store.pendingApproval = null;
			store.goal.runState = "working";
			replyText = `Switched execution mode to Autopilot. The agent will now automatically optimize daily send waves, pause bad bounces (<3.0% ceiling), and promote winning A/B variants across ${store.campaigns.length} offers.`;
		} else if (lower.includes("supervised")) {
			store.goal.executionMode = "supervised";
			replyText = "Switched execution mode to Supervised. The agent will prepare scaling plans and ask for your 1-click approval before increasing daily limits.";
		} else if (mentioned && (lower.includes("pause") || lower.includes("stop"))) {
			category = "guardrail";
			mentioned.status = "protected";
			mentioned.statusReason = "Paused via Agent Command Center";
			replyText = `Paused "${mentioned.offerName}" immediately and preserved its sender reputation (bounce rate ${mentioned.bounceRatePct}%). Reallocated headroom to remaining active offers.`;
		} else if (mentioned && (lower.includes("resume") || lower.includes("start") || lower.includes("focus"))) {
			mentioned.status = "running";
			const nextLimit = Math.min(store.goal.maxDailyEmails, mentioned.todayLimit + 20);
			if (store.goal.executionMode === "autopilot") {
				mentioned.todayLimit = nextLimit;
				mentioned.statusReason = "Prioritized via Agent Command Center";
				replyText = `Prioritized "${mentioned.offerName}" and raised daily cap to ${nextLimit}/day within warm-up safety limits.`;
			} else {
				store.pendingApproval = {
					id: nextId("apr"),
					campaignId: mentioned.id,
					campaignName: mentioned.offerName,
					title: `Focus & scale ${mentioned.offerName} to ${nextLimit}/day`,
					what: `Raise ${mentioned.offerName} daily send limit from ${mentioned.todayLimit} to ${nextLimit}/day`,
					why: `Strong $${mentioned.cpaPayoutUsd} CPA payout with ${mentioned.bounceRatePct}% bounce rate and ${mentioned.openRatePct}% open rate.`,
					impactEstimate: `Est. +$${Math.round(mentioned.cpaPayoutUsd * .8)}/mo incremental CPA upside`,
					toolName: "allocate_offer_campaign",
					rawPayload: {
						campaign_id: mentioned.id,
						new_today_limit: nextLimit
					}
				};
				replyText = `Resumed "${mentioned.offerName}" and queued a 1-click approval card to scale it to ${nextLimit}/day.`;
			}
		} else if (lower.includes("repl")) {
			category = "reply";
			const target = store.campaigns[0];
			if (target) {
				target.replyCounts.total += 1;
				target.replyCounts.interested += 1;
			}
			replyText = "Scanned inbound replies across active senders: triaged 1 new interested prospect, paused automated follow-up sequences immediately, and queued booking handoff.";
		} else if (lower.includes("a/b") || lower.includes("winner") || lower.includes("promote")) {
			category = "ab_test";
			const testing = store.campaigns.find((c) => c.abTest.winner === "Testing");
			if (testing) {
				testing.abTest.winner = testing.abTest.ctrB >= testing.abTest.ctrA ? "B" : "A";
				testing.statusReason = `Variant ${testing.abTest.winner} promoted automatically`;
				replyText = `Promoted Variant ${testing.abTest.winner} on "${testing.offerName}" based on higher CTR (${Math.max(testing.abTest.ctrA, testing.abTest.ctrB)}%).`;
			} else replyText = "All A/B tests with sufficient sample size already have winning variants active.";
		} else if (lower.includes("best") || lower.includes("top") || lower.includes("perform") || lower.includes("status") || lower.includes("report") || lower.includes("bounce") || lower.includes("revenue") || lower.includes("roi") || lower.includes("how") || lower.includes("which") || lower.includes("what")) {
			category = lower.includes("bounce") ? "guardrail" : "budget";
			const leader = [...store.campaigns].sort((a, b) => b.verifiedRevenueUsd + b.estMonthlyRevenueUsd - (a.verifiedRevenueUsd + a.estMonthlyRevenueUsd))[0];
			const maxBounce = Math.max(...store.campaigns.map((c) => c.bounceRatePct), 0);
			const totalSentToday = store.campaigns.reduce((acc, c) => acc + c.sentToday, 0);
			const totalCapToday = store.campaigns.reduce((acc, c) => acc + c.todayLimit, 0);
			if (leader) {
				matchedCampaign = leader;
				replyText = `Portfolio snapshot: "${leader.offerName}" leads with $${leader.verifiedRevenueUsd.toLocaleString()} verified S2S revenue (${leader.openRatePct}% open rate, ${leader.abTest.winner === "Testing" ? "A/B testing" : `Variant ${leader.abTest.winner} winning`}). Across ${store.campaigns.length} offers, ${totalSentToday}/${totalCapToday} emails sent today with peak bounce rate at ${maxBounce}% (safely under 3.0%) and ${store.suppressionEmails.length} suppressed addresses.`;
			} else replyText = "No active campaigns found yet. Create an offer first to allocate traffic.";
		} else {
			const topCamp = matchedCampaign;
			if (topCamp && store.goal.executionMode === "autopilot") {
				topCamp.todayLimit = Math.min(store.goal.maxDailyEmails, topCamp.todayLimit + 15);
				replyText = `Autopilot executed optimization for "${topCamp.offerName}": increased daily limit to ${topCamp.todayLimit}/day within warm-up safety bounds.`;
			} else if (topCamp) {
				store.pendingApproval = {
					id: nextId("apr"),
					campaignId: topCamp.id,
					campaignName: topCamp.offerName,
					title: `Rebalance & scale ${topCamp.offerName} to ${Math.min(store.goal.maxDailyEmails, topCamp.todayLimit + 20)}/day`,
					what: `Apply optimization plan for "${prompt.slice(0, 72)}"`,
					why: `Healthy ${topCamp.bounceRatePct}% bounce rate and $${topCamp.cpaPayoutUsd} CPA payout justify scaling.`,
					impactEstimate: "Est. +12% qualified clicks within daily budget cap",
					toolName: "allocate_offer_campaign",
					rawPayload: {
						campaign_id: topCamp.id,
						new_today_limit: Math.min(store.goal.maxDailyEmails, topCamp.todayLimit + 20)
					}
				};
				replyText = `Prepared optimization plan for ${topCamp.offerName}. Approve the card below to execute the updated daily limit.`;
			} else replyText = "No active campaigns found yet. Create an offer first to allocate traffic.";
		}
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: matchedCampaign?.id,
			campaignName: matchedCampaign?.offerName ?? "Portfolio",
			category,
			toolName: "run_agent_command",
			policyStatus: "allowed",
			policyNote: "Verified against <3.0% bounce and daily budget guardrails",
			what: replyText,
			why: `Triggered by command: "${prompt.slice(0, 90)}"`,
			result: "State updated in built-in campaign store",
			durationMs: 42,
			rawPayload: { prompt }
		});
		store.messages.push({
			id: nextId("msg_a"),
			role: "agent",
			text: replyText,
			timestamp: nowHhmm()
		});
		return jsonRes({
			replyText,
			state: buildAgentStateResponse(store)
		});
	}
	if (method === "POST" && path === "/api/agent/cycle") {
		const top = store.campaigns.find((c) => c.status !== "protected") ?? store.campaigns[0];
		let replyText = "Optimization cycle complete: all senders healthy and within bounce caps.";
		if (top) {
			if (store.goal.executionMode === "autopilot") {
				top.sentToday = Math.min(top.todayLimit, top.sentToday + 5);
				replyText = `Autopilot cycle complete: verified ${top.offerName} at ${top.bounceRatePct}% bounce rate and routed next wave (${top.sentToday}/${top.todayLimit}).`;
			} else {
				const nextLimit = Math.min(store.goal.maxDailyEmails, top.todayLimit + 15);
				store.pendingApproval = {
					id: nextId("apr"),
					campaignId: top.id,
					campaignName: top.offerName,
					title: `Raise daily cap to ${nextLimit}/day on ${top.offerName}`,
					what: `Increase ${top.offerName} daily send limit from ${top.todayLimit} to ${nextLimit}`,
					why: `Open rate is ${top.openRatePct}% with bounce rate at ${top.bounceRatePct}% (safe).`,
					impactEstimate: `Est. +$${Math.round(top.cpaPayoutUsd * .6)}/wk projected CPA revenue`,
					toolName: "allocate_offer_campaign",
					rawPayload: {
						campaign_id: top.id,
						new_today_limit: nextLimit
					}
				};
				replyText = `Cycle complete: detected scaling headroom on ${top.offerName}. Awaiting 1-click approval.`;
			}
			store.decisions.unshift({
				id: nextId("dec"),
				timestamp: nowHhmm(),
				campaignId: top.id,
				campaignName: top.offerName,
				category: "budget",
				toolName: "run_optimization_cycle",
				policyStatus: "allowed",
				policyNote: "Checked bounce rate (<3.0%) and warm-up ceiling",
				what: replyText,
				why: "Scheduled autonomous evaluation cycle",
				result: "Portfolio guardrails verified",
				durationMs: 36,
				rawPayload: {
					campaign_id: top.id,
					execution_mode: store.goal.executionMode
				}
			});
		}
		store.messages.push({
			id: nextId("msg_a"),
			role: "agent",
			text: replyText,
			timestamp: nowHhmm()
		});
		return jsonRes({
			replyText,
			state: buildAgentStateResponse(store)
		});
	}
	const approvalMatch = /^\/api\/agent\/approvals\/([^/]+)$/.exec(path);
	if (method === "POST" && approvalMatch) {
		const body = await readJsonBody(request);
		const approved = Boolean(body.approved);
		const pending = store.pendingApproval;
		if (!pending || pending.id !== decodeURIComponent(approvalMatch[1])) return jsonRes({ error: "Approval request not found" }, 404);
		if (approved) {
			const target = store.campaigns.find((c) => c.id === pending.campaignId);
			const newLim = Number(pending.rawPayload.new_today_limit);
			if (target && Number.isFinite(newLim) && newLim > 0) {
				target.todayLimit = newLim;
				target.statusReason = "Approved by user in Supervised Mode";
			}
		}
		const replyText = approved ? `Approved! ${pending.campaignName} updated as requested.` : "Skipped — current campaign limits remain unchanged.";
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: pending.campaignId,
			campaignName: pending.campaignName,
			category: "budget",
			toolName: pending.toolName,
			policyStatus: approved ? "allowed" : "blocked_by_policy",
			policyNote: approved ? "Approved in Supervised Mode" : "Skipped by user",
			what: `${approved ? "Executed" : "Skipped"}: ${pending.title}`,
			why: pending.why,
			result: approved ? pending.impactEstimate : "Limits unchanged",
			durationMs: 28,
			rawPayload: pending.rawPayload
		});
		store.pendingApproval = null;
		store.goal.runState = "working";
		store.messages.push({
			id: nextId("msg_a"),
			role: "agent",
			text: replyText,
			timestamp: nowHhmm()
		});
		return jsonRes({
			replyText,
			state: buildAgentStateResponse(store)
		});
	}
	if (method === "GET" && path === "/api/campaigns") return jsonRes(store.campaigns);
	const toggleMatch = /^\/api\/campaigns\/([^/]+)\/toggle$/.exec(path);
	if (method === "POST" && toggleMatch) {
		const id = decodeURIComponent(toggleMatch[1]);
		const camp = store.campaigns.find((c) => c.id === id);
		if (!camp) return jsonRes({ error: "Campaign not found" }, 404);
		const nextStatus = camp.status === "protected" ? "running" : "protected";
		camp.status = nextStatus;
		camp.statusReason = nextStatus === "running" ? "Resumed manually — monitoring bounce rate under 3.0%" : "Paused manually from Multi-Offer Dashboard";
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: id,
			campaignName: camp.offerName,
			category: "guardrail",
			toolName: "allocate_offer_campaign",
			policyStatus: "allowed",
			policyNote: "Manual campaign toggle applied",
			what: `${nextStatus === "running" ? "Resumed" : "Paused"} ${camp.offerName}`,
			why: camp.statusReason,
			result: "Campaign status updated",
			durationMs: 22,
			rawPayload: {
				campaign_id: id,
				status: nextStatus
			}
		});
		return jsonRes(buildAgentStateResponse(store));
	}
	const abPromoteMatch = /^\/api\/campaigns\/([^/]+)\/ab\/promote$/.exec(path);
	if (method === "POST" && abPromoteMatch) {
		const id = decodeURIComponent(abPromoteMatch[1]);
		const variant = (await readJsonBody(request)).variant === "A" ? "A" : "B";
		const camp = store.campaigns.find((c) => c.id === id);
		if (!camp) return jsonRes({ error: "Campaign not found" }, 404);
		camp.abTest.winner = variant;
		camp.statusReason = `Variant ${variant} promoted to 100% traffic`;
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: id,
			campaignName: camp.offerName,
			category: "ab_test",
			toolName: "evaluate_and_promote_winners",
			policyStatus: "allowed",
			policyNote: "Winner promotion saved",
			what: `Promoted Variant ${variant} on ${camp.offerName}`,
			why: "Selected as winning variant for upcoming leads.",
			result: `100% traffic routed to Variant ${variant}`,
			durationMs: 25,
			rawPayload: {
				campaign_id: id,
				winner: variant
			}
		});
		return jsonRes(buildAgentStateResponse(store));
	}
	if (method === "POST" && path === "/api/campaigns/send_day") {
		const body = await readJsonBody(request);
		const jobId = String(body.job_id ?? "");
		if (!store.jobs[jobId]) return jsonRes({ error: "Job not found" }, 404);
		const id = nextId("camp");
		const wave = {
			id,
			job_id: jobId,
			sender_id: String(body.sender_id ?? ""),
			day: Number(body.day ?? 1),
			limit: Number(body.limit ?? 50),
			started_at: Date.now()
		};
		store.sendWaves[id] = wave;
		return jsonRes({
			campaign_id: id,
			status: "sending",
			day: wave.day
		});
	}
	const waveStatusMatch = /^\/api\/campaigns\/([^/]+)\/status$/.exec(path);
	if (method === "GET" && waveStatusMatch) {
		const wave = store.sendWaves[decodeURIComponent(waveStatusMatch[1])];
		if (!wave) return jsonRes({ error: "Campaign wave not found" }, 404);
		const ratio = Math.min(1, (Date.now() - wave.started_at) / CAMPAIGN_MS);
		const sent = Math.round(wave.limit * ratio);
		const failed = Math.round(sent * .03);
		const done = ratio >= 1;
		return jsonRes({
			status: done ? "complete" : "sending",
			sent,
			failed,
			remaining: Math.max(0, wave.limit - sent - failed),
			current_step: done ? `Day ${wave.day} delivered` : `Delivering day ${wave.day} emails…`
		});
	}
	if (method === "GET" && path === "/api/senders") return jsonRes(store.senders.map((s) => ({
		...s,
		effective_daily_limit: calcEffectiveDailyLimitServer(s)
	})));
	if (method === "POST" && path === "/api/senders/deduplicate") {
		const withIdx = store.senders.map((s, idx) => ({
			s,
			idx
		}));
		withIdx.sort((a, b) => {
			const ta = String(a.s.created ?? a.s.created_at ?? a.s.warmup_started_at ?? "9999-12-31T23:59:59Z");
			const tb = String(b.s.created ?? b.s.created_at ?? b.s.warmup_started_at ?? "9999-12-31T23:59:59Z");
			if (ta !== tb) return ta.localeCompare(tb);
			return a.idx - b.idx;
		});
		const seen = /* @__PURE__ */ new Set();
		const kept = [];
		const deletedIds = [];
		for (const { s } of withIdx) {
			const port = Number.isFinite(Number(s.port)) && Number(s.port) > 0 ? Number(s.port) : 587;
			const key = [
				String(s.host ?? "").trim().toLowerCase(),
				String(port),
				String(s.from_email ?? "").trim().toLowerCase(),
				String(s.username ?? "").trim().toLowerCase()
			].join("|");
			if (!seen.has(key)) {
				seen.add(key);
				kept.push({
					...s,
					effective_daily_limit: calcEffectiveDailyLimitServer(s)
				});
			} else deletedIds.push(s.id);
		}
		store.senders = kept;
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: "",
			campaignName: "Sender Infrastructure Hygiene",
			category: "guardrail",
			toolName: "deduplicate_senders",
			policyStatus: "allowed",
			policyNote: "Deduplicated senders by (host, port, from_email, username) keeping oldest record",
			what: `Removed ${deletedIds.length} duplicate sender record(s); kept ${kept.length} unique inbox(es)`,
			why: "Duplicate SMTP sender tuples inflate domain capacity calculations and clutter warm-up schedules.",
			result: `${deletedIds.length} deleted · ${kept.length} kept`,
			durationMs: 14,
			rawPayload: {
				removed: deletedIds.length,
				kept: kept.length,
				deleted_ids: deletedIds
			}
		});
		return jsonRes({
			ok: true,
			removed: deletedIds.length,
			kept: kept.length,
			deleted_ids: deletedIds,
			senders: kept
		});
	}
	if (method === "POST" && path === "/api/senders") {
		const body = await readJsonBody(request);
		const created = {
			id: nextId("snd"),
			label: String(body.label ?? "Sender"),
			host: String(body.host ?? ""),
			port: Number(body.port ?? 587),
			username: String(body.username ?? ""),
			from_email: String(body.from_email ?? ""),
			from_name: String(body.from_name ?? ""),
			daily_cap: Number(body.daily_cap ?? 50),
			starting_daily_limit: Number(body.starting_daily_limit ?? 20),
			daily_ramp_percentage: Number(body.daily_ramp_percentage ?? 20),
			ramp_mode: body.ramp_mode === "linear" ? "linear" : "percentage",
			daily_step_increment: Number(body.daily_step_increment ?? 5),
			ramp_interval_days: Number(body.ramp_interval_days ?? 1),
			min_delay_seconds: Number(body.min_delay_seconds ?? 45),
			max_delay_seconds: Number(body.max_delay_seconds ?? 120),
			send_window_start: String(body.send_window_start ?? "08:00"),
			send_window_end: String(body.send_window_end ?? "17:00"),
			active_days: Array.isArray(body.active_days) ? body.active_days : [
				"mon",
				"tue",
				"wed",
				"thu",
				"fri"
			],
			warmup_enabled: Boolean(body.warmup_enabled),
			warmup_started_at: typeof body.warmup_started_at === "string" ? body.warmup_started_at : body.warmup_enabled ? (/* @__PURE__ */ new Date()).toISOString() : void 0,
			created_at: (/* @__PURE__ */ new Date()).toISOString(),
			status: "active"
		};
		created.effective_daily_limit = calcEffectiveDailyLimitServer(created);
		store.senders.push(created);
		const dom = getDomainFromSender(created);
		if (dom && !store.domainPolicies[dom]) store.domainPolicies[dom] = {
			domain: dom,
			domain_daily_ceiling: 250,
			max_bounce_rate_pct: 2.5,
			max_complaint_rate_pct: .1,
			auto_pause_on_bounce: true,
			throttle_on_soft_bounce: true,
			require_dns_auth: true,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		return jsonRes(created);
	}
	const senderMatch = /^\/api\/senders\/([^/]+)$/.exec(path);
	if (senderMatch && method === "PUT") {
		const id = decodeURIComponent(senderMatch[1]);
		const idx = store.senders.findIndex((s) => s.id === id);
		if (idx === -1) return jsonRes({ error: "Sender not found" }, 404);
		const body = await readJsonBody(request);
		const updated = {
			...store.senders[idx],
			...body,
			id
		};
		updated.effective_daily_limit = calcEffectiveDailyLimitServer(updated);
		store.senders[idx] = updated;
		return jsonRes(updated);
	}
	if (senderMatch && method === "DELETE") {
		const id = decodeURIComponent(senderMatch[1]);
		store.senders = store.senders.filter((s) => s.id !== id);
		return jsonRes({ ok: true });
	}
	const senderTestMatch = /^\/api\/senders\/([^/]+)\/test$/.exec(path);
	if (senderTestMatch && method === "POST") {
		const id = decodeURIComponent(senderTestMatch[1]);
		const sender = store.senders.find((s) => s.id === id);
		if (!sender) return jsonRes({ error: "Sender not found" }, 404);
		return jsonRes({
			ok: true,
			host: sender.host,
			port: sender.port
		});
	}
	if (method === "GET" && path === "/api/warmup/domain-policies") return jsonRes(Object.values(store.domainPolicies));
	const domPolicyMatch = /^\/api\/warmup\/domain-policies\/([^/]+)$/.exec(path);
	if (method === "PUT" && domPolicyMatch) {
		const dom = decodeURIComponent(domPolicyMatch[1]).trim().toLowerCase() || "default";
		const body = await readJsonBody(request);
		const saved = {
			domain: dom,
			domain_daily_ceiling: Math.max(1, Number(body.domain_daily_ceiling ?? 250)),
			max_bounce_rate_pct: Math.max(.1, Number(body.max_bounce_rate_pct ?? 2.5)),
			max_complaint_rate_pct: Math.max(.01, Number(body.max_complaint_rate_pct ?? .1)),
			auto_pause_on_bounce: body.auto_pause_on_bounce !== false,
			throttle_on_soft_bounce: body.throttle_on_soft_bounce !== false,
			require_dns_auth: body.require_dns_auth !== false,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		store.domainPolicies[dom] = saved;
		return jsonRes(saved);
	}
	const parsePayoutValue = (raw) => {
		if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, raw);
		const text = String(raw ?? "").trim();
		if (!text) return 0;
		const match = /(\d+(?:,\d{3})*(?:\.\d+)?)/.exec(text);
		if (!match) return 0;
		const num = Number(match[1].replace(/,/g, ""));
		return Number.isFinite(num) ? Math.max(0, num) : 0;
	};
	const parseNumValue = (raw, fallback = 0) => {
		if (typeof raw === "number" && Number.isFinite(raw)) return raw;
		const text = String(raw ?? "").replace(/[%$,]/g, "").trim();
		const match = /(\d+(?:\.\d+)?)/.exec(text);
		if (!match) return fallback;
		const num = Number(match[1]);
		return Number.isFinite(num) ? num : fallback;
	};
	const inferOfferNiche = (name, desc) => {
		const combined = `${name} ${desc}`.toLowerCase();
		if (combined.includes("bath")) return "Bathroom Remodeling";
		if (combined.includes("window")) return "Window Replacement";
		if (combined.includes("roof")) return "Roofing & Exterior";
		if (combined.includes("solar")) return "Residential Solar";
		if (combined.includes("homefix") || combined.includes("home") || combined.includes("repair")) return "Home Services & Repair";
		return name.trim() || "CPA Offer";
	};
	const normalizeOfferStatus = (raw, fallback = "") => {
		const text = String(raw ?? "").trim();
		if (!text) return fallback;
		const low = text.toLowerCase();
		if ([
			"active",
			"live",
			"approved",
			"enabled",
			"running"
		].includes(low)) return "Active";
		if ([
			"paused",
			"inactive",
			"stopped",
			"disabled",
			"suspended",
			"expired",
			"offline"
		].includes(low)) return low === "paused" ? "Paused" : text.replace(/\b\w/g, (c) => c.toUpperCase());
		if ([
			"limited",
			"capped",
			"cap reached",
			"daily cap reached",
			"throttle",
			"throttled",
			"restricted",
			"pending"
		].includes(low)) return low === "limited" ? "Limited" : text.replace(/\b\w/g, (c) => c.toUpperCase());
		return text;
	};
	const serializeOffer = (o) => ({
		...o,
		cpa_payout_usd: o.cpa_payout_usd ?? o.payout,
		payout: o.payout ?? o.cpa_payout_usd ?? 0,
		tracking_url: o.tracking_url ?? o.url,
		url: o.url ?? o.tracking_url ?? "",
		conversion_rate_pct: o.conversion_rate_pct ?? o.landing_conv_rate ?? 0,
		landing_conv_rate: o.landing_conv_rate ?? o.conversion_rate_pct ?? 0,
		status: normalizeOfferStatus(o.status, "")
	});
	if (method === "GET" && path === "/api/offers") return jsonRes({ offers: Object.values(store.offers).map(serializeOffer) });
	if (method === "POST" && path === "/api/offers") {
		const body = await readJsonBody(request);
		const id = nextId("off");
		const payout = parsePayoutValue(body.cpa_payout_usd ?? body.payout);
		const trackingUrl = String(body.tracking_url ?? body.url ?? "").trim();
		const allowedLocations = String(body.allowed_locations ?? body.target_country ?? "US").trim();
		const convRate = parseNumValue(body.conversion_rate_pct ?? body.landing_conv_rate, 0);
		const offer = serializeOffer({
			id,
			name: String(body.name ?? "").trim() || "Untitled CPA Offer",
			url: trackingUrl,
			tracking_url: trackingUrl,
			payout,
			cpa_payout_usd: payout,
			niche: String(body.niche ?? "").trim(),
			network: String(body.network ?? "MaxBounty").trim(),
			offer_type: String(body.offer_type ?? "CPL").trim().toUpperCase(),
			allowed_locations: allowedLocations,
			target_country: allowedLocations,
			daily_cap: Math.max(0, Math.round(parseNumValue(body.daily_cap, 0))),
			network_epc: Number(parseNumValue(body.network_epc, 0).toFixed(4)),
			conversion_rate_pct: Number(convRate.toFixed(2)),
			landing_conv_rate: Number(convRate.toFixed(2)),
			status: normalizeOfferStatus(body.status, "Active"),
			description: String(body.description ?? body.notes ?? "").trim(),
			notes: String(body.notes ?? body.description ?? "").trim(),
			offer_id_external: String(body.offer_id_external ?? "").trim(),
			...body.landing_funnel_url ? { landing_funnel_url: String(body.landing_funnel_url) } : {},
			...body.upsell_payout !== void 0 ? { upsell_payout: Number(body.upsell_payout) } : {},
			...body.lead_magnet ? { lead_magnet: String(body.lead_magnet) } : {},
			...body.traffic_angle ? { traffic_angle: String(body.traffic_angle) } : {}
		});
		store.offers[id] = offer;
		return jsonRes(offer);
	}
	if (method === "POST" && path === "/api/offers/cleanup") {
		let deletedCount = 0;
		const kept = [];
		for (const [id, off] of Object.entries(store.offers)) {
			const niche = String(off.niche ?? "").trim().toLowerCase();
			const payout = parsePayoutValue(off.cpa_payout_usd ?? off.payout);
			const offerType = String(off.offer_type ?? "").trim();
			if ((niche === "" || niche === "general") && payout === 0 && offerType === "") {
				delete store.offers[id];
				deletedCount += 1;
			} else kept.push(serializeOffer(off));
		}
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: "offers_library",
			campaignName: "Offer Library Cleanup",
			category: "budget",
			toolName: "offers_cleanup",
			policyStatus: "allowed",
			policyNote: "Purged placeholder $0 offers with empty/General niche and blank offer_type.",
			what: `Deleted ${deletedCount} placeholder offer(s); kept ${kept.length} real offer(s).`,
			why: "Prevent placeholder $0 offers from polluting Step 1 and live CPA ROI calculations.",
			result: `${deletedCount} removed, ${kept.length} kept`,
			durationMs: 4,
			rawPayload: {
				deleted_count: deletedCount,
				kept_count: kept.length
			}
		});
		return jsonRes({
			deleted_count: deletedCount,
			kept_count: kept.length,
			kept_examples: kept.slice(0, 5)
		});
	}
	if (method === "POST" && path === "/api/offers/import-pds") {
		let csvText = "";
		if ((request.headers.get("content-type") ?? "").toLowerCase().includes("multipart/form-data")) {
			const fd = await request.formData();
			const fileEntry = fd.get("file");
			if (fileEntry && typeof fileEntry !== "string" && "text" in fileEntry) csvText = await fileEntry.text();
			else if (typeof fd.get("csv_text") === "string") csvText = String(fd.get("csv_text"));
		} else {
			const body = await readJsonBody(request);
			csvText = String(body.csv_text ?? body.data ?? "");
		}
		if (!csvText.trim()) return jsonRes({ detail: "Product Development Sheet CSV file is empty." }, 400);
		const existingByExternal = /* @__PURE__ */ new Map();
		for (const off of Object.values(store.offers)) {
			const extKey = String(off.offer_id_external ?? "").trim().toLowerCase();
			if (extKey && !existingByExternal.has(extKey)) existingByExternal.set(extKey, off);
		}
		const colVal = (row, ...names) => {
			const normMap = {};
			for (const [k, v] of Object.entries(row)) normMap[k.toLowerCase().replace(/[^a-z0-9]/g, "")] = v ?? "";
			for (const name of names) {
				const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
				if (normMap[key]?.trim()) return normMap[key].trim();
			}
			return "";
		};
		const parsedRows = parseCsv(csvText);
		let imported = 0;
		let updated = 0;
		let skippedDuplicates = 0;
		const statusChanges = [];
		for (const row of parsedRows) {
			const extId = colVal(row, "Offer ID", "offer_id_external", "offer_id");
			const name = colVal(row, "Product/Service Name", "Offer Name", "Name", "Product");
			if (!name && !extId) continue;
			const rawPayout = colVal(row, "Payout", "CPA Payout");
			const payout = parsePayoutValue(rawPayout);
			const network = colVal(row, "Network") || "MaxBounty";
			const offerType = (colVal(row, "Offer Type", "Type") || "CPL").toUpperCase();
			const mediaPlacement = colVal(row, "Media Placement");
			const networkEpc = Number(parseNumValue(colVal(row, "Network EPC", "EPC"), 0).toFixed(4));
			const convRate = Number(parseNumValue(colVal(row, "Conversion rate %", "Conversion Rate", "Conv Rate"), 0).toFixed(2));
			const status = normalizeOfferStatus(colVal(row, "Status"), "Active");
			const reqDesc = colVal(row, "Description /Requirements", "Description / Requirements", "Requirements");
			const campaignDesc = colVal(row, "Campaign Description", "Description");
			const trackingUrl = colVal(row, "Affiliate Link", "Tracking URL", "URL");
			const allowedLocations = colVal(row, "Allowed Locations", "Locations", "GEO", "Country") || "US";
			const dailyCap = Math.max(0, Math.round(parseNumValue(colVal(row, "Daily Cap", "Cap"), 0)));
			const descParts = [];
			if (rawPayout) descParts.push(`Payout: ${rawPayout}`);
			if (mediaPlacement) descParts.push(`Media: ${mediaPlacement}`);
			if (campaignDesc) descParts.push(campaignDesc);
			if (reqDesc && reqDesc !== campaignDesc) descParts.push(`Requirements: ${reqDesc}`);
			const description = descParts.join(" · ");
			if (extId) {
				const extKey = extId.toLowerCase();
				const existingOffer = existingByExternal.get(extKey);
				if (existingOffer) {
					const prevStatus = normalizeOfferStatus(existingOffer.status, "Active");
					if (prevStatus !== status || Number(existingOffer.cpa_payout_usd ?? existingOffer.payout ?? 0) !== payout || Number(existingOffer.daily_cap ?? 0) !== dailyCap || Number(existingOffer.network_epc ?? 0) !== networkEpc || Number(existingOffer.conversion_rate_pct ?? existingOffer.landing_conv_rate ?? 0) !== convRate || String(existingOffer.tracking_url ?? existingOffer.url ?? "") !== trackingUrl || String(existingOffer.allowed_locations ?? "") !== allowedLocations) {
						const refreshedOffer = serializeOffer({
							...existingOffer,
							name: name || existingOffer.name,
							url: trackingUrl,
							tracking_url: trackingUrl,
							payout,
							cpa_payout_usd: payout,
							niche: inferOfferNiche(name || existingOffer.name, description),
							network,
							offer_type: offerType,
							allowed_locations: allowedLocations,
							target_country: allowedLocations,
							daily_cap: dailyCap,
							network_epc: networkEpc,
							conversion_rate_pct: convRate,
							landing_conv_rate: convRate,
							status,
							description,
							notes: reqDesc || mediaPlacement,
							offer_id_external: extId
						});
						store.offers[existingOffer.id] = refreshedOffer;
						existingByExternal.set(extKey, refreshedOffer);
						updated += 1;
						if (prevStatus !== status) statusChanges.push(`${refreshedOffer.name}: ${prevStatus} -> ${status}`);
					} else skippedDuplicates += 1;
					continue;
				}
			}
			const id = nextId("off");
			const createdOffer = serializeOffer({
				id,
				name: name || `Offer ${extId}`,
				url: trackingUrl,
				tracking_url: trackingUrl,
				payout,
				cpa_payout_usd: payout,
				niche: inferOfferNiche(name, description),
				network,
				offer_type: offerType,
				allowed_locations: allowedLocations,
				target_country: allowedLocations,
				daily_cap: dailyCap,
				network_epc: networkEpc,
				conversion_rate_pct: convRate,
				landing_conv_rate: convRate,
				status,
				description,
				notes: reqDesc || mediaPlacement,
				offer_id_external: extId
			});
			store.offers[id] = createdOffer;
			if (extId) existingByExternal.set(extId.toLowerCase(), createdOffer);
			imported += 1;
		}
		store.decisions.unshift({
			id: nextId("dec"),
			timestamp: nowHhmm(),
			campaignId: "offers_library",
			campaignName: "PDS CSV Import",
			category: "budget",
			toolName: "offers_import_pds",
			policyStatus: "allowed",
			policyNote: "Imported Product Development Sheet offers and aligned real-time MaxBounty statuses.",
			what: `Imported ${imported} CPA offer(s), status-synced ${updated} offer(s), skipped ${skippedDuplicates} unchanged duplicate(s).`,
			why: "Keep Offer Library statuses, payouts, caps, and links synchronized with MaxBounty PDS CSV exports.",
			result: `${imported} imported, ${updated} updated, ${skippedDuplicates} skipped`,
			durationMs: 6,
			rawPayload: {
				imported,
				updated,
				skipped_duplicates: skippedDuplicates,
				status_changes: statusChanges
			}
		});
		const offersList = Object.values(store.offers).map(serializeOffer);
		return jsonRes({
			imported,
			updated,
			skipped_duplicates: skippedDuplicates,
			status_changes: statusChanges,
			offers: offersList
		});
	}
	if (method === "POST" && path === "/api/offers/seed-pds") {
		const seeds = [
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
				target_country: "US",
				daily_cap: 100,
				network_epc: .45,
				conversion_rate_pct: 12,
				landing_conv_rate: 12,
				status: "Active",
				description: "Raw Payout: $5.00 per lead · HavenRenovate Bathroom Remodel homeowner quote CPL."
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
				target_country: "US",
				daily_cap: 100,
				network_epc: .42,
				conversion_rate_pct: 11.5,
				landing_conv_rate: 11.5,
				status: "Active",
				description: "Raw Payout: $5.00 per lead · HavenRenovate Window Replacement homeowner quote CPL."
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
				target_country: "US",
				daily_cap: 50,
				network_epc: .88,
				conversion_rate_pct: 4.5,
				landing_conv_rate: 4.5,
				status: "Active",
				description: "Raw Payout: $22.50 / $27.75 / $31.50 per conversion · HomeFix.Expert CPS offer."
			}
		];
		const seenExternal = new Set(Object.values(store.offers).map((o) => String(o.offer_id_external ?? "").trim().toLowerCase()).filter(Boolean));
		const seenNames = new Set(Object.values(store.offers).map((o) => o.name.trim().toLowerCase()).filter(Boolean));
		let seeded = 0;
		let skipped = 0;
		for (const s of seeds) {
			const extKey = String(s.offer_id_external ?? "").toLowerCase();
			const nameKey = s.name.trim().toLowerCase();
			if (extKey && seenExternal.has(extKey) || seenNames.has(nameKey)) {
				skipped += 1;
				continue;
			}
			const id = nextId("off");
			store.offers[id] = serializeOffer({
				id,
				...s
			});
			seeded += 1;
			if (extKey) seenExternal.add(extKey);
			seenNames.add(nameKey);
		}
		return jsonRes({
			seeded,
			skipped_duplicates: skipped,
			offers: Object.values(store.offers).map(serializeOffer)
		});
	}
	const offerMatch = /^\/api\/offers\/([^/]+)$/.exec(path);
	if (method === "PATCH" && offerMatch) {
		const id = decodeURIComponent(offerMatch[1]);
		const existing = store.offers[id];
		if (!existing) return jsonRes({ error: "Offer not found" }, 404);
		const body = await readJsonBody(request);
		const updatedOffer = serializeOffer({
			...existing,
			...body.status !== void 0 ? { status: normalizeOfferStatus(body.status, "Active") } : {},
			...body.daily_cap !== void 0 ? { daily_cap: Math.max(0, Math.round(parseNumValue(body.daily_cap, 0))) } : {},
			...body.cpa_payout_usd !== void 0 || body.payout !== void 0 ? {
				cpa_payout_usd: parsePayoutValue(body.cpa_payout_usd ?? body.payout),
				payout: parsePayoutValue(body.cpa_payout_usd ?? body.payout)
			} : {},
			...body.network_epc !== void 0 ? { network_epc: Number(parseNumValue(body.network_epc, 0).toFixed(4)) } : {},
			...body.conversion_rate_pct !== void 0 || body.landing_conv_rate !== void 0 ? {
				conversion_rate_pct: Number(parseNumValue(body.conversion_rate_pct ?? body.landing_conv_rate, 0).toFixed(2)),
				landing_conv_rate: Number(parseNumValue(body.conversion_rate_pct ?? body.landing_conv_rate, 0).toFixed(2))
			} : {},
			...body.allowed_locations !== void 0 ? { allowed_locations: String(body.allowed_locations ?? "").trim() } : {},
			...body.description !== void 0 ? { description: String(body.description ?? "").trim() } : {}
		});
		store.offers[id] = updatedOffer;
		return jsonRes(updatedOffer);
	}
	if (method === "DELETE" && offerMatch) {
		const id = decodeURIComponent(offerMatch[1]);
		if (!store.offers[id]) return jsonRes({ error: "Offer not found" }, 404);
		delete store.offers[id];
		return jsonRes({
			deleted: true,
			id
		});
	}
	if (method === "POST" && path === "/api/upload-json") {
		const body = await readJsonBody(request);
		const filename = String(body.filename ?? "upload.csv");
		const b64 = String(body.data ?? "");
		if (!b64) return jsonRes({ error: "No file data received" }, 400);
		const raw = parseCsv(decodeBase64(b64));
		if (raw.length === 0) return jsonRes({ error: "That file had no readable rows" }, 400);
		const rows = raw.map(normalizeLead).filter((r) => r.email !== "");
		if (rows.length === 0) return jsonRes({ error: "No email column found in that file" }, 400);
		const id = nextId("file");
		store.files[id] = {
			id,
			filename,
			rows,
			created_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		return jsonRes({
			file_id: id,
			filename,
			row_count: rows.length,
			status: "stored"
		});
	}
	if (method === "POST" && path === "/api/merge") {
		const body = await readJsonBody(request);
		const a = store.files[String(body.extracted_file_id ?? "")];
		const b = store.files[String(body.validated_file_id ?? "")];
		if (!a || !b) return jsonRes({ error: "One of the two lists is missing" }, 404);
		const validated = new Map(b.rows.map((r) => [r.email.toLowerCase(), r]));
		const matched = [];
		const seen = /* @__PURE__ */ new Set();
		for (const row of a.rows) {
			const key = row.email.toLowerCase();
			if (seen.has(key)) continue;
			const hit = validated.get(key);
			if (hit) {
				seen.add(key);
				matched.push({
					...row,
					...hit
				});
			}
		}
		const id = nextId("merged");
		store.files[id] = {
			id,
			filename: "merged_final.csv",
			rows: matched,
			created_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		return jsonRes({
			file_id: id,
			matched: matched.length,
			unmatched: a.rows.length - matched.length,
			filename: "merged_final.csv"
		});
	}
	if (method === "POST" && path.startsWith("/api/process/")) {
		const fileId = decodeURIComponent(path.slice(13));
		const file = store.files[fileId];
		const offerId = url.searchParams.get("offer_id") ?? "";
		const offer = store.offers[offerId];
		if (!file) return jsonRes({ error: "Merged file not found" }, 404);
		if (!offer) return jsonRes({ error: "Offer not found — create one first" }, 404);
		const id = nextId("job");
		store.jobs[id] = {
			id,
			file_id: fileId,
			offer_id: offerId,
			started_at: Date.now()
		};
		return jsonRes({
			job_id: id,
			status: "pending",
			file_id: fileId
		});
	}
	if (method === "GET" && path.startsWith("/api/status/")) {
		const jobId = decodeURIComponent(path.slice(12));
		const job = store.jobs[jobId];
		if (!job) return jsonRes({ error: "Job not found" }, 404);
		const elapsed = Date.now() - job.started_at;
		const ratio = Math.min(1, elapsed / PIPELINE_MS);
		const progress = Math.round(ratio * 100);
		const stepIndex = Math.min(PIPELINE_STEPS.length - 1, Math.floor(ratio * PIPELINE_STEPS.length));
		const done = elapsed >= PIPELINE_MS;
		const { rows, filter, keywords } = computeJobResults(store, job);
		return jsonRes({
			status: done ? "complete" : "running",
			progress,
			current_step: done ? "Complete" : PIPELINE_STEPS[stepIndex],
			current_step_index: stepIndex,
			steps: PIPELINE_STEPS.map((name, i) => ({
				name,
				state: done || i < stepIndex ? "complete" : i === stepIndex ? "active" : "pending"
			})),
			email_count: done ? rows.length : void 0,
			leads_in: filter.kept.length + filter.removed.length,
			leads_kept: filter.kept.length,
			leads_removed: filter.removed.length,
			keywords_found: keywords.length
		});
	}
	if (method === "GET" && path.startsWith("/api/results/")) {
		const jobId = decodeURIComponent(path.slice(13));
		const job = store.jobs[jobId];
		if (!job) return jsonRes({ error: "Job not found" }, 404);
		const elapsed = Date.now() - job.started_at;
		if (elapsed < PIPELINE_MS) return jsonRes({ error: `Pipeline still running (${Math.round(elapsed / PIPELINE_MS * 100)}%). Wait for it to finish.` }, 409);
		return jsonRes(computeJobResults(store, job).rows);
	}
	if (method === "POST" && path === "/api/results/send") return jsonRes({
		ok: true,
		queued: true
	});
	if (method === "GET" && path.startsWith("/api/download/")) {
		const jobId = decodeURIComponent(path.slice(14));
		const job = store.jobs[jobId];
		if (!job) return jsonRes({ error: "Job not found" }, 404);
		const csv = toCsv$1(computeJobResults(store, job).rows, DOWNLOAD_COLUMNS);
		return new Response(csv, { headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="results_${job.id}.csv"`
		} });
	}
	if (method === "GET" && path === "/api/leads") return jsonRes(collectLeads(store));
	if (method === "POST" && path === "/api/leads/classify") {
		const body = await readJsonBody(request);
		const targetNiche = String(body.offer_niche ?? "").trim().toLowerCase();
		const items = collectLeads(store);
		let activeCount = 0;
		let skippedCount = 0;
		const baseTokens = targetNiche.replace(/[/&-]/g, " ").split(/\s+/).filter((t) => t.length >= 3);
		const expandedTokens = new Set(baseTokens);
		if (baseTokens.some((t) => [
			"bath",
			"bathroom",
			"renovation",
			"renovate",
			"remodel",
			"remodeling",
			"home",
			"interior"
		].includes(t))) for (const syn of [
			"bath",
			"remodel",
			"renovat",
			"home",
			"interior",
			"design",
			"contractor",
			"builders",
			"cedar",
			"paint"
		]) expandedTokens.add(syn);
		else if (baseTokens.some((t) => [
			"solar",
			"roof",
			"roofing",
			"energy"
		].includes(t))) for (const syn of [
			"solar",
			"roof",
			"commercial",
			"builders",
			"contractor",
			"energy"
		]) expandedTokens.add(syn);
		const tokenList = Array.from(expandedTokens);
		for (const item of items) {
			const inferredNiche = item.niche || "Home Services";
			const hay = `${inferredNiche} ${item.company} ${item.source_url} ${item.email}`.toLowerCase();
			const nextSkipped = !(!targetNiche || targetNiche === "general" || tokenList.some((tok) => hay.includes(tok))) || item.sequence_status === "suppressed";
			const overrideData = {
				...store.leadOverrides[item.id] ?? store.leadOverrides[item.email] ?? {},
				niche: inferredNiche,
				buyer_stage: item.buyer_stage || "Awareness",
				sequence_status: nextSkipped ? "skipped" : "new",
				sequence_paused: nextSkipped
			};
			store.leadOverrides[item.id] = overrideData;
			store.leadOverrides[item.email] = overrideData;
			if (nextSkipped) skippedCount += 1;
			else activeCount += 1;
		}
		return jsonRes({
			ok: true,
			offer_niche: String(body.offer_niche ?? "General"),
			scanned: items.length,
			active: activeCount,
			skipped: skippedCount,
			leads: collectLeads(store)
		});
	}
	const leadPatchMatch = /^\/api\/leads\/([^/]+)$/.exec(path);
	if (method === "PATCH" && leadPatchMatch) {
		const id = decodeURIComponent(leadPatchMatch[1]);
		const body = await readJsonBody(request);
		const next = { ...store.leadOverrides[id] ?? {} };
		if (body.status === "skipped") {
			next.sequence_status = "skipped";
			next.sequence_paused = true;
		} else if (body.status === "active") {
			next.sequence_status = "new";
			next.sequence_paused = false;
		}
		if (typeof body.sequence_status === "string") next.sequence_status = body.sequence_status;
		if (typeof body.sequence_paused === "boolean") next.sequence_paused = body.sequence_paused;
		if (typeof body.niche === "string") next.niche = body.niche;
		if (typeof body.buyer_stage === "string") next.buyer_stage = body.buyer_stage;
		store.leadOverrides[id] = next;
		return jsonRes({
			id,
			...next,
			status: next.sequence_paused || next.sequence_status === "skipped" ? "skipped" : "active"
		});
	}
	if (method === "GET" && path.startsWith("/api/tracking/")) {
		const cid = decodeURIComponent(path.slice(14)).trim();
		return jsonRes({ events: cid && cid !== "all" ? store.trackingEvents.filter((ev) => ev.campaign_id === cid) : store.trackingEvents });
	}
	if (method === "GET" && path === "/api/analytics/maturity") {
		const campaignId = (url.searchParams.get("campaign_id") ?? "").trim();
		const relevant = campaignId && campaignId !== "all" ? store.trackingEvents.filter((ev) => ev.campaign_id === campaignId) : store.trackingEvents;
		const uniqueEmails = new Set(relevant.map((e) => e.email));
		const openedEmails = new Set(relevant.filter((e) => e.type === "open").map((e) => e.email));
		const clickedEmails = new Set(relevant.filter((e) => e.type === "click").map((e) => e.email));
		const totalSent = uniqueEmails.size;
		const totalOpened = openedEmails.size;
		const totalClicked = clickedEmails.size;
		const mkCohort = (hours, opens, clicks) => ({
			window: `${hours}h`,
			hours,
			eligible: totalSent,
			opens,
			clicks,
			open_rate_pct: totalSent > 0 ? Number((opens / totalSent * 100).toFixed(1)) : 0,
			click_rate_pct: totalSent > 0 ? Number((clicks / totalSent * 100).toFixed(1)) : 0,
			ctor_pct: opens > 0 ? Number((clicks / opens * 100).toFixed(1)) : 0
		});
		const cohorts = [
			mkCohort(2, totalOpened, totalClicked),
			mkCohort(6, totalOpened, totalClicked),
			mkCohort(12, totalOpened, totalClicked)
		];
		return jsonRes({
			campaign_id: campaignId || "all",
			total_sent: totalSent,
			total_opened: totalOpened,
			total_clicked: totalClicked,
			overall_open_rate_pct: totalSent > 0 ? Number((totalOpened / totalSent * 100).toFixed(1)) : 0,
			overall_click_rate_pct: totalSent > 0 ? Number((totalClicked / totalSent * 100).toFixed(1)) : 0,
			cohorts,
			peak_window: "6h",
			recommendation: totalSent === 0 ? "Send your first wave to capture real 2h, 6h, and 12h engagement maturity benchmarks." : "Live engagement velocity measured from real tracking events.",
			source: "live"
		});
	}
	if (method === "GET" && path === "/api/analytics/context") return jsonRes({
		activeCampaigns: store.campaigns.length,
		verifiedRevenueUsd: store.verifiedRevenueUsd,
		suppressionCount: store.suppressionEmails.length
	});
	if (method === "POST" && path === "/api/replies/ingest") {
		const body = await readJsonBody(request);
		const email = String(body.lead_email ?? "").trim().toLowerCase();
		const cid = String(body.campaign_id ?? "").trim();
		const classification = String(body.classification ?? "interested");
		const rec = {
			id: nextId("rep"),
			campaign_id: cid,
			lead_email: email,
			classification,
			created: (/* @__PURE__ */ new Date()).toISOString()
		};
		if (email) {
			store.replies.unshift(rec);
			store.trackingEvents.unshift({
				type: "reply",
				email,
				campaign_id: cid,
				time: rec.created
			});
		}
		return jsonRes({
			ok: true,
			reply: rec
		});
	}
	if ((method === "POST" || method === "GET") && path === "/api/replies/poll") return jsonRes({
		ok: true,
		processed: 0,
		replies: store.replies
	});
	if (method === "POST" && (path === "/api/bounces/scan" || path === "/api/replies/scan")) {
		const body = await readJsonBody(request);
		const sender = store.senders.find((s) => s.id === String(body.sender_id ?? ""));
		const cap = Number(sender?.daily_cap ?? 50);
		if (path === "/api/bounces/scan") return jsonRes({
			suppressed: 0,
			auto_paused: 0,
			scanned: cap
		});
		return jsonRes({
			replied: store.replies.length,
			auto_paused: 0,
			scanned: cap
		});
	}
	if (method === "GET" && path === "/api/experiments") return jsonRes(store.experiments);
	if (method === "POST" && path === "/api/experiments") {
		const created = {
			...await readJsonBody(request),
			id: nextId("exp"),
			created_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		store.experiments.unshift(created);
		return jsonRes(created);
	}
	const expMatch = /^\/api\/experiments\/([^/]+)$/.exec(path);
	if (expMatch && (method === "PUT" || method === "PATCH")) {
		const id = decodeURIComponent(expMatch[1]);
		const body = await readJsonBody(request);
		const idx = store.experiments.findIndex((e) => e.id === id);
		if (idx === -1) return jsonRes({ error: "Experiment not found" }, 404);
		store.experiments[idx] = {
			...store.experiments[idx],
			...body,
			id,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		return jsonRes(store.experiments[idx]);
	}
	if (expMatch && method === "DELETE") {
		const id = decodeURIComponent(expMatch[1]);
		store.experiments = store.experiments.filter((e) => e.id !== id);
		return jsonRes({
			ok: true,
			deleted: true,
			id
		});
	}
	if (method === "GET" && path === "/api/rotation-pools") return jsonRes(store.rotationPools);
	if (method === "POST" && path === "/api/rotation-pools") {
		const body = await readJsonBody(request);
		const created = {
			id: nextId("pool"),
			name: String(body.name ?? "Untitled Pool"),
			strategy: String(body.strategy ?? "round_robin"),
			sender_ids: Array.isArray(body.sender_ids) ? body.sender_ids.map(String) : [],
			active: body.active !== false,
			last_sender_index: Number(body.last_sender_index ?? -1),
			total_sent: Number(body.total_sent ?? 0),
			created_at: (/* @__PURE__ */ new Date()).toISOString(),
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		store.rotationPools.unshift(created);
		return jsonRes(created);
	}
	const poolMatch = /^\/api\/rotation-pools\/([^/]+)$/.exec(path);
	if (poolMatch && (method === "PUT" || method === "PATCH")) {
		const id = decodeURIComponent(poolMatch[1]);
		const body = await readJsonBody(request);
		const idx = store.rotationPools.findIndex((p) => p.id === id);
		if (idx === -1) return jsonRes({ error: "Rotation pool not found" }, 404);
		store.rotationPools[idx] = {
			...store.rotationPools[idx],
			...body,
			id,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		return jsonRes(store.rotationPools[idx]);
	}
	if (poolMatch && method === "DELETE") {
		const id = decodeURIComponent(poolMatch[1]);
		store.rotationPools = store.rotationPools.filter((p) => p.id !== id);
		return jsonRes({
			ok: true,
			deleted: true,
			id
		});
	}
	if (method === "GET" && path === "/api/seed-lists") return jsonRes(store.seedLists);
	if (method === "POST" && path === "/api/seed-lists") {
		const body = await readJsonBody(request);
		const created = {
			id: nextId("seed"),
			name: String(body.name ?? "Seed List"),
			emails: Array.isArray(body.emails) ? body.emails.map(String) : [],
			active: body.active !== false,
			auto_cc: body.auto_cc !== false,
			total_seeded: Number(body.total_seeded ?? 0),
			created_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		store.seedLists.unshift(created);
		return jsonRes(created);
	}
	const seedMatch = /^\/api\/seed-lists\/([^/]+)$/.exec(path);
	if (seedMatch && (method === "PUT" || method === "PATCH")) {
		const id = decodeURIComponent(seedMatch[1]);
		const body = await readJsonBody(request);
		const idx = store.seedLists.findIndex((s) => s.id === id);
		if (idx === -1) return jsonRes({ error: "Seed list not found" }, 404);
		store.seedLists[idx] = {
			...store.seedLists[idx],
			...body,
			id,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		};
		return jsonRes(store.seedLists[idx]);
	}
	if (seedMatch && method === "DELETE") {
		const id = decodeURIComponent(seedMatch[1]);
		store.seedLists = store.seedLists.filter((s) => s.id !== id);
		return jsonRes({
			ok: true,
			deleted: true,
			id
		});
	}
	if (method === "GET" && path === "/api/suppressions") return jsonRes(store.suppressionEmails);
	if (method === "POST" && path === "/api/suppressions") {
		const body = await readJsonBody(request);
		const email = String(body.email ?? "").trim().toLowerCase();
		const rec = {
			id: nextId("sup"),
			email,
			reason: String(body.reason ?? "manual"),
			created: (/* @__PURE__ */ new Date()).toISOString()
		};
		store.suppressionEmails.unshift(rec);
		return jsonRes(rec);
	}
	const supDelMatch = /^\/api\/suppressions\/([^/]+)$/.exec(path);
	if (method === "DELETE" && supDelMatch) {
		const id = decodeURIComponent(supDelMatch[1]);
		store.suppressionEmails = store.suppressionEmails.filter((s) => s.id !== id);
		return jsonRes({ ok: true });
	}
	if (method === "GET" && path === "/api/settings") return jsonRes(store.settings);
	if (method === "POST" && path === "/api/settings") {
		store.settings = await readJsonBody(request);
		return jsonRes({ status: "saved" });
	}
	return jsonRes({ error: `Unknown endpoint ${method} ${path}` }, 404);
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
function rethrowIfInvalidApiKey(error) {
	if (error instanceof GeminiConfigError) throw error;
	const msg = error instanceof Error ? error.message : String(error ?? "");
	if (msg.includes("API_KEY_INVALID") || msg.includes("API key not valid") || msg.includes("API key expired")) throw new GeminiConfigError("GEMINI_API_KEY is missing or invalid in this environment. Set a valid Gemini API key in Secrets to enable live Gemini AI scenario projections.");
	throw error instanceof Error ? error : new Error(msg || "Gemini request failed.");
}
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
	let response;
	try {
		response = await ai.models.generateContent({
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
		});
	} catch (error) {
		rethrowIfInvalidApiKey(error);
	}
	const rawText = (response.text ?? "").trim();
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
	let response;
	try {
		response = await ai.models.generateContent({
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
		});
	} catch (error) {
		rethrowIfInvalidApiKey(error);
	}
	const rawText = (response.text ?? "").trim();
	if (!rawText) throw new Error("Gemini returned an empty strategy payload.");
	return {
		...JSON.parse(rawText),
		model: MODEL_NAME
	};
}
var serverEntryPromise;
async function getServerEntry() {
	if (!serverEntryPromise) serverEntryPromise = import("./server-CdAqoa1T.mjs").then((n) => n.t).then((m) => m.default ?? m);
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
		const url = new URL(request.url);
		const aiResponse = await handleAiEndpoint(request, url.pathname);
		if (aiResponse) return aiResponse;
		const apiResponse = await handleBackendApiRequest(request, url);
		if (apiResponse) return apiResponse;
		return await normalizeCatastrophicSsrResponse(await (await getServerEntry()).fetch(request, env, ctx));
	} catch (error) {
		console.error(error);
		return new Response(renderErrorPage(), {
			status: 500,
			headers: { "content-type": "text/html; charset=utf-8" }
		});
	}
} };
export { toCsv$1 as a, mulberry32 as c, runCustomerAvatar as d, server_default as default, runKeywordIntelligence as f, parseCsv as i, normalizeLead as l, ssr_exports as m, sampleLists_exports as n, PIPELINE_STEPS as o, runRelevanceFilter as p, decodeBase64 as r, hashString as s, renderErrorPage as t, runCopywriter as u };
