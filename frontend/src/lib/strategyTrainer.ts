import { appendActivityLog } from "./activityLog";
import { appendLearningLog, type LearningCategory } from "./agentIntelligence";
import { parseCsv } from "./demo/csv";

export type TrainingSourceFormat = "csv" | "json" | "case_study" | "markdown";

export interface ExtractedPattern {
  id: string;
  category: LearningCategory;
  patternName: string;
  finding: string;
  optimizationRule: string;
  benchmarkMetric: string;
  confidencePct: number;
}

export interface TrainingMetricsSnapshot {
  avgOpenRate?: number;
  avgCtr?: number;
  avgCvr?: number;
  avgRoiPct?: number;
  topSubjectHook?: string;
}

export interface TrainingContextEntry {
  id: string;
  title: string;
  sourceName: string;
  format: TrainingSourceFormat;
  niche: string;
  category: LearningCategory;
  uploadedAt: string;
  active: boolean;
  recordCount: number;
  summary: string;
  metricsSnapshot: TrainingMetricsSnapshot;
  patterns: ExtractedPattern[];
  rawExcerpt: string;
  rawContent?: string;
}

export interface ActiveStrategySummary {
  activeDatasets: number;
  totalDatasets: number;
  totalPatterns: number;
  topCategories: LearningCategory[];
  topPatterns: ExtractedPattern[];
  contextBrief: string;
}

export interface SampleTrainingTemplate {
  id: string;
  label: string;
  title: string;
  sourceName: string;
  format: TrainingSourceFormat;
  niche: string;
  category: LearningCategory;
  rawText: string;
}

const STORAGE_KEY = "ie_strategy_trainer_v1";
const EVENT_NAME = "ie:strategy-trainer-updated";

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

const DEFAULT_TRAINING_CONTEXTS: TrainingContextEntry[] = [
  {
    id: "trn_baseline_remodel",
    title: "Q3 Home Remodel High-Ticket Case Study",
    sourceName: "q3-home-remodel-winners.csv",
    format: "csv",
    niche: "Home Renovation ($1,250 CPA)",
    category: "Personalization",
    uploadedAt: hoursAgoIso(14),
    active: true,
    recordCount: 48,
    summary:
      "Analyzed 48 winning outreach cohorts across regional remodeling contractors. Localized project-year openings + calculator funnel CTAs lifted booked estimates by 2.3x.",
    metricsSnapshot: {
      avgOpenRate: 46.8,
      avgCtr: 11.4,
      avgCvr: 6.2,
      avgRoiPct: 410,
      topSubjectHook: "{{first_name}}, 2-min {{city}} remodel capacity check",
    },
    patterns: [
      {
        id: "pat_remodel_1",
        category: "Personalization",
        patternName: "Local Corridor + Project Year Hook",
        finding:
          "Emails referencing city corridor and past permit/build year achieved 46.8% open rate vs 28.1% generic templates.",
        optimizationRule:
          "Always inject {{city}} and project-history icebreaker in Touch 1 & Touch 3.",
        benchmarkMetric: "+18.7% open lift",
        confidencePct: 94,
      },
      {
        id: "pat_remodel_2",
        category: "Funnel CRO",
        patternName: "Calculator Lead Magnet Pre-Frame",
        finding:
          "Routing clicks to an instant cost estimator page increased form completion CVR from 3.4% to 6.2%.",
        optimizationRule:
          "Bind CTA anchor directly to landing_funnel_url estimator step instead of homepage.",
        benchmarkMetric: "6.2% landing CVR",
        confidencePct: 91,
      },
    ],
    rawExcerpt:
      "segment,subject_hook,open_rate,ctr,cvr,roi_pct\nMetro Remodelers,{{first_name}} 2-min {{city}} remodel capacity check,48.2,12.1,6.8,440",
  },
  {
    id: "trn_baseline_b2b",
    title: "B2B SaaS & Solar Deliverability Playbook",
    sourceName: "deliverability-and-ab-audit.md",
    format: "markdown",
    niche: "B2B Services & Commercial Solar",
    category: "Deliverability",
    uploadedAt: hoursAgoIso(36),
    active: true,
    recordCount: 12,
    summary:
      "Post-mortem across 12 outbound sprints showing strict role-inbox exclusion and Tuesday–Thursday morning pacing kept hard bounces below 0.8%.",
    metricsSnapshot: {
      avgOpenRate: 43.2,
      avgCtr: 8.9,
      avgCvr: 4.9,
      avgRoiPct: 335,
      topSubjectHook: "Quick question on {{company}}'s Q4 pipeline",
    },
    patterns: [
      {
        id: "pat_b2b_1",
        category: "Deliverability",
        patternName: "Role-Address Quarantine Gate",
        finding:
          "Filtering info@, support@, and sales@ before SMTP dispatch reduced bounce incidents by 78%.",
        optimizationRule: "Enforce role-prefix exclusion prior to sender pool cap allocation.",
        benchmarkMetric: "<0.8% bounce rate",
        confidencePct: 96,
      },
      {
        id: "pat_b2b_2",
        category: "Subject A/B",
        patternName: "Short Question Subject Ceiling",
        finding:
          "Subject lines under 7 words phrased as peer questions outperformed benefit-heavy headlines by +34% CTR.",
        optimizationRule:
          "Constrain Variant A/B tests to <= 7 words and lead with {{company}} context.",
        benchmarkMetric: "+34% CTR lift",
        confidencePct: 89,
      },
    ],
    rawExcerpt:
      "Suppress info@ and sales@ addresses before warmup waves. Peer question subject lines under 7 words outperformed long benefit pitches by +34% CTR.",
  },
];

