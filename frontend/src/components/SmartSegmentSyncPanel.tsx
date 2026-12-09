import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Flame, RefreshCw, Sparkles, Target, Users } from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { getDataMode, type DataMode } from "@/lib/api";
import {
  saveSmartSegmentConfig,
  simulateHighIntentActivityBurst,
  syncSmartSegmentsFromActivity,
  useSmartSegments,
  type SegmentLeadInput,
} from "@/lib/smartSegments";

interface SmartSegmentSyncPanelProps {
  leads: SegmentLeadInput[];
  campaignId: string;
  isLiveCampaign: boolean;
}

export function SmartSegmentSyncPanel({
  leads,
  campaignId,
  isLiveCampaign,
}: SmartSegmentSyncPanelProps) {
  const { priorityContacts, standardContacts, config, events } = useSmartSegments();
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const lastSyncSignature = useRef<string>("");

  useEffect(() => {
    const syncMode = () => setDataMode(getDataMode());
    syncMode();
    window.addEventListener("ie-data-mode-change", syncMode);
    return () => window.removeEventListener("ie-data-mode-change", syncMode);
  }, []);

  const campaignLabel = useMemo(() => {
    const trimmed = campaignId.trim();
    if (trimmed) return `Campaign ${trimmed}`;
    return isLiveCampaign ? "Live Campaign" : "Command Center Stream";
  }, [campaignId, isLiveCampaign]);

  // Automatically sync target email lists when real-time lead activity updates
  useEffect(() => {
    if (!config.autoSyncEnabled || leads.length === 0) return;
    if (!isLiveCampaign && dataMode !== "demo") return;
    const sig = `${dataMode}:${campaignLabel}:${config.minEngagementScore}:${config.minOpens}:${config.minClicks}:${config.autoPromoteReplies}:${leads.map((l) => `${l.email}:${l.opens}:${l.clicks}:${l.replies}`).join("|")}`;
    if (lastSyncSignature.current === sig) return;
    lastSyncSignature.current = sig;

    const result = syncSmartSegmentsFromActivity(leads, config, {
      sourceCampaign: campaignLabel,
    });
    if (result.newlyPromoted.length > 0 && isLiveCampaign) {
      toast.success(
        `Smart Segment Sync moved ${result.newlyPromoted.length} engaged lead${result.newlyPromoted.length === 1 ? "" : "s"} to Priority.`,
      );
    }
  }, [leads, config, campaignLabel, isLiveCampaign, dataMode]);

  const handleManualSync = () => {
    const result = syncSmartSegmentsFromActivity(leads, config, {
      sourceCampaign: campaignLabel,
      forceRun: true,
    });
    if (result.newlyPromoted.length > 0) {
      toast.success(
        `Moved ${result.newlyPromoted.length} qualified lead${result.newlyPromoted.length === 1 ? "" : "s"} into Priority.`,
      );
    } else {
      toast.info(`Sync complete — ${result.totalPriority} Priority contacts up to date.`);
    }
  };

  const handleSimulateSpike = () => {
    if (dataMode !== "demo") return;
    const result = simulateHighIntentActivityBurst(config);
    if (result.newlyPromoted.length > 0) {
      const promoted = result.newlyPromoted[0];
      toast.success(
        `${promoted.email} spiked to score ${promoted.engagementScore} and moved to Priority.`,
      );
    }
  };

  const topPriority = priorityContacts.slice(0, 4);
  const recentMoves = events.slice(0, 3);

  return (
    <section className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-5 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--color-cyan)] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              Hot Leads Auto-Sort
            </h3>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
            Automatically moves people who open, click, or reply (score ≥{" "}
            {config.minEngagementScore}) into Priority · {priorityContacts.length} Priority ·{" "}
            {standardContacts.length} Standard
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <div className="flex items-center gap-1.5">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={config.autoSyncEnabled}
                onChange={(e) =>
                  saveSmartSegmentConfig({ ...config, autoSyncEnabled: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[var(--color-cyan)] rounded cursor-pointer"
              />
              <span>Auto-Sort</span>
            </label>
            <HelpTip
              label="Auto-sort hot leads"
              text="Automatically moves people who open, click, or reply into your Priority list."
            />
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Target
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Priority engagement threshold"
                value={config.minEngagementScore}
                onChange={(e) =>
                  saveSmartSegmentConfig({
                    ...config,
                    minEngagementScore: Number(e.target.value),
                  })
                }
                className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)]"
              >
                <option value={4}>Threshold: Score ≥ 4</option>
                <option value={6}>Threshold: Score ≥ 6</option>
                <option value={8}>Threshold: Score ≥ 8</option>
                <option value={10}>Threshold: Score ≥ 10</option>
              </select>
            </div>
            <HelpTip
              label="Hot lead score threshold"
              text="Minimum points a person needs from opens and clicks to enter your Priority list."
            />
          </div>

          <button
            type="button"
            onClick={handleManualSync}
            className="rounded border border-[var(--color-border-subtle)] px-3 py-1.5 text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" /> Sort Now
          </button>

          {dataMode === "demo" && (
            <button
              type="button"
              onClick={handleSimulateSpike}
              className="rounded border border-[var(--color-gold)]/55 px-3 py-1.5 text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" /> Test Spike
            </button>
          )}

          <Link
            to="/segments"
            className="rounded border border-[var(--color-cyan)]/45 px-3 py-1.5 text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            Manage Hot Leads <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Priority Contacts */}
        <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/45 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--color-gold)] inline-flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              Hot Leads ({priorityContacts.length})
            </span>
            <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
              Ready for future campaigns
            </span>
          </div>
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {topPriority.map((contact) => (
              <div
                key={contact.email}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[var(--color-text-primary)] truncate">
                    {contact.email}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--color-text-secondary)] truncate">
                    {contact.opens} opens · {contact.clicks} clicks · {contact.replies} replies
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono tabular-nums">
                  <div className="text-[var(--color-gold)] font-semibold">
                    Score {contact.engagementScore}
                  </div>
                  <div className="text-[11px] text-[var(--color-success)]">{contact.trend}</div>
                </div>
              </div>
            ))}
            {topPriority.length === 0 && (
              <div className="px-3.5 py-6 text-center text-xs text-[var(--color-text-secondary)]">
                No contacts have reached the Priority threshold yet.
              </div>
            )}
          </div>
        </div>

        {/* Recent Real-Time Promotions */}
        <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/45 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--color-cyan)]">
              Recent Segment Promotions
            </span>
            <Link
              to="/upload"
              className="font-mono text-[11px] text-[var(--color-cyan)] hover:underline inline-flex items-center gap-0.5"
            >
              Target in Upload <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {recentMoves.map((ev) => (
              <div
                key={ev.id}
                className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[var(--color-text-primary)] truncate">
                    {ev.email}
                  </div>
                  <div className="text-[11px] text-[var(--color-text-secondary)] truncate">
                    {ev.reason}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[var(--color-success)] whitespace-nowrap shrink-0 tabular-nums">
                  → Priority ({ev.score} pts)
                </span>
              </div>
            ))}
            {recentMoves.length === 0 && (
              <div className="px-3.5 py-6 text-center text-xs text-[var(--color-text-secondary)]">
                Promotions will appear here as live engagement crosses your cutoff.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
