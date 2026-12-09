import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Hash,
  Layers,
  Mail,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ExperimentClickHeatmap } from "@/components/ExperimentClickHeatmap";
import { ExperimentsDashboardPanel } from "@/components/ExperimentsDashboardPanel";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { useCampaign } from "@/context/CampaignContext";
import { getDataMode, liveApiCall, type DataMode } from "@/lib/api";
import { errMsg } from "@/lib/senders";
import {
  autoEvaluateAndPromoteExperiments,
  buildSplitPreview,
  createExperiment,
  deleteExperiment,
  evaluateAutoWinner,
  listExperiments,
  promoteExperimentWinner,
  revertExperimentToSplit,
  updateExperiment,
  type CampaignExperiment,
  type WinnerMetric,
} from "@/lib/experiments";

export const Route = createFileRoute("/experiments")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campaign Experiments — Income Engine" },
      {
        name: "description",
        content:
          "Define two subject lines per campaign, validate 50/50 split traffic, and auto-promote winning variants.",
      },
      { property: "og:title", content: "Campaign Experiments — Income Engine" },
      {
        property: "og:description",
        content:
          "Define two subject lines per campaign, validate 50/50 split traffic, and auto-promote winning variants.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CampaignExperimentsPage,
});

type StatusFilter = "all" | "active" | "paused";

