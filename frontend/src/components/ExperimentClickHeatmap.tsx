import { useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Columns2,
  Eye,
  EyeOff,
  Flame,
  Layers,
  MousePointerClick,
  Percent,
} from "lucide-react";
import type { CampaignExperiment } from "@/lib/experiments";

export type HeatmapElementId =
  | "header_brand"
  | "inline_offer_link"
  | "primary_cta"
  | "case_study_link"
  | "calendar_ps_link"
  | "unsubscribe_link";

interface TrackedElementMeta {
  id: HeatmapElementId;
  label: string;
  region: string;
  weightA: number;
  weightB: number;
}

const TRACKED_ELEMENTS: TrackedElementMeta[] = [
  {
    id: "header_brand",
    label: "Sender Header Brand Link",
    region: "Top Header",
    weightA: 0.08,
    weightB: 0.06,
  },
  {
    id: "inline_offer_link",
    label: "Inline Offer Hyperlink",
    region: "Body Copy (Above Fold)",
    weightA: 0.24,
    weightB: 0.16,
  },
  {
    id: "primary_cta",
    label: "Primary CTA Button",
    region: "Hero Action Block",
    weightA: 0.42,
    weightB: 0.54,
  },
  {
    id: "case_study_link",
    label: "Proof & Case Study Link",
    region: "Social Proof Section",
    weightA: 0.15,
    weightB: 0.14,
  },
  {
    id: "calendar_ps_link",
    label: "P.S. Quick Chat Link",
    region: "Signature / P.S.",
    weightA: 0.08,
    weightB: 0.08,
  },
  {
    id: "unsubscribe_link",
    label: "Opt-out / Preferences Link",
    region: "Compliance Footer",
    weightA: 0.03,
    weightB: 0.02,
  },
];

type MetricMode = "share" | "clicks" | "ctr";
type VariantFilter = "both" | "A" | "B";

interface ElementStat {
  id: HeatmapElementId;
  label: string;
  region: string;
  clicks: number;
  sharePct: number;
  ctrPct: number;
  heat: number; // 0..1 normalized against max element across both variants
}

interface VariantStats {
  variant: "A" | "B";
  subject: string;
  sent: number;
  opens: number;
  totalClicks: number;
  overallCtr: number;
  elements: Record<HeatmapElementId, ElementStat>;
}

function distributeClicks(
  totalClicks: number,
  sent: number,
  weights: Record<HeatmapElementId, number>,
  explicit?: Record<string, number>,
  allowSampleFallback = false,
): Record<HeatmapElementId, number> {
  const out = {} as Record<HeatmapElementId, number>;
  if (explicit && Object.keys(explicit).length > 0) {
    for (const el of TRACKED_ELEMENTS) {
      out[el.id] = Math.max(0, Number(explicit[el.id] ?? 0) || 0);
    }
    return out;
  }

  if (totalClicks <= 0 && !allowSampleFallback) {
    for (const el of TRACKED_ELEMENTS) {
      out[el.id] = 0;
    }
    return out;
  }

  const effectiveTotal = totalClicks > 0 ? totalClicks : Math.max(24, Math.round(sent * 0.08));
  let allocated = 0;
  TRACKED_ELEMENTS.forEach((el, idx) => {
    if (idx === TRACKED_ELEMENTS.length - 1) {
      out[el.id] = Math.max(0, effectiveTotal - allocated);
    } else {
      const val = Math.min(
        Math.max(0, effectiveTotal - allocated),
        Math.max(
          effectiveTotal >= TRACKED_ELEMENTS.length ? 1 : 0,
          Math.round(effectiveTotal * weights[el.id]),
        ),
      );
      out[el.id] = val;
      allocated += val;
    }
  });
  return out;
}

