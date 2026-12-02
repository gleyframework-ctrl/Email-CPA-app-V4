import { useCallback, useEffect, useState } from "react";
import type { PerformanceAnomaly } from "@/lib/anomalyDetection";
import type { CampaignExperiment, WinnerEvaluation, WinnerMetric } from "@/lib/experiments";

export type NotificationType =
  "auto_winner_promoted" | "manual_winner_promoted" | "performance_anomaly";

export interface WinnerPromotionMetricsSnapshot {
  winningVariant: "A" | "B";
  winningSubject: string;
  losingSubject: string;
  winnerMetric: WinnerMetric;
  metricLabel: string;
  evaluationHours: number;
  elapsedHours: number;
  totalSent: number;
  sentA: number;
  sentB: number;
  opensA: number;
  opensB: number;
  clicksA: number;
  clicksB: number;
  openRateA: number;
  openRateB: number;
  ctrA: number;
  ctrB: number;
  scoreA: number;
  scoreB: number;
  liftPct: number;
  trafficAllocation: string;
}

export interface AnomalyNotificationSnapshot {
  metric: "opens" | "clicks" | "ctor";
  metricLabel: string;
  severity: "warning" | "critical";
  campaignId: string;
  dateKey: string;
  dateLabel: string;
  currentValue: number;
  rollingAvg30: number;
  dropPct: number;
  thresholdPct: number;
  zScore: number;
  unit: string;
  recommendedAction: string;
  isTestSimulation?: boolean;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  experimentId: string;
  experimentName: string;
  offerId?: string;
  createdAt: string;
  read: boolean;
  automatic: boolean;
  metrics?: WinnerPromotionMetricsSnapshot;
  anomaly?: AnomalyNotificationSnapshot;
}

const STORAGE_KEY = "ie_notifications_v1";
const UPDATE_EVENT = "ie:notifications-updated";
const MAX_NOTIFICATIONS = 100;

function notifySubscribers() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
}

export function listNotifications(): AppNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as AppNotification[]).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  } catch {
    return [];
  }
}

function saveNotifications(items: AppNotification[]): AppNotification[] {
  const sorted = [...items]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, MAX_NOTIFICATIONS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      /* ignore storage errors */
    }
    notifySubscribers();
  }
  return sorted;
}

function computeLiftPct(winnerScore: number, loserScore: number): number {
  if (loserScore <= 0) return winnerScore > 0 ? 100 : 0;
  return Number((((winnerScore - loserScore) / loserScore) * 100).toFixed(1));
}

