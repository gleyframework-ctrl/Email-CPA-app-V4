import { useMemo, useState } from "react";
import { BarChart3, Eye, Layers, Play, Trophy } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDataMode } from "@/lib/api";
import {
  aggregateExperimentPerformance,
  buildSampleExperimentPortfolio,
  type CampaignExperiment,
} from "@/lib/experiments";

interface ExperimentsDashboardPanelProps {
  experiments: CampaignExperiment[];
  subjectAHint?: string;
  subjectBHint?: string;
  selectedHeatmapId?: string | null;
  onSelectExperiment?: (id: string) => void;
  isPracticeMode?: boolean;
}

export function ExperimentsDashboardPanel({
  experiments,
  subjectAHint,
  subjectBHint,
  selectedHeatmapId,
  onSelectExperiment,
  isPracticeMode = getDataMode() === "demo",
}: ExperimentsDashboardPanelProps) {
  const [scopeFilter, setScopeFilter] = useState<"all" | "active" | "winners">("all");
  const [forceSample, setForceSample] = useState(false);

  const liveTrackedCount = useMemo(
    () => experiments.reduce((sum, e) => sum + e.sent_a + e.sent_b, 0),
    [experiments],
  );

  const usingSample = isPracticeMode && (forceSample || liveTrackedCount === 0);

  const sourceExperiments = useMemo(() => {
    const base = usingSample
      ? buildSampleExperimentPortfolio(subjectAHint, subjectBHint)
      : experiments;
    if (scopeFilter === "active") return base.filter((e) => e.active);
    if (scopeFilter === "winners") return base.filter((e) => e.winner_variant !== null);
    return base;
  }, [usingSample, experiments, subjectAHint, subjectBHint, scopeFilter]);

  const agg = useMemo(() => aggregateExperimentPerformance(sourceExperiments), [sourceExperiments]);

  const chartData = useMemo(
    () =>
      agg.perExperiment.map((row) => ({
        name: row.shortName,
        openA: row.openRateA,
        openB: row.openRateB,
        ctrA: row.ctrA,
        ctrB: row.ctrB,
      })),
    [agg.perExperiment],
  );

  const maxOpenScale = Math.max(20, Math.ceil(Math.max(agg.openRateA, agg.openRateB) * 1.15));
  const maxCtrScale = Math.max(10, Math.ceil(Math.max(agg.ctrA, agg.ctrB) * 1.2));

  if (!isPracticeMode && (experiments.length === 0 || liveTrackedCount === 0)) {
    return (
      <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2 border-b border-[var(--color-border-subtle)] pb-3">
          <BarChart3 className="h-4 w-4 text-[var(--color-cyan)] shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
            Subject Line A/B Results
          </h2>
        </div>
        <div className="py-8 text-center text-sm text-[var(--color-text-secondary)]">
          No subject line experiments yet. Create one above or define two subject lines during Step
          1 (Offer).
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-5">
      {/* Header & Scope Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[var(--color-cyan)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              Subject Line A/B Results
            </h2>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            {agg.experimentCount} test{agg.experimentCount === 1 ? "" : "s"} ·{" "}
            {(agg.totalSentA + agg.totalSentB).toLocaleString()} emails split · Compare how Subject
            A vs Subject B performs across opens and clicks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5">
            {(
              [
                { key: "all", label: "All Tests", Icon: Layers },
                { key: "active", label: "Active", Icon: Play },
                { key: "winners", label: "With Winner", Icon: Trophy },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setScopeFilter(opt.key)}
                className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  scopeFilter === opt.key
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <opt.Icon className="h-3 w-3" aria-hidden="true" />
                {opt.label}
              </button>
            ))}
          </div>

          {isPracticeMode && liveTrackedCount > 0 && (
            <button
              type="button"
              onClick={() => setForceSample((v) => !v)}
              className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              {forceSample ? "Show Live Tests" : "Preview Benchmark"}
            </button>
          )}
        </div>
      </div>

      {/* Side-by-Side Variant A vs Variant B Aggregate Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/50">
        {/* Variant A Column */}
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-[var(--color-cyan)]">
                Variant A · Control
              </div>
              <div className="mt-0.5 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                {agg.totalSentA.toLocaleString()} sends · {agg.aWinsCount} test
                {agg.aWinsCount === 1 ? "" : "s"} leading
              </div>
            </div>
            {agg.leadingVariant === "A" && (
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--color-success)] whitespace-nowrap">
                <Trophy className="h-3.5 w-3.5" /> Overall Leader
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Open Rate
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
                {agg.openRateA}%
              </div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                {agg.totalOpensA.toLocaleString()} opens
              </div>
            </div>
            <div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Click Rate (CTR)
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
                {agg.ctrA}%
              </div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                {agg.totalClicksA.toLocaleString()} clicks
              </div>
            </div>
            <div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Click-to-Open
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
                {agg.ctorA}%
              </div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Post-open intent
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between font-mono text-[11px] text-[var(--color-text-secondary)] mb-1 tabular-nums">
                <span>Open Rate Bar</span>
                <span>{agg.openRateA}%</span>
              </div>
              <div className="h-2 rounded bg-[var(--color-bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-[var(--color-cyan)] transition-all"
                  style={{ width: `${Math.min(100, (agg.openRateA / maxOpenScale) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between font-mono text-[11px] text-[var(--color-text-secondary)] mb-1 tabular-nums">
                <span>Click Rate Bar</span>
                <span>{agg.ctrA}%</span>
              </div>
              <div className="h-2 rounded bg-[var(--color-bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-[var(--color-cyan)]/75 transition-all"
                  style={{ width: `${Math.min(100, (agg.ctrA / maxCtrScale) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Variant B Column */}
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-[var(--color-gold)]">
                Variant B · Challenger
              </div>
              <div className="mt-0.5 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                {agg.totalSentB.toLocaleString()} sends · {agg.bWinsCount} test
                {agg.bWinsCount === 1 ? "" : "s"} leading
              </div>
            </div>
            {agg.leadingVariant === "B" && (
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--color-success)] whitespace-nowrap">
                <Trophy className="h-3.5 w-3.5" /> Overall Leader
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Open Rate
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
                {agg.openRateB}%
              </div>
              <div
                className={`font-mono text-[11px] tabular-nums ${
                  agg.openDeltaPp >= 0 ? "text-[var(--color-success)]" : "text-[var(--color-error)]"
                }`}
              >
                {agg.openDeltaPp > 0 ? `+${agg.openDeltaPp}` : agg.openDeltaPp} pp vs A
              </div>
            </div>
            <div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Click Rate (CTR)
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
                {agg.ctrB}%
              </div>
              <div
                className={`font-mono text-[11px] tabular-nums ${
                  agg.ctrDeltaPp >= 0 ? "text-[var(--color-success)]" : "text-[var(--color-error)]"
                }`}
              >
                {agg.ctrDeltaPp > 0 ? `+${agg.ctrDeltaPp}` : agg.ctrDeltaPp} pp vs A
              </div>
            </div>
            <div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                Click-to-Open
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
                {agg.ctorB}%
              </div>
              <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                {agg.totalClicksB.toLocaleString()} clicks
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between font-mono text-[11px] text-[var(--color-text-secondary)] mb-1 tabular-nums">
                <span>Open Rate Bar</span>
                <span>
                  {agg.openRateB}% ({agg.openRelativeLiftPct >= 0 ? "+" : ""}
                  {agg.openRelativeLiftPct}% lift)
                </span>
              </div>
              <div className="h-2 rounded bg-[var(--color-bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-[var(--color-gold)] transition-all"
                  style={{ width: `${Math.min(100, (agg.openRateB / maxOpenScale) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between font-mono text-[11px] text-[var(--color-text-secondary)] mb-1 tabular-nums">
                <span>Click Rate Bar</span>
                <span>
                  {agg.ctrB}% ({agg.ctrRelativeLiftPct >= 0 ? "+" : ""}
                  {agg.ctrRelativeLiftPct}% lift)
                </span>
              </div>
              <div className="h-2 rounded bg-[var(--color-bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-[var(--color-gold)]/75 transition-all"
                  style={{ width: `${Math.min(100, (agg.ctrB / maxCtrScale) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Side-by-Side Grouped Bar Charts (Open Rate & Click Rate per Experiment) */}
      {chartData.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2">
            <div className="font-mono text-xs text-[var(--color-text-secondary)]">
              Open Rate Comparison by Experiment (Variant A vs B)
            </div>
            <div className="h-52 w-full" aria-label="Open rate side-by-side comparison chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 10 }}
                    axisLine={{ stroke: "var(--color-border-subtle)" }}
                    tickLine={false}
                  />
                  <YAxis
                    unit="%"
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
                    formatter={(val: number, name: string) => [`${val}%`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", fontFamily: "var(--font-mono)" }} />
                  <Bar
                    dataKey="openA"
                    name="Variant A Open %"
                    fill="var(--color-cyan)"
                    radius={[2, 2, 0, 0]}
                  />
                  <Bar
                    dataKey="openB"
                    name="Variant B Open %"
                    fill="var(--color-gold)"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-mono text-xs text-[var(--color-text-secondary)]">
              Click-Through Rate (CTR) Comparison by Experiment (Variant A vs B)
            </div>
            <div className="h-52 w-full" aria-label="Click rate side-by-side comparison chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "var(--color-text-secondary)", fontSize: 10 }}
                    axisLine={{ stroke: "var(--color-border-subtle)" }}
                    tickLine={false}
                  />
                  <YAxis
                    unit="%"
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
                    formatter={(val: number, name: string) => [`${val}%`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", fontFamily: "var(--font-mono)" }} />
                  <Bar
                    dataKey="ctrA"
                    name="Variant A CTR %"
                    fill="var(--color-cyan)"
                    radius={[2, 2, 0, 0]}
                  />
                  <Bar
                    dataKey="ctrB"
                    name="Variant B CTR %"
                    fill="var(--color-gold)"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Experiment Matrix */}
      <div className="overflow-x-auto rounded border border-[var(--color-border-subtle)]">
        <table className="w-full text-xs">
          <thead className="bg-[var(--color-bg-elevated)] text-left font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
            <tr>
              <th className="px-3.5 py-2.5">A/B Experiment</th>
              <th className="px-3.5 py-2.5">Variant A (Open · CTR)</th>
              <th className="px-3.5 py-2.5">Variant B (Open · CTR)</th>
              <th className="px-3.5 py-2.5 text-right">Open Diff</th>
              <th className="px-3.5 py-2.5 text-right">CTR Diff</th>
              <th className="px-3.5 py-2.5 text-right">Leader</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border-subtle)] font-mono tabular-nums">
            {agg.perExperiment.map((row) => {
              const isSelected = selectedHeatmapId === row.id;
              const clickable = !usingSample && Boolean(onSelectExperiment);
              return (
                <tr
                  key={row.id}
                  onClick={() => clickable && onSelectExperiment?.(row.id)}
                  className={`${clickable ? "cursor-pointer" : ""} ${
                    isSelected
                      ? "bg-[var(--color-cyan)]/5"
                      : "hover:bg-[var(--color-bg-elevated)]/40"
                  }`}
                >
                  <td className="px-3.5 py-2.5 font-sans">
                    <div className="font-medium text-[var(--color-text-primary)]">{row.name}</div>
                    <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                      {row.sentA + row.sentB} sends · {row.active ? "Active" : "Paused"}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-[var(--color-cyan)]">
                    <div>
                      {row.openRateA}% open · {row.ctrA}% CTR
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)] truncate max-w-[210px]">
                      {row.subjectA}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-[var(--color-gold)]">
                    <div>
                      {row.openRateB}% open · {row.ctrB}% CTR
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)] truncate max-w-[210px]">
                      {row.subjectB}
                    </div>
                  </td>
                  <td
                    className={`px-3.5 py-2.5 text-right ${
                      row.openDeltaPp > 0
                        ? "text-[var(--color-success)]"
                        : row.openDeltaPp < 0
                          ? "text-[var(--color-error)]"
                          : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {row.openDeltaPp > 0 ? `+${row.openDeltaPp}` : row.openDeltaPp} pp
                  </td>
                  <td
                    className={`px-3.5 py-2.5 text-right ${
                      row.ctrDeltaPp > 0
                        ? "text-[var(--color-success)]"
                        : row.ctrDeltaPp < 0
                          ? "text-[var(--color-error)]"
                          : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {row.ctrDeltaPp > 0 ? `+${row.ctrDeltaPp}` : row.ctrDeltaPp} pp
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {row.winnerVariant ? (
                      <span className="text-[var(--color-success)]">
                        Winner {row.winnerVariant}
                      </span>
                    ) : row.leader === "Tie" ? (
                      <span className="text-[var(--color-text-secondary)]">Tie</span>
                    ) : (
                      <span
                        className={
                          row.leader === "A"
                            ? "text-[var(--color-cyan)]"
                            : "text-[var(--color-gold)]"
                        }
                      >
                        Variant {row.leader}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {agg.perExperiment.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-6 text-center font-sans text-sm text-[var(--color-text-secondary)]"
                >
                  No A/B experiments match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
