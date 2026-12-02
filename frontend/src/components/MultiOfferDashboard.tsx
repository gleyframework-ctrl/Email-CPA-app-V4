import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Loader2,
  Mail,
  MessageSquare,
  PauseCircle,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Split,
  Tag,
  TrendingUp,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { CampaignCardStatus, MultiOfferCampaign, ReplyClassification } from "@/lib/agentApi";

interface MultiOfferDashboardProps {
  campaigns: MultiOfferCampaign[];
  loading?: boolean;
  onToggleCampaignStatus?: (campaignId: string) => void;
  onPromoteAbWinner?: (campaignId: string, variant: "A" | "B") => void;
}

type StatusFilter = "all" | CampaignCardStatus;
type DrawerTab = "replies" | "tags" | "ab" | "health";

function formatClassification(cls: ReplyClassification): { label: string; colorClass: string } {
  switch (cls) {
    case "interested":
      return { label: "Interested", colorClass: "text-[var(--color-success)]" };
    case "question":
      return { label: "Question", colorClass: "text-[var(--color-cyan)]" };
    case "out_of_office":
      return { label: "Out of Office", colorClass: "text-[var(--color-gold)]" };
    case "bounce":
      return { label: "Bounced", colorClass: "text-[var(--color-error)]" };
    case "not_interested":
    default:
      return { label: "Not Interested", colorClass: "text-[var(--color-error)]" };
  }
}

