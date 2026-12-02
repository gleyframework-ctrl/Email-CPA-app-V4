export type SegmentId =
  | "saas_decision_makers"
  | "ecommerce_operators"
  | "agency_partners"
  | "smb_local"
  | "enterprise_it"
  | "reengagement_warm";

export interface TargetSegment {
  id: SegmentId;
  name: string;
  shortName: string;
  description: string;
  baselineOpenRate: number;
  baselineCtr: number;
  idealMaxChars: number;
  personalizationWeight: number;
  questionBonus: number;
  spamPenaltyMultiplier: number;
  bestTone: string;
}

export const TARGET_SEGMENTS: TargetSegment[] = [
  {
    id: "saas_decision_makers",
    name: "SaaS Decision Makers (Founders & VPs)",
    shortName: "SaaS Execs",
    description: "Fast mobile scanners; reward short, company-specific peer questions.",
    baselineOpenRate: 39.5,
    baselineCtr: 6.8,
    idealMaxChars: 44,
    personalizationWeight: 1.2,
    questionBonus: 3.4,
    spamPenaltyMultiplier: 1.25,
    bestTone: "Direct peer question with {{company}} context",
  },
  {
    id: "ecommerce_operators",
    name: "E-Commerce & DTC Operators",
    shortName: "E-Com / DTC",
    description: "Metric-driven operators; respond to revenue/margin hooks without hype.",
    baselineOpenRate: 35.2,
    baselineCtr: 6.1,
    idealMaxChars: 48,
    personalizationWeight: 1.05,
    questionBonus: 2.6,
    spamPenaltyMultiplier: 1.1,
    bestTone: "Specific outcome + brand personalization",
  },
  {
    id: "agency_partners",
    name: "Marketing & Growth Agencies",
    shortName: "Agencies",
    description: "High inbox volume; ignore generic templates, open concise partner notes.",
    baselineOpenRate: 41.2,
    baselineCtr: 7.4,
    idealMaxChars: 46,
    personalizationWeight: 1.15,
    questionBonus: 3.1,
    spamPenaltyMultiplier: 1.2,
    bestTone: "Short collaboration angle with {{first_name}}",
  },
  {
    id: "smb_local",
    name: "SMB Owners & Local Services",
    shortName: "SMB Owners",
    description: "Check email between jobs; favor plain language under 40 chars.",
    baselineOpenRate: 33.4,
    baselineCtr: 5.2,
    idealMaxChars: 40,
    personalizationWeight: 0.95,
    questionBonus: 3.8,
    spamPenaltyMultiplier: 1.0,
    bestTone: "Conversational local question, zero jargon",
  },
  {
    id: "enterprise_it",
    name: "Enterprise IT & Security",
    shortName: "Enterprise IT",
    description: "Strict gateway filtering; high penalty for hype, caps, or fake Re:/Fw:.",
    baselineOpenRate: 29.8,
    baselineCtr: 4.5,
    idealMaxChars: 50,
    personalizationWeight: 1.1,
    questionBonus: 1.9,
    spamPenaltyMultiplier: 1.55,
    bestTone: "Neutral, factual subject with clear business context",
  },
  {
    id: "reengagement_warm",
    name: "Warm / Previously Engaged Leads",
    shortName: "Warm List",
    description: "Leads with prior opens or clicks; high baseline recognition lift.",
    baselineOpenRate: 51.4,
    baselineCtr: 10.6,
    idealMaxChars: 52,
    personalizationWeight: 1.0,
    questionBonus: 2.8,
    spamPenaltyMultiplier: 1.05,
    bestTone: "Brief follow-up referencing prior context",
  },
];

export interface EngagementFactor {
  id: string;
  label: string;
  impactPts: number;
  direction: "positive" | "negative" | "neutral";
  detail: string;
}

export interface SegmentForecastRow {
  segmentId: SegmentId;
  shortName: string;
  name: string;
  predictedOpenRate: number;
  baselineOpenRate: number;
  selected: boolean;
}

