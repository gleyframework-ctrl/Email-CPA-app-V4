export type ActivityEventType = "open" | "click" | "reply";

export interface ActivityEvent {
  type: ActivityEventType;
  email: string;
  time: string;
}

export type OptimizationGoal = "balanced" | "replies" | "opens_clicks";
export type TimezoneMode = "local" | "utc";

export interface HourBucket {
  hour: number;
  label: string;
  opens: number;
  clicks: number;
  replies: number;
  uniqueLeads: number;
  rawScore: number;
  smoothedScore: number;
  isOptimalWindow: boolean;
  isPeakHour: boolean;
}

export interface OptimalWindowCandidate {
  startHour: number;
  endHour: number;
  label: string;
  score: number;
  liftPct: number;
  eventsInWindow: number;
}

export interface OptimalSendRecommendation {
  peakHour: number;
  peakHourLabel: string;
  windowStartHour: number;
  windowEndHour: number;
  windowStartTime: string;
  windowEndTime: string;
  windowLabel: string;
  bestWeekday: string;
  liftPct: number;
  confidence: "High" | "Moderate" | "Early";
  totalSignals: number;
  uniqueLeads: number;
  goal: OptimizationGoal;
  timezone: TimezoneMode;
  timezoneName: string;
  hourlyBuckets: HourBucket[];
  alternatives: OptimalWindowCandidate[];
  computedAt: string;
}

const OPTIMAL_STORAGE_KEY = "ie_optimal_send_time_v1";

