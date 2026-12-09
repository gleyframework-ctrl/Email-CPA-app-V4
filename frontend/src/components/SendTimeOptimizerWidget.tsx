import { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Globe,
  Hash,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { apiCall, getDataMode } from "@/lib/api";
import {
  analyzeRecipientOpenSchedule,
  buildBaselineHistoricalEvents,
  saveOptimalSendWindow,
  type ActivityEvent,
  type LaunchSlotCandidate,
  type TimezoneMode,
} from "@/lib/optimalSendTime";
import { HelpTip } from "@/components/HelpTip";
import { Spinner } from "@/components/Spinner";

export interface MaturitySummaryProp {
  total_sent: number;
  total_opened: number;
  total_clicked: number;
  overall_open_rate_pct?: number;
  overall_click_rate_pct?: number;
  peak_window?: string;
  recommendation?: string;
  source?: string;
}

interface SendTimeOptimizerWidgetProps {
  niche?: string;
  isDemo?: boolean;
  liveEvents?: ActivityEvent[];
  maturity?: MaturitySummaryProp;
  appliedDay?: string | null;
  appliedHour?: string | null;
  appliedTimezone?: string | null;
  onApplySchedule: (schedule: {
    day: string;
    hour: string;
    windowEnd: string;
    timezoneName: string;
    liftPct: number;
  }) => void;
}

function normaliseEngagementEvents(raw: unknown): ActivityEvent[] {
  const unwrapped =
    raw && typeof raw === "object" && "data" in raw ? (raw as { data: unknown }).data : raw;
  const rows = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped && typeof unwrapped === "object" && "events" in unwrapped
      ? (unwrapped as { events: unknown }).events
      : [];
  if (!Array.isArray(rows)) return [];

  return rows.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const r = item as Record<string, unknown>;
    const rawType = String(r.type ?? r.event_type ?? "").toLowerCase();
    const type: ActivityEvent["type"] | null = rawType.includes("open")
      ? "open"
      : rawType.includes("click")
        ? "click"
        : rawType.includes("reply")
          ? "reply"
          : null;
    if (!type) return [];
    const time = String(r.time ?? r.timestamp ?? r.created_at ?? "");
    if (!time) return [];
    return [{ type, email: String(r.email ?? r.email_hash ?? "recipient"), time }];
  });
}