export function MultiOfferDashboard({
  campaigns,
  loading = false,
  onToggleCampaignStatus,
  onPromoteAbWinner,
}: MultiOfferDashboardProps) {
  const handleToggleStatus = (campaignId: string) => {
    onToggleCampaignStatus?.(campaignId);
  };

  const handlePromoteWinner = (campaignId: string, variant: "A" | "B") => {
    onPromoteAbWinner?.(campaignId, variant);
  };

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("replies");

  const summary = useMemo(() => {
    const runningCount = campaigns.filter((c) => c.status === "running").length;
    const warmingCount = campaigns.filter((c) => c.status === "warming").length;
    const protectedCount = campaigns.filter((c) => c.status === "protected").length;
    const sentToday = campaigns.reduce((sum, c) => sum + c.sentToday, 0);
    const totalLimit = campaigns.reduce((sum, c) => sum + c.todayLimit, 0);
    const totalReplies = campaigns.reduce((sum, c) => sum + c.replyCounts.total, 0);
    const interestedReplies = campaigns.reduce((sum, c) => sum + c.replyCounts.interested, 0);
    const verifiedRevenue = campaigns.reduce((sum, c) => sum + (c.verifiedRevenueUsd || 0), 0);
    const verifiedConversions = campaigns.reduce((sum, c) => sum + (c.verifiedConversions || 0), 0);
    return {
      runningCount,
      warmingCount,
      protectedCount,
      sentToday,
      totalLimit,
      totalReplies,
      interestedReplies,
      verifiedRevenue,
      verifiedConversions,
    };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.offerName.toLowerCase().includes(q) ||
        c.niche.toLowerCase().includes(q) ||
        c.senderEmail.toLowerCase().includes(q)
      );
    });
  }, [campaigns, statusFilter, searchQuery]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) ?? null,
    [campaigns, selectedCampaignId],
  );

  const openCampaignDetails = (campaignId: string) => {
    setSelectedCampaignId(campaignId);
    setDrawerTab("replies");
  };

  return (
    <section aria-label="Multi-Offer Dashboard" className="space-y-4">
      {/* Header + Filters */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--color-text-primary)]">
            Multi-Offer Dashboard
          </h2>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            Track status, daily limits, reply counts, and A/B testing winners across every active
            offer.
          </p>
        </div>

        {/* Search & Status Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter offers…"
              aria-label="Filter offer campaigns"
              className="w-44 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] pl-8 pr-3 py-1.5 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-cyan)]"
            />
          </div>

          <div className="inline-flex rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs">
            {(
              [
                { id: "all", label: `All (${campaigns.length})` },
                { id: "running", label: `Running (${summary.runningCount})` },
                { id: "warming", label: `Warming (${summary.warmingCount})` },
                { id: "protected", label: `Protected (${summary.protectedCount})` },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setStatusFilter(btn.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === btn.id
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4-Metric Portfolio Bar (Single-Level Surface, Hairline Dividers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border-subtle)] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
        <div className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Active Offers</div>
          <div className="mt-1 font-display text-xl font-semibold text-[var(--color-text-primary)] tabular-nums">
            {summary.runningCount + summary.warmingCount} active
          </div>
          <div className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            {summary.protectedCount} guarded by safety policy
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Daily Limit Used</div>
          <div className="mt-1 font-display text-xl font-semibold text-[var(--color-cyan)] tabular-nums">
            {summary.sentToday} / {summary.totalLimit}
          </div>
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            Across warmed sender pool
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Total Reply Count</div>
          <div className="mt-1 font-display text-xl font-semibold text-[var(--color-success)] tabular-nums">
            {summary.totalReplies} replies
          </div>
          <div className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            {summary.interestedReplies} interested hot leads
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Verified S2S Revenue</div>
          <div className="mt-1 font-display text-xl font-semibold text-[var(--color-gold)] tabular-nums">
            ${summary.verifiedRevenue.toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            {summary.verifiedConversions} confirmed CPA postback
            {summary.verifiedConversions === 1 ? "" : "s"}
          </div>
        </div>
      </div>

      {/* Responsive Grid Layout of Campaign Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredCampaigns.map((camp) => {
          const pctUsed =
            camp.todayLimit > 0
              ? Math.min(100, Math.round((camp.sentToday / camp.todayLimit) * 100))
              : 0;

          return (
            <article
              key={camp.id}
              className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] flex flex-col justify-between transition-colors hover:border-[var(--color-cyan)]/45"
            >
              <div className="p-5 space-y-4">
                {/* Card Header: Offer Title + Niche Metadata + Pause/Resume Control */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                      <span>{camp.niche}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[var(--color-gold)] tabular-nums">
                        ${camp.cpaPayoutUsd.toLocaleString()} CPA
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Warm-up Day {camp.warmupDay}</span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)] truncate">
                      {camp.offerName}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(camp.id)}
                    aria-label={
                      camp.status === "protected"
                        ? `Resume ${camp.offerName}`
                        : `Pause ${camp.offerName}`
                    }
                    className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {camp.status === "protected" ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-[var(--color-success)]" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <PauseCircle className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Responsive 2x2 Metrics Grid: Status · Daily Limit · Reply Count · A/B Testing Winner */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--color-border-subtle)]/80">
                  {/* 1. Status */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      Status
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                        camp.status === "running"
                          ? "text-[var(--color-success)]"
                          : camp.status === "warming"
                            ? "text-[var(--color-cyan)]"
                            : "text-[var(--color-error)]"
                      }`}
                    >
                      {camp.status === "running" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : camp.status === "warming" ? (
                        <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {camp.status === "running"
                          ? "Running · Healthy"
                          : camp.status === "warming"
                            ? "Warming Up"
                            : "Protected · Paused"}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)] truncate">
                      {camp.senderLabel}
                    </div>
                  </div>

                  {/* 2. Daily Limit */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[var(--color-text-secondary)]">
                      <span>Daily Limit</span>
                      <span className="font-mono tabular-nums">{pctUsed}% used</span>
                    </div>
                    <div className="font-mono text-sm font-semibold text-[var(--color-text-primary)] tabular-nums">
                      {camp.sentToday} / {camp.todayLimit} emails
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-bg-elevated)]">
                      <div
                        className={`h-full rounded-full ${
                          camp.status === "protected"
                            ? "bg-[var(--color-error)]"
                            : "bg-[var(--color-cyan)]"
                        }`}
                        style={{ width: `${pctUsed}%` }}
                      />
                    </div>
                  </div>

                  {/* 3. Reply Count */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      Reply Count
                    </div>
                    <div className="font-mono text-sm font-semibold text-[var(--color-text-primary)] tabular-nums">
                      {camp.replyCounts.total} replies
                    </div>
                    <div className="text-[11px] text-[var(--color-success)] tabular-nums">
                      {camp.replyCounts.interested} interested · {camp.replyCounts.question}{" "}
                      question
                    </div>
                  </div>

                  {/* 4. A/B Testing Winner */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      A/B Testing Winner ({camp.abTest.dimension})
                    </div>
                    {camp.abTest.winner === "Testing" ? (
                      <>
                        <div className="font-mono text-sm font-semibold text-[var(--color-cyan)] tabular-nums">
                          Testing ({camp.abTest.sampleSize}/{camp.abTest.minSample})
                        </div>
                        <div className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                          Variant B ahead (+{camp.abTest.liftPct}% CTR)
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-mono text-sm font-semibold text-[var(--color-gold)] tabular-nums">
                          Variant {camp.abTest.winner} Winner
                        </div>
                        <div className="text-[11px] text-[var(--color-success)] tabular-nums">
                          {camp.abTest.liftPct >= 0
                            ? `+${camp.abTest.liftPct}% CTR lift`
                            : `${camp.abTest.liftPct}% variance`}{" "}
                          ·{" "}
                          {camp.abTest.winner === "B" ? camp.abTest.variantB : camp.abTest.variantA}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Card Footer: Reason + Progressive Disclosure Trigger */}
              <div className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/30 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--color-text-secondary)] truncate max-w-[320px]">
                  {camp.statusReason}
                </span>
                <button
                  type="button"
                  onClick={() => openCampaignDetails(camp.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-cyan)] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Inspect details</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}

        {loading && campaigns.length === 0 && (
          <div className="md:col-span-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 flex items-center justify-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--color-cyan)]" />
            <span>Loading live offer campaigns from PocketBase…</span>
          </div>
        )}

        {!loading && campaigns.length === 0 && (
          <div className="md:col-span-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 text-center space-y-3">
            <div className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              No live offer campaigns in PocketBase yet
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] max-w-md mx-auto">
              Add a CPA offer and SMTP sender, then ask the AI Marketer to launch or run an
              optimization cycle.
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <Link
                to="/offer"
                className="btn-gold inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add CPA Offer</span>
              </Link>
              <Link
                to="/senders"
                className="btn-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
              >
                <span>Add SMTP Sender</span>
              </Link>
            </div>
          </div>
        )}

        {campaigns.length > 0 && filteredCampaigns.length === 0 && (
          <div className="md:col-span-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 text-center text-sm text-[var(--color-text-secondary)]">
            No offer campaigns match your current filter.
          </div>
        )}
      </div>

      {/* Progressive Disclosure Slide-Over Drawer for Deep Offer Details */}
      <Sheet
        open={Boolean(selectedCampaign)}
        onOpenChange={(open) => {
          if (!open) setSelectedCampaignId(null);
        }}
      >
        <SheetContent
          side="right"
          className="w-full sm:max-w-xl bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] text-[var(--color-text-primary)] overflow-y-auto"
        >
          {selectedCampaign && (
            <div className="space-y-5 pt-2">
              <SheetHeader className="text-left space-y-1">
                <div className="text-xs text-[var(--color-text-secondary)]">
                  {selectedCampaign.niche} · ${selectedCampaign.cpaPayoutUsd.toLocaleString()} CPA ·{" "}
                  {selectedCampaign.senderEmail}
                </div>
                <SheetTitle className="font-display text-xl text-[var(--color-text-primary)]">
                  {selectedCampaign.offerName}
                </SheetTitle>
                <SheetDescription className="text-xs text-[var(--color-text-secondary)]">
                  {selectedCampaign.statusReason}
                </SheetDescription>
              </SheetHeader>

              {/* Drawer Tab Switcher */}
              <div className="grid grid-cols-4 gap-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1 text-xs">
                {(
                  [
                    { id: "replies", label: "Replies", Icon: MessageSquare },
                    { id: "tags", label: "Smart Tags", Icon: Tag },
                    { id: "ab", label: "A/B Split", Icon: Split },
                    { id: "health", label: "Health", Icon: TrendingUp },
                  ] as const
                ).map((t) => {
                  const Icon = t.Icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDrawerTab(t.id)}
                      className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 px-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        drawerTab === t.id
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Inbound Replies & AI Actions */}
              {drawerTab === "replies" && (
                <div className="space-y-3">
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    The agent reads every reply, classifies buyer intent, pauses automated
                    follow-ups, and triggers the right next action automatically.
                  </div>
                  <div className="divide-y divide-[var(--color-border-subtle)] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]">
                    {selectedCampaign.recentReplies.length === 0 && (
                      <div className="p-4 text-xs text-[var(--color-text-secondary)]">
                        No inbound replies received for this campaign yet. Automated IMAP triage
                        pauses sequences instantly on any reply.
                      </div>
                    )}
                    {selectedCampaign.recentReplies.map((rep) => {
                      const clsMeta = formatClassification(rep.classification);
                      return (
                        <div key={rep.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--color-text-primary)]">
                              {rep.leadName} · {rep.company}
                            </span>
                            <span className={`font-semibold ${clsMeta.colorClass}`}>
                              {clsMeta.label} · {rep.timeAgo}
                            </span>
                          </div>
                          <p className="text-[var(--color-text-secondary)] italic">
                            &ldquo;{rep.snippet}&rdquo;
                          </p>
                          <div className="text-[var(--color-cyan)] font-medium">
                            AI Action: {rep.aiAction}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab 2: Smart Tags & Routing */}
              {drawerTab === "tags" && (
                <div className="space-y-3">
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    AI automatically creates behavioral tags and routes contacts to the highest
                    converting sequence.
                  </div>
                  <div className="divide-y divide-[var(--color-border-subtle)] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]">
                    {selectedCampaign.smartTags.length === 0 && (
                      <div className="p-4 text-xs text-[var(--color-text-secondary)]">
                        Smart tags will populate automatically as leads open, click, or reply.
                      </div>
                    )}
                    {selectedCampaign.smartTags.map((st) => (
                      <div
                        key={st.tag}
                        className="p-4 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="font-mono font-semibold text-[var(--color-gold)]">
                            #{st.tag}
                          </div>
                          <div className="text-[var(--color-text-secondary)]">
                            Routes to: {st.routeTo}
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-[var(--color-text-primary)] tabular-nums shrink-0">
                          {st.count} leads
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab 3: Full A/B Experiment Details */}
              {drawerTab === "ab" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--color-text-primary)]">
                        Testing Dimension: {selectedCampaign.abTest.dimension}
                      </span>
                      <span className="font-mono text-[var(--color-text-secondary)] tabular-nums">
                        {selectedCampaign.abTest.sampleSize} sends logged
                      </span>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-[var(--color-border-subtle)]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="font-semibold text-[var(--color-text-primary)]">
                            Variant A {selectedCampaign.abTest.winner === "A" ? "(Winner)" : ""}
                          </div>
                          <div className="text-[var(--color-text-secondary)]">
                            {selectedCampaign.abTest.variantA}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-[var(--color-text-primary)]">
                            {selectedCampaign.abTest.ctrA}% CTR
                          </div>
                          <div className="text-[var(--color-text-secondary)]">
                            {selectedCampaign.abTest.openA}% Open
                          </div>
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3 pt-2 border-t border-[var(--color-border-subtle)]/60">
                        <div className="space-y-0.5">
                          <div className="font-semibold text-[var(--color-gold)]">
                            Variant B {selectedCampaign.abTest.winner === "B" ? "(Winner)" : ""}
                          </div>
                          <div className="text-[var(--color-text-secondary)]">
                            {selectedCampaign.abTest.variantB}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-[var(--color-success)]">
                            {selectedCampaign.abTest.ctrB}% CTR
                          </div>
                          <div className="text-[var(--color-text-secondary)]">
                            {selectedCampaign.abTest.openB}% Open
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--color-border-subtle)] flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handlePromoteWinner(selectedCampaign.id, "A")}
                        className="btn-outline px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Promote Variant A
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromoteWinner(selectedCampaign.id, "B")}
                        className="btn-gold px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        Promote Variant B
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Deliverability & Predictive Timing */}
              {drawerTab === "health" && (
                <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] divide-y divide-[var(--color-border-subtle)] text-xs">
                  <div className="p-4 flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)]">Assigned Sender</span>
                    <span className="font-mono text-[var(--color-text-primary)]">
                      <Mail className="inline h-3.5 w-3.5 mr-1 text-[var(--color-cyan)]" />
                      {selectedCampaign.senderEmail}
                    </span>
                  </div>
                  <div className="p-4 flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)]">
                      Bounce Rate (Safety Cap 3.0%)
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        selectedCampaign.bounceRatePct >= 3.0
                          ? "text-[var(--color-error)]"
                          : "text-[var(--color-success)]"
                      }`}
                    >
                      {selectedCampaign.bounceRatePct}%
                    </span>
                  </div>
                  <div className="p-4 flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)]">Optimal Send Window</span>
                    <span className="text-[var(--color-text-primary)]">
                      {selectedCampaign.optimalSendWindow}
                    </span>
                  </div>
                  <div className="p-4 flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)]">
                      Avg Lead Intent Score
                    </span>
                    <span className="font-mono font-semibold text-[var(--color-gold)] tabular-nums">
                      {selectedCampaign.avgIntentScore} / 100
                    </span>
                  </div>
                  <div className="p-4 flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)]">
                      Verified S2S Conversions
                    </span>
                    <span className="font-mono font-semibold text-[var(--color-success)] tabular-nums">
                      {selectedCampaign.verifiedConversions} conv · $
                      {selectedCampaign.verifiedRevenueUsd.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
