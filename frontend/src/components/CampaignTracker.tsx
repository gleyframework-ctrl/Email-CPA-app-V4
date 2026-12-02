import { useEffect, useState } from "react";
import { AlertCircle, CalendarClock, CheckCircle2, Clock, X } from "lucide-react";
import { toast } from "sonner";
import { apiCall } from "@/lib/api";
import { errMsg } from "@/lib/senders";
import { Spinner } from "./Spinner";

interface Status {
  sent?: number;
  failed?: number;
  remaining?: number;
  current_step?: string;
  status?: string;
}

export function CampaignTracker({
  campaignId,
  jobId,
  senderId,
  poolId,
  senderIds,
  rotationStrategy,
  experimentId,
  subjectA,
  subjectB,
  winnerVariant,
  autoDeclareEnabled,
  winnerMetric,
  evaluationHours,
  minSampleSends,
  seedEmails,
  dailyLimit = 50,
  minDelaySeconds,
  maxDelaySeconds,
  warmupEnabled,
  triggerMode = "immediate",
  optimalWindowStart,
  optimalWindowEnd,
  optimalTimezone,
  onClose,
}: {
  campaignId: string;
  jobId: string;
  senderId: string;
  poolId?: string;
  senderIds?: string[];
  rotationStrategy?: string;
  experimentId?: string;
  subjectA?: string;
  subjectB?: string;
  winnerVariant?: "A" | "B" | null;
  autoDeclareEnabled?: boolean;
  winnerMetric?: string;
  evaluationHours?: number;
  minSampleSends?: number;
  seedEmails?: string[];
  dailyLimit?: number;
  minDelaySeconds?: number;
  maxDelaySeconds?: number;
  warmupEnabled?: boolean;
  triggerMode?: "immediate" | "optimal";
  optimalWindowStart?: string;
  optimalWindowEnd?: string;
  optimalTimezone?: string;
  onClose: () => void;
}) {
  const [st, setSt] = useState<Status | null>(null);
  const [pollErr, setPollErr] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);

  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await apiCall<Status>("GET", `/api/campaigns/${campaignId}/status`);
        if (!alive) return;
        setSt(r);
        setPollErr(null);
      } catch (e) {
        if (alive) setPollErr(errMsg(e));
      }
      if (alive) t = setTimeout(tick, 3000);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [campaignId]);

  const sent = Number(st?.sent ?? 0);
  const failed = Number(st?.failed ?? 0);
  const remaining = Number(st?.remaining ?? 0);
  const total = sent + failed + remaining;
  const pct = total > 0 ? Math.round((sent / total) * 100) : 0;

  const scheduleDay2 = async () => {
    setScheduling(true);
    try {
      const promotedSubject =
        winnerVariant === "A" ? subjectA : winnerVariant === "B" ? subjectB : undefined;
      const r = await apiCall<{ campaign_id?: string }>("POST", "/api/campaigns/send_day", {
        job_id: jobId,
        sender_id: senderId,
        ...(poolId
          ? {
              pool_id: poolId,
              sender_ids: senderIds,
              rotation_strategy: rotationStrategy,
            }
          : {}),
        ...(experimentId
          ? {
              experiment_id: experimentId,
              subject_a: subjectA,
              subject_b: subjectB,
              ab_split: winnerVariant ? 1.0 : 0.5,
              ...(winnerVariant
                ? {
                    winner_variant: winnerVariant,
                    promoted_subject: promotedSubject,
                  }
                : {
                    auto_declare_enabled: autoDeclareEnabled ?? true,
                    winner_metric: winnerMetric ?? "ctr",
                    evaluation_hours: evaluationHours ?? 24,
                    min_sample_sends: minSampleSends ?? 50,
                  }),
            }
          : {}),
        ...(seedEmails && seedEmails.length > 0
          ? {
              seed_emails: seedEmails,
              cc_emails: seedEmails,
            }
          : {}),
        ...(minDelaySeconds != null && maxDelaySeconds != null
          ? {
              min_delay_seconds: minDelaySeconds,
              max_delay_seconds: maxDelaySeconds,
            }
          : {}),
        ...(warmupEnabled !== undefined
          ? {
              warmup_enabled: warmupEnabled,
              effective_daily_limit: dailyLimit,
            }
          : {}),
        ...(triggerMode === "optimal" && optimalWindowStart && optimalWindowEnd
          ? {
              trigger_mode: "optimal",
              scheduled_send_time: optimalWindowStart,
              optimal_window_start: optimalWindowStart,
              optimal_window_end: optimalWindowEnd,
              timezone: optimalTimezone ?? "local",
            }
          : {}),
        day: 2,
        limit: dailyLimit,
      });
      toast.success(`Day 2 scheduled${r?.campaign_id ? ` (${r.campaign_id})` : ""}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setScheduling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--color-success)]">
              Campaign Started!
            </h2>
            <div className="mt-1 font-mono text-xs text-[var(--color-text-secondary)]">
              campaign_id: <span className="text-[var(--color-text-primary)]">{campaignId}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded border border-[var(--color-border-subtle)] p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div>
          <div className="flex justify-between text-xs font-mono text-[var(--color-text-secondary)] mb-1">
            <span className="inline-flex items-center gap-2">
              <span className="dot-cyan" /> {st?.current_step ?? "Connecting…"}
            </span>
            <span>{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--color-bg-elevated)] overflow-hidden">
            <div
              className="h-full bg-[var(--color-success)] transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Stat label="Sent" value={sent} color="var(--color-success)" icon={CheckCircle2} />
          <Stat label="Failed" value={failed} color="var(--color-error)" icon={AlertCircle} />
          <Stat label="Remaining" value={remaining} color="var(--color-cyan)" icon={Clock} />
        </div>

        {pollErr && <div className="text-xs text-[var(--color-error)]">{pollErr}</div>}

        <button
          onClick={scheduleDay2}
          disabled={scheduling}
          className="btn-gold w-full inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {scheduling ? <Spinner /> : <CalendarClock className="h-4 w-4" aria-hidden="true" />}
          Schedule Day 2
        </button>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  color,
  icon: Icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-lg bg-[var(--color-bg-elevated)] p-3 text-center">
      <div
        className="flex items-center justify-center gap-1.5 font-display text-3xl font-semibold"
        style={{ color }}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
        <span>{value}</span>
      </div>
      <div className="text-xs uppercase tracking-wider font-mono text-[var(--color-text-secondary)]">
        {label}
      </div>
    </div>
  );
}
