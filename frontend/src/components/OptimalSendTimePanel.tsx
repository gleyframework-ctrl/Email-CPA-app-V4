import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  Clock,
  Globe,
  MessageSquare,
  MousePointerClick,
  Scale,
  Sparkles,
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
import {
  analyzeOptimalSendTime,
  buildBaselineHistoricalEvents,
  saveOptimalSendWindow,
  type ActivityEvent,
  type OptimizationGoal,
  type TimezoneMode,
} from "@/lib/optimalSendTime";

interface OptimalSendTimePanelProps {
  events: ActivityEvent[];
  isLiveCampaign: boolean;
}

export function OptimalSendTimePanel({ events, isLiveCampaign }: OptimalSendTimePanelProps) {
  const navigate = useNavigate();
  const [goal, setGoal] = useState<OptimizationGoal>("balanced");
  const [timezone, setTimezone] = useState<TimezoneMode>("local");

  const analysisEvents = useMemo(
    () => (isLiveCampaign ? events : buildBaselineHistoricalEvents()),
    [isLiveCampaign, events],
  );
  const hasSignals = analysisEvents.length > 0;

  const recommendation = useMemo(
    () => analyzeOptimalSendTime(analysisEvents, { goal, timezone }),
    [analysisEvents, goal, timezone],
  );

  const handleSaveWindow = (goToWarmup = false) => {
    if (!hasSignals) return;
    const saved = saveOptimalSendWindow(recommendation);
    toast.success(
      `Optimal trigger window saved (${saved.windowStartTime}–${saved.windowEndTime} ${saved.timezoneName})`,
    );
    if (goToWarmup) {
      navigate({ to: "/warmup" });
    }
  };

  if (isLiveCampaign && !hasSignals) {
    return (
      <section className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
          <h3 className="font-display font-semibold">Best Time to Send</h3>
        </div>
        <div className="rounded-md border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 p-6 text-center text-xs text-[var(--color-text-secondary)]">
          No data yet — send your first wave to calculate optimal send times.
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
            <h3 className="font-display font-semibold">Best Time to Send</h3>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            Finds the hours when people open and reply most ·{" "}
            {isLiveCampaign
              ? `Based on ${recommendation.totalSignals} live actions`
              : `21-day history (${recommendation.totalSignals} actions)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
            {(
              [
                { key: "balanced", label: "Balanced", icon: Scale },
                { key: "replies", label: "Replies", icon: MessageSquare },
                { key: "opens_clicks", label: "Opens & Clicks", icon: MousePointerClick },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setGoal(opt.key)}
                  className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    goal === opt.key
                      ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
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
      </div>

      {/* Key Recommendation Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--color-border-subtle)] rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60">
        <div className="px-4 py-3">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Recommended Launch Window
          </div>
          <div className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--color-gold)]">
            {recommendation.windowLabel}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
            {recommendation.timezoneName}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Peak Engagement Hour
          </div>
          <div className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--color-cyan)]">
            {recommendation.peakHourLabel}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
            Highest weighted intent
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Best Performing Day
          </div>
          <div className="mt-1 font-display text-xl font-semibold text-[var(--color-text-primary)]">
            {recommendation.bestWeekday}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
            Top day-of-week reply density
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Projected Lift vs Off-Peak
          </div>
          <div className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--color-success)]">
            +{recommendation.liftPct}%
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
            Smoothed 2h score uplift
          </div>
        </div>
      </div>

      {/* 24-Hour Weighted Engagement Chart */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[var(--color-text-secondary)]">
          <span>
            24-Hour Engagement Intent Score ({recommendation.timezoneName}) — Optimal window
            highlighted
          </span>
          {recommendation.alternatives.length > 0 && (
            <span className="tabular-nums">
              Secondary windows:{" "}
              {recommendation.alternatives.map((a) => `${a.label} (+${a.liftPct}%)`).join(" · ")}
            </span>
          )}
        </div>

        <div className="h-56 w-full" aria-label="24-hour optimal send time engagement chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={recommendation.hourlyBuckets}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                stroke="var(--color-border-subtle)"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                interval={2}
                tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                axisLine={{ stroke: "var(--color-border-subtle)" }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                width={36}
                tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <ChartTooltip
                formatter={(value: number, _name: string, props) => {
                  const p = props?.payload;
                  if (!p) return [value, "Score"];
                  return [
                    `${value} score (${p.opens} opens · ${p.clicks} clicks · ${p.replies} replies)`,
                    `Hour ${p.label}`,
                  ];
                }}
                contentStyle={{
                  background: "var(--color-bg-elevated)",
                  border: "1px solid var(--color-border-subtle)",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontFamily: "var(--font-mono)",
                }}
              />
              <Bar dataKey="smoothedScore" name="Intent Score" radius={[2, 2, 0, 0]}>
                {recommendation.hourlyBuckets.map((entry) => (
                  <Cell
                    key={entry.hour}
                    fill={
                      entry.isPeakHour
                        ? "var(--color-gold)"
                        : entry.isOptimalWindow
                          ? "var(--color-cyan)"
                          : "var(--color-border-subtle)"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--color-border-subtle)]">
        <div className="text-xs text-[var(--color-text-secondary)]">
          Weights replies highest, applies 7-day recency decay, and deduplicates repeat hourly opens
          per lead.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSaveWindow(false)}
            className="btn-gold px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save Best Time ({recommendation.windowLabel})</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveWindow(true)}
            className="btn-outline px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Apply to Warm-Up</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