function CampaignExperimentsPage() {
  const { state, setState } = useCampaign();
  const [experiments, setExperiments] = useState<CampaignExperiment[]>([]);
  const [syncSource, setSyncSource] = useState<"backend" | "local">("backend");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [offerId, setOfferId] = useState(state.offerId ?? "");
  const [subjectA, setSubjectA] = useState("");
  const [subjectB, setSubjectB] = useState("");
  const [autoDeclareEnabled, setAutoDeclareEnabled] = useState(true);
  const [winnerMetric, setWinnerMetric] = useState<WinnerMetric>("ctr");
  const [evaluationHours, setEvaluationHours] = useState(24);
  const [minSampleSends, setMinSampleSends] = useState(50);

  // Filters, 50/50 split preview & click heatmap
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [previewExpId, setPreviewExpId] = useState<string | null>(null);
  const [heatmapExpId, setHeatmapExpId] = useState<string | null>(null);
  const [previewBatchSize, setPreviewBatchSize] = useState(10);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"all" | "comparison" | "manage">("all");
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const isPracticeMode = dataMode === "demo";

  const loadAll = async () => {
    setLoading(true);
    try {
      const mode = getDataMode();
      setDataMode(mode);
      const res = await listExperiments();
      let items = res.experiments;

      if (mode !== "demo" && items.length > 0) {
        try {
          const cid = state.campaignId?.trim() || items[0]?.id || "all";
          const track = await liveApiCall<{
            events?: Array<{
              type?: string;
              variant?: string;
              campaign_id?: string;
              count?: number;
            }>;
          }>("GET", `/api/tracking/${encodeURIComponent(cid)}`);
          const events = Array.isArray(track?.events) ? track.events : [];
          if (events.length > 0) {
            items = items.map((exp) => {
              const matching = events.filter(
                (ev) => !ev.campaign_id || ev.campaign_id === exp.id || ev.campaign_id === cid,
              );
              let liveOpensA = 0;
              let liveOpensB = 0;
              let liveClicksA = 0;
              let liveClicksB = 0;
              for (const ev of matching) {
                const v = String(ev.variant ?? "")
                  .trim()
                  .toUpperCase();
                const cnt = Math.max(1, Number(ev.count ?? 1) || 1);
                if (ev.type === "open") {
                  if (v === "B") liveOpensB += cnt;
                  else if (v === "A") liveOpensA += cnt;
                } else if (ev.type === "click") {
                  if (v === "B") liveClicksB += cnt;
                  else if (v === "A") liveClicksA += cnt;
                }
              }
              return {
                ...exp,
                opens_a: Math.max(exp.opens_a, liveOpensA),
                opens_b: Math.max(exp.opens_b, liveOpensB),
                clicks_a: Math.max(exp.clicks_a, liveClicksA),
                clicks_b: Math.max(exp.clicks_b, liveClicksB),
              };
            });
          }
        } catch {
          /* live tracking fetch optional when no campaign active */
        }
      }

      const { experiments: evaluated, promoted } = await autoEvaluateAndPromoteExperiments(items);
      setExperiments(evaluated);
      setSyncSource(res.source);
      setHeatmapExpId((prev) =>
        prev && evaluated.some((e) => e.id === prev) ? prev : (evaluated[0]?.id ?? null),
      );
      if (promoted.length > 0) {
        const summary = promoted.map((p) => `"${p.name}" → Variant ${p.winner_variant}`).join(", ");
        toast.success(`Auto-declared winner: ${summary}`);
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const onModeChange = () => {
      setDataMode(getDataMode());
      void loadAll();
    };
    window.addEventListener("ie-data-mode-change", onModeChange);
    return () => window.removeEventListener("ie-data-mode-change", onModeChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!editingId && state.offerId && !offerId) {
      setOfferId(state.offerId);
    }
  }, [state.offerId, editingId, offerId]);

  const metrics = useMemo(() => {
    const activeCount = experiments.filter((e) => e.active).length;
    const promotedCount = experiments.filter((e) => e.winner_variant !== null).length;
    const autoArmedCount = experiments.filter(
      (e) => e.active && e.auto_declare_enabled && !e.winner_variant,
    ).length;
    const totalSentA = experiments.reduce((sum, e) => sum + e.sent_a, 0);
    const totalSentB = experiments.reduce((sum, e) => sum + e.sent_b, 0);
    return {
      activeCount,
      promotedCount,
      autoArmedCount,
      totalCount: experiments.length,
      totalTracked: totalSentA + totalSentB,
      totalSentA,
      totalSentB,
    };
  }, [experiments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return experiments.filter((exp) => {
      if (statusFilter === "active" && !exp.active) return false;
      if (statusFilter === "paused" && exp.active) return false;
      if (!q) return true;
      const hay =
        `${exp.name} ${exp.offer_id ?? ""} ${exp.subject_a} ${exp.subject_b}`.toLowerCase();
      return hay.includes(q);
    });
  }, [experiments, search, statusFilter]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setOfferId(state.offerId ?? "");
    setSubjectA("");
    setSubjectB("");
    setAutoDeclareEnabled(true);
    setWinnerMetric("ctr");
    setEvaluationHours(24);
    setMinSampleSends(50);
  };

  const startEdit = (exp: CampaignExperiment) => {
    setEditingId(exp.id);
    setName(exp.name);
    setOfferId(exp.offer_id ?? "");
    setSubjectA(exp.subject_a);
    setSubjectB(exp.subject_b);
    setAutoDeclareEnabled(exp.auto_declare_enabled);
    setWinnerMetric(exp.winner_metric);
    setEvaluationHours(exp.evaluation_hours);
    setMinSampleSends(exp.min_sample_sends);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !subjectA.trim() || !subjectB.trim()) {
      toast.error("Enter an experiment name and both Subject Line A and Subject Line B");
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const existing = experiments.find((item) => item.id === editingId);
        const res = await updateExperiment(editingId, {
          name: name.trim(),
          offer_id: offerId.trim() || undefined,
          subject_a: subjectA.trim(),
          subject_b: subjectB.trim(),
          split_ratio: existing?.winner_variant ? 1 : 0.5,
          auto_declare_enabled: autoDeclareEnabled,
          winner_metric: winnerMetric,
          evaluation_hours: Math.max(1, Number(evaluationHours) || 24),
          min_sample_sends: Math.max(2, Number(minSampleSends) || 50),
        });
        setExperiments((prev) =>
          prev.map((item) => (item.id === editingId ? res.experiment : item)),
        );
        setSyncSource(res.source);
        if (state.activeExperimentId === editingId) {
          setState((s) => ({
            ...s,
            subjectA: res.experiment.subject_a,
            subjectB: res.experiment.subject_b,
          }));
        }
        toast.success(`Updated experiment "${res.experiment.name}"`);
      } else {
        const res = await createExperiment({
          name: name.trim(),
          offer_id: offerId.trim() || undefined,
          subject_a: subjectA.trim(),
          subject_b: subjectB.trim(),
          split_ratio: 0.5,
          active: true,
          auto_declare_enabled: autoDeclareEnabled,
          winner_metric: winnerMetric,
          evaluation_hours: Math.max(1, Number(evaluationHours) || 24),
          min_sample_sends: Math.max(2, Number(minSampleSends) || 50),
        });
        setExperiments((prev) => [res.experiment, ...prev]);
        setSyncSource(res.source);
        setPreviewExpId(res.experiment.id);
        setHeatmapExpId(res.experiment.id);
        setState((s) => ({
          ...s,
          activeExperimentId: res.experiment.id,
          subjectA: res.experiment.subject_a,
          subjectB: res.experiment.subject_b,
        }));
        toast.success(`Created 50/50 split experiment "${res.experiment.name}"`);
      }
      resetForm();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEvaluateWinners = async () => {
    setEvaluating(true);
    try {
      const { experiments: evaluated, promoted } =
        await autoEvaluateAndPromoteExperiments(experiments);
      setExperiments(evaluated);
      if (promoted.length > 0) {
        const summary = promoted.map((p) => `"${p.name}" → Variant ${p.winner_variant}`).join(", ");
        toast.success(`Auto-declared winner: ${summary}`);
      } else {
        toast.info(
          "No active experiments have reached both timeframe and minimum send thresholds yet.",
        );
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setEvaluating(false);
    }
  };

  const handlePromoteWinner = async (
    exp: CampaignExperiment,
    variant: "A" | "B",
    automatic = false,
  ) => {
    setBusyId(exp.id);
    try {
      const updated = await promoteExperimentWinner(exp, variant, automatic);
      setExperiments((prev) => prev.map((item) => (item.id === exp.id ? updated : item)));
      toast.success(`Promoted Variant ${variant} for "${exp.name}" (100% traffic)`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRevertWinner = async (exp: CampaignExperiment) => {
    setBusyId(exp.id);
    try {
      const updated = await revertExperimentToSplit(exp);
      setExperiments((prev) => prev.map((item) => (item.id === exp.id ? updated : item)));
      toast.success(`Reverted "${exp.name}" to 50/50 traffic split`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (exp: CampaignExperiment) => {
    setBusyId(exp.id);
    try {
      const res = await updateExperiment(exp.id, { active: !exp.active });
      setExperiments((prev) =>
        prev.map((item) => (item.id === exp.id ? { ...item, ...res.experiment } : item)),
      );
      setSyncSource(res.source);
      toast.success(res.experiment.active ? `Activated "${exp.name}"` : `Paused "${exp.name}"`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (exp: CampaignExperiment) => {
    setBusyId(exp.id);
    try {
      const res = await deleteExperiment(exp.id);
      setExperiments((prev) => prev.filter((item) => item.id !== exp.id));
      setSyncSource(res.source);
      if (previewExpId === exp.id) setPreviewExpId(null);
      if (heatmapExpId === exp.id) setHeatmapExpId(null);
      if (editingId === exp.id) resetForm();
      if (state.activeExperimentId === exp.id) {
        setState((s) => ({ ...s, activeExperimentId: null, subjectA: "", subjectB: "" }));
      }
      toast.success(`Deleted "${exp.name}"`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const previewExp = useMemo(
    () => experiments.find((e) => e.id === previewExpId) ?? null,
    [experiments, previewExpId],
  );
  const sampleFallbackExperiment = useMemo<CampaignExperiment>(
    () => ({
      id: "preview_baseline",
      name: "Sample Partner Outreach Split",
      subject_a: state.subjectA || "Quick question about {{company}}",
      subject_b: state.subjectB || "{{first_name}}, quick idea for {{company}}",
      split_ratio: 0.5,
      active: true,
      sent_a: 250,
      sent_b: 250,
      opens_a: 114,
      opens_b: 138,
      clicks_a: 38,
      clicks_b: 54,
      auto_declare_enabled: true,
      winner_metric: "ctr",
      evaluation_hours: 24,
      min_sample_sends: 50,
      winner_variant: null,
      created_at: new Date().toISOString(),
    }),
    [state.subjectA, state.subjectB],
  );
  const heatmapExp = useMemo(() => {
    if (isPracticeMode) {
      return (
        experiments.find((e) => e.id === heatmapExpId) ?? experiments[0] ?? sampleFallbackExperiment
      );
    }
    const selected = experiments.find((e) => e.id === heatmapExpId);
    if (selected && (selected.clicks_a ?? 0) + (selected.clicks_b ?? 0) > 0) {
      return selected;
    }
    return experiments.find((e) => (e.clicks_a ?? 0) + (e.clicks_b ?? 0) > 0) ?? null;
  }, [isPracticeMode, experiments, heatmapExpId, sampleFallbackExperiment]);
  const sampleEmailBody = useMemo(() => {
    const first = state.emails?.[0] as { email_body?: unknown } | undefined;
    return typeof first?.email_body === "string" ? first.email_body : undefined;
  }, [state.emails]);
  const splitRows = useMemo(
    () => (previewExp ? buildSplitPreview(previewExp, previewBatchSize) : []),
    [previewExp, previewBatchSize],
  );
  const countA = splitRows.filter((r) => r.variant === "A").length;
  const countB = splitRows.filter((r) => r.variant === "B").length;

  return (
    <AppShell title="Subject Line Tests">
      <div className="max-w-6xl space-y-6">
        <SectionAudioExplainer sectionId="experiments" />

        {/* Top Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Active Subject Tests
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {metrics.activeCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                / {metrics.totalCount} total
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Trophy className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
              Winning Subject Lines
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
              {metrics.promotedCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                · {metrics.autoArmedCount} auto-armed
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              Test Emails Sent
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
              {metrics.totalTracked}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                {metrics.totalSentA} A · {metrics.totalSentB} B
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <BarChart3
                className="h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              Experiment Sync
            </div>
            <div className="mt-1.5 font-mono text-xs text-[var(--color-text-primary)]">
              {syncSource === "backend" ? "Synced to VPS API" : "Local workspace cache"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
              {syncSource === "backend"
                ? "/api/experiments active"
                : "Auto-syncs when /api/experiments is live"}
            </div>
          </div>
        </div>

        {/* View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
            {(
              [
                { key: "all", label: "Everything", Icon: Layers },
                { key: "comparison", label: "A vs B Results", Icon: BarChart3 },
                { key: "manage", label: "Create & Rules", Icon: SlidersHorizontal },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setViewMode(tab.key)}
                className={`px-3 py-1.5 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === tab.key
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <tab.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            Compare Subject A vs Subject B opens &amp; clicks automatically
          </span>
        </div>

        {/* Dedicated Aggregated A/B Performance Comparison Dashboard */}
        {(viewMode === "all" || viewMode === "comparison") && (
          <ExperimentsDashboardPanel
            experiments={experiments}
            subjectAHint={state.subjectA}
            subjectBHint={state.subjectB}
            selectedHeatmapId={heatmapExp?.id}
            onSelectExperiment={(id) => setHeatmapExpId(id)}
            isPracticeMode={isPracticeMode}
          />
        )}

        {/* Create / Edit Experiment Form */}
        {(viewMode === "all" || viewMode === "manage") && (
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
                  {editingId ? "Edit Subject Line Test" : "Test Two Subject Lines (A/B Split)"}
                </h2>
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                  Write 2 subject lines. Half of your list gets A, half gets B, and the winner
                  automatically takes over 100% of sends.
                </p>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="btn-outline px-3 py-1.5 text-xs whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
                  <span>Test name</span>
                  <HelpTip
                    label="Test name"
                    text="Give this subject line test a clear name so you remember what you are testing."
                  />
                </span>
                <div className="relative">
                  <Tag
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    required
                    placeholder="e.g. SaaS Decision Makers — Q4 Split"
                    className={`${inp} pl-8`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </label>
              <label className="block">
                <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
                  <span>Linked Offer ID (optional)</span>
                  <HelpTip
                    label="Linked offer ID"
                    text="Optional offer ID if you want to tie this subject test to one specific offer."
                  />
                </span>
                <div className="relative">
                  <Hash
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    placeholder="e.g. off_abc123"
                    className={`${inp} pl-8`}
                    value={offerId}
                    onChange={(e) => setOfferId(e.target.value)}
                  />
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <div className="flex items-center justify-between mb-1">
                  <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-cyan)] font-mono">
                    <span>Subject Line A · 50% traffic</span>
                    <HelpTip
                      label="Subject Line A"
                      text="The first email subject line sent to half of your list."
                    />
                  </span>
                  <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                    {subjectA.length} chars
                  </span>
                </div>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                    aria-hidden="true"
                  />
                  <input
                    required
                    placeholder="e.g. Quick question about {{company}}"
                    className={`${inp} pl-8`}
                    value={subjectA}
                    onChange={(e) => setSubjectA(e.target.value)}
                  />
                </div>
              </label>
              <label className="block">
                <div className="flex items-center justify-between mb-1">
                  <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-gold)] font-mono">
                    <span>Subject Line B · 50% traffic</span>
                    <HelpTip
                      label="Subject Line B"
                      text="The second email subject line sent to the other half to see which wins."
                    />
                  </span>
                  <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                    {subjectB.length} chars
                  </span>
                </div>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                    aria-hidden="true"
                  />
                  <input
                    required
                    placeholder="e.g. {{first_name}}, quick idea for {{company}}"
                    className={`${inp} pl-8`}
                    value={subjectB}
                    onChange={(e) => setSubjectB(e.target.value)}
                  />
                </div>
              </label>
            </div>

            {/* Auto-Declare Winner Rules */}
            <div className="border-t border-[var(--color-border-subtle)] pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-mono text-[var(--color-text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoDeclareEnabled}
                      onChange={(e) => setAutoDeclareEnabled(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
                    />
                    Auto-pick the winning subject line &amp; switch to 100% traffic
                  </label>
                  <HelpTip
                    label="Auto-pick winner"
                    text="When turned on, the app automatically sends 100% of future emails using the subject line that performs best."
                  />
                </div>
                <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                  {autoDeclareEnabled
                    ? "Promotes automatically once timeframe & minimum sends are met"
                    : "Manual promotion only"}
                </span>
              </div>

              {autoDeclareEnabled && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <label className="block">
                    <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
                      <span>How winner is picked</span>
                      <HelpTip
                        label="Winner metric"
                        text="Choose whether the winner is judged by most clicks, most opens, or both together."
                      />
                    </span>
                    <div className="relative">
                      <Trophy
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <select
                        value={winnerMetric}
                        onChange={(e) => setWinnerMetric(e.target.value as WinnerMetric)}
                        className={`${inp} pl-8`}
                      >
                        <option value="ctr">Click-Through Rate (CTR)</option>
                        <option value="open_rate">Open Rate</option>
                        <option value="combined">Combined Score (Open + CTR)</option>
                      </select>
                    </div>
                  </label>

                  <label className="block">
                    <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
                      <span>Wait before picking</span>
                      <HelpTip
                        label="Wait hours"
                        text="How many hours to wait for people to open and click before picking a winner."
                      />
                    </span>
                    <div className="relative">
                      <Clock
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <select
                        value={evaluationHours}
                        onChange={(e) => setEvaluationHours(Number(e.target.value))}
                        className={`${inp} pl-8`}
                      >
                        <option value={4}>After 4 hours</option>
                        <option value={12}>After 12 hours</option>
                        <option value={24}>After 24 hours</option>
                        <option value={48}>After 48 hours</option>
                        <option value={72}>After 72 hours</option>
                      </select>
                    </div>
                  </label>

                  <label className="block">
                    <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
                      <span>Minimum test sends</span>
                      <HelpTip
                        label="Minimum test sends"
                        text="Minimum number of emails that must go out before declaring a fair winner."
                      />
                    </span>
                    <div className="relative">
                      <Users
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="number"
                        min={2}
                        max={10000}
                        value={minSampleSends}
                        onChange={(e) =>
                          setMinSampleSends(Math.max(2, Number(e.target.value) || 50))
                        }
                        className={`${inp} pl-8`}
                      />
                    </div>
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                Initial split: <span className="text-[var(--color-cyan)]">50% Variant A</span> /{" "}
                <span className="text-[var(--color-gold)]">50% Variant B</span> →{" "}
                <span className="text-[var(--color-success)]">100% Winner</span>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="btn-gold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {saving ? (
                  <Spinner className="h-4 w-4" />
                ) : editingId ? (
                  <Save className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                {editingId ? "Save Test" : "Create A/B Test"}
              </button>
            </div>
          </form>
        )}

        {/* Experiments Directory */}
        {(viewMode === "all" || viewMode === "manage") && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)]">
              <div className="flex items-center gap-3">
                <h2 className="font-display font-semibold flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
                  Saved Subject Line Tests
                </h2>
                <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                  {filtered.length} shown
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      placeholder="Search experiments or subjects…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                    />
                  </div>
                  <HelpTip
                    label="Search subject tests"
                    text="Type a test name or subject line to find it fast."
                  />
                </div>
                <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                  {(
                    [
                      { key: "all", label: "All", Icon: Layers },
                      { key: "active", label: "Active", Icon: CheckCircle2 },
                      { key: "paused", label: "Paused", Icon: Pause },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        statusFilter === tab.key
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      <tab.Icon className="h-3 w-3" aria-hidden="true" />
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={evaluating || experiments.length === 0}
                  onClick={handleEvaluateWinners}
                  className="rounded border border-[var(--color-gold)]/50 px-2.5 py-1 text-xs font-mono text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                >
                  {evaluating ? (
                    <Spinner className="h-3 w-3" />
                  ) : (
                    <Award className="h-3 w-3" aria-hidden="true" />
                  )}
                  Check Winners
                </button>
                <button
                  type="button"
                  onClick={loadAll}
                  className="text-xs font-mono text-[var(--color-cyan)] inline-flex items-center gap-1.5 px-2 py-1 whitespace-nowrap shrink-0"
                >
                  {loading ? (
                    <Spinner className="h-3 w-3" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  Refresh
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--color-bg-elevated)] text-left text-xs uppercase tracking-wider text-[var(--color-text-secondary)] font-mono">
                  <tr>
                    <th className="px-4 py-2.5">Experiment &amp; Auto-Rule</th>
                    <th className="px-4 py-2.5">Subject Line A</th>
                    <th className="px-4 py-2.5">Subject Line B</th>
                    <th className="px-4 py-2.5">Winner &amp; State</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {loading &&
                    [1, 2].map((row) => (
                      <tr key={row} className="animate-pulse">
                        <td className="px-4 py-3.5" colSpan={5}>
                          <div className="h-4 w-full rounded bg-[var(--color-bg-elevated)]" />
                        </td>
                      </tr>
                    ))}

                  {!loading &&
                    filtered.map((exp) => {
                      const isPreview = previewExpId === exp.id;
                      const isHeatmap = heatmapExp?.id === exp.id;
                      const busy = busyId === exp.id;
                      const evalResult = evaluateAutoWinner(exp);
                      const isWinnerA = exp.winner_variant === "A";
                      const isWinnerB = exp.winner_variant === "B";

                      return (
                        <tr
                          key={exp.id}
                          className={`align-top transition-colors ${
                            isPreview || isHeatmap
                              ? "bg-[var(--color-cyan)]/5"
                              : "hover:bg-[var(--color-bg-elevated)]/40"
                          }`}
                        >
                          <td className="px-4 py-3 space-y-1">
                            <div className="font-medium text-[var(--color-text-primary)]">
                              {exp.name}
                            </div>
                            <div className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                              {exp.offer_id ? `Offer ${exp.offer_id}` : "Unlinked offer"} ·{" "}
                              {exp.winner_variant
                                ? `100% Variant ${exp.winner_variant}`
                                : "50/50 split"}
                            </div>
                            <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                              {exp.auto_declare_enabled
                                ? `Auto: ${evalResult.metricLabel} · ${exp.evaluation_hours}h · min ${exp.min_sample_sends} sends`
                                : "Auto-declare: Off"}
                            </div>
                          </td>
                          <td className="px-4 py-3 space-y-1 max-w-xs">
                            <div className="text-sm text-[var(--color-text-primary)] break-words flex items-start gap-1.5">
                              {isWinnerA && (
                                <Trophy className="h-3.5 w-3.5 text-[var(--color-success)] shrink-0 mt-0.5" />
                              )}
                              <span>{exp.subject_a}</span>
                            </div>
                            <div className="font-mono text-xs text-[var(--color-cyan)] tabular-nums">
                              {exp.sent_a} sent · {evalResult.openRateA}% open · {evalResult.ctrA}%
                              CTR
                            </div>
                            {isWinnerA && (
                              <div className="font-mono text-[11px] text-[var(--color-success)]">
                                Promoted Winner · 100% traffic
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 space-y-1 max-w-xs">
                            <div className="text-sm text-[var(--color-text-primary)] break-words flex items-start gap-1.5">
                              {isWinnerB && (
                                <Trophy className="h-3.5 w-3.5 text-[var(--color-success)] shrink-0 mt-0.5" />
                              )}
                              <span>{exp.subject_b}</span>
                            </div>
                            <div className="font-mono text-xs text-[var(--color-gold)] tabular-nums">
                              {exp.sent_b} sent · {evalResult.openRateB}% open · {evalResult.ctrB}%
                              CTR
                            </div>
                            {isWinnerB && (
                              <div className="font-mono text-[11px] text-[var(--color-success)]">
                                Promoted Winner · 100% traffic
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleActive(exp)}
                                className={`font-mono text-xs underline-offset-4 hover:underline inline-flex items-center gap-1 whitespace-nowrap ${
                                  exp.active
                                    ? "text-[var(--color-success)]"
                                    : "text-[var(--color-text-secondary)]"
                                }`}
                              >
                                {exp.active ? (
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Pause className="h-3 w-3" aria-hidden="true" />
                                )}
                                {exp.active ? "Active" : "Paused"}
                              </button>
                              {exp.winner_variant && (
                                <span className="font-mono text-xs text-[var(--color-success)] whitespace-nowrap">
                                  · Winner {exp.winner_variant}
                                </span>
                              )}
                            </div>
                            <div
                              className={`font-mono text-[11px] tabular-nums max-w-[220px] ${
                                evalResult.status === "declared" ||
                                evalResult.status === "ready_to_declare"
                                  ? "text-[var(--color-success)]"
                                  : "text-[var(--color-text-secondary)]"
                              }`}
                            >
                              {evalResult.reason}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {exp.winner_variant ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRevertWinner(exp)}
                                  className="rounded border border-[var(--color-border-subtle)] px-2 py-0.5 text-[11px] font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                >
                                  <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" /> Revert
                                  50/50
                                </button>
                              ) : (
                                <>
                                  {evalResult.status === "ready_to_declare" &&
                                    evalResult.leader !== "Tie" && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          handlePromoteWinner(
                                            exp,
                                            evalResult.leader as "A" | "B",
                                            true,
                                          )
                                        }
                                        className="rounded border border-[var(--color-success)]/60 px-2 py-0.5 text-[11px] font-mono text-[var(--color-success)] hover:bg-[var(--color-success)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                      >
                                        <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                                        Auto-Promote {evalResult.leader}
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handlePromoteWinner(exp, "A", false)}
                                    className="rounded border border-[var(--color-border-subtle)] px-2 py-0.5 text-[11px] font-mono text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                                    Pick A
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handlePromoteWinner(exp, "B", false)}
                                    className="rounded border border-[var(--color-border-subtle)] px-2 py-0.5 text-[11px] font-mono text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                                    Pick B
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {(isPracticeMode ||
                                (exp.clicks_a ?? 0) + (exp.clicks_b ?? 0) > 0) && (
                                <button
                                  type="button"
                                  onClick={() => setHeatmapExpId(exp.id)}
                                  className={`rounded border px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                                    isHeatmap
                                      ? "border-[var(--color-gold)] text-[var(--color-gold)] bg-[var(--color-gold)]/10"
                                      : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                                  }`}
                                >
                                  <MousePointerClick className="h-3 w-3" /> Heatmap
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPreviewExpId(isPreview ? null : exp.id)}
                                className={`rounded border px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                                  isPreview
                                    ? "border-[var(--color-cyan)] text-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                                    : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                                }`}
                              >
                                <Play className="h-3 w-3" />{" "}
                                {isPreview ? "Hide split" : "Preview split"}
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(exp)}
                                className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                                aria-label={`Edit ${exp.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDelete(exp)}
                                className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
                                aria-label={`Delete ${exp.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                  {!loading && filtered.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-sm text-[var(--color-text-secondary)]"
                      >
                        {experiments.length === 0
                          ? "No subject line experiments yet. Create one above or define two subject lines during Step 1 (Offer)."
                          : "No experiments match your current filter."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Interactive Split / Promoted Winner Preview */}
        {(viewMode === "all" || viewMode === "manage") && previewExp && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3">
              <div>
                <h3 className="font-display text-base font-semibold">
                  {previewExp.winner_variant
                    ? `100% Promoted Winner Traffic (Variant ${previewExp.winner_variant}) — ${previewExp.name}`
                    : `50/50 Outgoing Traffic Preview — ${previewExp.name}`}
                </h3>
                <p className="font-mono text-xs text-[var(--color-text-secondary)] mt-0.5 tabular-nums">
                  Simulated {previewBatchSize} emails: {countA} assigned Variant A (
                  {Math.round((countA / previewBatchSize) * 100)}%) · {countB} assigned Variant B (
                  {Math.round((countB / previewBatchSize) * 100)}%)
                </p>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="text-[var(--color-text-secondary)]">Batch size:</span>
                {[10, 20, 50].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPreviewBatchSize(n)}
                    className={`px-2.5 py-1 rounded border tabular-nums ${
                      previewBatchSize === n
                        ? "border-[var(--color-cyan)] text-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                        : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs font-mono">
                <thead className="bg-[var(--color-bg-elevated)] text-left uppercase tracking-wider text-[var(--color-text-secondary)]">
                  <tr>
                    <th className="px-3 py-2">Email #</th>
                    <th className="px-3 py-2">Assigned Variant</th>
                    <th className="px-3 py-2">Outgoing Subject Line</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {splitRows.map((row) => (
                    <tr key={row.step}>
                      <td className="px-3 py-2 tabular-nums text-[var(--color-text-secondary)]">
                        #{String(row.step).padStart(2, "0")}
                      </td>
                      <td
                        className={`px-3 py-2 font-medium ${
                          row.variant === "A"
                            ? "text-[var(--color-cyan)]"
                            : "text-[var(--color-gold)]"
                        }`}
                      >
                        Variant {row.variant}{" "}
                        {previewExp.winner_variant ? "(100% Winner)" : "(50%)"}
                      </td>
                      <td className="px-3 py-2 text-[var(--color-text-primary)]">{row.subject}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* A/B Test Results Click Heatmap Overlay (Practice Mode or real tracked clicks only) */}
        {heatmapExp &&
          (isPracticeMode || (heatmapExp.clicks_a ?? 0) + (heatmapExp.clicks_b ?? 0) > 0) && (
            <ExperimentClickHeatmap
              experiment={heatmapExp}
              sampleBody={sampleEmailBody}
              isPracticeMode={isPracticeMode}
            />
          )}
      </div>
    </AppShell>
  );
}

const inp =
  "w-full px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";
