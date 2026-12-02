import { useEffect, useMemo, useState } from "react";
import { BarChart3, Building2, Tag } from "lucide-react";
import { DashboardCard, type DashboardCardMetric } from "@/components/DashboardCard";
import { DataChart, type DataChartSeries } from "@/components/DataChart";
import { EmptyState } from "@/components/EmptyState";
import {
  getTrainingContexts,
  subscribeStrategyTrainer,
  type TrainingContextEntry,
} from "@/lib/strategyTrainer";
import { cn } from "@/lib/utils";

export type ContextAnalyticsGroupBy = "industry" | "topic";

export interface ContextAnalyticsProps {
  entries?: TrainingContextEntry[];
  defaultGroupBy?: ContextAnalyticsGroupBy;
  className?: string;
}

interface AnalyticsDatum extends Record<string, unknown> {
  label: string;
  caseStudies: number;
  patterns: number;
  avgConfidencePct: number;
}

const CHART_SERIES: DataChartSeries[] = [
  { key: "caseStudies", label: "Case Studies", color: "cyan" },
  { key: "patterns", label: "Learned Patterns", color: "gold" },
];

function shortenLabel(raw: string, maxLen = 18): string {
  const clean = raw.replace(/\([^)]*\)/g, "").trim() || raw.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function ContextAnalytics({
  entries: controlledEntries,
  defaultGroupBy = "industry",
  className,
}: ContextAnalyticsProps) {
  const [internalEntries, setInternalEntries] = useState<TrainingContextEntry[]>(() =>
    getTrainingContexts(),
  );
  const [groupBy, setGroupBy] = useState<ContextAnalyticsGroupBy>(defaultGroupBy);

  useEffect(() => {
    if (controlledEntries !== undefined) return;
    setInternalEntries(getTrainingContexts());
    return subscribeStrategyTrainer(() => {
      setInternalEntries(getTrainingContexts());
    });
  }, [controlledEntries]);

  const entries = controlledEntries ?? internalEntries;

  const { chartData, metrics, dominantLabel, activeCount, totalPatterns } = useMemo(() => {
    const groups = new Map<
      string,
      { caseStudyIds: Set<string>; patternCount: number; confSum: number; confCount: number }
    >();

    for (const entry of entries) {
      if (groupBy === "industry") {
        const key = shortenLabel(entry.niche || "General CPA");
        const bucket = groups.get(key) ?? {
          caseStudyIds: new Set<string>(),
          patternCount: 0,
          confSum: 0,
          confCount: 0,
        };
        bucket.caseStudyIds.add(entry.id);
        bucket.patternCount += entry.patterns.length;
        for (const p of entry.patterns) {
          bucket.confSum += p.confidencePct;
          bucket.confCount += 1;
        }
        groups.set(key, bucket);
      } else {
        const entryCategories = new Set(entry.patterns.map((p) => p.category));
        if (entryCategories.size === 0) {
          entryCategories.add(entry.category);
        }
        for (const cat of entryCategories) {
          const bucket = groups.get(cat) ?? {
            caseStudyIds: new Set<string>(),
            patternCount: 0,
            confSum: 0,
            confCount: 0,
          };
          bucket.caseStudyIds.add(entry.id);
          groups.set(cat, bucket);
        }
        for (const pat of entry.patterns) {
          const bucket = groups.get(pat.category) ?? {
            caseStudyIds: new Set<string>(),
            patternCount: 0,
            confSum: 0,
            confCount: 0,
          };
          bucket.patternCount += 1;
          bucket.confSum += pat.confidencePct;
          bucket.confCount += 1;
          groups.set(pat.category, bucket);
        }
      }
    }

    const sorted: AnalyticsDatum[] = Array.from(groups.entries())
      .map(([label, stats]) => ({
        label,
        caseStudies: stats.caseStudyIds.size,
        patterns: stats.patternCount,
        avgConfidencePct: stats.confCount > 0 ? Math.round(stats.confSum / stats.confCount) : 85,
      }))
      .sort((a, b) => b.patterns - a.patterns || b.caseStudies - a.caseStudies);

    const allPatterns = entries.flatMap((e) => e.patterns);
    const avgConf =
      allPatterns.length > 0
        ? Math.round(allPatterns.reduce((acc, p) => acc + p.confidencePct, 0) / allPatterns.length)
        : 0;
    const activeTotal = entries.filter((e) => e.active).length;
    const topGroup = sorted[0]?.label ?? "—";

    const cardMetrics: DashboardCardMetric[] = [
      {
        label: "Uploaded Datasets",
        value: entries.length,
        hint: `${activeTotal} armed in Agent`,
        accent: "cyan",
      },
      {
        label: groupBy === "industry" ? "Industries Mapped" : "Topics Covered",
        value: sorted.length,
        hint: `Top: ${topGroup}`,
        accent: "gold",
      },
      {
        label: "Learned Patterns",
        value: allPatterns.length,
        hint: avgConf > 0 ? `${avgConf}% avg confidence` : "Awaiting data",
        accent: "success",
      },
    ];

    return {
      chartData: sorted,
      metrics: cardMetrics,
      dominantLabel: topGroup,
      activeCount: activeTotal,
      totalPatterns: allPatterns.length,
    };
  }, [entries, groupBy]);

  return (
    <DashboardCard
      title="What the AI Knows"
      subtitle="Breakdown of your uploaded examples by industry and topic"
      icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
      status={activeCount > 0 ? "active" : "idle"}
      statusLabel={activeCount > 0 ? `${totalPatterns} Patterns Indexed` : "No Context"}
      metrics={metrics}
      className={cn(className)}
      footer={
        entries.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
            <span>
              Dominant {groupBy === "industry" ? "industry" : "strategy topic"}:{" "}
              <strong className="text-[var(--color-text-primary)]">{dominantLabel}</strong>
            </span>
            <span className="text-[var(--color-cyan)]">
              Synced live with Strategy Trainer &amp; Context Library
            </span>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
          Distribution View
        </span>
        <div
          role="group"
          aria-label="Chart grouping dimension"
          className="inline-flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-[11px]"
        >
          <button
            type="button"
            onClick={() => setGroupBy("industry")}
            className={`rounded px-2.5 py-1 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              groupBy === "industry"
                ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)] font-semibold"
                : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <Building2 className="h-3 w-3" aria-hidden="true" />
            <span>Industries</span>
          </button>
          <button
            type="button"
            onClick={() => setGroupBy("topic")}
            className={`rounded px-2.5 py-1 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              groupBy === "topic"
                ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)] font-semibold"
                : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <Tag className="h-3 w-3" aria-hidden="true" />
            <span>Case Study Topics</span>
          </button>
        </div>
      </div>

      {chartData.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No context analytics available yet"
          description="Upload case studies or historical campaign data in Strategy Trainer to visualize topic and industry distribution."
          className="py-8"
        />
      ) : (
        <DataChart
          data={chartData}
          xKey="label"
          series={CHART_SERIES}
          variant="bar"
          height={230}
          valueFormatter={(val) => `${val}`}
        />
      )}
    </DashboardCard>
  );
}

export default ContextAnalytics;