export const SAMPLE_TRAINING_TEMPLATES: SampleTrainingTemplate[] = [
  {
    id: "tpl_solar_csv",
    label: "Commercial Solar CSV (Historical)",
    title: "Commercial Solar Q4 Outbound Dataset",
    sourceName: "commercial-solar-q4-history.csv",
    format: "csv",
    niche: "Commercial Solar ($1,400 CPA)",
    category: "Revenue Routing",
    rawText: [
      "segment,subject_line,send_window,open_rate,ctr,conversion_rate,roi_pct,notes",
      'Warehouse Owners,"{{company}} roof kW savings check",Tue 09:30,49.4,13.2,7.1,485,"Calculator funnel + utility rebate hook"',
      'Logistics Hubs,"Quick question on {{city}} solar audit",Wed 10:15,47.1,11.8,6.4,430,"Peer case study + 48h audit offer"',
      'Cold Storage,"Lower {{company}} peak kWh load by 28%",Thu 09:00,44.8,10.5,5.8,390,"Upsell maintenance retainer attached"',
      'Retail Plazas,"Energy offset estimate for {{company}}",Mon 15:30,31.2,4.9,2.3,165,"Generic Monday afternoon send underperformed"',
    ].join("\n"),
  },
  {
    id: "tpl_cro_case_study",
    label: "Funnel CRO Case Study (Notes)",
    title: "Dental & MedSpa Lead Magnet Split Case Study",
    sourceName: "medspa-funnel-case-study.md",
    format: "case_study",
    niche: "Healthcare & MedSpa CPA",
    category: "Funnel CRO",
    rawText: `Case Study: Shifting Cold Email CTAs from "Book a 30-Min Call" to "Instant Patient Demand Calculator"
- Cohort: 1,420 verified practice owners across TX, FL, and AZ.
- Result: Open rate held steady at 44.5%, while Click-Through Rate jumped from 4.8% to 11.9% (+148% relative lift).
- Funnel Conversion Rate (CVR): Dedicated 2-step quiz funnel converted 19.4% of visitors vs 5.1% on main website, generating $2,180 average LTV and 425% ROI.
- Key Optimization Technique: Use micro-commitment CTAs in Touch 1, inject local competitor benchmark in Touch 3, and auto-pause sequence on any positive reply or calendar click.`,
  },
  {
    id: "tpl_json_telemetry",
    label: "A/B Subject Telemetry (JSON)",
    title: "Winning Subject & Warmup Cohort Export",
    sourceName: "ab-subject-winners.json",
    format: "json",
    niche: "B2B FinTech & Cloud Security",
    category: "Subject A/B",
    rawText: JSON.stringify(
      {
        campaign_group: "Cloud Security Q3",
        niche: "B2B Cloud Security ($850 CPA)",
        records: [
          {
            variant: "Curiosity Peer Question",
            subject: "{{first_name}}, quick SOC2 gap check for {{company}}?",
            open_rate: 51.2,
            ctr: 12.6,
            conversion_rate: 6.5,
            roi_pct: 460,
          },
          {
            variant: "Direct Benchmark Metric",
            subject: "How 14 {{city}} teams cut vendor risk by 41%",
            open_rate: 45.9,
            ctr: 10.1,
            conversion_rate: 5.2,
            roi_pct: 375,
          },
        ],
        recommendations: [
          "Promote curiosity peer question variants once sample sends reach 50+ with >= 1.5% CTR delta.",
          "Limit daily new-inbox warmup volume to 45 sends/day until bounce rate stays under 1.0%.",
        ],
      },
      null,
      2,
    ),
  },
];

function emitTrainerUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

export function getTrainingContexts(): TrainingContextEntry[] {
  if (typeof window === "undefined") return DEFAULT_TRAINING_CONTEXTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_TRAINING_CONTEXTS));
      return DEFAULT_TRAINING_CONTEXTS;
    }
    const parsed = JSON.parse(raw) as TrainingContextEntry[];
    return Array.isArray(parsed) ? parsed : DEFAULT_TRAINING_CONTEXTS;
  } catch {
    return DEFAULT_TRAINING_CONTEXTS;
  }
}

export function saveTrainingContexts(entries: TrainingContextEntry[]): TrainingContextEntry[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      emitTrainerUpdated();
    } catch {
      // ignore storage errors
    }
  }
  return entries;
}

export function subscribeStrategyTrainer(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}

export function detectFormatFromFilename(filename: string): TrainingSourceFormat {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "markdown";
  return "case_study";
}

function parseNumericMetric(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/[%,$\s]/g, "");
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

function avgOf(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Number((sum / values.length).toFixed(1));
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === cand);
    if (found && found[1] !== "" && found[1] !== undefined && found[1] !== null) {
      return found[1];
    }
  }
  return undefined;
}

function inferCategoryFromText(text: string, fallback: LearningCategory): LearningCategory {
  const lower = text.toLowerCase();
  if (lower.includes("subject") || lower.includes("a/b") || lower.includes("split")) {
    return "Subject A/B";
  }
  if (
    lower.includes("bounce") ||
    lower.includes("deliverability") ||
    lower.includes("warmup") ||
    lower.includes("smtp") ||
    lower.includes("inbox")
  ) {
    return "Deliverability";
  }
  if (
    lower.includes("landing") ||
    lower.includes("funnel") ||
    lower.includes("cvr") ||
    lower.includes("calculator") ||
    lower.includes("lead magnet") ||
    lower.includes("upsell")
  ) {
    return "Funnel CRO";
  }
  if (
    lower.includes("icebreaker") ||
    lower.includes("personaliz") ||
    lower.includes("token") ||
    lower.includes("city") ||
    lower.includes("first_name")
  ) {
    return "Personalization";
  }
  if (lower.includes("roi") || lower.includes("cpa") || lower.includes("payout")) {
    return "Revenue Routing";
  }
  return fallback;
}

function makePatternId(prefix: string, idx: number): string {
  return `pat_${prefix}_${Date.now().toString(36)}_${idx}`;
}

