import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Coins,
  Download,
  Eye,
  Layers,
  Mail,
  Search,
  Send,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CampaignTracker } from "@/components/CampaignTracker";
import { EmailAutomationPreview } from "@/components/EmailAutomationPreview";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { useCampaign } from "@/context/CampaignContext";
import { apiCall, downloadFile, getDataMode, type DataMode } from "@/lib/api";
import { toast } from "sonner";
import {
  errMsg,
  getSenderEffectiveLimit,
  getWarmupDay,
  listSenders,
  type Sender,
} from "@/lib/senders";
import {
  advancePoolRotation,
  getPoolStats,
  listPools,
  STRATEGY_META,
  type RotationPool,
} from "@/lib/rotation";
import {
  assignSubjectVariant,
  autoEvaluateAndPromoteExperiments,
  listExperiments,
  updateExperiment,
  type CampaignExperiment,
} from "@/lib/experiments";
import { getActiveSeedEmails, listSeedLists, updateSeedList, type SeedList } from "@/lib/seedLists";
import { getSavedOptimalSendWindow } from "@/lib/optimalSendTime";

export const Route = createFileRoute("/results")({
  ssr: false,
  component: ResultsPage,
});

interface EmailRow {
  email: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  city?: string;
  state?: string;
  buyer_stage?: string;
  avatar_reason?: string;
  intent_score?: number;
  landing_funnel_url?: string;
  personalization_tokens?: string[];
  icebreaker?: string;
  keyword?: string;
  day?: number | string;
  subject_a?: string;
  subject_b?: string;
  email_body?: string;
  sequence_number?: string | number;
  [k: string]: unknown;
}

const PAGE_SIZE = 25;

