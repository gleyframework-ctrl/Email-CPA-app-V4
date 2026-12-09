import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Calculator,
  Coins,
  DollarSign,
  Layers,
  Tag,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HelpTip } from "@/components/HelpTip";
import { useCampaign } from "@/context/CampaignContext";
import type { DailyMetricPointInput } from "@/components/PerformanceMetricsPanel";

interface CpaCampaignPreset {
  id: string;
  label: string;
  niche: string;
  payout: number;
  baseClickToCpaPct: number;
}

const CPA_PRESETS: CpaCampaignPreset[] = [
  {
    id: "active",
    label: "Active Offer / Custom",
    niche: "Current Workspace",
    payout: 0,
    baseClickToCpaPct: 5.5,
  },
  {
    id: "haven_bath",
    label: "HavenRenovate Bathroom (CPL)",
    niche: "Bathroom Remodeling",
    payout: 5,
    baseClickToCpaPct: 12.0,
  },
  {
    id: "haven_window",
    label: "HavenRenovate Window (CPL)",
    niche: "Window Replacement",
    payout: 5,
    baseClickToCpaPct: 11.5,
  },
  {
    id: "homefix_cps",
    label: "HomeFix.Expert (CPS)",
    niche: "Home Services & Repair",
    payout: 27.75,
    baseClickToCpaPct: 4.5,
  },
];

type ForecastScenario = "conservative" | "baseline" | "optimized";

const SCENARIO_MULTIPLIER: Record<ForecastScenario, { label: string; factor: number }> = {
  conservative: { label: "Conservative (0.75x)", factor: 0.75 },
  baseline: { label: "Historical Baseline (1.0x)", factor: 1.0 },
  optimized: { label: "A/B + Warmup Lift (1.35x)", factor: 1.35 },
};

interface PredictiveRoiWidgetProps {
  dailyTrend30: DailyMetricPointInput[];
  openRate: number;
  clickRate: number;
  isDemo: boolean;
}