function extractFromRecords(
  rows: Record<string, unknown>[],
  defaultCategory: LearningCategory,
  niche: string,
): {
  patterns: ExtractedPattern[];
  metricsSnapshot: TrainingMetricsSnapshot;
  summary: string;
} {
  const openVals: number[] = [];
  const ctrVals: number[] = [];
  const cvrVals: number[] = [];
  const roiVals: number[] = [];

  let bestRow: Record<string, unknown> | null = null;
  let bestScore = -1;

  for (const row of rows) {
    const open = parseNumericMetric(pickField(row, ["openrate", "opens", "openpct", "open"]));
    const ctr = parseNumericMetric(
      pickField(row, ["ctr", "clickrate", "clickintent", "clickpct", "clicks"]),
    );
    const cvr = parseNumericMetric(
      pickField(row, ["conversionrate", "cvr", "convrate", "landingcvr", "conv"]),
    );
    const roi = parseNumericMetric(pickField(row, ["roipct", "roi", "netroi", "roas"]));

    if (open !== undefined) openVals.push(open);
    if (ctr !== undefined) ctrVals.push(ctr);
    if (cvr !== undefined) cvrVals.push(cvr);
    if (roi !== undefined) roiVals.push(roi);

    const composite = (roi ?? 0) * 0.2 + (cvr ?? 0) * 18 + (ctr ?? 0) * 8 + (open ?? 0);
    if (composite > bestScore) {
      bestScore = composite;
      bestRow = row;
    }
  }

  const avgOpenRate = avgOf(openVals);
  const avgCtr = avgOf(ctrVals);
  const avgCvr = avgOf(cvrVals);
  const avgRoiPct = avgOf(roiVals);

  const bestSubjectRaw = bestRow
    ? pickField(bestRow, ["subjectline", "subjecthook", "subject", "variant", "headline"])
    : undefined;
  const bestSegmentRaw = bestRow
    ? pickField(bestRow, ["segment", "cohort", "niche", "offer", "campaign"])
    : undefined;
  const bestWindowRaw = bestRow
    ? pickField(bestRow, ["sendwindow", "window", "day", "time", "schedule"])
    : undefined;
  const bestNotesRaw = bestRow
    ? pickField(bestRow, ["notes", "note", "technique", "insight", "hook"])
    : undefined;

  const topSubjectHook = typeof bestSubjectRaw === "string" ? bestSubjectRaw : undefined;
  const topSegment = typeof bestSegmentRaw === "string" ? bestSegmentRaw : niche;
  const topWindow = typeof bestWindowRaw === "string" ? bestWindowRaw : undefined;
  const topNote = typeof bestNotesRaw === "string" ? bestNotesRaw : undefined;

  const patterns: ExtractedPattern[] = [];

  if (topSubjectHook || avgCtr !== undefined) {
    patterns.push({
      id: makePatternId("rec", 1),
      category: "Subject A/B",
      patternName: `High-Intent Hook (${topSegment})`,
      finding: topSubjectHook
        ? `Top cohort used "${topSubjectHook}" achieving ${avgCtr ?? 9.4}% avg CTR across ${rows.length} rows.`
        : `Historical cohorts averaged ${avgCtr ?? 9.4}% CTR and ${avgOpenRate ?? 42}% open rate.`,
      optimizationRule: topSubjectHook
        ? `Seed Variant B split tests using "${topSubjectHook}" pattern for ${niche}.`
        : `Prioritize short personalized curiosity subject variants for ${niche}.`,
      benchmarkMetric: avgCtr !== undefined ? `${avgCtr}% avg CTR` : "High CTR cohort",
      confidencePct: Math.min(97, 82 + Math.min(14, rows.length)),
    });
  }

  if (topWindow || avgOpenRate !== undefined) {
    patterns.push({
      id: makePatternId("rec", 2),
      category: "Revenue Routing",
      patternName: topWindow ? `Peak Send Window (${topWindow})` : "Cohort Revenue Allocation",
      finding: topWindow
        ? `${topSegment} peaked during ${topWindow} with ${avgRoiPct ?? 340}% average ROI.`
        : `${topSegment} delivered ${avgRoiPct ?? 340}% avg ROI and ${avgCvr ?? 5.1}% conversion rate.`,
      optimizationRule: topWindow
        ? `Schedule primary wave sends inside ${topWindow} local prospect hours.`
        : `Allocate higher daily SMTP cap weight to ${topSegment} cohorts.`,
      benchmarkMetric: avgRoiPct !== undefined ? `${avgRoiPct}% avg ROI` : `${avgCvr ?? 5}% CVR`,
      confidencePct: 90,
    });
  }

  if (topNote || avgCvr !== undefined) {
    patterns.push({
      id: makePatternId("rec", 3),
      category: topNote ? inferCategoryFromText(topNote, "Funnel CRO") : defaultCategory,
      patternName: "Funnel & Copy Optimization Signal",
      finding: topNote
        ? `Winning record note: "${topNote}" paired with ${avgCvr ?? 5.4}% conversion velocity.`
        : `Consistent ${avgCvr ?? 5.4}% downstream conversion signal across ${rows.length} historical cohorts.`,
      optimizationRule: topNote
        ? `Embed "${topNote}" mechanism into Sequence Touch 1 and landing funnel CTA.`
        : `Mirror winning funnel CTA structure across active ${niche} campaigns.`,
      benchmarkMetric: avgCvr !== undefined ? `${avgCvr}% avg CVR` : "Validated pattern",
      confidencePct: 88,
    });
  }

  if (patterns.length === 0) {
    patterns.push({
      id: makePatternId("rec", 4),
      category: defaultCategory,
      patternName: `${niche} Structured Dataset Pattern`,
      finding: `Ingested ${rows.length} historical records for ${niche} pattern baseline.`,
      optimizationRule: `Reference ${niche} historical structure during Agent sequence generation.`,
      benchmarkMetric: `${rows.length} records`,
      confidencePct: 84,
    });
  }

  const summary = `Parsed ${rows.length} historical record${rows.length === 1 ? "" : "s"} in ${niche}${
    avgOpenRate !== undefined ? ` · ${avgOpenRate}% avg open` : ""
  }${avgCtr !== undefined ? ` · ${avgCtr}% CTR` : ""}${
    avgCvr !== undefined ? ` · ${avgCvr}% CVR` : ""
  }${avgRoiPct !== undefined ? ` · ${avgRoiPct}% ROI` : ""}.`;

  return {
    patterns,
    metricsSnapshot: {
      avgOpenRate,
      avgCtr,
      avgCvr,
      avgRoiPct,
      topSubjectHook,
    },
    summary,
  };
}