export interface EngagementForecast {
  subjectLine: string;
  segment: TargetSegment;
  predictedOpenRate: number;
  rangeLow: number;
  rangeHigh: number;
  predictedCtr: number;
  predictedReplyRate: number;
  calibratedBaseline: number;
  deltaVsBaseline: number;
  deliverabilityRisk: "Low" | "Moderate" | "High";
  confidenceLevel: "High" | "Moderate" | "Early";
  mobileFit: {
    charCount: number;
    wordCount: number;
    fitsMobile: boolean;
    fitsDesktop: boolean;
  };
  factors: EngagementFactor[];
  suggestions: string[];
  segmentComparison: SegmentForecastRow[];
}

const SPAM_PHRASES = [
  "free",
  "guaranteed",
  "urgent",
  "act now",
  "limited time",
  "100%",
  "risk-free",
  "winner",
  "cash",
  "discount",
  "buy now",
  "make money",
  "click here",
  "earn $",
];

function scoreSubjectForSegment(
  rawSubject: string,
  segment: TargetSegment,
  options?: {
    historicalOpenRate?: number;
    isLiveCampaign?: boolean;
    useOptimalWindow?: boolean;
    optimalLiftPct?: number;
  },
): {
  predictedOpenRate: number;
  calibratedBaseline: number;
  deliverabilityRisk: "Low" | "Moderate" | "High";
  factors: EngagementFactor[];
  suggestions: string[];
  charCount: number;
  wordCount: number;
} {
  const subject = rawSubject.trim();
  const charCount = subject.length;
  const words = subject ? subject.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;

  // Blend segment benchmark with live/observed campaign baseline when meaningful (>5%)
  const hist = options?.historicalOpenRate;
  const calibratedBaseline =
    hist && hist > 5
      ? Number((segment.baselineOpenRate * 0.72 + Math.min(65, hist) * 0.28).toFixed(1))
      : segment.baselineOpenRate;

  if (!subject) {
    return {
      predictedOpenRate: calibratedBaseline,
      calibratedBaseline,
      deliverabilityRisk: "Low",
      factors: [
        {
          id: "empty",
          label: "Segment benchmark baseline",
          impactPts: 0,
          direction: "neutral",
          detail: "Enter a subject line to score length, personalization, and spam signals.",
        },
      ],
      suggestions: [`Try a 3–7 word subject with {{first_name}} or {{company}}.`],
      charCount: 0,
      wordCount: 0,
    };
  }

  const factors: EngagementFactor[] = [];
  const suggestions: string[] = [];
  let delta = 0;

  // 1. Personalization tokens
  const hasFirstName = /\{\{?\s*first_?name\s*\}?\}/i.test(subject);
  const hasCompany = /\{\{?\s*company(_name)?\s*\}?\}/i.test(subject);
  const hasOtherToken = /\{\{?\s*[a-z0-9_]+\s*\}?\}/i.test(subject);

  if (hasFirstName && hasCompany) {
    const pts = Number((5.8 * segment.personalizationWeight).toFixed(1));
    delta += pts;
    factors.push({
      id: "tokens_dual",
      label: "Dual personalization ({{first_name}} + {{company}})",
      impactPts: pts,
      direction: "positive",
      detail: "Combines recipient and account context for strong inbox relevance.",
    });
  } else if (hasFirstName || hasCompany || hasOtherToken) {
    const pts = Number((4.1 * segment.personalizationWeight).toFixed(1));
    delta += pts;
    factors.push({
      id: "tokens_single",
      label: "Merge-tag personalization",
      impactPts: pts,
      direction: "positive",
      detail: "Dynamic recipient token increases perceived 1:1 relevance.",
    });
  } else {
    suggestions.push("Add {{company}} or {{first_name}} (+4.0 to +5.8 pts expected open lift).");
  }

  // 2. Character length & mobile viewport fit
  if (charCount >= 22 && charCount <= 38) {
    const pts = 4.6;
    delta += pts;
    factors.push({
      id: "length_mobile_ideal",
      label: `Mobile-safe length (${charCount} chars)`,
      impactPts: pts,
      direction: "positive",
      detail: "Renders completely on mobile and desktop lockscreens without clipping.",
    });
  } else if (charCount > 38 && charCount <= segment.idealMaxChars + 8) {
    const pts = 2.4;
    delta += pts;
    factors.push({
      id: "length_good",
      label: `Balanced length (${charCount} chars)`,
      impactPts: pts,
      direction: "positive",
      detail: "Fits desktop inboxes cleanly with minimal mobile truncation risk.",
    });
  } else if (charCount < 16) {
    const pts = -2.1;
    delta += pts;
    factors.push({
      id: "length_short",
      label: `Very brief (${charCount} chars)`,
      impactPts: pts,
      direction: "negative",
      detail: "Ultra-short lines can lack context for cold B2B recipients.",
    });
    suggestions.push("Expand slightly to 24–42 characters so the topic is unmistakable.");
  } else if (charCount > 68) {
    const pts = -4.8;
    delta += pts;
    factors.push({
      id: "length_clipped",
      label: `Truncation risk (${charCount} chars)`,
      impactPts: pts,
      direction: "negative",
      detail: "Clips mid-phrase on mobile (~38 chars) and near desktop edge (~70 chars).",
    });
    suggestions.push("Trim subject under 44 characters to avoid mobile ellipsis truncation.");
  } else {
    const pts = -1.6;
    delta += pts;
    factors.push({
      id: "length_long",
      label: `Long subject (${charCount} chars)`,
      impactPts: pts,
      direction: "negative",
      detail: "Tail words are likely cut off on mobile notification previews.",
    });
    suggestions.push("Tighten wording under 44 characters for full mobile readability.");
  }

  // 3. Question / Peer Conversational Framing
  const isQuestion = subject.endsWith("?");
  const hasConversationalHook =
    /\b(quick question|quick idea|thoughts|question about|idea for|worth a look|intro)\b/i.test(
      subject,
    );

  if (isQuestion || hasConversationalHook) {
    const pts = Number(segment.questionBonus.toFixed(1));
    delta += pts;
    factors.push({
      id: "conversational",
      label: isQuestion ? "Curiosity question framing" : "Conversational peer phrasing",
      impactPts: pts,
      direction: "positive",
      detail: `Aligns well with ${segment.shortName} open behavior.`,
    });
  } else {
    suggestions.push("Test framing as a brief question or peer observation (+2–3.5 pts).");
  }

  // 4. Word count conciseness & lower-case natural casing
  if (wordCount >= 3 && wordCount <= 7) {
    const pts = 1.8;
    delta += pts;
    factors.push({
      id: "word_cadence",
      label: `Concise ${wordCount}-word cadence`,
      impactPts: pts,
      direction: "positive",
      detail: "Matches top-performing 3–7 word cold email benchmarks.",
    });
  }

  // 5. Spam / Deliverability penalties
  let spamPenalty = 0;
  const matchedSpam = SPAM_PHRASES.filter((phrase) => subject.toLowerCase().includes(phrase));
  if (matchedSpam.length > 0) {
    const pts = Number(
      (-Math.min(12, matchedSpam.length * 4.2) * segment.spamPenaltyMultiplier).toFixed(1),
    );
    delta += pts;
    spamPenalty += Math.abs(pts);
    factors.push({
      id: "spam_phrases",
      label: `Promotional phrasing (${matchedSpam.slice(0, 2).join(", ")})`,
      impactPts: pts,
      direction: "negative",
      detail: "Triggers primary-tab filtering and lowers recipient trust.",
    });
    suggestions.push(
      `Remove promotional words (${matchedSpam.slice(0, 2).join(", ")}) to protect inbox placement.`,
    );
  }

  const exclamationCount = (subject.match(/!/g) ?? []).length;
  const allCapsWords = words.filter(
    (w) => w.length >= 3 && /^[A-Z]+$/.test(w.replace(/[^A-Za-z]/g, "")),
  );
  if (exclamationCount > 0 || allCapsWords.length > 1) {
    const pts = Number(
      (
        -(exclamationCount * 2.4 + Math.max(0, allCapsWords.length - 1) * 2.8) *
        segment.spamPenaltyMultiplier
      ).toFixed(1),
    );
    delta += pts;
    spamPenalty += Math.abs(pts);
    factors.push({
      id: "punctuation_caps",
      label: "Exclamation or ALL-CAPS emphasis",
      impactPts: pts,
      direction: "negative",
      detail: "Reduces primary-inbox placement on corporate mail gateways.",
    });
    suggestions.push("Replace exclamation marks and ALL-CAPS with neutral sentence case.");
  }

  if (/^(re|fw|fwd):/i.test(subject)) {
    const pts = Number((-4.5 * segment.spamPenaltyMultiplier).toFixed(1));
    delta += pts;
    spamPenalty += Math.abs(pts);
    factors.push({
      id: "fake_thread",
      label: "Synthetic Re:/Fwd: prefix",
      impactPts: pts,
      direction: "negative",
      detail: "Deceptive thread prefixes trigger spam complaints and Enterprise penalties.",
    });
    suggestions.push("Drop synthetic Re:/Fwd: prefixes to maintain domain reputation.");
  }

  // 6. Optimal Send Window Alignment
  if (options?.useOptimalWindow) {
    const lift = Math.min(
      5.2,
      Math.max(2.1, Number(((options.optimalLiftPct ?? 24) * 0.14).toFixed(1))),
    );
    delta += lift;
    factors.push({
      id: "optimal_window",
      label: "Optimal Send Time window boost",
      impactPts: lift,
      direction: "positive",
      detail: "Aligns delivery with historical peak recipient open hours.",
    });
  }

  const predictedOpenRate = Number(
    Math.min(74, Math.max(8, calibratedBaseline + delta)).toFixed(1),
  );
  const deliverabilityRisk: "Low" | "Moderate" | "High" =
    spamPenalty >= 7 ? "High" : spamPenalty >= 3 ? "Moderate" : "Low";

  return {
    predictedOpenRate,
    calibratedBaseline,
    deliverabilityRisk,
    factors,
    suggestions: suggestions.slice(0, 3),
    charCount,
    wordCount,
  };
}