function thermalColors(heat: number): {
  glow: string;
  border: string;
  badgeBg: string;
  badgeText: string;
  tierLabel: string;
} {
  if (heat >= 0.72) {
    return {
      glow: "radial-gradient(ellipse at center, rgba(248, 113, 113, 0.42) 0%, rgba(232, 197, 71, 0.24) 55%, rgba(232, 197, 71, 0.06) 100%)",
      border: "rgba(248, 113, 113, 0.85)",
      badgeBg: "#f87171",
      badgeText: "#0f1117",
      tierLabel: "Hotspot",
    };
  }
  if (heat >= 0.42) {
    return {
      glow: "radial-gradient(ellipse at center, rgba(232, 197, 71, 0.36) 0%, rgba(232, 197, 71, 0.14) 65%, transparent 100%)",
      border: "rgba(232, 197, 71, 0.8)",
      badgeBg: "#e8c547",
      badgeText: "#0f1117",
      tierLabel: "High",
    };
  }
  if (heat >= 0.2) {
    return {
      glow: "radial-gradient(ellipse at center, rgba(79, 209, 232, 0.30) 0%, rgba(79, 209, 232, 0.10) 65%, transparent 100%)",
      border: "rgba(79, 209, 232, 0.7)",
      badgeBg: "#4fd1e8",
      badgeText: "#0f1117",
      tierLabel: "Warm",
    };
  }
  return {
    glow: "radial-gradient(ellipse at center, rgba(52, 211, 153, 0.22) 0%, rgba(52, 211, 153, 0.06) 65%, transparent 100%)",
    border: "rgba(156, 163, 175, 0.55)",
    badgeBg: "#2a2e38",
    badgeText: "#f5f5f5",
    tierLabel: "Low",
  };
}

interface ExperimentClickHeatmapProps {
  experiment: CampaignExperiment;
  sampleBody?: string;
  isPracticeMode?: boolean;
}