export function logWinnerPromotionNotification(
  exp: CampaignExperiment,
  variant: "A" | "B",
  evalResult: WinnerEvaluation,
  automatic: boolean,
): AppNotification {
  const existing = listNotifications();
  const declaredAt = exp.winner_declared_at ?? new Date().toISOString();

  // Deduplicate repeated evaluation passes for the same promotion timestamp
  const duplicate = existing.find(
    (n) =>
      n.type !== "performance_anomaly" &&
      n.experimentId === exp.id &&
      n.metrics?.winningVariant === variant &&
      Math.abs(new Date(n.createdAt).getTime() - new Date(declaredAt).getTime()) < 5000,
  );
  if (duplicate) return duplicate;

  const winningSubject = variant === "A" ? exp.subject_a : exp.subject_b;
  const losingSubject = variant === "A" ? exp.subject_b : exp.subject_a;
  const winnerScore = variant === "A" ? evalResult.scoreA : evalResult.scoreB;
  const loserScore = variant === "A" ? evalResult.scoreB : evalResult.scoreA;
  const winnerRateLabel = variant === "A" ? evalResult.rateALabel : evalResult.rateBLabel;
  const loserRateLabel = variant === "A" ? evalResult.rateBLabel : evalResult.rateALabel;
  const liftPct = computeLiftPct(winnerScore, loserScore);

  const entry: AppNotification = {
    id: `notif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type: automatic ? "auto_winner_promoted" : "manual_winner_promoted",
    title: automatic
      ? `Auto-Declare Winner promoted Variant ${variant}`
      : `Promoted Variant ${variant} to 100% traffic`,
    message: `"${winningSubject}" outperformed Variant ${variant === "A" ? "B" : "A"} (${evalResult.metricLabel}: ${winnerRateLabel} vs ${loserRateLabel}) and now receives 100% of outgoing campaign traffic.`,
    experimentId: exp.id,
    experimentName: exp.name,
    offerId: exp.offer_id,
    createdAt: declaredAt,
    read: false,
    automatic,
    metrics: {
      winningVariant: variant,
      winningSubject,
      losingSubject,
      winnerMetric: exp.winner_metric,
      metricLabel: evalResult.metricLabel,
      evaluationHours: exp.evaluation_hours,
      elapsedHours: evalResult.elapsedHours,
      totalSent: evalResult.totalSent,
      sentA: exp.sent_a,
      sentB: exp.sent_b,
      opensA: exp.opens_a,
      opensB: exp.opens_b,
      clicksA: exp.clicks_a,
      clicksB: exp.clicks_b,
      openRateA: evalResult.openRateA,
      openRateB: evalResult.openRateB,
      ctrA: evalResult.ctrA,
      ctrB: evalResult.ctrB,
      scoreA: evalResult.scoreA,
      scoreB: evalResult.scoreB,
      liftPct,
      trafficAllocation: "100%",
    },
  };

  saveNotifications([entry, ...existing]);
  return entry;
}

export function logAnomalyNotification(
  anomaly: PerformanceAnomaly,
  campaignLabel: string,
  options?: { isTestSimulation?: boolean },
): { notification: AppNotification; created: boolean } {
  const existing = listNotifications();
  const isTest = Boolean(options?.isTestSimulation);

  // Deduplicate live anomaly alerts per campaign + metric + calendar date so reloads don't spam
  if (!isTest) {
    const duplicate = existing.find(
      (n) =>
        n.type === "performance_anomaly" &&
        !n.anomaly?.isTestSimulation &&
        n.anomaly?.campaignId === campaignLabel &&
        n.anomaly?.metric === anomaly.metric &&
        n.anomaly?.dateKey === anomaly.dateKey,
    );
    if (duplicate) return { notification: duplicate, created: false };
  }

  const entry: AppNotification = {
    id: `anom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type: "performance_anomaly",
    title: `${anomaly.severity === "critical" ? "Critical" : "Performance"} Drop: ${anomaly.metricLabel}`,
    message: anomaly.summary,
    experimentId: campaignLabel,
    experimentName: campaignLabel,
    createdAt: new Date().toISOString(),
    read: false,
    automatic: !isTest,
    anomaly: {
      metric: anomaly.metric,
      metricLabel: anomaly.metricLabel,
      severity: anomaly.severity,
      campaignId: campaignLabel,
      dateKey: anomaly.dateKey,
      dateLabel: anomaly.dateLabel,
      currentValue: anomaly.currentValue,
      rollingAvg30: anomaly.rollingAvg30,
      dropPct: anomaly.dropPct,
      thresholdPct: anomaly.thresholdPct,
      zScore: anomaly.zScore,
      unit: anomaly.unit,
      recommendedAction: anomaly.recommendedAction,
      isTestSimulation: isTest,
    },
  };

  saveNotifications([entry, ...existing]);
  return { notification: entry, created: true };
}

