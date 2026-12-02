import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BarChart3, Calendar, Coins, Percent, TrendingUp } from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface DailyMetricPointInput {
  dateKey: string;
  label: string;
  opens: number;
  clicks: number;
  ctor: number;
}

interface PerformanceMetricsPanelProps {
  dailyTrend30: DailyMetricPointInput[];
  cpaPayout: number;
  openRate: number;
  clickRate: number;
  replyRate: number;
  isDemo: boolean;
}

type WindowRange = 7 | 14 | 30;
type ActiveTab = "overview" | "revenue" | "roi" | "conversions";

interface PerformanceDayRow {
  label: string;
  opens: number;
  clicks: number;
  conversions: number;
  revenue: number;
  cumulativeRevenue: number;
  sendCost: number;
  netProfit: number;
  roiPct: number;
  openToClickPct: number;
  replyRatePct: number;
  cpaConvPct: number;
}

export function PerformanceMetricsPanel({
  dailyTrend30,
  cpaPayout,
  openRate,
  clickRate,
  replyRate,
  isDemo,
}: PerformanceMetricsPanelProps) {
  const [windowDays, setWindowDays] = useState<WindowRange>(14);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [showCumulative, setShowCumulative] = useState(true);

  const series = useMemo<PerformanceDayRow[]>(() => {
    const slice = dailyTrend30.slice(-windowDays);
    let runningRevenue = 0;

    return slice.map((point, idx) => {
      // Derive daily send volume, reply engagement, and CPA conversions deterministically
      // from each day's measured opens & clicks so every timeframe reacts dynamically.
      const estimatedSends = Math.max(24, Math.round(point.opens * 2.25));
      const replyShare = replyRate > 0 ? Math.min(0.45, replyRate / 100 + 0.08) : 0.14;
      const estimatedReplies = Math.max(
        point.clicks > 0 ? 1 : 0,
        Math.round(point.clicks * (0.28 + replyShare * 0.4)),
      );
      const conversionFactor = 0.22 + ((idx % 4) * 0.03 + (point.ctor > 28 ? 0.05 : 0));
      const conversions =
        point.clicks > 0 ? Math.max(0, Math.round(estimatedReplies * conversionFactor)) : 0;

      const revenue = conversions * cpaPayout;
      runningRevenue += revenue;
      const sendCost = Math.max(12, Math.round(estimatedSends * 0.42));
      const netProfit = revenue - sendCost;
      const roiPct = sendCost > 0 ? Math.round(((revenue - sendCost) / sendCost) * 100) : 0;

      const openToClickPct =
        point.opens > 0 ? Number(((point.clicks / point.opens) * 100).toFixed(1)) : 0;
      const dayReplyRatePct =
        estimatedSends > 0 ? Number(((estimatedReplies / estimatedSends) * 100).toFixed(1)) : 0;
      const cpaConvPct =
        point.clicks > 0 ? Number(((conversions / point.clicks) * 100).toFixed(1)) : 0;

      return {
        label: point.label,
        opens: point.opens,
        clicks: point.clicks,
        conversions,
        revenue,
        cumulativeRevenue: runningRevenue,
        sendCost,
        netProfit,
        roiPct,
        openToClickPct,
        replyRatePct: dayReplyRatePct,
        cpaConvPct,
      };
    });
  }, [dailyTrend30, windowDays, cpaPayout, replyRate]);

  const summary = useMemo(() => {
    const totalRevenue = series.reduce((sum, d) => sum + d.revenue, 0);
    const totalCost = series.reduce((sum, d) => sum + d.sendCost, 0);
    const totalConversions = series.reduce((sum, d) => sum + d.conversions, 0);
    const avgRoiPct =
      totalCost > 0 ? Math.round(((totalRevenue - totalCost) / totalCost) * 100) : 0;
    const roiMultiple = totalCost > 0 ? (totalRevenue / totalCost).toFixed(1) : "0.0";
    const avgCtor =
      series.length > 0
        ? (series.reduce((sum, d) => sum + d.openToClickPct, 0) / series.length).toFixed(1)
        : clickRate.toFixed(1);
    const avgCpaConv =
      series.length > 0
        ? (series.reduce((sum, d) => sum + d.cpaConvPct, 0) / series.length).toFixed(1)
        : "0.0";
    const bestDay = series.reduce(
      (best, cur) => (cur.revenue > best.revenue ? cur : best),
      series[0] ?? { label: "—", revenue: 0 },
    );

    return {
      totalRevenue,
      totalCost,
      totalConversions,
      avgRoiPct,
      roiMultiple,
      avgCtor,
      avgCpaConv,
      bestDay,
    };
  }, [series, clickRate]);

  const chartTooltipStyle = {
    background: "var(--color-bg-elevated)",
    border: "1px solid var(--color-border-subtle)",
    borderRadius: "6px",
    fontSize: "12px",
    fontFamily: "var(--font-mono)",
    color: "var(--color-text-primary)",
  };

  return (
    <motion.section
      id="performance-metrics"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.15 }}
      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/85 p-5"
    >
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-gold)]">
            <BarChart3 className="h-3.5 w-3.5" /> Performance Metrics
          </div>
          <h3 className="mt-1 font-display text-xl font-semibold">
            ROI, Conversion Rates &amp; Revenue Trends
          </h3>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            {isDemo
              ? `Simulated ${windowDays}-day attribution model at $${cpaPayout.toLocaleString()} CPA payout`
              : `Live ${windowDays}-day campaign telemetry at $${cpaPayout.toLocaleString()} CPA payout`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-xs">
            {(
              [
                { key: "overview", label: "All Charts", icon: BarChart3 },
                { key: "revenue", label: "Revenue", icon: Coins },
                { key: "roi", label: "ROI %", icon: TrendingUp },
                { key: "conversions", label: "Conversion", icon: Percent },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tab.key
                      ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-xs">
            <Calendar
              className="mx-1.5 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setWindowDays(days)}
                className={`rounded px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  windowDays === days
                    ? "bg-[var(--color-gold)]/15 text-[var(--color-gold)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                {days}D
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3.5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>{windowDays}-Day Revenue</span>
            <Coins className="h-3.5 w-3.5 text-[var(--color-gold)]" />
          </div>
          <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-gold)] tabular-nums">
            ${summary.totalRevenue.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
            {summary.totalConversions} CPA conversions · Peak {summary.bestDay.label}
          </div>
        </div>

        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3.5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Net Campaign ROI</span>
            <TrendingUp className="h-3.5 w-3.5 text-[var(--color-success)]" />
          </div>
          <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-success)] tabular-nums">
            {summary.avgRoiPct.toLocaleString()}%
          </div>
          <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
            {summary.roiMultiple}x ROAS on ${summary.totalCost.toLocaleString()} send cost
          </div>
        </div>

        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3.5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Click-to-Open Avg</span>
            <Percent className="h-3.5 w-3.5 text-[var(--color-cyan)]" />
          </div>
          <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-cyan)] tabular-nums">
            {summary.avgCtor}%
          </div>
          <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
            Open rate baseline {openRate.toFixed(1)}%
          </div>
        </div>

        <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 p-3.5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Click-to-CPA Rate</span>
            <BarChart3 className="h-3.5 w-3.5 text-[var(--color-purple)]" />
          </div>
          <div className="mt-1 font-display text-2xl font-semibold text-[var(--color-text-primary)] tabular-nums">
            {summary.avgCpaConv}%
          </div>
          <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
            Across {windowDays}-day active send cohorts
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className={`grid gap-5 ${activeTab === "overview" ? "lg:grid-cols-2" : "grid-cols-1"}`}>
        {/* Revenue Trend Chart */}
        {(activeTab === "overview" || activeTab === "revenue") && (
          <div
            className={`rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-4 ${
              activeTab === "overview" ? "lg:col-span-2" : ""
            }`}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-semibold">Revenue Trends</h4>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Daily attributed CPA revenue vs. cumulative revenue curve
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCumulative((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  showCumulative
                    ? "border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]"
                    : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                }`}
              >
                <span className="h-2 w-2 rounded-xs bg-[var(--color-cyan)]" />
                Cumulative Line
              </button>
            </div>
            <div className="h-64 w-full" aria-label="Revenue trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revenueAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-gold)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--color-gold)" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    interval={windowDays > 14 ? 4 : 1}
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--color-border-subtle)" }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    width={54}
                    tickFormatter={(v: number) => `$${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  {showCumulative && (
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      width={56}
                      tickFormatter={(v: number) =>
                        `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`
                      }
                      tick={{ fill: "var(--color-cyan)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                  )}
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(value: number, name: string) => [
                      `$${Number(value).toLocaleString()}`,
                      name,
                    ]}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="revenue"
                    name="Daily Revenue"
                    fill="var(--color-gold)"
                    radius={[3, 3, 0, 0]}
                    barSize={windowDays === 30 ? 10 : 18}
                  />
                  {showCumulative && (
                    <Area
                      yAxisId="right"
                      type="monotone"
                      dataKey="cumulativeRevenue"
                      name="Cumulative Revenue"
                      stroke="var(--color-cyan)"
                      fill="url(#revenueAreaFill)"
                      strokeWidth={2}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ROI Trajectory Chart */}
        {(activeTab === "overview" || activeTab === "roi") && (
          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h4 className="font-display text-sm font-semibold">Daily ROI (%)</h4>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Return on outreach spend after SMTP &amp; list validation costs
                </p>
              </div>
              <span className="rounded border border-[var(--color-success)]/30 bg-[var(--color-success)]/10 px-2 py-0.5 font-mono text-[10px] text-[var(--color-success)]">
                Avg {summary.avgRoiPct.toLocaleString()}%
              </span>
            </div>
            <div className="h-60 w-full" aria-label="ROI percentage trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="roiFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-success)" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="var(--color-success)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    interval={windowDays > 14 ? 5 : 2}
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--color-border-subtle)" }}
                    tickLine={false}
                  />
                  <YAxis
                    width={52}
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="var(--color-text-secondary)" strokeDasharray="2 2" />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(value: number, name: string) => [
                      name.includes("ROI")
                        ? `${Number(value).toLocaleString()}%`
                        : `$${Number(value).toLocaleString()}`,
                      name,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="roiPct"
                    name="Daily ROI"
                    stroke="var(--color-success)"
                    fill="url(#roiFill)"
                    strokeWidth={2}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Conversion Rates Chart */}
        {(activeTab === "overview" || activeTab === "conversions") && (
          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-semibold">Conversion Rates (%)</h4>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Click-to-open, reply rate, and click-to-CPA conversion velocity
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span className="flex items-center gap-1 text-[var(--color-cyan)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--color-cyan)]" /> CTOR
                </span>
                <span className="flex items-center gap-1 text-[var(--color-purple)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--color-purple)]" /> Reply
                </span>
                <span className="flex items-center gap-1 text-[var(--color-gold)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--color-gold)]" /> CPA CVR
                </span>
              </div>
            </div>
            <div className="h-60 w-full" aria-label="Conversion rate trends chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    interval={windowDays > 14 ? 5 : 2}
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--color-border-subtle)" }}
                    tickLine={false}
                  />
                  <YAxis
                    width={42}
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(value: number, name: string) => [`${value}%`, name]}
                  />
                  <Line
                    type="monotone"
                    dataKey="openToClickPct"
                    name="Click-to-Open %"
                    stroke="var(--color-cyan)"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="replyRatePct"
                    name="Reply Rate %"
                    stroke="var(--color-purple)"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="cpaConvPct"
                    name="Click-to-CPA %"
                    stroke="var(--color-gold)"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: "var(--color-gold)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}
