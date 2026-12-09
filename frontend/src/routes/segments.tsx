import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Flame,
  MousePointerClick,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { useCampaign } from "@/context/CampaignContext";
import { getDataMode, liveApiCall, type DataMode } from "@/lib/api";
import {
  buildBaselineSegmentLeads,
  downloadPriorityListCsv,
  moveContactSegment,
  replaceLiveSmartSegments,
  saveSmartSegmentConfig,
  simulateHighIntentActivityBurst,
  syncSmartSegmentsFromActivity,
  useSmartSegments,
  type SegmentLeadInput,
} from "@/lib/smartSegments";

export const Route = createFileRoute("/segments")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Smart Segment Sync — Income Engine" },
      {
        name: "description",
        content:
          "Automatically update target email lists from real-time activity trends and promote highly engaged leads into Priority lists.",
      },
    ],
  }),
  component: SmartSegmentsPage,
});

interface LiveLeadRecord {
  id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  sequence_status?: string;
  open_count?: number;
  opens?: number;
  click_count?: number;
  clicks?: number;
  reply_count?: number;
  replies?: number;
  updated?: string;
  created?: string;
}

interface LiveTrackingEvent {
  lead_email?: string;
  email?: string;
  event_type?: string;
  created?: string;
  timestamp?: string;
}

interface LiveReplyEvent {
  lead_email?: string;
  email?: string;
  from_email?: string;
  created?: string;
  timestamp?: string;
}