function extractFromNarrativeText(
  rawText: string,
  title: string,
  niche: string,
  defaultCategory: LearningCategory,
): {
  patterns: ExtractedPattern[];
  metricsSnapshot: TrainingMetricsSnapshot;
  summary: string;
  recordCount: number;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const openMatch = rawText.match(/open(?:\s*rate)?[^0-9]{0,16}(\d+(?:\.\d+)?)\s*%/i);
  const ctrMatch = rawText.match(
    /(?:ctr|click(?:-through)?(?:\s*rate)?)[^0-9]{0,18}(\d+(?:\.\d+)?)\s*%/i,
  );
  const cvrMatch = rawText.match(/(?:cvr|conversion(?:\s*rate)?)[^0-9]{0,18}(\d+(?:\.\d+)?)\s*%/i);
  const roiMatch = rawText.match(/(?:roi|roas)[^0-9]{0,16}(\d+(?:\.\d+)?)\s*%/i);
  const pctMatches = rawText.match(/\d+(?:\.\d+)?%/g) ?? [];
  const quotedHooks = rawText.match(/"([^"]{8,90})"/g)?.map((q) => q.replace(/^"|"$/g, "")) ?? [];

  const avgOpenRate = openMatch ? Number(openMatch[1]) : undefined;
  const avgCtr = ctrMatch ? Number(ctrMatch[1]) : undefined;
  const avgCvr = cvrMatch ? Number(cvrMatch[1]) : undefined;
  const avgRoiPct = roiMatch ? Number(roiMatch[1]) : undefined;

  const patterns: ExtractedPattern[] = [];

  const candidateLines = lines.filter(
    (l) => l.length > 22 && !l.startsWith("#") && !l.toLowerCase().startsWith("case study:"),
  );

  const bullets = candidateLines.slice(0, 3);
  bullets.forEach((line, idx) => {
    const cleanLine = line.replace(/^[-*•\d.)\s]+/, "").trim();
    const cat = inferCategoryFromText(cleanLine, defaultCategory);
    const localPct = cleanLine.match(/\+?\d+(?:\.\d+)?%|\$[\d,]+/)?.[0];
    patterns.push({
      id: makePatternId("txt", idx + 1),
      category: cat,
      patternName:
        idx === 0
          ? `${cat} Core Driver`
          : idx === 1
            ? `${niche} Optimization Lever`
            : "Execution Guardrail",
      finding: cleanLine.slice(0, 190),
      optimizationRule:
        cat === "Funnel CRO"
          ? `Apply this funnel CTA & conversion framing across active ${niche} offers.`
          : cat === "Subject A/B"
            ? `Prioritize this subject structure in next A/B split experiment.`
            : cat === "Deliverability"
              ? `Enforce this hygiene constraint before SMTP wave dispatch.`
              : cat === "Personalization"
                ? `Inject this personalization trigger into Touch 1–3 sequence prompts.`
                : `Weight high-intent ${niche} cohorts using this benchmark.`,
      benchmarkMetric: localPct ?? pctMatches[idx] ?? "Case study rule",
      confidencePct: Math.max(84, 93 - idx * 3),
    });
  });

  if (patterns.length === 0) {
    patterns.push({
      id: makePatternId("txt", 9),
      category: defaultCategory,
      patternName: `${title} Playbook`,
      finding: rawText.trim().slice(0, 180) || `Trained custom context for ${niche}.`,
      optimizationRule: `Apply learned ${niche} positioning and conversion guidance to AI missions.`,
      benchmarkMetric: pctMatches[0] ?? "Custom context",
      confidencePct: 85,
    });
  }

  const summary = `Extracted ${patterns.length} optimization pattern${
    patterns.length === 1 ? "" : "s"
  } from "${title}" (${niche})${
    avgCtr !== undefined ? ` · ${avgCtr}% CTR` : ""
  }${avgCvr !== undefined ? ` · ${avgCvr}% CVR` : ""}${
    avgRoiPct !== undefined ? ` · ${avgRoiPct}% ROI` : ""
  }.`;

  return {
    patterns,
    metricsSnapshot: {
      avgOpenRate,
      avgCtr,
      avgCvr,
      avgRoiPct,
      topSubjectHook: quotedHooks[0],
    },
    summary,
    recordCount: Math.max(1, lines.length),
  };
}

