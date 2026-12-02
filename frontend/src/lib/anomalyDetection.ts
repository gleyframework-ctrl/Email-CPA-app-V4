export type AnomalyMetric = "opens" | "clicks" | "ctor";
export type AnomalySeverity = "warning" | "critical";

export interface DailyMetricSample {
  dateKey: string;
  label: string;
  opens: number;
  clicks: number;
  ctor: number;
}

export interface AnomalyDetectionConfig {
  enabled: boolean;
  dropThresholdPct: number;
  criticalThresholdPct: number;
  minBaselineDailyValue: number;
  monitoredMetrics: {
    opens: boolean;
    clicks: boolean;
    ctor: boolean;
  };
}

export interface MetricBaselineSummary {
  metric: AnomalyMetric;
  label: string;
  unit: string;
  currentValue: number;
  rollingAvg30: number;
  stdDev30: number;
  deltaPct: number; // negative means drop below 30d rolling avg
  zScore: number;
  status: "nominal" | "warning" | "critical" | "disabled";
  enabled: boolean;
}

export interface PerformanceAnomaly {
  id: string;
  metric: AnomalyMetric;
  metricLabel: string;
  severity: AnomalySeverity;
  dateKey: string;
  dateLabel: string;
  currentValue: number;
  rollingAvg30: number;
  dropPct: number;
  thresholdPct: number;
  zScore: number;
  unit: string;
  summary: string;
  recommendedAction: string;
}

export interface AnomalyEvaluationResult {
  evaluatedAt: string;
  latestDateKey: string;
  latestDateLabel: string;
  summaries: MetricBaselineSummary[];
  anomalies: PerformanceAnomaly[];
}

const ANOMALY_CONFIG_KEY = "ie_anomaly_detection_config_v1";

export const DEFAULT_ANOMALY_CONFIG: AnomalyDetectionConfig = {
  enabled: true,
  dropThresholdPct: 25,
  criticalThresholdPct: 45,
  minBaselineDailyValue: 3,
  monitoredMetrics: {
    opens: true,
    clicks: true,
    ctor: true,
  },
};

export function loadAnomalyConfig(): AnomalyDetectionConfig {
  if (typeof window === "undefined") return DEFAULT_ANOMALY_CONFIG;
  try {
    const raw = window.localStorage.getItem(ANOMALY_CONFIG_KEY);
    if (!raw) return DEFAULT_ANOMALY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AnomalyDetectionConfig>;
    return {
      enabled: parsed.enabled ?? DEFAULT_ANOMALY_CONFIG.enabled,
      dropThresholdPct:
        Number.isFinite(Number(parsed.dropThresholdPct)) && Number(parsed.dropThresholdPct) >= 5
          ? Math.min(90, Math.round(Number(parsed.dropThresholdPct)))
          : DEFAULT_ANOMALY_CONFIG.dropThresholdPct,
      criticalThresholdPct:
        Number.isFinite(Number(parsed.criticalThresholdPct)) &&
        Number(parsed.criticalThresholdPct) >= 15
          ? Math.min(95, Math.round(Number(parsed.criticalThresholdPct)))
          : DEFAULT_ANOMALY_CONFIG.criticalThresholdPct,
      minBaselineDailyValue:
        Number.isFinite(Number(parsed.minBaselineDailyValue)) &&
        Number(parsed.minBaselineDailyValue) >= 1
          ? Math.round(Number(parsed.minBaselineDailyValue))
          : DEFAULT_ANOMALY_CONFIG.minBaselineDailyValue,
      monitoredMetrics: {
        opens: parsed.monitoredMetrics?.opens ?? true,
        clicks: parsed.monitoredMetrics?.clicks ?? true,
        ctor: parsed.monitoredMetrics?.ctor ?? true,
      },
    };
  } catch {
    return DEFAULT_ANOMALY_CONFIG;
  }
}

export function saveAnomalyConfig(config: AnomalyDetectionConfig): AnomalyDetectionConfig {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ANOMALY_CONFIG_KEY, JSON.stringify(config));
    } catch {
      /* ignore storage errors */
    }
  }
  return config;
}

function calcMeanAndStdDev(values: number[]): { mean: number; stdDev: number } {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return {
    mean: Number(mean.toFixed(1)),
    stdDev: Number(Math.sqrt(variance).toFixed(2)),
  };
}

const METRIC_META: Record<
  AnomalyMetric,
  { label: string; unit: string; recommendedAction: string }
> = {
  opens: {
    label: "Daily Email Opens",
    unit: "opens",
    recommendedAction:
      "Check sender warm-up caps, run a bounce scan, and verify seed list inbox placement.",
  },
  clicks: {
    label: "Daily Email Clicks",
    unit: "clicks",
    recommendedAction:
      "Inspect offer CTA links in the Click Heatmap and review subject/body alignment.",
  },
  ctor: {
    label: "Click-to-Open Rate",
    unit: "%",
    recommendedAction:
      "Test a clearer offer CTA or run an A/B experiment to isolate intent drop-off.",
  },
};

