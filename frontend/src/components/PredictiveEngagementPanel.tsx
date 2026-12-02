import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Mail,
  Sparkles,
  Split,
  TrendingUp,
  Users,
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
import { HelpTip } from "@/components/HelpTip";
import { useCampaign } from "@/context/CampaignContext";
import { listExperiments, type CampaignExperiment } from "@/lib/experiments";
import { getSavedOptimalSendWindow } from "@/lib/optimalSendTime";
import { predictEngagement, TARGET_SEGMENTS, type SegmentId } from "@/lib/predictiveEngagement";

export function PredictiveEngagementPanel({
  historicalOpenRate,
  isLiveCampaign,
}: {
  historicalOpenRate?: number;
  isLiveCampaign?: boolean;
}) {
  const { state } = useCampaign();
  const optimalWindow = useMemo(() => getSavedOptimalSendWindow(), []);
  const [experiments, setExperiments] = useState<CampaignExperiment[]>([]);
  const [selectedExpId, setSelectedExpId] = useState<string>("custom");
  const [subjectA, setSubjectA] = useState(
    () => state.subjectA || "Quick question about {{company}}",
  );
  const [subjectB, setSubjectB] = useState(
    () => state.subjectB || "{{first_name}}, quick idea for {{company}}",
  );
  const [compareMode, setCompareMode] = useState(() => Boolean(state.subjectB));
  const [segmentId, setSegmentId] = useState<SegmentId>("saas_decision_makers");
  const [useOptimalWindow, setUseOptimalWindow] = useState(true);

  useEffect(() => {
    listExperiments()
      .then((res) => {
        setExperiments(res.experiments);
        if (!state.subjectA && res.experiments.length > 0) {
          const first = res.experiments[0];
          setSelectedExpId(first.id);
          setSubjectA(first.subject_a);
          setSubjectB(first.subject_b);
          setCompareMode(Boolean(first.subject_b));
        }
      })
      .catch(() => {
        /* fallback gracefully to editable input */
      });
  }, [state.subjectA]);

  const handleSelectExperiment = (id: string) => {
    setSelectedExpId(id);
    if (id === "custom") return;
    if (id === "active_offer") {
      if (state.subjectA) setSubjectA(state.subjectA);
      if (state.subjectB) {
        setSubjectB(state.subjectB);
        setCompareMode(true);
      }
      return;
    }
    const found = experiments.find((e) => e.id === id);
    if (found) {
      setSubjectA(found.subject_a);
      setSubjectB(found.subject_b);
      setCompareMode(Boolean(found.subject_b));
    }
  };

  const forecastA = useMemo(
    () =>
      predictEngagement({
        subjectLine: subjectA,
        segmentId,
        historicalOpenRate,
        isLiveCampaign,
        useOptimalWindow,
        optimalLiftPct: optimalWindow.liftPct,
      }),
    [
      subjectA,
      segmentId,
      historicalOpenRate,
      isLiveCampaign,
      useOptimalWindow,
      optimalWindow.liftPct,
    ],
  );

  const forecastB = useMemo(
    () =>
      compareMode
        ? predictEngagement({
            subjectLine: subjectB,
            segmentId,
            historicalOpenRate,
            isLiveCampaign,
            useOptimalWindow,
            optimalLiftPct: optimalWindow.liftPct,
          })
        : null,
    [
      compareMode,
      subjectB,
      segmentId,
      historicalOpenRate,
      isLiveCampaign,
      useOptimalWindow,
      optimalWindow.liftPct,
    ],
  );

  const projectedWinner = useMemo(() => {
    if (!forecastB) return null;
    const diff = Number((forecastA.predictedOpenRate - forecastB.predictedOpenRate).toFixed(1));
    if (diff === 0) return { label: "Tie", diff: 0 };
    return diff > 0 ? { label: "Variant A", diff } : { label: "Variant B", diff: Math.abs(diff) };
  }, [forecastA.predictedOpenRate, forecastB]);

  return (
    <section className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              Open Rate Forecaster
            </h3>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            Guess how many people will open your subject line before you send ·{" "}
            {isLiveCampaign ? "Using your live campaign stats" : "Using proven benchmarks"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <div className="relative">
              <Layers
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Load subject line from experiment"
                value={selectedExpId}
                onChange={(e) => handleSelectExperiment(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] font-mono text-xs text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)]"
              >
                <option value="custom">Custom subject input</option>
                {state.subjectA && <option value="active_offer">Current Offer Subjects</option>}
                {experiments.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    Experiment: {exp.name}
                  </option>
                ))}
              </select>
            </div>
            <HelpTip
              label="Load saved subject line"
              text="Pick an existing test or offer to copy its subject lines in here automatically."
            />
          </div>

          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            className={`px-3 py-1.5 rounded border font-mono text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              compareMode
                ? "border-[var(--color-gold)]/60 bg-[var(--color-gold)]/10 text-[var(--color-gold)]"
                : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <Split className="h-3.5 w-3.5" aria-hidden="true" />
            {compareMode ? "Comparing A vs B" : "Compare A vs B"}
          </button>
        </div>
      </div>

      {/* Inputs: Subject Line(s) + Target Segment + Optimal Window Toggle */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <label className={compareMode ? "lg:col-span-4 block" : "lg:col-span-6 block"}>
          <div className="flex items-center justify-between mb-1 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1 uppercase tracking-wider text-[var(--color-cyan)]">
              <span>{compareMode ? "Subject Line A" : "Chosen Subject Line"}</span>
              <HelpTip
                label="Subject line"
                text="Type the email title people will see in their inbox to estimate how many will open it."
              />
            </span>
            <span className="text-[var(--color-text-secondary)] tabular-nums">
              {forecastA.mobileFit.charCount} chars ·{" "}
              {forecastA.mobileFit.fitsMobile ? "Mobile OK" : "Clips mobile"}
            </span>
          </div>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={subjectA}
              onChange={(e) => {
                setSelectedExpId("custom");
                setSubjectA(e.target.value);
              }}
              placeholder="e.g. Quick question about {{company}}"
              className="w-full pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)]"
            />
          </div>
        </label>

        {compareMode && (
          <label className="lg:col-span-4 block">
            <div className="flex items-center justify-between mb-1 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1 uppercase tracking-wider text-[var(--color-gold)]">
                <span>Subject Line B</span>
                <HelpTip
                  label="Second subject line"
                  text="Type a second title idea here to see which version gets more opens."
                />
              </span>
              <span className="text-[var(--color-text-secondary)] tabular-nums">
                {forecastB?.mobileFit.charCount ?? 0} chars ·{" "}
                {forecastB?.mobileFit.fitsMobile ? "Mobile OK" : "Clips mobile"}
              </span>
            </div>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={subjectB}
                onChange={(e) => {
                  setSelectedExpId("custom");
                  setSubjectB(e.target.value);
                }}
                placeholder="e.g. {{first_name}}, quick idea for {{company}}"
                className="w-full pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-gold)]"
              />
            </div>
          </label>
        )}

        <label className={compareMode ? "lg:col-span-4 block" : "lg:col-span-4 block"}>
          <div className="mb-1 inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Who Is Receiving This?</span>
            <HelpTip
              label="Target audience"
              text="Pick what kind of people are on your list so our open-rate guess matches them."
            />
          </div>
          <div className="relative">
            <Users
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            <select
              aria-label="Target list segment"
              value={segmentId}
              onChange={(e) => setSegmentId(e.target.value as SegmentId)}
              className="w-full pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)]"
            >
              {TARGET_SEGMENTS.map((seg) => (
                <option key={seg.id} value={seg.id}>
                  {seg.name} (avg {seg.baselineOpenRate}%)
                </option>
              ))}
            </select>
          </div>
        </label>

        {!compareMode && (
          <div className="lg:col-span-2 flex items-center gap-1.5 pb-2">
            <label className="inline-flex items-center gap-2 font-mono text-xs text-[var(--color-text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={useOptimalWindow}
                onChange={(e) => setUseOptimalWindow(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
              />
              <Clock className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              <span>Best {optimalWindow.windowStartTime}</span>
            </label>
            <HelpTip
              label="Best send time boost"
              text="Add the extra opens you usually get when sending at your best hour of the day."
            />
          </div>
        )}
      </div>

      {compareMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[var(--color-text-secondary)]">
          <div className="inline-flex items-center gap-1.5">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useOptimalWindow}
                onChange={(e) => setUseOptimalWindow(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
              />
              <Clock className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              <span>
                Include Best Send Time boost ({optimalWindow.windowStartTime}–
                {optimalWindow.windowEndTime} {optimalWindow.timezoneName})
              </span>
            </label>
            <HelpTip
              label="Best send time boost"
              text="Add the extra opens you usually get when sending at your best hour of the day."
            />
          </div>
          <span>{forecastA.segment.description}</span>
        </div>
      )}

      {/* Forecast KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--color-border-subtle)] rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/50">
        <div className="px-4 py-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            {compareMode ? "Subject A Expected Open" : "Expected Open Rate"}
          </div>
          <div className="mt-1 font-display text-3xl font-semibold tabular-nums text-[var(--color-cyan)]">
            {forecastA.predictedOpenRate}%
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
            Range {forecastA.rangeLow}%–{forecastA.rangeHigh}% ·{" "}
            <span
              className={
                forecastA.deltaVsBaseline >= 0
                  ? "text-[var(--color-success)]"
                  : "text-[var(--color-error)]"
              }
            >
              {forecastA.deltaVsBaseline >= 0
                ? `+${forecastA.deltaVsBaseline}`
                : forecastA.deltaVsBaseline}{" "}
              pts vs avg
            </span>
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            {compareMode ? "Subject B Expected Open" : "Projected CTR & Reply"}
          </div>
          {compareMode && forecastB ? (
            <>
              <div className="mt-1 font-display text-3xl font-semibold tabular-nums text-[var(--color-gold)]">
                {forecastB.predictedOpenRate}%
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                Range {forecastB.rangeLow}%–{forecastB.rangeHigh}% ·{" "}
                <span
                  className={
                    forecastB.deltaVsBaseline >= 0
                      ? "text-[var(--color-success)]"
                      : "text-[var(--color-error)]"
                  }
                >
                  {forecastB.deltaVsBaseline >= 0
                    ? `+${forecastB.deltaVsBaseline}`
                    : forecastB.deltaVsBaseline}{" "}
                  pts vs avg
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 font-display text-3xl font-semibold tabular-nums text-[var(--color-gold)]">
                {forecastA.predictedCtr}%
                <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                  CTR
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                ~{forecastA.predictedReplyRate}% expected reply rate
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            {compareMode ? "Projected Split Lead" : "Deliverability Risk"}
          </div>
          {compareMode && projectedWinner ? (
            <>
              <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-success)]">
                {projectedWinner.label}
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                {projectedWinner.diff > 0
                  ? `+${projectedWinner.diff} pts predicted open advantage`
                  : "Even predicted performance"}
              </div>
            </>
          ) : (
            <>
              <div
                className={`mt-1 font-display text-2xl font-semibold flex items-center gap-1.5 ${
                  forecastA.deliverabilityRisk === "Low"
                    ? "text-[var(--color-success)]"
                    : forecastA.deliverabilityRisk === "Moderate"
                      ? "text-[var(--color-gold)]"
                      : "text-[var(--color-error)]"
                }`}
              >
                {forecastA.deliverabilityRisk === "Low" ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <AlertTriangle className="h-5 w-5" />
                )}
                {forecastA.deliverabilityRisk} Risk
              </div>
              <div className="mt-1 font-mono text-[11px] text-[var(--color-text-secondary)]">
                {forecastA.segment.bestTone}
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-3.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
            Segment Benchmark
          </div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
            {forecastA.calibratedBaseline}%
          </div>
          <div className="mt-1 font-mono text-[11px] text-[var(--color-text-secondary)]">
            {forecastA.segment.shortName} · {forecastA.confidenceLevel} confidence
          </div>
        </div>
      </div>

      {/* Main Forecast Grid: Segment Chart + Signal Attribution */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Segment Comparison Chart */}
        <div className="xl:col-span-6 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 p-4 flex flex-col justify-between space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                Expected Open Rate Across Segments
              </h4>
              <p className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                How &ldquo;{subjectA.trim() || "(subject)"}&rdquo; scores per target list
              </p>
            </div>
            <span className="font-mono text-[11px] text-[var(--color-gold)] tabular-nums">
              Selected: {forecastA.segment.shortName} ({forecastA.predictedOpenRate}%)
            </span>
          </div>

          <div className="h-56 w-full" aria-label="Predicted open rate by target list segment">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={forecastA.segmentComparison}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--color-border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortName"
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                  axisLine={{ stroke: "var(--color-border-subtle)" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 75]}
                  unit="%"
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ChartTooltip
                  formatter={(value: number) => [`${value}%`, "Predicted Open Rate"]}
                  contentStyle={{
                    background: "var(--color-bg-elevated)",
                    border: "1px solid var(--color-border-subtle)",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono)",
                  }}
                />
                <Bar dataKey="predictedOpenRate" radius={[3, 3, 0, 0]}>
                  {forecastA.segmentComparison.map((entry) => (
                    <Cell
                      key={entry.segmentId}
                      fill={entry.selected ? "var(--color-gold)" : "rgba(79, 209, 232, 0.55)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Factor Attribution & Optimization Guidance */}
        <div className="xl:col-span-6 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/40 p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                Forecast Signal Breakdown {compareMode ? "(Subject A)" : ""}
              </h4>
              <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                Baseline {forecastA.calibratedBaseline}% → {forecastA.predictedOpenRate}%
              </span>
            </div>

            <div className="divide-y divide-[var(--color-border-subtle)] border-y border-[var(--color-border-subtle)]">
              {forecastA.factors.map((factor) => (
                <div
                  key={factor.id}
                  className="py-2 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-medium text-[var(--color-text-primary)]">
                      {factor.label}
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)]">
                      {factor.detail}
                    </div>
                  </div>
                  <span
                    className={`font-mono tabular-nums whitespace-nowrap shrink-0 font-semibold ${
                      factor.direction === "positive"
                        ? "text-[var(--color-success)]"
                        : factor.direction === "negative"
                          ? "text-[var(--color-error)]"
                          : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {factor.impactPts > 0
                      ? `+${factor.impactPts} pts`
                      : factor.impactPts < 0
                        ? `${factor.impactPts} pts`
                        : "0.0 pts"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {forecastA.suggestions.length > 0 && (
              <div className="space-y-1">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-gold)] flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3" /> Lift Opportunities
                </div>
                <ul className="space-y-1 text-xs text-[var(--color-text-secondary)]">
                  {forecastA.suggestions.map((tip) => (
                    <li key={tip}>· {tip}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--color-border-subtle)]/70 font-mono text-xs">
              <span className="text-[var(--color-text-secondary)]">
                Segment fit:{" "}
                <span className="text-[var(--color-text-primary)]">
                  {forecastA.segment.bestTone}
                </span>
              </span>
              <Link
                to="/experiments"
                className="text-[var(--color-cyan)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                Test in Experiments <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