function ResultsPage() {
  const { state, setState } = useCampaign();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const [loading, setLoading] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);

  useEffect(() => {
    const sync = () => setDataMode(getDataMode());
    sync();
    window.addEventListener("ie-data-mode-change", sync);
    return () => window.removeEventListener("ie-data-mode-change", sync);
  }, []);
  const [inspectedRow, setInspectedRow] = useState<{
    row: EmailRow;
    subject: string;
    variant: "A" | "B" | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [senders, setSenders] = useState<Sender[]>([]);
  const [pools, setPools] = useState<RotationPool[]>([]);
  const [experiments, setExperiments] = useState<CampaignExperiment[]>([]);
  const [seedLists, setSeedLists] = useState<SeedList[]>([]);
  const [includeSeedCc, setIncludeSeedCc] = useState(true);
  const [sendersLoading, setSendersLoading] = useState(true);
  const [targetValue, setTargetValue] = useState("");
  const [experimentId, setExperimentId] = useState(state.activeExperimentId ?? "");
  const [sending, setSending] = useState(false);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [activeLaunchSenderId, setActiveLaunchSenderId] = useState("");
  const [activePool, setActivePool] = useState<RotationPool | null>(null);
  const [activeExperiment, setActiveExperiment] = useState<CampaignExperiment | null>(null);
  const [activeSeedEmailsUsed, setActiveSeedEmailsUsed] = useState<string[]>([]);
  const [activeSendLimit, setActiveSendLimit] = useState(50);
  const [activeWarmupMeta, setActiveWarmupMeta] = useState<{
    minDelay: number;
    maxDelay: number;
    warmupEnabled: boolean;
  }>({ minDelay: 45, maxDelay: 120, warmupEnabled: false });
  const [triggerMode, setTriggerMode] = useState<"immediate" | "optimal">(() =>
    state.recommendedLaunchHour ? "optimal" : "immediate",
  );
  const [showSendOptions, setShowSendOptions] = useState(false);
  const optimalWindow = useMemo(() => getSavedOptimalSendWindow(), []);

  useEffect(() => {
    Promise.all([listSenders(), listPools(), listExperiments(), listSeedLists()])
      .then(async ([senderList, poolRes, expRes, seedRes]) => {
        setSenders(senderList);
        setPools(poolRes.pools.filter((p) => p.active));
        setSeedLists(seedRes.lists);
        const { experiments: evaluated, promoted } = await autoEvaluateAndPromoteExperiments(
          expRes.experiments,
        );
        const activeExps = evaluated.filter((e) => e.active);
        setExperiments(activeExps);
        if (promoted.length > 0) {
          toast.success(
            `Auto-declared winner: ${promoted
              .map((p) => `${p.name} (Variant ${p.winner_variant})`)
              .join(", ")}`,
          );
        }
        setExperimentId((prev) => {
          if (prev && activeExps.some((e) => e.id === prev)) return prev;
          if (state.offerId) {
            const byOffer = activeExps.find((e) => e.offer_id === state.offerId);
            if (byOffer) return byOffer.id;
          }
          return prev;
        });
      })
      .catch((e) => toast.error(errMsg(e)))
      .finally(() => setSendersLoading(false));
  }, [state.offerId]);

  const loadSampleResults = async () => {
    setSeedingDemo(true);
    setError(null);
    try {
      const { seedCompleteDemoWorkspace } = await import("@/lib/demo/server");
      const seeded = await seedCompleteDemoWorkspace({ completePipeline: true });
      setState((s) => ({
        ...s,
        offerId: seeded.offerId,
        offerName: seeded.offer.name,
        offerPayout: seeded.offer.payout,
        offerNiche: seeded.offer.niche,
        extractedFileId: seeded.extractedFileId,
        validatedFileId: seeded.validatedFileId,
        fileId: seeded.fileId,
        jobId: seeded.jobId,
        mergeStatus: "complete",
        mergeResult: {
          matched: seeded.matchedCount,
          unmatched: seeded.unmatchedCount,
          preview: [],
        },
        emails: seeded.emails,
        subjectA: seeded.subjectA,
        subjectB: seeded.subjectB,
      }));
      toast.success(`Loaded ${seeded.emails.length} generated emails`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSeedingDemo(false);
    }
  };

  useEffect(() => {
    if (!state.jobId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const rows = await apiCall<EmailRow[]>("GET", `/api/results/${state.jobId}`);
        if (!cancelled) setState((s) => ({ ...s, emails: rows }));
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.jobId]);

  const emails = useMemo(() => (state.emails ?? []) as EmailRow[], [state.emails]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return emails;
    return emails.filter((row) => (row.email ?? "").toLowerCase().includes(q));
  }, [emails, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selectedPool = useMemo(() => {
    if (!targetValue.startsWith("pool:")) return null;
    const id = targetValue.slice(5);
    return pools.find((p) => p.id === id) ?? null;
  }, [targetValue, pools]);

  const selectedPoolStats = useMemo(
    () => (selectedPool ? getPoolStats(selectedPool, senders) : null),
    [selectedPool, senders],
  );

  const selectedExperiment = useMemo(
    () => experiments.find((e) => e.id === experimentId) ?? null,
    [experiments, experimentId],
  );

  const selectedSender = useMemo(() => {
    if (!targetValue || targetValue.startsWith("pool:")) return null;
    return senders.find((s) => s.id === targetValue) ?? null;
  }, [targetValue, senders]);

  const activeWarmupProfile = useMemo(() => {
    if (selectedPool && selectedPoolStats) {
      const anyWarming = selectedPoolStats.members.some((m) => m.warmup_enabled);
      return {
        dailyLimit: Math.max(1, selectedPoolStats.dailyCapacity || 50),
        maxCap: Math.max(1, selectedPoolStats.maxCapacity || 50),
        minDelay: selectedPoolStats.minDelay,
        maxDelay: selectedPoolStats.maxDelay,
        warmupEnabled: anyWarming,
        label: anyWarming ? "Pool warm-up limit active" : "Pool full daily limit",
      };
    }
    if (selectedSender) {
      const eff = getSenderEffectiveLimit(selectedSender);
      const maxCap = Math.max(1, Number(selectedSender.daily_cap ?? 50));
      const day = getWarmupDay(selectedSender.warmup_started_at);
      return {
        dailyLimit: eff,
        maxCap,
        minDelay: Number(selectedSender.min_delay_seconds ?? 45),
        maxDelay: Number(selectedSender.max_delay_seconds ?? 120),
        warmupEnabled: Boolean(selectedSender.warmup_enabled),
        label: selectedSender.warmup_enabled
          ? `Warm-up Day ${day} (+${selectedSender.daily_ramp_percentage ?? 20}%/day)`
          : "Warm-up idle (full cap)",
      };
    }
    return null;
  }, [selectedPool, selectedPoolStats, selectedSender]);

  const activeSeedEmails = useMemo(() => getActiveSeedEmails(seedLists), [seedLists]);
  const ccSeedsForSend = includeSeedCc ? activeSeedEmails : [];

  const subjectPreviewFor = (row: EmailRow, globalIndex: number) => {
    if (selectedExperiment) {
      const assigned = assignSubjectVariant(
        globalIndex,
        selectedExperiment.subject_a,
        selectedExperiment.subject_b,
        selectedExperiment.winner_variant,
      );
      return { text: assigned.subject, variant: assigned.variant };
    }
    const hasA = row.subject_a && String(row.subject_a).trim() !== "";
    const hasB = row.subject_b && String(row.subject_b).trim() !== "";
    if (hasA && hasB) {
      const assigned = assignSubjectVariant(
        globalIndex,
        String(row.subject_a),
        String(row.subject_b),
      );
      return { text: assigned.subject, variant: assigned.variant };
    }
    if (hasA) return { text: String(row.subject_a), variant: "A" as const };
    if (hasB) return { text: String(row.subject_b), variant: "B" as const };
    return { text: "(no subject)", variant: null };
  };

  const previewOf = (row: EmailRow) =>
    (row.email_body ?? "").replace(/\r?\n/g, " ").slice(0, 90) || "—";

  const handleSearch = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const startSend = async () => {
    if (!state.jobId || !targetValue) return;
    setSending(true);
    try {
      let launchSenderId = targetValue;
      let poolPayload: Record<string, unknown> = {};
      let usedPool: RotationPool | null = null;
      const resolvedLimit = activeWarmupProfile ? activeWarmupProfile.dailyLimit : 50;
      const batchLimit = Math.min(resolvedLimit, emails.length || resolvedLimit);

      if (selectedPool) {
        const { nextSender, updatedPool } = await advancePoolRotation(
          selectedPool,
          senders,
          batchLimit,
        );
        if (!nextSender) {
          throw new Error("Selected rotation pool has no active senders");
        }
        launchSenderId = nextSender.id;
        usedPool = updatedPool;
        setPools((prev) => prev.map((p) => (p.id === updatedPool.id ? updatedPool : p)));
        poolPayload = {
          pool_id: updatedPool.id,
          sender_ids: updatedPool.sender_ids,
          rotation_strategy: updatedPool.strategy,
        };
      }

      const promotedSubject = selectedExperiment?.winner_variant
        ? selectedExperiment.winner_variant === "A"
          ? selectedExperiment.subject_a
          : selectedExperiment.subject_b
        : undefined;

      const expPayload = selectedExperiment
        ? {
            experiment_id: selectedExperiment.id,
            subject_a: selectedExperiment.subject_a,
            subject_b: selectedExperiment.subject_b,
            ab_split: selectedExperiment.winner_variant ? 1.0 : 0.5,
            ...(selectedExperiment.winner_variant
              ? {
                  winner_variant: selectedExperiment.winner_variant,
                  promoted_subject: promotedSubject,
                }
              : {
                  auto_declare_enabled: selectedExperiment.auto_declare_enabled,
                  winner_metric: selectedExperiment.winner_metric,
                  evaluation_hours: selectedExperiment.evaluation_hours,
                  min_sample_sends: selectedExperiment.min_sample_sends,
                }),
          }
        : {};

      const seedPayload =
        ccSeedsForSend.length > 0
          ? {
              seed_emails: ccSeedsForSend,
              cc_emails: ccSeedsForSend,
            }
          : {};

      const warmupPayload = activeWarmupProfile
        ? {
            warmup_enabled: activeWarmupProfile.warmupEnabled,
            effective_daily_limit: resolvedLimit,
            min_delay_seconds: activeWarmupProfile.minDelay,
            max_delay_seconds: activeWarmupProfile.maxDelay,
          }
        : {};

      const triggerPayload =
        triggerMode === "optimal"
          ? {
              trigger_mode: "optimal",
              scheduled_send_time: optimalWindow.windowStartTime,
              optimal_window_start: optimalWindow.windowStartTime,
              optimal_window_end: optimalWindow.windowEndTime,
              timezone: optimalWindow.timezoneName,
            }
          : {};

      const r = await apiCall<{ campaign_id?: string | number }>(
        "POST",
        "/api/campaigns/send_day",
        {
          job_id: state.jobId,
          sender_id: launchSenderId,
          ...poolPayload,
          ...expPayload,
          ...seedPayload,
          ...warmupPayload,
          ...triggerPayload,
          day: 1,
          limit: resolvedLimit,
        },
      );
      if (r?.campaign_id == null) throw new Error("No campaign_id returned");

      if (selectedExperiment) {
        const addA =
          selectedExperiment.winner_variant === "A"
            ? batchLimit
            : selectedExperiment.winner_variant === "B"
              ? 0
              : Math.ceil(batchLimit / 2);
        const addB =
          selectedExperiment.winner_variant === "B"
            ? batchLimit
            : selectedExperiment.winner_variant === "A"
              ? 0
              : Math.floor(batchLimit / 2);
        await updateExperiment(selectedExperiment.id, {
          sent_a: selectedExperiment.sent_a + addA,
          sent_b: selectedExperiment.sent_b + addB,
        });
      }

      if (ccSeedsForSend.length > 0) {
        const enabledLists = seedLists.filter((l) => l.active && l.auto_cc);
        const nowIso = new Date().toISOString();
        const updatedLists = await Promise.all(
          enabledLists.map((l) =>
            updateSeedList(l.id, {
              total_seeded: (l.total_seeded ?? 0) + 1,
              last_seeded_at: nowIso,
            }).then((res) => res.list),
          ),
        );
        const byId = new Map(updatedLists.map((l) => [l.id, l]));
        setSeedLists((prev) => prev.map((l) => byId.get(l.id) ?? l));
      }

      setActiveLaunchSenderId(launchSenderId);
      setActivePool(usedPool);
      setActiveExperiment(selectedExperiment);
      setActiveSeedEmailsUsed(ccSeedsForSend);
      setActiveSendLimit(resolvedLimit);
      setActiveWarmupMeta({
        minDelay: activeWarmupProfile?.minDelay ?? 45,
        maxDelay: activeWarmupProfile?.maxDelay ?? 120,
        warmupEnabled: activeWarmupProfile?.warmupEnabled ?? false,
      });
      setCampaignId(String(r.campaign_id));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSending(false);
    }
  };

  const uniqueLeadsCount = useMemo(() => new Set(emails.map((e) => e.email)).size, [emails]);
  const payout = Math.max(0, Number(state.offerPayout) || 0);
  const convRatePct = Math.max(0, Number(state.landingConvRate) || 0);
  const offerTypeLabel = state.offerType || "CPA";
  const estConversions =
    uniqueLeadsCount > 0 && convRatePct > 0
      ? Math.round(uniqueLeadsCount * (convRatePct / 100))
      : 0;
  const projectedRevenue = Math.round(estConversions * payout * 100) / 100;

  return (
    <AppShell title="Step 4 — Review & Send Emails">
      <div className="space-y-4">
        <WorkflowProgress currentStep={4} />

        <SectionAudioExplainer sectionId="results" />

        {!state.jobId && dataMode === "demo" && (
          <div className="rounded-lg border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--color-text-primary)]">
              <span className="font-semibold text-[var(--color-cyan)]">
                Practice Mode Quick Start:
              </span>{" "}
              No emails generated yet. Load sample emails in 1 click or{" "}
              <Link to="/pipeline" className="text-[var(--color-gold)] hover:underline">
                write emails in Step 3
              </Link>
              .
            </div>
            <button
              type="button"
              onClick={loadSampleResults}
              disabled={seedingDemo}
              className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {seedingDemo ? "Loading…" : "Load Sample Emails"}
            </button>
          </div>
        )}

        {!state.jobId && dataMode === "live" && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--color-text-secondary)]">
              No live email batch generated yet. Complete Steps 1–3 to generate personalized CPA
              emails before launching a wave.
            </div>
            <Link
              to="/pipeline"
              className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
            >
              Go to Step 3 (Write Emails)
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3.5">
            <div className="flex items-center justify-between text-[11px] font-sans text-[var(--color-text-secondary)]">
              <span>People on List</span>
              <Users
                className="h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
            </div>
            <div className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
              {uniqueLeadsCount}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3.5">
            <div className="flex items-center justify-between text-[11px] font-sans text-[var(--color-text-secondary)]">
              <span>Emails Ready</span>
              <Mail className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-display text-lg font-semibold text-[var(--color-cyan)]">
              {emails.length}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3.5">
            <div className="flex items-center justify-between text-[11px] font-sans text-[var(--color-text-secondary)]">
              <span>Expected Conversions ({offerTypeLabel})</span>
              <ShoppingCart
                className="h-3.5 w-3.5 text-[var(--color-success)]"
                aria-hidden="true"
              />
            </div>
            <div className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
              {estConversions} actions
            </div>
          </div>
          <div className="rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/5 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-sans text-[var(--color-gold)]">
              <span>
                Est. Earnings (${payout.toFixed(2)}/{offerTypeLabel})
              </span>
              <Coins className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-display text-lg font-semibold text-[var(--color-gold)]">
              $
              {projectedRevenue.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-4">
              <label className="block">
                <div className="flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--color-text-secondary)] mb-1">
                  <span>1. Pick Who Sends Your Emails</span>
                  <HelpTip
                    label="Pick Who Sends Your Emails"
                    text="Choose which email account or group of accounts will send these messages."
                  />
                </div>
                <div className="relative">
                  {sendersLoading ? (
                    <div className="min-w-72 px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm text-[var(--color-text-secondary)] inline-flex items-center gap-2">
                      <Spinner />
                      <span>Loading senders…</span>
                    </div>
                  ) : senders.length === 0 && pools.length === 0 ? (
                    <div className="min-w-72 px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-gold)]/40 text-xs text-[var(--color-text-primary)] flex flex-wrap items-center gap-2">
                      <span>No senders configured — add an SMTP account in Settings first.</span>
                      <Link
                        to="/settings"
                        className="font-semibold text-[var(--color-gold)] hover:underline whitespace-nowrap"
                      >
                        Go to Settings →
                      </Link>
                    </div>
                  ) : (
                    <>
                      <Mail
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <select
                        value={targetValue}
                        onChange={(e) => setTargetValue(e.target.value)}
                        className="min-w-72 pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm"
                      >
                        <option value="">Choose an email account or pool</option>
                        {pools.length > 0 && (
                          <optgroup label="Inbox Rotation Pools">
                            {pools.map((p) => {
                              const stats = getPoolStats(p, senders);
                              return (
                                <option key={`pool:${p.id}`} value={`pool:${p.id}`}>
                                  {p.name} ({stats.members.length} inboxes · {stats.dailyCapacity}
                                  /day)
                                </option>
                              );
                            })}
                          </optgroup>
                        )}
                        {senders.length > 0 && (
                          <optgroup label="Email Senders">
                            {senders.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label ?? s.from_email ?? s.id}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </>
                  )}
                </div>
              </label>

              <button
                onClick={startSend}
                disabled={!targetValue || !state.jobId || sending}
                className="btn-gold px-6 py-2.5 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sending ? <Spinner /> : <Send className="h-4 w-4" aria-hidden="true" />}
                2. Send Day 1 Emails
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSendOptions((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--color-cyan)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {showSendOptions
                  ? "Hide extra send settings"
                  : "Optional: Send time, subject test & extras"}
              </span>
            </button>
          </div>

          {activeWarmupProfile && (
            <div className="font-sans text-xs text-[var(--color-text-secondary)] tabular-nums">
              Safe sending limit:{" "}
              <span className="text-[var(--color-cyan)] font-medium">
                {activeWarmupProfile.dailyLimit}/{activeWarmupProfile.maxCap} emails today
              </span>{" "}
              · Spaced {activeWarmupProfile.minDelay}–{activeWarmupProfile.maxDelay}s apart
            </div>
          )}

          {showSendOptions && (
            <div className="space-y-3 pt-3 border-t border-[var(--color-border-subtle)]/70">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <label className="block">
                  <div className="flex items-center gap-1.5 text-xs font-sans text-[var(--color-text-secondary)] mb-1">
                    <span>Subject Line Test</span>
                    <HelpTip
                      label="Subject Line Test"
                      text="Pick a 50/50 subject test so the app checks which email title gets more opens and clicks."
                    />
                  </div>
                  <div className="relative">
                    <Layers
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <select
                      value={experimentId}
                      onChange={(e) => setExperimentId(e.target.value)}
                      className="min-w-64 pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm"
                    >
                      <option value="">Use generated subjects (50/50 split)</option>
                      {experiments.map((exp) => (
                        <option key={exp.id} value={exp.id}>
                          {exp.name}
                          {exp.winner_variant
                            ? ` (Winner: ${exp.winner_variant} · 100%)`
                            : " (50/50)"}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                <div className="flex flex-wrap items-center gap-4 text-xs font-sans">
                  <Link to="/warmup" className="text-[var(--color-gold)] hover:underline">
                    Warm-up →
                  </Link>
                  <Link to="/rotation" className="text-[var(--color-cyan)] hover:underline">
                    Rotation →
                  </Link>
                  <Link to="/experiments" className="text-[var(--color-gold)] hover:underline">
                    Subject Tests →
                  </Link>
                  <Link to="/seeds" className="text-[var(--color-success)] hover:underline">
                    Seed Lists →
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--color-border-subtle)]/60 text-xs">
                <div className="text-[var(--color-text-secondary)] tabular-nums">
                  Best Send Time:{" "}
                  {optimalWindow.hasSaved ? (
                    <>
                      <span className="text-[var(--color-gold)]">
                        {optimalWindow.windowStartTime}–{optimalWindow.windowEndTime}{" "}
                        {optimalWindow.timezoneName}
                      </span>{" "}
                      ({optimalWindow.bestWeekday}s · +{optimalWindow.liftPct}% lift)
                    </>
                  ) : (
                    <span>Not calculated yet — send your first wave to learn open times</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTriggerMode("immediate")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        triggerMode === "immediate"
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      <Zap className="h-3 w-3" aria-hidden="true" />
                      Send Now
                    </button>
                    <button
                      type="button"
                      disabled={!optimalWindow.hasSaved}
                      onClick={() => setTriggerMode("optimal")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        triggerMode === "optimal"
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {optimalWindow.hasSaved
                        ? `Best Time (${optimalWindow.windowStartTime})`
                        : "Best Time (No data yet)"}
                    </button>
                  </div>
                  <HelpTip
                    label="Send Time Mode"
                    text="Send Now sends right away; Best Time waits for the hour people open emails most."
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                {activeSeedEmails.length > 0 ? (
                  <div className="inline-flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-2 text-[var(--color-text-secondary)] cursor-pointer tabular-nums">
                      <input
                        type="checkbox"
                        checked={includeSeedCc}
                        onChange={(e) => setIncludeSeedCc(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
                      />
                      <span>
                        Send test copy to {activeSeedEmails.length} seed inbox
                        {activeSeedEmails.length === 1 ? "" : "es"}
                      </span>
                    </label>
                    <HelpTip
                      label="Send test copy to seed inboxes"
                      text="Sends a quiet copy to your test inboxes so you can double-check it did not land in spam."
                    />
                  </div>
                ) : (
                  <span className="text-[var(--color-text-secondary)]">
                    No test seed inboxes active —{" "}
                    <Link to="/seeds" className="text-[var(--color-cyan)] hover:underline">
                      Add test addresses
                    </Link>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        {campaignId && state.jobId && (
          <CampaignTracker
            campaignId={campaignId}
            jobId={state.jobId}
            senderId={activeLaunchSenderId}
            poolId={activePool?.id}
            senderIds={activePool?.sender_ids}
            rotationStrategy={activePool?.strategy}
            experimentId={activeExperiment?.id}
            subjectA={activeExperiment?.subject_a}
            subjectB={activeExperiment?.subject_b}
            winnerVariant={activeExperiment?.winner_variant}
            autoDeclareEnabled={activeExperiment?.auto_declare_enabled}
            winnerMetric={activeExperiment?.winner_metric}
            evaluationHours={activeExperiment?.evaluation_hours}
            minSampleSends={activeExperiment?.min_sample_sends}
            seedEmails={activeSeedEmailsUsed}
            dailyLimit={activeSendLimit}
            minDelaySeconds={activeWarmupMeta.minDelay}
            maxDelaySeconds={activeWarmupMeta.maxDelay}
            warmupEnabled={activeWarmupMeta.warmupEnabled}
            triggerMode={triggerMode}
            optimalWindowStart={optimalWindow.windowStartTime}
            optimalWindowEnd={optimalWindow.windowEndTime}
            optimalTimezone={optimalWindow.timezoneName}
            onClose={() => setCampaignId(null)}
          />
        )}
        <div className="flex items-center justify-between gap-4">
          <div className="text-sm text-[var(--color-text-secondary)]">
            {loading
              ? "Loading…"
              : `${emails.length} email${emails.length === 1 ? "" : "s"} generated`}
          </div>
          {emails.length > 0 && state.jobId && (
            <button
              className="btn-gold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              onClick={() =>
                downloadFile(`/api/download/${state.jobId}`, `results_${state.jobId}.csv`)
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download CSV
            </button>
          )}
        </div>
        {error && <div className="text-sm text-[var(--color-error)]">{error}</div>}

        {!loading && emails.length > 0 && (
          <div className="flex items-center gap-2 max-w-sm">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search by email…"
                className="w-full rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] pl-8 pr-3 py-1.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
              />
            </div>
            <HelpTip
              label="Search emails"
              text="Type any part of a person's email address to quickly find their message below."
            />
          </div>
        )}

        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[var(--color-bg-elevated)] text-left text-xs uppercase tracking-wider text-[var(--color-text-secondary)] font-mono">
              <tr>
                <th className="px-4 py-2">Email</th>
                <th className="px-4 py-2">
                  {selectedExperiment?.winner_variant
                    ? `Subject (Winner ${selectedExperiment.winner_variant} · 100%)`
                    : "Subject (50/50 Split)"}
                </th>
                <th className="px-4 py-2">Preview</th>
                <th className="px-4 py-2 text-right">Message</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, i) => {
                const globalIndex = (safePage - 1) * PAGE_SIZE + i;
                const subj = subjectPreviewFor(row, globalIndex);
                return (
                  <tr key={globalIndex} className="border-t border-[var(--color-border-subtle)]">
                    <td className="px-4 py-2 font-mono text-xs">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span>{row.email}</span>
                        {row.sequence_number !== undefined &&
                          row.sequence_number !== null &&
                          String(row.sequence_number) !== "" && (
                            <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                              · Seq {row.sequence_number}
                            </span>
                          )}
                        {typeof row.intent_score === "number" && (
                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              row.intent_score >= 80
                                ? "text-[var(--color-gold)]"
                                : "text-[var(--color-cyan)]"
                            }`}
                          >
                            · {row.intent_score} score
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        {subj.variant && (
                          <span
                            className={`font-mono text-[11px] shrink-0 ${
                              subj.variant === "A"
                                ? "text-[var(--color-cyan)]"
                                : "text-[var(--color-gold)]"
                            }`}
                          >
                            [{subj.variant}]
                          </span>
                        )}
                        <span>{subj.text}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2 text-[var(--color-text-secondary)] truncate max-w-md">
                      {previewOf(row)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectedRow({
                            row,
                            subject: subj.text,
                            variant: subj.variant,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 py-1 font-sans text-xs text-[var(--color-cyan)] hover:border-[var(--color-cyan)]/50 cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="h-3 w-3" /> Read Email
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-sm text-[var(--color-text-secondary)]"
                  >
                    {emails.length === 0 ? "No results yet." : "No emails match your search."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <div className="flex items-center justify-between">
            <div className="text-xs text-[var(--color-text-secondary)]">
              Page {safePage} of {totalPages}
            </div>
            <div className="flex gap-2">
              <button
                className="btn-gold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </button>
              <button
                className="btn-gold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <EmailAutomationPreview emails={emails} selectedSender={selectedSender} />

        {inspectedRow && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
            onClick={() => setInspectedRow(null)}
          >
            <div
              role="dialog"
              aria-label="Email Message Inspector"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6 space-y-4 shadow-xl"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-3">
                <div>
                  <div className="font-mono text-xs text-[var(--color-cyan)]">
                    {inspectedRow.row.email} · Sequence {inspectedRow.row.sequence_number ?? 1} (Day{" "}
                    {inspectedRow.row.day ?? 1})
                  </div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
                    {inspectedRow.variant ? `[${inspectedRow.variant}] ` : ""}
                    {inspectedRow.subject}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedRow(null)}
                  aria-label="Close message inspector"
                  className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-2.5">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Buyer Stage &amp; Intent
                  </div>
                  <div className="mt-0.5 text-[var(--color-gold)]">
                    {inspectedRow.row.buyer_stage ?? "Awareness"}
                    {typeof inspectedRow.row.intent_score === "number"
                      ? ` (${inspectedRow.row.intent_score}/100)`
                      : ""}
                  </div>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-2.5">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Keyword Hook
                  </div>
                  <div className="mt-0.5 text-[var(--color-cyan)] truncate">
                    {inspectedRow.row.keyword ?? "—"}
                  </div>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-2.5">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Location / Company
                  </div>
                  <div className="mt-0.5 text-[var(--color-text-primary)] truncate">
                    {inspectedRow.row.company || inspectedRow.row.city || "—"}
                  </div>
                </div>
              </div>

              {(inspectedRow.row.landing_funnel_url ||
                (Array.isArray(inspectedRow.row.personalization_tokens) &&
                  inspectedRow.row.personalization_tokens.length > 0)) && (
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 p-3 font-mono text-xs space-y-1.5">
                  {inspectedRow.row.landing_funnel_url && (
                    <div className="text-[var(--color-text-secondary)] truncate">
                      Landing Funnel:{" "}
                      <span className="text-[var(--color-cyan)]">
                        {inspectedRow.row.landing_funnel_url}
                      </span>
                    </div>
                  )}
                  {Array.isArray(inspectedRow.row.personalization_tokens) &&
                    inspectedRow.row.personalization_tokens.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[var(--color-text-secondary)]">Tokens:</span>
                        {inspectedRow.row.personalization_tokens.map((tok) => (
                          <span
                            key={tok}
                            className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--color-gold)]"
                          >
                            {`{{${tok}}}`}
                          </span>
                        ))}
                      </div>
                    )}
                </div>
              )}

              {inspectedRow.row.icebreaker && (
                <div className="rounded border border-[var(--color-cyan)]/30 bg-[var(--color-cyan)]/5 p-3 text-xs">
                  <span className="font-mono text-[10px] uppercase text-[var(--color-cyan)] block mb-1">
                    Personalized Icebreaker
                  </span>
                  <span className="text-[var(--color-text-primary)]">
                    {inspectedRow.row.icebreaker}
                  </span>
                </div>
              )}

              <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] p-4 font-sans text-sm leading-relaxed text-[var(--color-text-primary)] whitespace-pre-wrap max-h-72 overflow-y-auto">
                {inspectedRow.row.email_body || "No email body generated."}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