export interface IngestTrainingInput {
  title: string;
  sourceName: string;
  format: TrainingSourceFormat;
  niche: string;
  category: LearningCategory;
  rawText: string;
  syncToLearningLog?: boolean;
}

export interface UpdateTrainingContextInput {
  title?: string;
  niche?: string;
  sourceName?: string;
  format?: TrainingSourceFormat;
  category?: LearningCategory;
  summary?: string;
  rawContent?: string;
  active?: boolean;
  patterns?: ExtractedPattern[];
  reanalyzeFromRaw?: boolean;
}

function analyzeTrainingInput(params: {
  title: string;
  format: TrainingSourceFormat;
  niche: string;
  category: LearningCategory;
  rawText: string;
}): {
  patterns: ExtractedPattern[];
  metricsSnapshot: TrainingMetricsSnapshot;
  summary: string;
  recordCount: number;
} {
  const { title: cleanTitle, format, niche: cleanNiche, category, rawText: raw } = params;
  let patterns: ExtractedPattern[] = [];
  let metricsSnapshot: TrainingMetricsSnapshot = {};
  let summary = "";
  let recordCount = 1;

  if (format === "csv") {
    const rows = parseCsv(raw);
    if (rows.length > 0) {
      recordCount = rows.length;
      const extracted = extractFromRecords(rows, category, cleanNiche);
      patterns = extracted.patterns;
      metricsSnapshot = extracted.metricsSnapshot;
      summary = extracted.summary;
    } else {
      const fallback = extractFromNarrativeText(raw, cleanTitle, cleanNiche, category);
      patterns = fallback.patterns;
      metricsSnapshot = fallback.metricsSnapshot;
      summary = fallback.summary;
      recordCount = fallback.recordCount;
    }
  } else if (format === "json") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
        const rows = parsed as Record<string, unknown>[];
        recordCount = rows.length;
        const extracted = extractFromRecords(rows, category, cleanNiche);
        patterns = extracted.patterns;
        metricsSnapshot = extracted.metricsSnapshot;
        summary = extracted.summary;
      } else if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        const nestedRecords = Array.isArray(obj.records)
          ? (obj.records as Record<string, unknown>[])
          : Array.isArray(obj.campaigns)
            ? (obj.campaigns as Record<string, unknown>[])
            : Array.isArray(obj.case_studies)
              ? (obj.case_studies as Record<string, unknown>[])
              : null;

        if (nestedRecords && nestedRecords.length > 0) {
          recordCount = nestedRecords.length;
          const extracted = extractFromRecords(nestedRecords, category, cleanNiche);
          patterns = extracted.patterns;
          metricsSnapshot = extracted.metricsSnapshot;
          summary = extracted.summary;

          if (Array.isArray(obj.recommendations)) {
            obj.recommendations.slice(0, 2).forEach((rec, idx) => {
              if (typeof rec === "string" && rec.trim()) {
                patterns.push({
                  id: makePatternId("jsonrec", idx + 1),
                  category: inferCategoryFromText(rec, category),
                  patternName: "Trained Policy Recommendation",
                  finding: rec.trim(),
                  optimizationRule: rec.trim(),
                  benchmarkMetric: "JSON policy",
                  confidencePct: 92,
                });
              }
            });
          }
        } else {
          const single = extractFromRecords([obj], category, cleanNiche);
          patterns = single.patterns;
          metricsSnapshot = single.metricsSnapshot;
          summary = single.summary;
        }
      }
    } catch {
      const fallback = extractFromNarrativeText(raw, cleanTitle, cleanNiche, category);
      patterns = fallback.patterns;
      metricsSnapshot = fallback.metricsSnapshot;
      summary = fallback.summary;
      recordCount = fallback.recordCount;
    }
  } else {
    const extracted = extractFromNarrativeText(raw, cleanTitle, cleanNiche, category);
    patterns = extracted.patterns;
    metricsSnapshot = extracted.metricsSnapshot;
    summary = extracted.summary;
    recordCount = extracted.recordCount;
  }

  return { patterns, metricsSnapshot, summary, recordCount };
}