export function predictEngagement(input: {
  subjectLine: string;
  segmentId: SegmentId;
  historicalOpenRate?: number;
  isLiveCampaign?: boolean;
  useOptimalWindow?: boolean;
  optimalLiftPct?: number;
}): EngagementForecast {
  const segment = TARGET_SEGMENTS.find((s) => s.id === input.segmentId) ?? TARGET_SEGMENTS[0];

  const primary = scoreSubjectForSegment(input.subjectLine, segment, input);
  const bandHalf = input.isLiveCampaign ? 3.2 : 4.4;
  const rangeLow = Number(Math.max(4, primary.predictedOpenRate - bandHalf).toFixed(1));
  const rangeHigh = Number(Math.min(82, primary.predictedOpenRate + bandHalf).toFixed(1));
  const deltaVsBaseline = Number(
    (primary.predictedOpenRate - primary.calibratedBaseline).toFixed(1),
  );

  // CTR and Reply estimates scale proportionally from segment ratios & deliverability
  const openRatio =
    segment.baselineOpenRate > 0 ? primary.predictedOpenRate / segment.baselineOpenRate : 1;
  const predictedCtr = Number(
    Math.min(28, Math.max(0.8, segment.baselineCtr * (0.45 + 0.55 * openRatio))).toFixed(1),
  );
  const predictedReplyRate = Number(Math.min(18, Math.max(0.4, predictedCtr * 0.42)).toFixed(1));

  const segmentComparison: SegmentForecastRow[] = TARGET_SEGMENTS.map((seg) => {
    const scored = scoreSubjectForSegment(input.subjectLine, seg, input);
    return {
      segmentId: seg.id,
      shortName: seg.shortName,
      name: seg.name,
      predictedOpenRate: scored.predictedOpenRate,
      baselineOpenRate: scored.calibratedBaseline,
      selected: seg.id === segment.id,
    };
  });

  return {
    subjectLine: input.subjectLine,
    segment,
    predictedOpenRate: primary.predictedOpenRate,
    rangeLow,
    rangeHigh,
    predictedCtr,
    predictedReplyRate,
    calibratedBaseline: primary.calibratedBaseline,
    deltaVsBaseline,
    deliverabilityRisk: primary.deliverabilityRisk,
    confidenceLevel: input.isLiveCampaign ? "High" : "Moderate",
    mobileFit: {
      charCount: primary.charCount,
      wordCount: primary.wordCount,
      fitsMobile: primary.charCount <= 38,
      fitsDesktop: primary.charCount <= 70,
    },
    factors: primary.factors,
    suggestions: primary.suggestions,
    segmentComparison,
  };
}