export function syncNotificationsFromExperiments(
  experiments: CampaignExperiment[],
  evaluateFn: (exp: CampaignExperiment) => WinnerEvaluation,
): void {
  if (typeof window === "undefined") return;
  const current = listNotifications();
  const additions: AppNotification[] = [];

  for (const exp of experiments) {
    if (!exp.winner_variant || !exp.winner_declared_at) continue;
    const alreadyLogged = current.some(
      (n) =>
        n.type !== "performance_anomaly" &&
        n.experimentId === exp.id &&
        n.metrics?.winningVariant === exp.winner_variant &&
        Math.abs(new Date(n.createdAt).getTime() - new Date(exp.winner_declared_at!).getTime()) <
          60_000,
    );
    if (alreadyLogged) continue;

    const evalResult = evaluateFn(exp);
    const variant = exp.winner_variant;
    const automatic = (exp.winner_reason ?? "").toLowerCase().includes("auto");
    const winningSubject = variant === "A" ? exp.subject_a : exp.subject_b;
    const losingSubject = variant === "A" ? exp.subject_b : exp.subject_a;
    const winnerScore = variant === "A" ? evalResult.scoreA : evalResult.scoreB;
    const loserScore = variant === "A" ? evalResult.scoreB : evalResult.scoreA;
    const winnerRateLabel = variant === "A" ? evalResult.rateALabel : evalResult.rateBLabel;
    const loserRateLabel = variant === "A" ? evalResult.rateBLabel : evalResult.rateALabel;

    additions.push({
      id: `notif_${exp.id}_${new Date(exp.winner_declared_at).getTime().toString(36)}`,
      type: automatic ? "auto_winner_promoted" : "manual_winner_promoted",
      title: automatic
        ? `Auto-Declare Winner promoted Variant ${variant}`
        : `Promoted Variant ${variant} to 100% traffic`,
      message: `"${winningSubject}" outperformed Variant ${variant === "A" ? "B" : "A"} (${evalResult.metricLabel}: ${winnerRateLabel} vs ${loserRateLabel}) and now receives 100% of outgoing campaign traffic.`,
      experimentId: exp.id,
      experimentName: exp.name,
      offerId: exp.offer_id,
      createdAt: exp.winner_declared_at,
      read: false,
      automatic,
      metrics: {
        winningVariant: variant,
        winningSubject,
        losingSubject,
        winnerMetric: exp.winner_metric,
        metricLabel: evalResult.metricLabel,
        evaluationHours: exp.evaluation_hours,
        elapsedHours: evalResult.elapsedHours,
        totalSent: evalResult.totalSent,
        sentA: exp.sent_a,
        sentB: exp.sent_b,
        opensA: exp.opens_a,
        opensB: exp.opens_b,
        clicksA: exp.clicks_a,
        clicksB: exp.clicks_b,
        openRateA: evalResult.openRateA,
        openRateB: evalResult.openRateB,
        ctrA: evalResult.ctrA,
        ctrB: evalResult.ctrB,
        scoreA: evalResult.scoreA,
        scoreB: evalResult.scoreB,
        liftPct: computeLiftPct(winnerScore, loserScore),
        trafficAllocation: "100%",
      },
    });
  }

  if (additions.length > 0) {
    saveNotifications([...additions, ...current]);
  }
}

export function markNotificationRead(id: string): AppNotification[] {
  return saveNotifications(
    listNotifications().map((item) => (item.id === id ? { ...item, read: true } : item)),
  );
}

export function markAllNotificationsRead(): AppNotification[] {
  return saveNotifications(listNotifications().map((item) => ({ ...item, read: true })));
}

export function deleteNotification(id: string): AppNotification[] {
  return saveNotifications(listNotifications().filter((item) => item.id !== id));
}

export function clearNotifications(): AppNotification[] {
  return saveNotifications([]);
}

export function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<AppNotification[]>(() => listNotifications());

  const refresh = useCallback(() => {
    setNotifications(listNotifications());
  }, []);

  useEffect(() => {
    refresh();
    const onCustom = () => refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) refresh();
    };
    window.addEventListener(UPDATE_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(UPDATE_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return {
    notifications,
    unreadCount,
    markRead: markNotificationRead,
    markAllRead: markAllNotificationsRead,
    remove: deleteNotification,
    clearAll: clearNotifications,
    refresh,
  };
}