function SmartSegmentsPage() {
  const { state } = useCampaign();
  const { contacts, priorityContacts, standardContacts, config, events } = useSmartSegments();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const [liveSyncing, setLiveSyncing] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"priority" | "standard">("priority");

  useEffect(() => {
    const syncMode = () => setDataMode(getDataMode());
    syncMode();
    window.addEventListener("ie-data-mode-change", syncMode);
    return () => window.removeEventListener("ie-data-mode-change", syncMode);
  }, []);

  const syncLiveHotLeads = useCallback(
    async (options?: { forceRun?: boolean; notify?: boolean }) => {
      if (getDataMode() !== "live") return;
      setLiveSyncing(true);
      try {
        const [leadsRes, campaignsRes, repliesRes] = await Promise.all([
          liveApiCall<LiveLeadRecord[]>("GET", "/api/leads").catch(() => []),
          liveApiCall<Array<{ id?: string; offerName?: string }>>("GET", "/api/campaigns").catch(
            () => [],
          ),
          liveApiCall<{ ok?: boolean; processed?: number; replies?: LiveReplyEvent[] }>(
            "POST",
            "/api/replies/poll",
            {},
          ).catch(() => ({ replies: [] })),
        ]);

        const campaignIds = Array.from(
          new Set(
            [
              state.campaignId,
              ...(Array.isArray(campaignsRes) ? campaignsRes.map((c) => c.id || "") : []),
              "all",
            ]
              .map((id) => String(id || "").trim())
              .filter(Boolean),
          ),
        );

        const trackingResults = await Promise.allSettled(
          campaignIds.map((cid) =>
            liveApiCall<{ events?: LiveTrackingEvent[] }>(
              "GET",
              `/api/tracking/${encodeURIComponent(cid)}`,
            ),
          ),
        );

        const signalMap = new Map<
          string,
          { opens: number; clicks: number; replies: number; latest: string }
        >();

        const bump = (
          emailRaw: unknown,
          field: "opens" | "clicks" | "replies",
          timestampRaw: unknown,
        ) => {
          const email = String(emailRaw || "")
            .trim()
            .toLowerCase();
          if (!email) return;
          const prev = signalMap.get(email) ?? { opens: 0, clicks: 0, replies: 0, latest: "" };
          const ts = String(timestampRaw || "").trim();
          signalMap.set(email, {
            opens: prev.opens + (field === "opens" ? 1 : 0),
            clicks: prev.clicks + (field === "clicks" ? 1 : 0),
            replies: prev.replies + (field === "replies" ? 1 : 0),
            latest: ts && ts > prev.latest ? ts : prev.latest,
          });
        };

        for (const res of trackingResults) {
          if (res.status !== "fulfilled") continue;
          const evs = Array.isArray(res.value?.events) ? res.value.events : [];
          for (const ev of evs) {
            const kind = String(ev.event_type || "").toLowerCase();
            const email = ev.lead_email || ev.email;
            const ts = ev.created || ev.timestamp;
            if (kind === "open" || kind === "opened") bump(email, "opens", ts);
            else if (kind === "click" || kind === "clicked") bump(email, "clicks", ts);
            else if (kind === "reply" || kind === "replied") bump(email, "replies", ts);
          }
        }

        const polledReplies = Array.isArray(repliesRes?.replies) ? repliesRes.replies : [];
        for (const rep of polledReplies) {
          bump(
            rep.lead_email || rep.email || rep.from_email,
            "replies",
            rep.created || rep.timestamp,
          );
        }

        const engagedLeads: SegmentLeadInput[] = [];
        for (const row of Array.isArray(leadsRes) ? leadsRes : []) {
          const email = String(row.email || "")
            .trim()
            .toLowerCase();
          if (!email) continue;
          const tracked = signalMap.get(email);
          const rowReplies =
            Number(row.reply_count ?? row.replies ?? 0) ||
            (String(row.sequence_status || "")
              .toLowerCase()
              .startsWith("replied")
              ? 1
              : 0);
          const opens = Math.max(Number(row.open_count ?? row.opens ?? 0), tracked?.opens ?? 0);
          const clicks = Math.max(Number(row.click_count ?? row.clicks ?? 0), tracked?.clicks ?? 0);
          const replies = Math.max(rowReplies, tracked?.replies ?? 0);
          if (opens <= 0 && clicks <= 0 && replies <= 0) continue;

          engagedLeads.push({
            email,
            opens,
            clicks,
            replies,
            latest:
              tracked?.latest || String(row.updated || row.created || new Date().toISOString()),
          });
        }

        const result = replaceLiveSmartSegments(engagedLeads, config, {
          sourceCampaign: state.offerName || "Live Campaign",
          forceRun: options?.forceRun,
        });

        if (options?.notify) {
          if (result.newlyPromoted.length > 0) {
            toast.success(
              `Promoted ${result.newlyPromoted.length} lead${result.newlyPromoted.length === 1 ? "" : "s"} into Priority.`,
            );
          } else if (result.contacts.length === 0) {
            toast.info("No engagement signals recorded yet across your live leads.");
          } else {
            toast.info(
              `Evaluated ${result.contacts.length} engaged leads — ${result.totalPriority} in Priority.`,
            );
          }
        }
      } catch (err) {
        if (options?.notify) {
          toast.error(err instanceof Error ? err.message : "Failed to sync live leads.");
        }
      } finally {
        setLiveSyncing(false);
      }
    },
    [config, state.campaignId, state.offerName],
  );

  useEffect(() => {
    if (dataMode === "live") {
      void syncLiveHotLeads({ forceRun: true });
    }
  }, [dataMode, syncLiveHotLeads]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeTab === "priority" ? priorityContacts : standardContacts;
    if (!q) return list;
    return list.filter(
      (c) =>
        c.email.toLowerCase().includes(q) || (c.promotionReason ?? "").toLowerCase().includes(q),
    );
  }, [activeTab, priorityContacts, standardContacts, search]);

  const avgPriorityScore = useMemo(() => {
    if (priorityContacts.length === 0) return 0;
    return Number(
      (
        priorityContacts.reduce((sum, c) => sum + c.engagementScore, 0) / priorityContacts.length
      ).toFixed(1),
    );
  }, [priorityContacts]);

  const handleRunSync = async () => {
    if (dataMode === "live") {
      await syncLiveHotLeads({ forceRun: true, notify: true });
      return;
    }

    const seedInput =
      contacts.length > 0
        ? contacts.map((c) => ({
            email: c.email,
            opens: c.opens,
            clicks: c.clicks,
            replies: c.replies,
            latest: c.latestActivityAt,
          }))
        : buildBaselineSegmentLeads();

    const result = syncSmartSegmentsFromActivity(seedInput, config, {
      sourceCampaign: "Manual Rule Sync",
      forceRun: true,
    });
    if (result.newlyPromoted.length > 0) {
      toast.success(
        `Promoted ${result.newlyPromoted.length} lead${result.newlyPromoted.length === 1 ? "" : "s"} into Priority.`,
      );
    } else {
      toast.info(
        `Evaluated ${result.contacts.length} contacts — ${result.totalPriority} in Priority.`,
      );
    }
  };

  const handleSimulateSpike = () => {
    if (dataMode !== "demo") return;
    const result = simulateHighIntentActivityBurst(config);
    if (result.newlyPromoted.length > 0) {
      const top = result.newlyPromoted[0];
      toast.success(
        `Real-time spike detected: ${top.email} moved to Priority (score ${top.engagementScore}).`,
      );
    } else {
      toast.info("Simulated activity recorded across existing contacts.");
    }
  };

  const handleExportPriority = () => {
    if (priorityContacts.length === 0) {
      toast.error("No contacts in the Priority list yet.");
      return;
    }
    const filename = downloadPriorityListCsv(priorityContacts);
    toast.success(`Downloaded Priority target list (${filename}).`);
  };

  return (
    <AppShell title="Hot Leads">
      <div className="max-w-6xl space-y-6">
        <SectionAudioExplainer sectionId="segments" />

        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              Hot Leads (Priority)
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
              {priorityContacts.length}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                avg {avgPriorityScore} pts
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Standard List
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
              {standardContacts.length}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                warming up
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
              Moved to Hot List
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-success)]">
              {events.length}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                promoted
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <CheckCircle2
                className="h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              Auto-Sort Status
            </div>
            <div className="mt-1.5 font-mono text-xs text-[var(--color-text-primary)]">
              {config.autoSyncEnabled ? "Auto-sorting live" : "Paused (manual sort)"}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
              Score ≥ {config.minEngagementScore} or{" "}
              {config.autoPromoteReplies ? "Reply" : `${config.minOpens} opens`}
            </div>
          </div>
        </div>

        {/* Segment Rules & Sync Controls */}
        <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-[var(--color-gold)] shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold">
                  Hot Leads &amp; Contact Lists
                </h2>
              </div>
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Automatically move people who open (1 pt), click (3 pts), or reply (5 pts) into your
                Priority list.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <div className="flex items-center gap-1.5">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={config.autoSyncEnabled}
                    onChange={(e) =>
                      saveSmartSegmentConfig({ ...config, autoSyncEnabled: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-[var(--color-cyan)] rounded cursor-pointer"
                  />
                  <span>Auto-Sort Enabled</span>
                </label>
                <HelpTip
                  label="Auto-sort enabled"
                  text="Automatically moves people into your Priority list when they open or click enough."
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  void handleRunSync();
                }}
                disabled={liveSyncing}
                className="rounded border border-[var(--color-border-subtle)] px-3 py-1.5 text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {liveSyncing ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}{" "}
                Sort Lists Now
              </button>
              {dataMode === "demo" && (
                <button
                  type="button"
                  onClick={handleSimulateSpike}
                  className="rounded border border-[var(--color-gold)]/55 px-3 py-1.5 text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Test Hot Lead Spike
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="block">
              <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                <span>Min Score Cutoff</span>
                <HelpTip
                  label="Minimum score cutoff"
                  text="How many points a person needs (opens, clicks, replies) to count as a hot lead."
                />
              </span>
              <div className="relative">
                <Target
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.minEngagementScore}
                  onChange={(e) =>
                    saveSmartSegmentConfig({
                      ...config,
                      minEngagementScore: Math.max(1, Number(e.target.value) || 6),
                    })
                  }
                  className={`${inp} pl-8`}
                />
              </div>
            </label>

            <label className="block">
              <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                <span>Min Opens</span>
                <HelpTip
                  label="Minimum opens"
                  text="How many times someone must open your emails to get moved to Priority."
                />
              </span>
              <div className="relative">
                <Eye
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={config.minOpens}
                  onChange={(e) =>
                    saveSmartSegmentConfig({
                      ...config,
                      minOpens: Math.max(1, Number(e.target.value) || 2),
                    })
                  }
                  className={`${inp} pl-8`}
                />
              </div>
            </label>

            <label className="block">
              <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                <span>Min Clicks</span>
                <HelpTip
                  label="Minimum clicks"
                  text="How many link clicks a person needs before moving up to Priority."
                />
              </span>
              <div className="relative">
                <MousePointerClick
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={config.minClicks}
                  onChange={(e) =>
                    saveSmartSegmentConfig({
                      ...config,
                      minClicks: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inp} pl-8`}
                />
              </div>
            </label>

            <label className="block">
              <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                <span>Activity Window</span>
                <HelpTip
                  label="Activity window"
                  text="Only count opens and clicks that happened inside this recent time range."
                />
              </span>
              <div className="relative">
                <Clock
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  value={config.recencyWindowHours}
                  onChange={(e) =>
                    saveSmartSegmentConfig({
                      ...config,
                      recencyWindowHours: Number(e.target.value),
                    })
                  }
                  className={`${inp} pl-8`}
                >
                  <option value={24}>Last 24 hours</option>
                  <option value={72}>Last 72 hours</option>
                  <option value={168}>Last 7 days</option>
                  <option value={720}>Last 30 days</option>
                </select>
              </div>
            </label>

            <div className="flex items-end gap-1.5">
              <label className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-xs font-mono cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoPromoteReplies}
                  onChange={(e) =>
                    saveSmartSegmentConfig({
                      ...config,
                      autoPromoteReplies: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
                />
                <span>Auto-promote replies</span>
              </label>
              <HelpTip
                label="Auto-promote replies"
                text="Immediately move anyone who replies back to your email straight to Priority."
              />
            </div>
          </div>
        </section>

        {/* Target Email Lists Directory */}
        <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
              <button
                type="button"
                onClick={() => setActiveTab("priority")}
                className={`px-3 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "priority"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Flame className="h-3 w-3" aria-hidden="true" />
                Priority List ({priorityContacts.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("standard")}
                className={`px-3 py-1 rounded transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "standard"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Users className="h-3 w-3" aria-hidden="true" />
                Standard List ({standardContacts.length})
              </button>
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
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search contact email…"
                    className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                  />
                </div>
                <HelpTip
                  label="Search contacts"
                  text="Type a person's email address to find them inside this list."
                />
              </div>
              <button
                type="button"
                onClick={handleExportPriority}
                className="rounded border border-[var(--color-border-subtle)] px-3 py-1.5 text-xs font-mono text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export Priority CSV
              </button>
              <Link
                to={state.offerId ? "/upload" : "/offer"}
                className="btn-gold px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                Target in Campaign <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[var(--color-bg-elevated)] text-left font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
                <tr>
                  <th className="px-4 py-2.5">Contact Email</th>
                  <th className="px-4 py-2.5">Engagement</th>
                  <th className="px-4 py-2.5">Score &amp; Trend</th>
                  <th className="px-4 py-2.5">Qualification Reason</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] font-mono tabular-nums">
                {filteredContacts.map((contact) => (
                  <tr key={contact.email} className="hover:bg-[var(--color-bg-elevated)]/40">
                    <td className="px-4 py-3 text-[var(--color-text-primary)]">{contact.email}</td>
                    <td className="px-4 py-3 text-[var(--color-text-secondary)]">
                      {contact.opens} opens · {contact.clicks} clicks · {contact.replies} replies
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          contact.segment === "priority"
                            ? "text-[var(--color-gold)] font-semibold"
                            : "text-[var(--color-cyan)]"
                        }
                      >
                        {contact.engagementScore} pts
                      </span>{" "}
                      <span className="text-[var(--color-text-secondary)]">· {contact.trend}</span>
                    </td>
                    <td className="px-4 py-3 font-sans text-[var(--color-text-secondary)] max-w-xs truncate">
                      {contact.promotionReason ?? "Tracked activity"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {contact.segment === "priority" ? (
                        <button
                          type="button"
                          onClick={() => {
                            moveContactSegment(contact.email, "standard");
                            toast.info(`Moved ${contact.email} back to Standard list.`);
                          }}
                          className="rounded border border-[var(--color-border-subtle)] px-2.5 py-1 text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ArrowDownRight className="h-3 w-3" /> Move to Standard
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            moveContactSegment(contact.email, "priority");
                            toast.success(`Promoted ${contact.email} to Priority list.`);
                          }}
                          className="rounded border border-[var(--color-gold)]/55 px-2.5 py-1 text-[11px] text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ArrowUpRight className="h-3 w-3" /> Promote to Priority
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredContacts.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center font-sans text-sm text-[var(--color-text-secondary)]"
                    >
                      {search.trim()
                        ? "No contacts match your current filter in this segment."
                        : dataMode === "live" && contacts.length === 0
                          ? "No hot leads yet. Send your first wave to start tracking engagement signals."
                          : activeTab === "priority"
                            ? "No leads have qualified for Priority yet."
                            : "No warming leads in your Standard list yet."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Sync Audit Log */}
        <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <h2 className="font-display text-sm font-semibold">Segment Sync Audit Trail</h2>
            <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
              {events.length} promotion{events.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="divide-y divide-[var(--color-border-subtle)] max-h-72 overflow-y-auto">
            {events.slice(0, 20).map((ev) => (
              <div
                key={ev.id}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono text-[var(--color-text-primary)]">{ev.email}</span>
                  <span className="mx-2 text-[var(--color-text-secondary)]">·</span>
                  <span className="text-[var(--color-text-secondary)]">{ev.reason}</span>
                </div>
                <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums shrink-0">
                  <span className="text-[var(--color-success)]">→ Priority ({ev.score} pts)</span>
                  {" · "}
                  {new Date(ev.timestamp).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
              </div>
            ))}
            {events.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-[var(--color-text-secondary)]">
                No segment promotions recorded yet.
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

const inp =
  "w-full px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm font-mono focus:outline-none focus:border-[var(--color-cyan)]";