export function SendTimeOptimizerWidget({
  niche,
  isDemo = getDataMode() === "demo",
  liveEvents = [],
  maturity,
  appliedDay,
  appliedHour,
  appliedTimezone,
  onApplySchedule,
}: SendTimeOptimizerWidgetProps) {
  const [timezone, setTimezone] = useState<TimezoneMode>("local");
  const [sourceCampaignId, setSourceCampaignId] = useState("");
  const [liveEngagementEvents, setLiveEngagementEvents] = useState<ActivityEvent[] | null>(null);
  const [syncedMaturity, setSyncedMaturity] = useState<MaturitySummaryProp | null>(null);
  const [loadedCampaignLabel, setLoadedCampaignLabel] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  const baselineEvents = useMemo(() => (isDemo ? buildBaselineHistoricalEvents() : []), [isDemo]);
  const propEngagementEvents = useMemo(
    () => liveEvents.filter((ev) => ev.type === "open" || ev.type === "click"),
    [liveEvents],
  );
  const activeEvents = liveEngagementEvents ?? (isDemo ? baselineEvents : propEngagementEvents);
  const activeMaturity = syncedMaturity ?? maturity;

  const analysis = useMemo(
    () => analyzeRecipientOpenSchedule(activeEvents, { timezone }),
    [activeEvents, timezone],
  );

  const maturitySignals =
    (activeMaturity?.total_opened ?? 0) + (activeMaturity?.total_clicked ?? 0);
  const hasTimestampedData = analysis.totalOpens > 0 && analysis.topSlots.length > 0;
  const hasData = hasTimestampedData || (!isDemo && maturitySignals > 0);

  const selectedSlot: LaunchSlotCandidate | null = useMemo(() => {
    if (analysis.topSlots.length === 0) return null;
    if (selectedSlotId) {
      const match = analysis.topSlots.find((s) => s.id === selectedSlotId);
      if (match) return match;
    }
    return analysis.topSlots[0] ?? null;
  }, [analysis.topSlots, selectedSlotId]);

  const isApplied =
    Boolean(selectedSlot && appliedDay && appliedHour) &&
    appliedDay === selectedSlot?.dayLabel &&
    appliedHour === selectedSlot?.hourLabel &&
    (!appliedTimezone || appliedTimezone === analysis.timezoneName);

  const handleSyncHistory = async () => {
    const trimmed = sourceCampaignId.trim();
    if (!trimmed) {
      setLiveEngagementEvents(null);
      setSyncedMaturity(null);
      setLoadedCampaignLabel(null);
      toast.info(
        isDemo
          ? "Showing Practice Mode historical open baseline."
          : "Showing combined live tracking events across campaigns.",
      );
      return;
    }
    setSyncing(true);
    try {
      const [trackingRes, maturityRes] = await Promise.allSettled([
        apiCall<unknown>("GET", `/api/tracking/${encodeURIComponent(trimmed)}`),
        apiCall<MaturitySummaryProp>(
          "GET",
          `/api/analytics/maturity?campaign_id=${encodeURIComponent(trimmed)}`,
        ),
      ]);

      const parsed =
        trackingRes.status === "fulfilled"
          ? normaliseEngagementEvents(trackingRes.value).filter(
              (ev) => ev.type === "open" || ev.type === "click",
            )
          : [];
      const fetchedMaturity = maturityRes.status === "fulfilled" ? maturityRes.value : null;
      if (fetchedMaturity) {
        setSyncedMaturity(fetchedMaturity);
      }

      if (
        parsed.length === 0 &&
        (!fetchedMaturity || fetchedMaturity.total_opened + fetchedMaturity.total_clicked === 0)
      ) {
        setLiveEngagementEvents([]);
        setLoadedCampaignLabel(trimmed);
        toast.info(`No opens or clicks logged for "${trimmed}" yet.`);
      } else {
        setLiveEngagementEvents(parsed);
        setLoadedCampaignLabel(trimmed);
        setSelectedSlotId(null);
        toast.success(`Loaded ${parsed.length} open/click signal(s) from ${trimmed}.`);
      }
    } catch {
      toast.error(`Could not load tracking data for "${trimmed}".`);
    } finally {
      setSyncing(false);
    }
  };

  const handleResetBaseline = () => {
    setSourceCampaignId("");
    setLiveEngagementEvents(null);
    setSyncedMaturity(null);
    setLoadedCampaignLabel(null);
    setSelectedSlotId(null);
  };

  const handleApplySlot = () => {
    if (!selectedSlot) return;
    saveOptimalSendWindow({
      ...analysis.recommendation,
      bestWeekday: selectedSlot.dayLabel,
      peakHour: selectedSlot.hour,
      peakHourLabel: selectedSlot.hourLabel,
      windowStartHour: selectedSlot.hour,
      windowEndHour: (selectedSlot.hour + 2) % 24,
      windowStartTime: selectedSlot.hourLabel,
      windowEndTime: selectedSlot.windowEndLabel,
      windowLabel: `${selectedSlot.hourLabel}–${selectedSlot.windowEndLabel}`,
      liftPct: selectedSlot.liftPct,
    });
    onApplySchedule({
      day: selectedSlot.dayLabel,
      hour: selectedSlot.hourLabel,
      windowEnd: selectedSlot.windowEndLabel,
      timezoneName: analysis.timezoneName,
      liftPct: selectedSlot.liftPct,
    });
    toast.success(
      `Launch schedule set to ${selectedSlot.dayLabel} at ${selectedSlot.hourLabel} (${analysis.timezoneName}).`,
    );
  };

  return (
    <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
      {/* Header & Timezone Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarClock
              className="h-4 w-4 text-[var(--color-gold)] shrink-0"
              aria-hidden="true"
            />
            <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              Best Day &amp; Hour to Send
            </h3>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            {loadedCampaignLabel
              ? `Campaign "${loadedCampaignLabel}" (${analysis.totalOpens} opens/clicks)`
              : hasTimestampedData
                ? `Based on ${analysis.totalOpens} tracked opens/clicks`
                : "No live opens or clicks logged yet"}
            {activeMaturity && activeMaturity.total_sent > 0 && activeMaturity.peak_window
              ? ` · Maturity peak: ${activeMaturity.peak_window}`
              : ""}
            {niche?.trim() ? ` · ${niche.trim()}` : ""}
          </p>
        </div>

        <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono self-start">
          {(
            [
              { key: "local", label: "Local Time", icon: Clock },
              { key: "utc", label: "UTC", icon: Globe },
            ] as const
          ).map((tz) => {
            const Icon = tz.icon;
            return (
              <button
                key={tz.key}
                type="button"
                onClick={() => setTimezone(tz.key)}
                className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  timezone === tz.key
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Icon className="h-3 w-3" aria-hidden="true" />
                {tz.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Recommendation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border-subtle)] rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/55">
        <div className="p-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Optimal Launch Day
          </div>
          <div className="mt-1 font-display text-xl font-semibold text-[var(--color-gold)]">
            {selectedSlot ? selectedSlot.dayLabel : "—"}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            {selectedSlot
              ? `${analysis.weekdayStats.find((d) => d.dayIndex === selectedSlot.dayIndex)?.sharePct ?? 0}% of engagement`
              : "0 opens · 0 clicks"}
          </div>
        </div>

        <div className="p-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Optimal Launch Hour
          </div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--color-cyan)]">
            {selectedSlot ? selectedSlot.hourLabel : "—"}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums truncate">
            {selectedSlot
              ? `${selectedSlot.hourLabel}–${selectedSlot.windowEndLabel} ${analysis.timezoneName}`
              : analysis.timezoneName}
          </div>
        </div>

        <div className="p-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Expected Open Lift
          </div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--color-success)]">
            {selectedSlot ? `+${selectedSlot.liftPct}%` : "0%"}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums truncate">
            {selectedSlot
              ? `Next: ${selectedSlot.nextOccurrenceLabel}`
              : activeMaturity &&
                  activeMaturity.total_sent > 0 &&
                  activeMaturity.peak_window !== "—"
                ? `Maturity peak: ${activeMaturity.peak_window}`
                : "Waiting for opens/clicks"}
          </div>
        </div>
      </div>

      {/* Hourly Open Volume Distribution */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--color-text-secondary)]">
          <span>Recipient Opens &amp; Clicks by Hour of Day</span>
          <span className="tabular-nums">
            Peak hour:{" "}
            <strong className="text-[var(--color-gold)]">
              {hasTimestampedData ? analysis.recommendedHourLabel : "—"}
            </strong>
          </span>
        </div>
        {!hasTimestampedData ? (
          <div className="rounded-md border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 p-6 text-center text-xs text-[var(--color-text-secondary)]">
            No data yet — send your first wave to calculate optimal send times.
          </div>
        ) : (
          <div className="h-36 w-full" aria-label="Historical recipient opens by hour">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analysis.hourlyOpens}
                margin={{ top: 6, right: 4, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--color-border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  interval={3}
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 10 }}
                  axisLine={{ stroke: "var(--color-border-subtle)" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ChartTooltip
                  contentStyle={{
                    background: "var(--color-bg-elevated)",
                    border: "1px solid var(--color-border-subtle)",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontFamily: "var(--font-mono)",
                  }}
                  formatter={(value: number) => [`${value} signals`, "Opens / Clicks"]}
                />
                <Bar dataKey="opens" radius={[2, 2, 0, 0]}>
                  {analysis.hourlyOpens.map((entry) => (
                    <Cell
                      key={entry.hour}
                      fill={
                        selectedSlot && entry.hour === selectedSlot.hour
                          ? "var(--color-gold)"
                          : entry.isRecommendedWindow
                            ? "var(--color-cyan)"
                            : "var(--color-text-secondary)"
                      }
                      fillOpacity={
                        selectedSlot && entry.hour === selectedSlot.hour
                          ? 0.95
                          : entry.isRecommendedWindow
                            ? 0.7
                            : 0.28
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 7-Day Weekday Open Share */}
      {hasTimestampedData && (
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
            Historical Open Share by Day of Week
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {analysis.weekdayStats.map((day) => {
              const isSelected = selectedSlot ? day.dayIndex === selectedSlot.dayIndex : false;
              return (
                <div
                  key={day.dayIndex}
                  className={`rounded border px-2 py-1.5 text-center font-mono tabular-nums ${
                    isSelected
                      ? "border-[var(--color-gold)]/60 bg-[var(--color-gold)]/10 text-[var(--color-gold)]"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/45 text-[var(--color-text-secondary)]"
                  }`}
                >
                  <div className="text-[10px] uppercase">{day.shortLabel}</div>
                  <div className="text-xs font-semibold mt-0.5">{day.sharePct}%</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Top Launch Slot Options */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--color-text-secondary)]">
          <span>Recommended Launch Slots</span>
          {activeMaturity && activeMaturity.total_sent > 0 && (
            <span className="tabular-nums text-[var(--color-cyan)]">
              Maturity: {activeMaturity.total_opened} opens · {activeMaturity.total_clicked} clicks
              ( peak {activeMaturity.peak_window})
            </span>
          )}
        </div>
        {!hasData || analysis.topSlots.length === 0 ? (
          <div className="rounded-md border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 p-4 text-center text-xs text-[var(--color-text-secondary)]">
            No data yet — send your first wave to calculate optimal send times.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {analysis.topSlots.map((slot, index) => {
              const active = selectedSlot ? slot.id === selectedSlot.id : false;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSelectedSlotId(slot.id)}
                  className={`rounded border px-3 py-2 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--color-gold)]/60 bg-[var(--color-gold)]/10"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/45 hover:border-[var(--color-cyan)]/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[11px]">
                    <span
                      className={
                        active
                          ? "text-[var(--color-gold)] font-semibold"
                          : "text-[var(--color-text-primary)]"
                      }
                    >
                      #{index + 1} · {slot.dayLabel}
                    </span>
                    <span className="text-[var(--color-success)] tabular-nums">
                      +{slot.liftPct}%
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                    {slot.hourLabel} ({slot.opens} {slot.opens === 1 ? "signal" : "signals"})
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Sync Past Campaign History & Apply Schedule */}
      <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative">
            <Hash
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={sourceCampaignId}
              onChange={(e) => setSourceCampaignId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSyncHistory();
                }
              }}
              placeholder="Optional: past campaign ID"
              className="w-48 pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] font-mono text-xs focus:outline-none focus:border-[var(--color-cyan)]"
            />
          </div>
          <HelpTip
            label="Past campaign ID"
            text="Paste an old campaign ID here if you want to find the best send time from its real opens and clicks."
          />
          <button
            type="button"
            onClick={handleSyncHistory}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--color-border-subtle)] px-2.5 py-1.5 font-mono text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {syncing ? <Spinner /> : <RefreshCw className="h-3 w-3" aria-hidden="true" />}
            Sync Opens
          </button>
          {loadedCampaignLabel && (
            <button
              type="button"
              onClick={handleResetBaseline}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleApplySlot}
          disabled={!selectedSlot}
          className={`inline-flex items-center justify-center gap-1.5 rounded px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            isApplied
              ? "border border-[var(--color-success)]/50 bg-[var(--color-success)]/10 text-[var(--color-success)]"
              : "btn-gold"
          }`}
        >
          {isApplied && selectedSlot ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Scheduled: {selectedSlot.dayLabel} · {selectedSlot.hourLabel}
            </>
          ) : selectedSlot ? (
            <>
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Use This Time ({selectedSlot.dayLabel} {selectedSlot.hourLabel})
              </span>
            </>
          ) : (
            <>
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Awaiting First Wave Data</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