export function PredictiveRoiWidget({
  dailyTrend30,
  openRate,
  clickRate,
  isDemo,
}: PredictiveRoiWidgetProps) {
  const { state } = useCampaign();
  const [presetId, setPresetId] = useState<string>("active");
  const [customPayout, setCustomPayout] = useState<number>(
    state.offerPayout > 0 ? state.offerPayout : isDemo ? 5 : 0,
  );
  const [leadVolume, setLeadVolume] = useState<number>(1000);
  const [scenario, setScenario] = useState<ForecastScenario>("baseline");

  const activePreset = useMemo(
    () => CPA_PRESETS.find((p) => p.id === presetId) ?? CPA_PRESETS[0],
    [presetId],
  );

  const handleSelectPreset = (nextId: string) => {
    setPresetId(nextId);
    if (nextId === "active") {
      setCustomPayout(state.offerPayout > 0 ? state.offerPayout : isDemo ? 5 : 0);
    } else {
      const found = CPA_PRESETS.find((p) => p.id === nextId);
      if (found) setCustomPayout(found.payout);
    }
  };

  // Compute historical engagement rates from the 30-day dataset (honest zero when live has no opens)
  const historicalRates = useMemo(() => {
    const totalOpens30 = dailyTrend30.reduce((sum, d) => sum + d.opens, 0);
    const totalClicks30 = dailyTrend30.reduce((sum, d) => sum + d.clicks, 0);
    if (!isDemo && openRate === 0 && totalOpens30 === 0) {
      return {
        histOpenPct: 0,
        histCtorPct: 0,
        histOpen: 0,
        histCtor: 0,
      };
    }
    const histCtor =
      totalOpens30 > 0 ? totalClicks30 / totalOpens30 : Math.max(0.18, clickRate / 100);
    const histOpen = Math.max(0.28, Math.min(0.68, openRate > 0 ? openRate / 100 : 0.42));
    return {
      histOpenPct: Number((histOpen * 100).toFixed(1)),
      histCtorPct: Number((histCtor * 100).toFixed(1)),
      histOpen,
      histCtor,
    };
  }, [dailyTrend30, openRate, clickRate, isDemo]);

  const forecast = useMemo(() => {
    const factor = SCENARIO_MULTIPLIER[scenario].factor;
    const payout = Math.max(50, customPayout || activePreset.payout);
    const convFromClick = (activePreset.baseClickToCpaPct / 100) * factor;

    const estOpens = Math.round(leadVolume * historicalRates.histOpen);
    const estClicks = Math.round(estOpens * historicalRates.histCtor);
    const estConversions = Math.max(1, Math.round(estClicks * convFromClick));
    const projectedEarnings = estConversions * payout;

    // Campaign execution cost model: $0.38/lead validation+sending + $45 infra overhead
    const estimatedCost = Math.round(leadVolume * 0.38 + 45);
    const netProfit = projectedEarnings - estimatedCost;
    const roiPct =
      estimatedCost > 0
        ? Math.round(((projectedEarnings - estimatedCost) / estimatedCost) * 100)
        : 0;
    const breakEvenDeals = Math.max(1, Math.ceil(estimatedCost / payout));

    // Weekly ramp across 4 weeks (Warmup Week 1 -> Peak Scale Weeks 3-4)
    const weekWeights = [0.16, 0.24, 0.29, 0.31];
    let runningEarnings = 0;
    const weeklyChart = weekWeights.map((w, idx) => {
      const deals = Math.max(0, Math.round(estConversions * w));
      const weeklyRevenue = Math.round(projectedEarnings * w);
      const conservativeRevenue = Math.round(weeklyRevenue * 0.72);
      const upsideRevenue = Math.round(weeklyRevenue * 1.28);
      runningEarnings += weeklyRevenue;
      return {
        week: `Week ${idx + 1}`,
        deals,
        expectedRevenue: weeklyRevenue,
        conservativeRevenue,
        upsideRevenue,
        cumulativeRevenue: runningEarnings,
      };
    });

    return {
      payout,
      estOpens,
      estClicks,
      estConversions,
      projectedEarnings,
      estimatedCost,
      netProfit,
      roiPct,
      breakEvenDeals,
      weeklyChart,
    };
  }, [scenario, customPayout, activePreset, leadVolume, historicalRates]);

  return (
    <motion.section
      id="predictive-roi"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.24 }}
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-gold)]">
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" /> Money Forecaster
          </div>
          <h3 className="mt-1 font-display text-xl font-semibold">30-Day Earnings Forecaster</h3>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            Pick an offer, payout, and number of people to see how much you could earn in 30 days (
            {historicalRates.histOpenPct}% open · {historicalRates.histCtorPct}% click-to-open).
          </p>
        </div>

        <Link
          to="/agent"
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-[var(--color-gold)]/45 bg-[var(--color-gold)]/10 px-3.5 font-mono text-xs text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20 transition-colors whitespace-nowrap"
        >
          <Bot className="h-3.5 w-3.5" aria-hidden="true" />
          Run in AI Assistant
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Controls Row: Campaign Preset, Payout, Lead Volume, Scenario */}
      <div className="grid gap-3 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Offer Type</span>
            <HelpTip
              label="Offer type"
              text="Pick an example business type or use your own saved offer."
            />
          </span>
          <div className="relative">
            <Tag
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            <select
              value={presetId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
            >
              {CPA_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.id === "active" && state.offerName
                    ? `${state.offerName} ($${(state.offerPayout || 0).toLocaleString()})`
                    : `${preset.label} ($${preset.payout.toLocaleString()})`}
                </option>
              ))}
            </select>
          </div>
        </label>

        <label className="space-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Payout Per Action ($)</span>
            <HelpTip
              label="Payout per action"
              text="Commission earned per qualified lead (CPL/SOI) or conversion (CPS/CPA)."
            />
          </span>
          <div className="relative">
            <DollarSign
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="number"
              min={0}
              step={0.5}
              value={customPayout}
              onChange={(e) => setCustomPayout(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)]"
            />
          </div>
        </label>

        <label className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3 w-3" aria-hidden="true" />
              <span>People Emailed</span>
              <HelpTip
                label="People emailed"
                text="Slide to choose how many people you plan to email over the next 30 days."
              />
            </span>
            <span className="text-[var(--color-cyan)]">{leadVolume.toLocaleString()} leads</span>
          </div>
          <input
            type="range"
            min={250}
            max={5000}
            step={250}
            value={leadVolume}
            onChange={(e) => setLeadVolume(Number(e.target.value))}
            className="mt-2 w-full accent-[var(--color-cyan)] cursor-pointer"
          />
        </label>

        <label className="space-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Estimate Case</span>
            <HelpTip
              label="Estimate case"
              text="Switch between a careful guess, normal results, or boosted results."
            />
          </span>
          <div className="relative">
            <Layers
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ForecastScenario)}
              className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 text-xs text-[var(--color-text-primary)]"
            >
              {Object.entries(SCENARIO_MULTIPLIER).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
        </label>
      </div>

      {/* Forecast Summary + Recharts Weekly Projection */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
          <div className="rounded-md border border-[var(--color-gold)]/35 bg-[var(--color-gold)]/5 p-4">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-gold)]">
              <span>Forecasted Earnings</span>
              <Coins className="h-3.5 w-3.5" />
            </div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[var(--color-gold)] tabular-nums">
              ${forecast.projectedEarnings.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
              {forecast.estConversions} projected conversions × ${forecast.payout.toLocaleString()}
            </div>
          </div>

          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              <span>Forecasted Net ROI</span>
              <TrendingUp className="h-3.5 w-3.5 text-[var(--color-success)]" />
            </div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[var(--color-success)] tabular-nums">
              {forecast.roiPct.toLocaleString()}%
            </div>
            <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
              Net +${forecast.netProfit.toLocaleString()} (cost $
              {forecast.estimatedCost.toLocaleString()})
            </div>
          </div>

          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              Expected Funnel Flow
            </div>
            <div className="mt-1.5 font-display text-lg font-semibold text-[var(--color-cyan)] tabular-nums">
              {forecast.estOpens.toLocaleString()} opens → {forecast.estClicks.toLocaleString()}{" "}
              clicks
            </div>
            <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
              {activePreset.baseClickToCpaPct}% base CPA rate ({activePreset.niche})
            </div>
          </div>

          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-4">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
              Break-Even Threshold
            </div>
            <div className="mt-1.5 font-display text-lg font-semibold text-[var(--color-text-primary)] tabular-nums">
              {forecast.breakEvenDeals} qualified deal{forecast.breakEvenDeals === 1 ? "" : "s"}
            </div>
            <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
              Covers full {leadVolume.toLocaleString()}-lead send &amp; verification cost
            </div>
          </div>
        </div>

        {/* 4-Week Earnings Curve Chart */}
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-semibold">4-Week Projected Revenue Ramp</h4>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Weekly CPA revenue vs. cumulative 30-day earnings trajectory
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px]">
              <span className="flex items-center gap-1 text-[var(--color-gold)]">
                <span className="h-2 w-2 rounded-xs bg-[var(--color-gold)]" /> Weekly Revenue
              </span>
              <span className="flex items-center gap-1 text-[var(--color-cyan)]">
                <span className="h-2 w-2 rounded-xs bg-[var(--color-cyan)]" /> Cumulative
              </span>
            </div>
          </div>

          <div className="h-56 w-full" aria-label="4-week predictive ROI earnings chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={forecast.weeklyChart}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="predictiveCumFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-cyan)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--color-cyan)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="var(--color-border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="week"
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                  axisLine={{ stroke: "var(--color-border-subtle)" }}
                  tickLine={false}
                />
                <YAxis
                  width={56}
                  tickFormatter={(v: number) => `$${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--color-bg-elevated)",
                    border: "1px solid var(--color-border-subtle)",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono)",
                  }}
                  formatter={(value: number, name: string) => [
                    `$${Number(value).toLocaleString()}`,
                    name,
                  ]}
                />
                <Bar
                  dataKey="expectedRevenue"
                  name="Weekly Forecast"
                  fill="var(--color-gold)"
                  radius={[3, 3, 0, 0]}
                  barSize={26}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeRevenue"
                  name="Cumulative Forecast"
                  stroke="var(--color-cyan)"
                  fill="url(#predictiveCumFill)"
                  strokeWidth={2}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