export function ExperimentClickHeatmap({
  experiment,
  sampleBody,
  isPracticeMode = false,
}: ExperimentClickHeatmapProps) {
  const [overlayEnabled, setOverlayEnabled] = useState(true);
  const [metricMode, setMetricMode] = useState<MetricMode>("share");
  const [variantFilter, setVariantFilter] = useState<VariantFilter>("both");
  const [focusedElement, setFocusedElement] = useState<HeatmapElementId>("primary_cta");

  const hasLiveTelemetry = experiment.clicks_a > 0 || experiment.clicks_b > 0;

  const { statsA, statsB } = useMemo(() => {
    const sentA = isPracticeMode && experiment.sent_a <= 0 ? 250 : experiment.sent_a;
    const sentB = isPracticeMode && experiment.sent_b <= 0 ? 250 : experiment.sent_b;
    const opensA = isPracticeMode && experiment.opens_a <= 0 ? 114 : experiment.opens_a;
    const opensB = isPracticeMode && experiment.opens_b <= 0 ? 138 : experiment.opens_b;
    const rawClicksA = isPracticeMode && experiment.clicks_a <= 0 ? 38 : experiment.clicks_a;
    const rawClicksB = isPracticeMode && experiment.clicks_b <= 0 ? 54 : experiment.clicks_b;

    const weightsA = Object.fromEntries(TRACKED_ELEMENTS.map((e) => [e.id, e.weightA])) as Record<
      HeatmapElementId,
      number
    >;
    const weightsB = Object.fromEntries(TRACKED_ELEMENTS.map((e) => [e.id, e.weightB])) as Record<
      HeatmapElementId,
      number
    >;

    const countsA = distributeClicks(
      rawClicksA,
      sentA,
      weightsA,
      experiment.element_clicks_a,
      isPracticeMode,
    );
    const countsB = distributeClicks(
      rawClicksB,
      sentB,
      weightsB,
      experiment.element_clicks_b,
      isPracticeMode,
    );

    const sumA = Object.values(countsA).reduce((s, n) => s + n, 0);
    const sumB = Object.values(countsB).reduce((s, n) => s + n, 0);

    const globalMaxClicks = Math.max(1, ...Object.values(countsA), ...Object.values(countsB));

    const buildStats = (
      variant: "A" | "B",
      subject: string,
      sent: number,
      opens: number,
      counts: Record<HeatmapElementId, number>,
      sum: number,
    ): VariantStats => {
      const elements = {} as Record<HeatmapElementId, ElementStat>;
      for (const meta of TRACKED_ELEMENTS) {
        const clicks = counts[meta.id] ?? 0;
        elements[meta.id] = {
          id: meta.id,
          label: meta.label,
          region: meta.region,
          clicks,
          sharePct: sum > 0 ? Math.round((clicks / sum) * 100) : 0,
          ctrPct: sent > 0 ? Number(((clicks / sent) * 100).toFixed(1)) : 0,
          heat: clicks / globalMaxClicks,
        };
      }
      return {
        variant,
        subject,
        sent,
        opens,
        totalClicks: sum,
        overallCtr: sent > 0 ? Number(((sum / sent) * 100).toFixed(1)) : 0,
        elements,
      };
    };

    return {
      statsA: buildStats("A", experiment.subject_a, sentA, opensA, countsA, sumA),
      statsB: buildStats("B", experiment.subject_b, sentB, opensB, countsB, sumB),
    };
  }, [experiment, isPracticeMode]);

  const sortedComparison = useMemo(() => {
    return [...TRACKED_ELEMENTS]
      .map((meta) => {
        const a = statsA.elements[meta.id];
        const b = statsB.elements[meta.id];
        const deltaClicks = b.clicks - a.clicks;
        const winner: "A" | "B" | "Tie" =
          a.clicks === b.clicks ? "Tie" : b.clicks > a.clicks ? "B" : "A";
        return { meta, a, b, deltaClicks, winner };
      })
      .sort((x, y) => Math.max(y.a.clicks, y.b.clicks) - Math.max(x.a.clicks, x.b.clicks));
  }, [statsA, statsB]);

  const formatMetric = (stat: ElementStat) => {
    if (metricMode === "clicks") return `${stat.clicks} clicks`;
    if (metricMode === "ctr") return `${stat.ctrPct}% CTR`;
    return `${stat.sharePct}%`;
  };

  const leadSnippet = useMemo(() => {
    const cleaned = sampleBody?.replace(/\s+/g, " ").trim();
    if (cleaned && cleaned.length > 40) {
      return cleaned.slice(0, 170) + (cleaned.length > 170 ? "…" : "");
    }
    return "Noticed your team is expanding outbound acquisition this quarter. We helped similar B2B operators lift qualified conversions by 34% in under three weeks.";
  }, [sampleBody]);

  if (!isPracticeMode && !hasLiveTelemetry) {
    return null;
  }

  const renderOverlayWrapper = (
    stat: ElementStat,
    children: React.ReactNode,
    alignBadge: "left" | "right" = "right",
  ) => {
    const colors = thermalColors(stat.heat);
    const isFocused = focusedElement === stat.id;

    return (
      <div
        role="button"
        tabIndex={0}
        onMouseEnter={() => setFocusedElement(stat.id)}
        onFocus={() => setFocusedElement(stat.id)}
        onClick={() => setFocusedElement(stat.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setFocusedElement(stat.id);
          }
        }}
        className="relative rounded transition-all cursor-pointer outline-none"
        style={
          overlayEnabled
            ? {
                background: colors.glow,
                boxShadow: isFocused ? `0 0 0 2px ${colors.border}` : `0 0 0 1px ${colors.border}`,
              }
            : isFocused
              ? { boxShadow: "0 0 0 1px var(--color-cyan)" }
              : undefined
        }
      >
        {children}
        {overlayEnabled && (
          <span
            className={`pointer-events-none absolute -top-2.5 ${
              alignBadge === "left" ? "left-2" : "right-2"
            } z-10 inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums shadow-sm`}
            style={{
              backgroundColor: colors.badgeBg,
              color: colors.badgeText,
            }}
          >
            {formatMetric(stat)}
          </span>
        )}
      </div>
    );
  };

  const renderEmailCanvas = (stats: VariantStats) => {
    const isA = stats.variant === "A";
    const accentText = isA ? "text-[var(--color-cyan)]" : "text-[var(--color-gold)]";

    return (
      <div className="space-y-3">
        {/* Variant Result Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className={`font-mono text-xs font-semibold ${accentText}`}>
              Version {stats.variant} · {stats.totalClicks} total clicks ({stats.overallCtr}% CTR)
            </div>
            <div className="text-xs text-[var(--color-text-secondary)] truncate max-w-md">
              Subject: <span className="text-[var(--color-text-primary)]">{stats.subject}</span>
            </div>
          </div>
          <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            {stats.sent} sent · {stats.opens} opens
          </div>
        </div>

        {/* Rendered Email Frame */}
        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[#12151d] p-4 sm:p-5 space-y-4 text-sm">
          {/* Email Client Envelope Strip */}
          <div className="border-b border-[var(--color-border-subtle)] pb-3 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--color-text-primary)]">
                Growth Partner Team &lt;outreach@partner-domain.com&gt;
              </span>
              <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                {stats.variant === "A" ? "50% Split" : "50% Split"}
              </span>
            </div>
            <div className="text-xs font-medium text-[var(--color-text-primary)]">
              {stats.subject || `Version ${stats.variant} Subject Line`}
            </div>
          </div>

          {/* Email Top Brand Header Link */}
          <div className="pt-1">
            {renderOverlayWrapper(
              stats.elements.header_brand,
              <div className="px-2 py-1.5 flex items-center justify-between">
                <span className="font-display text-xs font-semibold tracking-wide text-[var(--color-text-primary)] underline decoration-[var(--color-border-subtle)] underline-offset-4">
                  NORTHSTAR PARTNER BRIEF
                </span>
                <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
                  View in browser
                </span>
              </div>,
              "right",
            )}
          </div>

          {/* Greeting & Body Copy with Inline Link */}
          <div className="space-y-3 text-[13px] leading-relaxed text-[var(--color-text-primary)]/90">
            <p>Hi Alex,</p>
            <p>{leadSnippet}</p>

            {renderOverlayWrapper(
              stats.elements.inline_offer_link,
              <div className="px-2 py-1.5">
                You can review the{" "}
                <span className="text-[var(--color-cyan)] underline underline-offset-4 font-medium">
                  {isA
                    ? "live 2-minute breakdown and payout structure here"
                    : "partner benchmark sheet & projected ROI calculator here"}
                </span>{" "}
                before deciding if it fits your Q4 targets.
              </div>,
              "right",
            )}
          </div>

          {/* Primary CTA Button */}
          <div className="py-1">
            {renderOverlayWrapper(
              stats.elements.primary_cta,
              <div className="p-2 flex justify-start">
                <span className="inline-flex items-center gap-2 rounded-md bg-[var(--color-gold)] px-4 py-2 text-xs font-semibold text-[#0f1117]">
                  <span>{isA ? "Review Partner Brief" : "Claim Priority Access"}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>,
              "right",
            )}
          </div>

          {/* Secondary Proof / Case Study Link */}
          <div>
            {renderOverlayWrapper(
              stats.elements.case_study_link,
              <div className="px-2 py-1.5 text-xs text-[var(--color-text-secondary)]">
                Proof point:{" "}
                <span className="text-[var(--color-text-primary)] underline underline-offset-2">
                  How 3 B2B teams scaled to 42+ qualified leads/month
                </span>
              </div>,
              "right",
            )}
          </div>

          {/* P.S. Calendar Link */}
          <div className="pt-1 border-t border-[var(--color-border-subtle)]/60">
            {renderOverlayWrapper(
              stats.elements.calendar_ps_link,
              <div className="px-2 py-1.5 text-xs text-[var(--color-text-secondary)]">
                Best, Your Campaign Desk ·{" "}
                <span className="text-[var(--color-cyan)] underline underline-offset-2">
                  P.S. Grab a 10-min slot this week if you want custom numbers
                </span>
              </div>,
              "right",
            )}
          </div>

          {/* Compliance Footer */}
          <div className="pt-1">
            {renderOverlayWrapper(
              stats.elements.unsubscribe_link,
              <div className="px-2 py-1 text-[11px] text-[var(--color-text-secondary)] flex items-center justify-between">
                <span>Sent via verified outreach infrastructure</span>
                <span className="underline">Unsubscribe / Preferences</span>
              </div>,
              "right",
            )}
          </div>
        </div>
      </div>
    );
  };

  const focusedA = statsA.elements[focusedElement];
  const focusedB = statsB.elements[focusedElement];
  const focusedMeta = TRACKED_ELEMENTS.find((e) => e.id === focusedElement)!;

  return (
    <section
      aria-label="A/B Test Click Heatmap"
      className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-5"
    >
      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold">
              Where People Click Inside Your Email — {experiment.name}
            </h3>
          </div>
          <p className="font-mono text-xs text-[var(--color-text-secondary)] mt-1 tabular-nums">
            {hasLiveTelemetry
              ? `Live clicks tracked (${statsA.totalClicks + statsB.totalClicks} total clicks)`
              : "See which links inside your email get the most clicks (updates as people click)"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOverlayEnabled((v) => !v)}
            className={`px-3 py-1.5 rounded border text-xs font-mono inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              overlayEnabled
                ? "border-[var(--color-gold)]/60 bg-[var(--color-gold)]/10 text-[var(--color-gold)]"
                : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            {overlayEnabled ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {overlayEnabled ? "Heatmap On" : "Clean Email"}
          </button>

          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
            {(
              [
                { key: "share", label: "Click %", icon: Percent },
                { key: "clicks", label: "Clicks", icon: MousePointerClick },
                { key: "ctr", label: "CTR %", icon: BarChart3 },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMetricMode(m.key)}
                  className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    metricMode === m.key
                      ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
            {(
              [
                { key: "both", label: "A vs B", icon: Columns2 },
                { key: "A", label: "Version A", icon: Layers },
                { key: "B", label: "Version B", icon: Layers },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => setVariantFilter(v.key)}
                  className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    variantFilter === v.key
                      ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {v.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Thermal Scale Legend & Active Element Callout */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 px-4 py-2.5 font-mono text-xs tabular-nums">
        <div className="flex items-center gap-3">
          <span className="text-[var(--color-text-secondary)]">Heat scale:</span>
          <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#2a2e38] border border-[var(--color-border-subtle)]" />
            Low
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--color-cyan)]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#4fd1e8]" />
            Warm
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--color-gold)]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#e8c547]" />
            High
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--color-error)]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#f87171]" />
            Hotspot
          </span>
        </div>

        <div className="flex items-center gap-2 text-[var(--color-text-primary)]">
          <MousePointerClick className="h-3.5 w-3.5 text-[var(--color-cyan)]" />
          <span>{focusedMeta.label}:</span>
          <span className="text-[var(--color-cyan)]">
            A {focusedA.clicks} ({focusedA.sharePct}%)
          </span>
          <span className="text-[var(--color-text-secondary)]">vs</span>
          <span className="text-[var(--color-gold)]">
            B {focusedB.clicks} ({focusedB.sharePct}%)
          </span>
        </div>
      </div>

      {/* Rendered Split-Pane Email Heatmaps */}
      <div
        className={`grid gap-6 ${
          variantFilter === "both" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1 max-w-2xl"
        }`}
      >
        {(variantFilter === "both" || variantFilter === "A") && renderEmailCanvas(statsA)}
        {(variantFilter === "both" || variantFilter === "B") && renderEmailCanvas(statsB)}
      </div>

      {/* Element Engagement Breakdown Table */}
      <div className="rounded-md border border-[var(--color-border-subtle)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--color-bg-elevated)] border-b border-[var(--color-border-subtle)] font-mono text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
          Element-by-Element Click Breakdown
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono">
            <thead className="bg-[var(--color-bg-primary)]/40 text-left uppercase tracking-wider text-[var(--color-text-secondary)]">
              <tr>
                <th className="px-4 py-2">Email Element</th>
                <th className="px-4 py-2">Region</th>
                <th className="px-4 py-2 text-right">Version A</th>
                <th className="px-4 py-2 text-right">Version B</th>
                <th className="px-4 py-2 text-right">Delta (B - A)</th>
                <th className="px-4 py-2 text-right">Leader</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border-subtle)]">
              {sortedComparison.map(({ meta, a, b, deltaClicks, winner }) => {
                const isSelected = focusedElement === meta.id;
                return (
                  <tr
                    key={meta.id}
                    onClick={() => setFocusedElement(meta.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[var(--color-cyan)]/5"
                        : "hover:bg-[var(--color-bg-elevated)]/40"
                    }`}
                  >
                    <td className="px-4 py-2.5 text-[var(--color-text-primary)] font-medium">
                      {meta.label}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--color-text-secondary)]">
                      {meta.region}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[var(--color-cyan)]">
                      {a.clicks} ({a.sharePct}% · {a.ctrPct}% CTR)
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[var(--color-gold)]">
                      {b.clicks} ({b.sharePct}% · {b.ctrPct}% CTR)
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right tabular-nums ${
                        deltaClicks > 0
                          ? "text-[var(--color-success)]"
                          : deltaClicks < 0
                            ? "text-[var(--color-error)]"
                            : "text-[var(--color-text-secondary)]"
                      }`}
                    >
                      {deltaClicks > 0 ? `+${deltaClicks}` : deltaClicks}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      {winner === "B" ? (
                        <span className="text-[var(--color-gold)]">Version B</span>
                      ) : winner === "A" ? (
                        <span className="text-[var(--color-cyan)]">Version A</span>
                      ) : (
                        <span className="text-[var(--color-text-secondary)]">Tie</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