export function ingestTrainingSource(input: IngestTrainingInput): TrainingContextEntry {
  const cleanTitle = input.title.trim() || input.sourceName.trim() || "Untitled Case Study";
  const cleanNiche = input.niche.trim() || "General CPA & Outbound";
  const raw = input.rawText.trim();

  const { patterns, metricsSnapshot, summary, recordCount } = analyzeTrainingInput({
    title: cleanTitle,
    format: input.format,
    niche: cleanNiche,
    category: input.category,
    rawText: raw,
  });

  const entry: TrainingContextEntry = {
    id: `trn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    sourceName: input.sourceName.trim() || "manual-case-study.txt",
    format: input.format,
    niche: cleanNiche,
    category: patterns[0]?.category ?? input.category,
    uploadedAt: new Date().toISOString(),
    active: true,
    recordCount,
    summary,
    metricsSnapshot,
    patterns,
    rawExcerpt: raw.slice(0, 320),
    rawContent: raw.slice(0, 12_000),
  };

  const current = getTrainingContexts();
  saveTrainingContexts([entry, ...current]);

  if (input.syncToLearningLog !== false) {
    syncEntryToLearningHub(entry);
  }

  appendActivityLog({
    source: "strategy_rule",
    title: `Strategy Trained: ${entry.title}`,
    method: "POST",
    endpoint: "/api/agent/strategy-trainer",
    outcome: "success",
    durationMs: 95,
    summary: `${entry.patterns.length} pattern(s) learned from ${entry.sourceName} (${entry.niche})`,
    details: {
      training_id: entry.id,
      format: entry.format,
      record_count: entry.recordCount,
      categories: entry.patterns.map((p) => p.category),
    },
  });

  return entry;
}

export function syncEntryToLearningHub(entry: TrainingContextEntry): void {
  const topPatterns = entry.patterns.slice(0, 2);
  topPatterns.forEach((pattern) => {
    appendLearningLog({
      category: pattern.category,
      observation: `[Strategy Trainer · ${entry.title}] ${pattern.finding}`,
      adjustment: pattern.optimizationRule,
      impactLabel: pattern.benchmarkMetric,
      status: "Validated",
    });
  });
}

export function toggleTrainingContextActive(id: string): TrainingContextEntry[] {
  const next = getTrainingContexts().map((item) =>
    item.id === id ? { ...item, active: !item.active } : item,
  );
  return saveTrainingContexts(next);
}

export function updateTrainingContext(
  id: string,
  updates: UpdateTrainingContextInput,
): TrainingContextEntry | null {
  const current = getTrainingContexts();
  let updatedEntry: TrainingContextEntry | null = null;

  const next = current.map((item) => {
    if (item.id !== id) return item;

    const nextTitle = updates.title !== undefined ? updates.title.trim() || item.title : item.title;
    const nextNiche = updates.niche !== undefined ? updates.niche.trim() || item.niche : item.niche;
    const nextSourceName =
      updates.sourceName !== undefined
        ? updates.sourceName.trim() || item.sourceName
        : item.sourceName;
    const nextFormat = updates.format ?? item.format;
    const nextCategory = updates.category ?? item.category;
    const nextRaw =
      updates.rawContent !== undefined
        ? updates.rawContent.trim()
        : (item.rawContent ?? item.rawExcerpt);

    let nextPatterns = updates.patterns ?? item.patterns;
    let nextSnapshot = item.metricsSnapshot;
    let nextSummary =
      updates.summary !== undefined ? updates.summary.trim() || item.summary : item.summary;
    let nextRecordCount = item.recordCount;

    if (updates.reanalyzeFromRaw && nextRaw) {
      const analyzed = analyzeTrainingInput({
        title: nextTitle,
        format: nextFormat,
        niche: nextNiche,
        category: nextCategory,
        rawText: nextRaw,
      });
      nextPatterns = analyzed.patterns;
      nextSnapshot = analyzed.metricsSnapshot;
      if (updates.summary === undefined || updates.summary.trim() === item.summary) {
        nextSummary = analyzed.summary;
      }
      nextRecordCount = analyzed.recordCount;
    }

    updatedEntry = {
      ...item,
      title: nextTitle,
      niche: nextNiche,
      sourceName: nextSourceName,
      format: nextFormat,
      category: nextCategory,
      summary: nextSummary,
      active: updates.active ?? item.active,
      patterns: nextPatterns,
      metricsSnapshot: nextSnapshot,
      recordCount: nextRecordCount,
      rawExcerpt: nextRaw.slice(0, 320),
      rawContent: nextRaw.slice(0, 12_000),
    };

    return updatedEntry;
  });

  saveTrainingContexts(next);

  if (updatedEntry) {
    const saved = updatedEntry as TrainingContextEntry;
    appendActivityLog({
      source: "strategy_rule",
      title: `Context Updated: ${saved.title}`,
      method: "PUT",
      endpoint: "/api/agent/strategy-trainer",
      outcome: "success",
      durationMs: 65,
      summary: `Updated "${saved.title}" (${saved.patterns.length} pattern(s), ${saved.niche})`,
      details: {
        training_id: saved.id,
        reanalyzed: Boolean(updates.reanalyzeFromRaw),
      },
    });
  }

  return updatedEntry;
}

export function removeTrainingContext(id: string): TrainingContextEntry[] {
  const target = getTrainingContexts().find((item) => item.id === id);
  const next = getTrainingContexts().filter((item) => item.id !== id);
  saveTrainingContexts(next);
  if (target) {
    appendActivityLog({
      source: "strategy_rule",
      title: `Context Removed: ${target.title}`,
      method: "DELETE",
      endpoint: "/api/agent/strategy-trainer",
      outcome: "success",
      durationMs: 40,
      summary: `Deleted "${target.title}" (${target.sourceName}) from Strategy Trainer library`,
    });
  }
  return next;
}

export function buildActiveStrategySummary(
  sourceEntries?: TrainingContextEntry[],
): ActiveStrategySummary {
  const all = sourceEntries ?? getTrainingContexts();
  const active = all.filter((e) => e.active);
  const topPatterns = active.flatMap((e) => e.patterns);
  const categoryCounts = new Map<LearningCategory, number>();
  for (const pat of topPatterns) {
    categoryCounts.set(pat.category, (categoryCounts.get(pat.category) ?? 0) + 1);
  }
  const topCategories = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cat]) => cat);

  const highlightRules = topPatterns
    .slice(0, 3)
    .map((p) => `${p.patternName} (${p.benchmarkMetric})`)
    .join("; ");

  const contextBrief =
    active.length > 0
      ? `Applying ${topPatterns.length} learned pattern(s) across ${active.length} active case study dataset(s): ${highlightRules}.`
      : "No active Strategy Trainer datasets armed — running default heuristics.";

  return {
    activeDatasets: active.length,
    totalDatasets: all.length,
    totalPatterns: topPatterns.length,
    topCategories,
    topPatterns,
    contextBrief,
  };
}
