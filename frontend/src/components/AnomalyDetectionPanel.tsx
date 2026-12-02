import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Play,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import {
  buildAnomalyTestSample,
  detectPerformanceAnomalies,
  loadAnomalyConfig,
  saveAnomalyConfig,
  type AnomalyDetectionConfig,
  type AnomalyMetric,
  type DailyMetricSample,
} from "@/lib/anomalyDetection";
import { logAnomalyNotification } from "@/lib/notifications";

export function AnomalyDetectionPanel({
  dailyTrend30,
  campaignId,
  isLiveCampaign,
}: {
  dailyTrend30: DailyMetricSample[];
  campaignId: string;
  isLiveCampaign: boolean;
}) {
  const [config, setConfig] = useState<AnomalyDetectionConfig>(() => loadAnomalyConfig());
  const [testModeActive, setTestModeActive] = useState(false);
  const lastAlertToastKey = useRef<string>("");

  const campaignLabel = useMemo(() => {
    const trimmed = campaignId.trim();
    if (trimmed) return `Campaign ${trimmed}`;
    return isLiveCampaign ? "Live Campaign" : "30-Day Baseline Monitor";
  }, [campaignId, isLiveCampaign]);

  const activeSeries = useMemo(
    () => (testModeActive ? buildAnomalyTestSample(dailyTrend30, 0.52) : dailyTrend30),
    [dailyTrend30, testModeActive],
  );

  const evaluation = useMemo(
    () => detectPerformanceAnomalies(activeSeries, config),
    [activeSeries, config],
  );

  const updateConfig = (next: AnomalyDetectionConfig) => {
    setConfig(next);
    saveAnomalyConfig(next);
  };

  // Automatically log notifications whenever live campaign performance drops below threshold
  useEffect(() => {
    if (!config.enabled || testModeActive || evaluation.anomalies.length === 0) return;
    let newlyLogged = 0;
    for (const anomaly of evaluation.anomalies) {
      const { created } = logAnomalyNotification(anomaly, campaignLabel, {
        isTestSimulation: false,
      });
      if (created) newlyLogged += 1;
    }
    const toastSig = `${campaignLabel}:${evaluation.latestDateKey}:${evaluation.anomalies.map((a) => a.metric).join(",")}`;
    if (newlyLogged > 0 && lastAlertToastKey.current !== toastSig) {
      lastAlertToastKey.current = toastSig;
      const top = evaluation.anomalies[0];
      toast.error(`Anomaly detected: ${top.summary}`);
    }
  }, [config.enabled, testModeActive, evaluation, campaignLabel]);

  const handleTriggerDiagnosticTest = () => {
    const simulatedSeries = buildAnomalyTestSample(dailyTrend30, 0.52);
    const simResult = detectPerformanceAnomalies(simulatedSeries, {
      ...config,
      enabled: true,
    });
    setTestModeActive(true);

    if (simResult.anomalies.length === 0) {
      toast.info("No anomaly triggered at the current baseline.");
      return;
    }

    for (const anomaly of simResult.anomalies) {
      logAnomalyNotification(anomaly, campaignLabel, { isTestSimulation: true });
    }
    const primary = simResult.anomalies[0];
    toast.warning(
      `Anomaly alert sent to Notification Center (${simResult.anomalies.length} metric${simResult.anomalies.length === 1 ? "" : "s"} flagged, e.g. ${primary.metricLabel} -${primary.dropPct}%).`,
    );
  };

  const toggleMetric = (metric: AnomalyMetric) => {
    updateConfig({
      ...config,
      monitoredMetrics: {
        ...config.monitoredMetrics,
        [metric]: !config.monitoredMetrics[metric],
      },
    });
  };

  return (
    <section className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert
              className={`h-4 w-4 ${
                evaluation.anomalies.length > 0
                  ? "text-[var(--color-error)]"
                  : "text-[var(--color-success)]"
              }`}
              aria-hidden="true"
            />
            <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              Health &amp; Drop Alerts
            </h3>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            {config.enabled
              ? `Watches ${campaignLabel} and warns you if opens or clicks drop by ≥${config.dropThresholdPct}%`
              : "Drop alerts paused"}
            {testModeActive && " · Showing simulated drop preview"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] whitespace-nowrap shrink-0">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => updateConfig({ ...config, enabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
              />
              <Bell className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              <span>Auto-Alert</span>
            </label>
            <HelpTip
              label="Auto-Alert"
              text="Turn this on to get instant warnings if your opens or clicks suddenly drop."
            />
          </div>

          <div className="inline-flex items-center gap-1.5">
            <div className="relative">
              <SlidersHorizontal
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Anomaly drop threshold"
                value={config.dropThresholdPct}
                onChange={(e) =>
                  updateConfig({ ...config, dropThresholdPct: Number(e.target.value) })
                }
                className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)]"
              >
                <option value={15}>Sensitivity: ≥15% drop</option>
                <option value={25}>Sensitivity: ≥25% drop</option>
                <option value={35}>Sensitivity: ≥35% drop</option>
                <option value={50}>Sensitivity: ≥50% drop</option>
              </select>
            </div>
            <HelpTip
              label="Drop warning sensitivity"
              text="Pick how big a drop triggers an alert, from tiny 15% dips to major 50% drops."
            />
          </div>

          {testModeActive ? (
            <button
              type="button"
              onClick={() => setTestModeActive(false)}
              className="rounded border border-[var(--color-border-subtle)] px-3 py-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit Test Preview</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTriggerDiagnosticTest}
              className="rounded border border-[var(--color-gold)]/55 px-3 py-1.5 text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3 w-3" aria-hidden="true" /> Test Drop Alert
            </button>
          )}
        </div>
      </div>

      {/* Monitored Metrics Baseline Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/45">
        {evaluation.summaries.map((item) => {
          const isAlert = item.status === "warning" || item.status === "critical";
          const unitSuffix = item.unit === "%" ? "%" : "";
          return (
            <div key={item.metric} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-mono text-[var(--color-text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={() => toggleMetric(item.metric)}
                      className="h-3.5 w-3.5 accent-[var(--color-cyan)] rounded cursor-pointer"
                    />
                    <span className="uppercase tracking-wider">{item.label}</span>
                  </label>
                  <HelpTip
                    label={`Watch ${item.label}`}
                    text={`Check this box so we watch ${item.label.toLowerCase()} for sudden drops.`}
                  />
                </div>
                <span
                  className={`font-mono text-[11px] font-medium whitespace-nowrap ${
                    item.status === "critical"
                      ? "text-[var(--color-error)]"
                      : item.status === "warning"
                        ? "text-[var(--color-gold)]"
                        : item.status === "disabled"
                          ? "text-[var(--color-text-secondary)]"
                          : "text-[var(--color-success)]"
                  }`}
                >
                  {item.status === "critical"
                    ? "Critical Drop"
                    : item.status === "warning"
                      ? "Warning Drop"
                      : item.status === "disabled"
                        ? "Muted"
                        : "Within Range"}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div className="font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
                  {item.currentValue}
                  {unitSuffix}
                  <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                    vs {item.rollingAvg30}
                    {unitSuffix} 30d avg
                  </span>
                </div>
                <span
                  className={`font-mono text-xs tabular-nums font-medium ${
                    isAlert
                      ? "text-[var(--color-error)]"
                      : item.deltaPct >= 0
                        ? "text-[var(--color-success)]"
                        : "text-[var(--color-text-secondary)]"
                  }`}
                >
                  {item.deltaPct > 0 ? `+${item.deltaPct}%` : `${item.deltaPct}%`}
                </span>
              </div>

              <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                Latest day ({evaluation.latestDateLabel}) · σ {item.stdDev30} · z-score{" "}
                {item.zScore > 0 ? `+${item.zScore}` : item.zScore}
              </div>
            </div>
          );
        })}
      </div>

      {/* Active Anomaly Status Strip */}
      {evaluation.anomalies.length > 0 ? (
        <div className="divide-y divide-[var(--color-border-subtle)] rounded border border-[var(--color-error)]/40 bg-[var(--color-error)]/5">
          {evaluation.anomalies.map((anomaly) => (
            <div
              key={anomaly.id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    anomaly.severity === "critical"
                      ? "text-[var(--color-error)]"
                      : "text-[var(--color-gold)]"
                  }`}
                />
                <div>
                  <div className="font-medium text-[var(--color-text-primary)]">
                    {anomaly.summary}
                  </div>
                  <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                    Action: {anomaly.recommendedAction}
                  </div>
                </div>
              </div>
              <span className="font-mono text-[11px] text-[var(--color-gold)] whitespace-nowrap shrink-0">
                Logged to Notification Center
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-text-secondary)]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success)] shrink-0" />
          <span>
            No active anomalies detected — all enabled metrics are above the -
            {config.dropThresholdPct}% 30-day rolling average threshold.
          </span>
        </div>
      )}
    </section>
  );
}