export function detectPerformanceAnomalies(
  dailyTrend30: DailyMetricSample[],
  config: AnomalyDetectionConfig = DEFAULT_ANOMALY_CONFIG,
): AnomalyEvaluationResult {
  const nowIso = new Date().toISOString();
  if (dailyTrend30.length < 2) {
    return {
      evaluatedAt: nowIso,
      latestDateKey: dailyTrend30[0]?.dateKey ?? "",
      latestDateLabel: dailyTrend30[0]?.label ?? "—",
      summaries: [],
      anomalies: [],
    };
  }

  const latest = dailyTrend30[dailyTrend30.length - 1];
  const priorWindow = dailyTrend30.slice(0, -1);

  const metrics: AnomalyMetric[] = ["opens", "clicks", "ctor"];
  const summaries: MetricBaselineSummary[] = [];
  const anomalies: PerformanceAnomaly[] = [];

  for (const metric of metrics) {
    const meta = METRIC_META[metric];
    const enabled = config.monitoredMetrics[metric];
    const priorValues = priorWindow.map((row) => row[metric]);
    const { mean: rollingAvg30, stdDev: stdDev30 } = calcMeanAndStdDev(priorValues);
    const currentValue = latest[metric];

    const deltaPct =
      rollingAvg30 > 0
        ? Number((((currentValue - rollingAvg30) / rollingAvg30) * 100).toFixed(1))
        : 0;
    const dropPct = deltaPct < 0 ? Math.abs(deltaPct) : 0;
    const zScore = stdDev30 > 0 ? Number(((currentValue - rollingAvg30) / stdDev30).toFixed(2)) : 0;

    const minFloor = metric === "ctor" ? 8 : config.minBaselineDailyValue;
    const triggered =
      config.enabled && enabled && rollingAvg30 >= minFloor && dropPct >= config.dropThresholdPct;

    const severity: AnomalySeverity =
      dropPct >= Math.max(config.criticalThresholdPct, config.dropThresholdPct + 15)
        ? "critical"
        : "warning";

    const status: MetricBaselineSummary["status"] = !enabled
      ? "disabled"
      : triggered
        ? severity
        : "nominal";

    summaries.push({
      metric,
      label: meta.label,
      unit: meta.unit,
      currentValue,
      rollingAvg30,
      stdDev30,
      deltaPct,
      zScore,
      status,
      enabled,
    });

    if (triggered) {
      const valText = metric === "ctor" ? `${currentValue}%` : `${currentValue} ${meta.unit}`;
      const avgText = metric === "ctor" ? `${rollingAvg30}%` : `${rollingAvg30} ${meta.unit}`;
      anomalies.push({
        id: `anom_${metric}_${latest.dateKey}`,
        metric,
        metricLabel: meta.label,
        severity,
        dateKey: latest.dateKey,
        dateLabel: latest.label,
        currentValue,
        rollingAvg30,
        dropPct,
        thresholdPct: config.dropThresholdPct,
        zScore,
        unit: meta.unit,
        summary: `${meta.label} dropped ${dropPct}% below the 30-day rolling average (${valText} vs ${avgText}).`,
        recommendedAction: meta.recommendedAction,
      });
    }
  }

  return {
    evaluatedAt: nowIso,
    latestDateKey: latest.dateKey,
    latestDateLabel: latest.label,
    summaries,
    anomalies,
  };
}

/**
 * Creates a single simulated latest-day drop series based on the active 30-day trend
 * so operators can test anomaly alerting end-to-end without mutating live charts.
 */
export function buildAnomalyTestSample(
  dailyTrend30: DailyMetricSample[],
  dropFactor = 0.52,
): DailyMetricSample[] {
  if (dailyTrend30.length < 2) return dailyTrend30;
  const copy = [...dailyTrend30];
  const last = copy[copy.length - 1];
  const priorOpens = calcMeanAndStdDev(copy.slice(0, -1).map((d) => d.opens)).mean;
  const priorClicks = calcMeanAndStdDev(copy.slice(0, -1).map((d) => d.clicks)).mean;

  const droppedOpens = Math.max(1, Math.round(priorOpens * (1 - dropFactor)));
  const droppedClicks = Math.max(0, Math.round(priorClicks * (1 - (dropFactor + 0.14))));
  const droppedCtor = droppedOpens > 0 ? Math.round((droppedClicks / droppedOpens) * 100) : 0;

  copy[copy.length - 1] = {
    ...last,
    opens: droppedOpens,
    clicks: droppedClicks,
    ctor: droppedCtor,
  };
  return copy;
}