const GOAL_WEIGHTS: Record<OptimizationGoal, { open: number; click: number; reply: number }> = {
  balanced: { open: 1.0, click: 2.5, reply: 5.0 },
  replies: { open: 0.6, click: 1.8, reply: 7.5 },
  opens_clicks: { open: 1.8, click: 3.5, reply: 2.0 },
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${String(h).padStart(2, "0")}:00`;
}

export function getBrowserTimezoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local";
  } catch {
    return "Local";
  }
}

/**
 * Deterministic 21-day historical B2B outreach baseline used when no live campaign
 * tracking ID is loaded yet. Reacts accurately in either Local or UTC mode.
 */
export function buildBaselineHistoricalEvents(referenceDate = new Date()): ActivityEvent[] {
  const events: ActivityEvent[] = [];
  const baseMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
    12,
    0,
    0,
  );

  // Realistic hourly activity counts (peaks around 9–11 AM and secondary bump 2–4 PM)
  const hourlyDistribution: { hour: number; opens: number; clicks: number; replies: number }[] = [
    { hour: 0, opens: 1, clicks: 0, replies: 0 },
    { hour: 1, opens: 0, clicks: 0, replies: 0 },
    { hour: 2, opens: 1, clicks: 0, replies: 0 },
    { hour: 3, opens: 0, clicks: 0, replies: 0 },
    { hour: 4, opens: 1, clicks: 0, replies: 0 },
    { hour: 5, opens: 2, clicks: 0, replies: 0 },
    { hour: 6, opens: 4, clicks: 1, replies: 0 },
    { hour: 7, opens: 8, clicks: 2, replies: 1 },
    { hour: 8, opens: 16, clicks: 5, replies: 2 },
    { hour: 9, opens: 28, clicks: 11, replies: 6 },
    { hour: 10, opens: 25, clicks: 10, replies: 5 },
    { hour: 11, opens: 17, clicks: 6, replies: 3 },
    { hour: 12, opens: 10, clicks: 3, replies: 1 },
    { hour: 13, opens: 12, clicks: 4, replies: 2 },
    { hour: 14, opens: 19, clicks: 7, replies: 3 },
    { hour: 15, opens: 16, clicks: 5, replies: 2 },
    { hour: 16, opens: 11, clicks: 3, replies: 1 },
    { hour: 17, opens: 8, clicks: 2, replies: 1 },
    { hour: 18, opens: 5, clicks: 1, replies: 0 },
    { hour: 19, opens: 4, clicks: 1, replies: 0 },
    { hour: 20, opens: 3, clicks: 1, replies: 0 },
    { hour: 21, opens: 2, clicks: 0, replies: 0 },
    { hour: 22, opens: 2, clicks: 0, replies: 0 },
    { hour: 23, opens: 1, clicks: 0, replies: 0 },
  ];

  // Spread across Tue/Wed/Thu bias over past 21 days in local time
  const dayOffsets = [1, 2, 3, 4, 8, 9, 10, 14, 15, 16, 17];
  let seq = 0;

  for (const row of hourlyDistribution) {
    const emit = (type: ActivityEventType, count: number) => {
      for (let i = 0; i < count; i++) {
        const dayAgo = dayOffsets[(seq + i) % dayOffsets.length];
        const d = new Date(baseMs - dayAgo * 86_400_000);
        d.setHours(row.hour, (seq * 7 + i * 11) % 58, 0, 0);
        const leadIdx = ((seq + i * 3) % 42) + 1;
        events.push({
          type,
          email: `prospect_${String(leadIdx).padStart(2, "0")}@account-${(leadIdx % 9) + 1}.com`,
          time: d.toISOString(),
        });
        seq += 1;
      }
    };
    emit("open", row.opens);
    emit("click", row.clicks);
    emit("reply", row.replies);
  }

  return events;
}

export function analyzeOptimalSendTime(
  events: ActivityEvent[],
  options?: {
    goal?: OptimizationGoal;
    timezone?: TimezoneMode;
    now?: Date;
  },
): OptimalSendRecommendation {
  const goal: OptimizationGoal = options?.goal ?? "balanced";
  const timezone: TimezoneMode = options?.timezone ?? "local";
  const now = options?.now ?? new Date();
  const weights = GOAL_WEIGHTS[goal];

  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHour(hour),
    opens: 0,
    clicks: 0,
    replies: 0,
    leads: new Set<string>(),
    leadHourCounts: new Map<string, number>(),
    rawScore: 0,
  }));

  const weekdayScores = new Array<number>(7).fill(0);
  const allLeads = new Set<string>();
  let totalSignals = 0;

  for (const ev of events) {
    const parsed = new Date(ev.time);
    if (Number.isNaN(parsed.getTime())) continue;

    const hour = timezone === "utc" ? parsed.getUTCHours() : parsed.getHours();
    const weekdayIdx = timezone === "utc" ? parsed.getUTCDay() : parsed.getDay();
    const bucket = buckets[hour];
    if (!bucket) continue;

    const ageDays = Math.max(0, (now.getTime() - parsed.getTime()) / 86_400_000);
    const recencyMultiplier = ageDays <= 7 ? 1.35 : ageDays <= 21 ? 1.15 : 1.0;

    // Diminishing returns for repeated actions by the same email within the same hour
    const prevLeadCount = bucket.leadHourCounts.get(ev.email) ?? 0;
    const dedupeMultiplier = 1 / (1 + prevLeadCount * 0.55);
    bucket.leadHourCounts.set(ev.email, prevLeadCount + 1);

    const baseWeight = weights[ev.type] ?? 1.0;
    const weightedScore = baseWeight * recencyMultiplier * dedupeMultiplier;

    if (ev.type === "open") bucket.opens += 1;
    else if (ev.type === "click") bucket.clicks += 1;
    else if (ev.type === "reply") bucket.replies += 1;

    bucket.leads.add(ev.email);
    bucket.rawScore += weightedScore;
    weekdayScores[weekdayIdx] += weightedScore;
    allLeads.add(ev.email);
    totalSignals += 1;
  }

  // Smooth hourly scores across neighbors (wrap-around 24h) to isolate durable peaks
  const smoothed = buckets.map((b, idx) => {
    const prev = buckets[(idx + 23) % 24].rawScore;
    const next = buckets[(idx + 1) % 24].rawScore;
    return Number((prev * 0.2 + b.rawScore * 0.6 + next * 0.2).toFixed(2));
  });

  // Evaluate every 2-hour contiguous launch window (h .. (h + 2) % 24)
  const totalSmoothed = smoothed.reduce((sum, v) => sum + v, 0);
  const avgHourlyScore = totalSmoothed > 0 ? totalSmoothed / 24 : 0;

  const candidates: OptimalWindowCandidate[] = buckets.map((_, startHour) => {
    const nextHour = (startHour + 1) % 24;
    const endHour = (startHour + 2) % 24;
    const windowScore = (smoothed[startHour] + smoothed[nextHour]) / 2;
    const liftPct =
      avgHourlyScore > 0
        ? Math.max(0, Math.round(((windowScore - avgHourlyScore) / avgHourlyScore) * 100))
        : 0;
    const eventsInWindow =
      buckets[startHour].opens +
      buckets[startHour].clicks +
      buckets[startHour].replies +
      buckets[nextHour].opens +
      buckets[nextHour].clicks +
      buckets[nextHour].replies;

    return {
      startHour,
      endHour,
      label: `${formatHour(startHour)}–${formatHour(endHour)}`,
      score: Number(windowScore.toFixed(2)),
      liftPct,
      eventsInWindow,
    };
  });

  const sortedWindows = [...candidates].sort((a, b) => b.score - a.score);
  const bestWindow = sortedWindows[0] ?? {
    startHour: 9,
    endHour: 11,
    label: "09:00–11:00",
    score: 0,
    liftPct: 0,
    eventsInWindow: 0,
  };

  // Pick non-overlapping alternative windows
  const alternatives: OptimalWindowCandidate[] = [];
  for (const cand of sortedWindows.slice(1)) {
    const diff = Math.min(
      Math.abs(cand.startHour - bestWindow.startHour),
      24 - Math.abs(cand.startHour - bestWindow.startHour),
    );
    if (diff >= 2 && alternatives.every((a) => Math.abs(a.startHour - cand.startHour) >= 2)) {
      alternatives.push(cand);
    }
    if (alternatives.length >= 2) break;
  }

  let peakHour = bestWindow.startHour;
  let peakVal = -1;
  smoothed.forEach((score, h) => {
    if (score > peakVal) {
      peakVal = score;
      peakHour = h;
    }
  });

  let bestWeekdayIdx = 2; // Default Tuesday
  let bestDayScore = -1;
  weekdayScores.forEach((score, idx) => {
    if (score > bestDayScore) {
      bestDayScore = score;
      bestWeekdayIdx = idx;
    }
  });

  const confidence: "High" | "Moderate" | "Early" =
    totalSignals >= 120 && allLeads.size >= 20 ? "High" : totalSignals >= 35 ? "Moderate" : "Early";

  const secondHour = (bestWindow.startHour + 1) % 24;
  const hourlyBuckets: HourBucket[] = buckets.map((b, idx) => ({
    hour: b.hour,
    label: b.label,
    opens: b.opens,
    clicks: b.clicks,
    replies: b.replies,
    uniqueLeads: b.leads.size,
    rawScore: Number(b.rawScore.toFixed(2)),
    smoothedScore: smoothed[idx],
    isOptimalWindow: idx === bestWindow.startHour || idx === secondHour,
    isPeakHour: idx === peakHour,
  }));

  return {
    peakHour,
    peakHourLabel: formatHour(peakHour),
    windowStartHour: bestWindow.startHour,
    windowEndHour: bestWindow.endHour,
    windowStartTime: formatHour(bestWindow.startHour),
    windowEndTime: formatHour(bestWindow.endHour),
    windowLabel: bestWindow.label,
    bestWeekday: WEEKDAYS[bestWeekdayIdx] ?? "Tuesday",
    liftPct: bestWindow.liftPct,
    confidence,
    totalSignals,
    uniqueLeads: allLeads.size,
    goal,
    timezone,
    timezoneName: timezone === "utc" ? "UTC" : getBrowserTimezoneName(),
    hourlyBuckets,
    alternatives,
    computedAt: now.toISOString(),
  };
}

export interface SavedOptimalWindow {
  windowStartTime: string;
  windowEndTime: string;
  peakHourLabel: string;
  bestWeekday: string;
  liftPct: number;
  timezone: TimezoneMode;
  timezoneName: string;
  goal: OptimizationGoal;
  updatedAt: string;
  hasSaved?: boolean;
}

export function saveOptimalSendWindow(rec: OptimalSendRecommendation): SavedOptimalWindow {
  const saved: SavedOptimalWindow = {
    windowStartTime: rec.windowStartTime,
    windowEndTime: rec.windowEndTime,
    peakHourLabel: rec.peakHourLabel,
    bestWeekday: rec.bestWeekday,
    liftPct: rec.liftPct,
    timezone: rec.timezone,
    timezoneName: rec.timezoneName,
    goal: rec.goal,
    updatedAt: new Date().toISOString(),
    hasSaved: true,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OPTIMAL_STORAGE_KEY, JSON.stringify(saved));
    } catch {
      /* ignore storage errors */
    }
  }
  return saved;
}

export function getSavedOptimalSendWindow(): SavedOptimalWindow {
  let isDemoMode = false;
  if (typeof window !== "undefined") {
    try {
      isDemoMode = window.localStorage.getItem("ie_data_mode_v1") === "demo";
      const raw = window.localStorage.getItem(OPTIMAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedOptimalWindow>;
        if (parsed.windowStartTime && parsed.windowEndTime) {
          return {
            windowStartTime: parsed.windowStartTime,
            windowEndTime: parsed.windowEndTime,
            peakHourLabel: parsed.peakHourLabel ?? parsed.windowStartTime,
            bestWeekday: parsed.bestWeekday ?? "—",
            liftPct: Number(parsed.liftPct ?? 0),
            timezone: parsed.timezone === "utc" ? "utc" : "local",
            timezoneName: parsed.timezoneName ?? getBrowserTimezoneName(),
            goal:
              parsed.goal === "replies" || parsed.goal === "opens_clicks"
                ? parsed.goal
                : "balanced",
            updatedAt: parsed.updatedAt ?? new Date().toISOString(),
            hasSaved: true,
          };
        }
      }
    } catch {
      /* ignore parse errors */
    }
  }

  if (!isDemoMode) {
    return {
      windowStartTime: "09:00",
      windowEndTime: "11:00",
      peakHourLabel: "09:00",
      bestWeekday: "—",
      liftPct: 0,
      timezone: "local",
      timezoneName: getBrowserTimezoneName(),
      goal: "balanced",
      updatedAt: "",
      hasSaved: false,
    };
  }

  // Practice Mode baseline recommendation when not yet customized
  const baseline = analyzeOptimalSendTime(buildBaselineHistoricalEvents());
  return {
    windowStartTime: baseline.windowStartTime,
    windowEndTime: baseline.windowEndTime,
    peakHourLabel: baseline.peakHourLabel,
    bestWeekday: baseline.bestWeekday,
    liftPct: baseline.liftPct,
    timezone: baseline.timezone,
    timezoneName: baseline.timezoneName,
    goal: baseline.goal,
    updatedAt: baseline.computedAt,
    hasSaved: true,
  };
}

export interface WeekdayOpenStat {
  dayIndex: number;
  shortLabel: string;
  label: string;
  opens: number;
  uniqueRecipients: number;
  sharePct: number;
  isBestDay: boolean;
}

export interface LaunchSlotCandidate {
  id: string;
  dayIndex: number;
  dayLabel: string;
  hour: number;
  hourLabel: string;
  windowEndLabel: string;
  opens: number;
  liftPct: number;
  nextOccurrenceLabel: string;
}

export interface RecipientOpenScheduleAnalysis {
  recommendedDayIndex: number;
  recommendedDay: string;
  recommendedHour: number;
  recommendedHourLabel: string;
  windowEndLabel: string;
  nextLaunchLabel: string;
  liftPct: number;
  totalOpens: number;
  uniqueRecipients: number;
  confidence: "High" | "Moderate" | "Early";
  timezone: TimezoneMode;
  timezoneName: string;
  weekdayStats: WeekdayOpenStat[];
  hourlyOpens: Array<{
    hour: number;
    label: string;
    opens: number;
    sharePct: number;
    isPeakHour: boolean;
    isRecommendedWindow: boolean;
  }>;
  topSlots: LaunchSlotCandidate[];
  recommendation: OptimalSendRecommendation;
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon -> Sun

function computeNextLaunchOccurrence(
  targetDayIdx: number,
  targetHour: number,
  timezone: TimezoneMode,
  now = new Date(),
): string {
  const currentDay = timezone === "utc" ? now.getUTCDay() : now.getDay();
  const currentHour = timezone === "utc" ? now.getUTCHours() : now.getHours();
  let daysAhead = (targetDayIdx - currentDay + 7) % 7;
  if (daysAhead === 0 && currentHour >= targetHour) {
    daysAhead = 7;
  }
  const target = new Date(now.getTime() + daysAhead * 86_400_000);
  const formattedDate = target.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(timezone === "utc" ? { timeZone: "UTC" } : {}),
  });
  return `${formattedDate} · ${formatHour(targetHour)}`;
}

/**
 * Analyzes historical recipient open timestamps to rank the optimal launch day
 * of the week and optimal hour of the day for a new campaign.
 */
export function analyzeRecipientOpenSchedule(
  events: ActivityEvent[],
  options?: {
    timezone?: TimezoneMode;
    now?: Date;
  },
): RecipientOpenScheduleAnalysis {
  const timezone: TimezoneMode = options?.timezone ?? "local";
  const now = options?.now ?? new Date();

  const openEvents = events.filter((ev) => ev.type === "open");
  const clickEvents = events.filter((ev) => ev.type === "click");
  const sourceEvents = openEvents.length > 0 ? openEvents : clickEvents;

  const dayTotals = new Array<number>(7).fill(0);
  const dayLeads = Array.from({ length: 7 }, () => new Set<string>());
  const hourTotals = new Array<number>(24).fill(0);
  const slotMatrix = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const slotCounts = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const uniqueLeads = new Set<string>();

  for (const ev of sourceEvents) {
    const parsed = new Date(ev.time);
    if (Number.isNaN(parsed.getTime())) continue;
    const hour = timezone === "utc" ? parsed.getUTCHours() : parsed.getHours();
    const dayIdx = timezone === "utc" ? parsed.getUTCDay() : parsed.getDay();

    const ageDays = Math.max(0, (now.getTime() - parsed.getTime()) / 86_400_000);
    const recencyWeight = ageDays <= 7 ? 1.3 : ageDays <= 21 ? 1.1 : 1.0;

    dayTotals[dayIdx] += 1;
    dayLeads[dayIdx].add(ev.email);
    hourTotals[hour] += 1;
    slotMatrix[dayIdx][hour] += recencyWeight;
    slotCounts[dayIdx][hour] += 1;
    uniqueLeads.add(ev.email);
  }

  const totalOpens = hourTotals.reduce((sum, n) => sum + n, 0);

  if (totalOpens === 0) {
    const emptyWeekdays: WeekdayOpenStat[] = WEEKDAY_DISPLAY_ORDER.map((dayIndex) => ({
      dayIndex,
      shortLabel: SHORT_WEEKDAYS[dayIndex],
      label: WEEKDAYS[dayIndex],
      opens: 0,
      uniqueRecipients: 0,
      sharePct: 0,
      isBestDay: false,
    }));
    const emptyHourly = hourTotals.map((_, hour) => ({
      hour,
      label: formatHour(hour),
      opens: 0,
      sharePct: 0,
      isPeakHour: false,
      isRecommendedWindow: false,
    }));
    const recommendation = analyzeOptimalSendTime([], {
      goal: "opens_clicks",
      timezone,
      now,
    });
    return {
      recommendedDayIndex: -1,
      recommendedDay: "—",
      recommendedHour: -1,
      recommendedHourLabel: "—",
      windowEndLabel: "—",
      nextLaunchLabel: "Waiting for opens or clicks",
      liftPct: 0,
      totalOpens: 0,
      uniqueRecipients: 0,
      confidence: "Early",
      timezone,
      timezoneName: timezone === "utc" ? "UTC" : getBrowserTimezoneName(),
      weekdayStats: emptyWeekdays,
      hourlyOpens: emptyHourly,
      topSlots: [],
      recommendation,
    };
  }

  // Smooth hourly open volume to locate the strongest 1-hour launch trigger
  const smoothedHour = hourTotals.map((count, idx) => {
    const prev = hourTotals[(idx + 23) % 24];
    const next = hourTotals[(idx + 1) % 24];
    return prev * 0.2 + count * 0.6 + next * 0.2;
  });

  let recommendedHour = 0;
  let bestHourScore = -1;
  smoothedHour.forEach((score, h) => {
    if (score > bestHourScore) {
      bestHourScore = score;
      recommendedHour = h;
    }
  });

  let recommendedDayIndex = 0;
  let bestDayCount = -1;
  dayTotals.forEach((count, dayIdx) => {
    if (count > bestDayCount) {
      bestDayCount = count;
      recommendedDayIndex = dayIdx;
    }
  });

  const avgHourOpens = totalOpens / 24;
  const recommendedWindowAvg =
    (hourTotals[recommendedHour] + hourTotals[(recommendedHour + 1) % 24]) / 2;
  const liftPct =
    avgHourOpens > 0
      ? Math.max(0, Math.round(((recommendedWindowAvg - avgHourOpens) / avgHourOpens) * 100))
      : 0;

  const weekdayStats: WeekdayOpenStat[] = WEEKDAY_DISPLAY_ORDER.map((dayIndex) => {
    const opens = dayTotals[dayIndex];
    return {
      dayIndex,
      shortLabel: SHORT_WEEKDAYS[dayIndex],
      label: WEEKDAYS[dayIndex],
      opens,
      uniqueRecipients: dayLeads[dayIndex].size,
      sharePct: Math.round((opens / totalOpens) * 100),
      isBestDay: dayIndex === recommendedDayIndex,
    };
  });

  const hourlyOpens = hourTotals.map((opens, hour) => ({
    hour,
    label: formatHour(hour),
    opens,
    sharePct: Math.round((opens / totalOpens) * 100),
    isPeakHour: hour === recommendedHour,
    isRecommendedWindow: hour === recommendedHour || hour === (recommendedHour + 1) % 24,
  }));

  // Build top 3 non-adjacent Day + Hour launch candidates exclusively from real observed events
  const allSlots: LaunchSlotCandidate[] = [];
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const actualCount = slotCounts[d][h];
      if (actualCount <= 0) continue;
      const avgSlot = totalOpens / 168;
      const slotLift =
        avgSlot > 0
          ? Math.max(0, Math.round(((slotMatrix[d][h] - avgSlot) / avgSlot) * 100))
          : liftPct;
      allSlots.push({
        id: `${d}-${h}`,
        dayIndex: d,
        dayLabel: WEEKDAYS[d],
        hour: h,
        hourLabel: formatHour(h),
        windowEndLabel: formatHour((h + 2) % 24),
        opens: actualCount,
        liftPct: Math.min(180, slotLift),
        nextOccurrenceLabel: computeNextLaunchOccurrence(d, h, timezone, now),
      });
    }
  }

  allSlots.sort(
    (a, b) =>
      b.opens - a.opens ||
      (a.dayIndex === recommendedDayIndex ? -1 : b.dayIndex === recommendedDayIndex ? 1 : 0),
  );

  const topSlots: LaunchSlotCandidate[] = [];
  for (const cand of allSlots) {
    if (
      topSlots.every(
        (existing) =>
          existing.dayIndex !== cand.dayIndex || Math.abs(existing.hour - cand.hour) >= 2,
      )
    ) {
      topSlots.push(cand);
    }
    if (topSlots.length >= 3) break;
  }

  if (topSlots[0]) {
    recommendedDayIndex = topSlots[0].dayIndex;
    recommendedHour = topSlots[0].hour;
  }

  const confidence: "High" | "Moderate" | "Early" =
    totalOpens >= 100 && uniqueLeads.size >= 18 ? "High" : totalOpens >= 25 ? "Moderate" : "Early";

  const recommendation = analyzeOptimalSendTime(sourceEvents, {
    goal: "opens_clicks",
    timezone,
    now,
  });

  const alignedRecommendation: OptimalSendRecommendation = {
    ...recommendation,
    peakHour: recommendedHour,
    peakHourLabel: formatHour(recommendedHour),
    windowStartHour: recommendedHour,
    windowEndHour: (recommendedHour + 2) % 24,
    windowStartTime: formatHour(recommendedHour),
    windowEndTime: formatHour((recommendedHour + 2) % 24),
    windowLabel: `${formatHour(recommendedHour)}–${formatHour((recommendedHour + 2) % 24)}`,
    bestWeekday: WEEKDAYS[recommendedDayIndex],
    liftPct: topSlots[0]?.liftPct ?? liftPct,
    confidence,
  };

  return {
    recommendedDayIndex,
    recommendedDay: WEEKDAYS[recommendedDayIndex],
    recommendedHour,
    recommendedHourLabel: formatHour(recommendedHour),
    windowEndLabel: formatHour((recommendedHour + 2) % 24),
    nextLaunchLabel: computeNextLaunchOccurrence(
      recommendedDayIndex,
      recommendedHour,
      timezone,
      now,
    ),
    liftPct: topSlots[0]?.liftPct ?? liftPct,
    totalOpens,
    uniqueRecipients: uniqueLeads.size,
    confidence,
    timezone,
    timezoneName: timezone === "utc" ? "UTC" : getBrowserTimezoneName(),
    weekdayStats,
    hourlyOpens,
    topSlots,
    recommendation: alignedRecommendation,
  };
}
