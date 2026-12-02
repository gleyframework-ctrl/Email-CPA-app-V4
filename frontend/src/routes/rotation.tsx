import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Layers,
  Mail,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Save,
  Search,
  Server,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import {
  errMsg,
  getSenderDomain,
  getSenderEffectiveLimit,
  listSenders,
  type Sender,
} from "@/lib/senders";
import {
  buildRotationSequence,
  createPool,
  deletePool,
  getPoolStats,
  listPools,
  STRATEGY_META,
  updatePool,
  type RotationPool,
  type RotationStrategy,
} from "@/lib/rotation";

export const Route = createFileRoute("/rotation")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Inbox Rotation — Income Engine" },
      {
        name: "description",
        content:
          "Group SMTP senders into automatic rotation pools to distribute volume across domains.",
      },
      { property: "og:title", content: "Inbox Rotation — Income Engine" },
      {
        property: "og:description",
        content:
          "Group SMTP senders into automatic rotation pools to distribute volume across domains.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InboxRotationPage,
});

type StatusFilter = "all" | "active" | "paused";

function InboxRotationPage() {
  const [senders, setSenders] = useState<Sender[]>([]);
  const [pools, setPools] = useState<RotationPool[]>([]);
  const [syncSource, setSyncSource] = useState<"backend" | "local">("backend");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state (used for both Create and Edit)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [strategy, setStrategy] = useState<RotationStrategy>("round_robin");
  const [selectedSenderIds, setSelectedSenderIds] = useState<string[]>([]);
  const [senderSearch, setSenderSearch] = useState("");

  // Directory filters & simulator
  const [poolSearch, setPoolSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [simPoolId, setSimPoolId] = useState<string | null>(null);
  const [simCount, setSimCount] = useState(12);
  const [busyPoolId, setBusyPoolId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [senderList, poolRes] = await Promise.all([listSenders(), listPools()]);
      setSenders(senderList);
      setPools(poolRes.pools);
      setSyncSource(poolRes.source);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredSenders = useMemo(() => {
    const q = senderSearch.trim().toLowerCase();
    if (!q) return senders;
    return senders.filter((s) => {
      const hay = `${s.label ?? ""} ${s.from_email ?? ""} ${s.host ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [senders, senderSearch]);

  const selectedSenders = useMemo(() => {
    const set = new Set(selectedSenderIds);
    return senders.filter((s) => set.has(s.id));
  }, [senders, selectedSenderIds]);

  const draftStats = useMemo(() => {
    const domains = new Set(selectedSenders.map(getSenderDomain));
    const effectiveCap = selectedSenders.reduce((sum, s) => sum + getSenderEffectiveLimit(s), 0);
    const maxCap = selectedSenders.reduce(
      (sum, s) => sum + Math.max(1, Number(s.daily_cap ?? 50)),
      0,
    );
    return {
      count: selectedSenders.length,
      domainCount: domains.size,
      effectiveCap,
      maxCap,
    };
  }, [selectedSenders]);

  const globalMetrics = useMemo(() => {
    const activePools = pools.filter((p) => p.active);
    const allMemberIds = new Set(activePools.flatMap((p) => p.sender_ids));
    const activeMembers = senders.filter((s) => allMemberIds.has(s.id));
    const totalEffectiveCap = activeMembers.reduce((sum, s) => sum + getSenderEffectiveLimit(s), 0);
    const uniqueDomains = new Set(activeMembers.map(getSenderDomain));
    return {
      activePoolCount: activePools.length,
      totalPoolCount: pools.length,
      totalEffectiveCap,
      uniqueDomainCount: uniqueDomains.size,
    };
  }, [pools, senders]);

  const filteredPools = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return pools.filter((pool) => {
      if (statusFilter === "active" && !pool.active) return false;
      if (statusFilter === "paused" && pool.active) return false;
      if (!q) return true;
      const stats = getPoolStats(pool, senders);
      const hay = [
        pool.name,
        STRATEGY_META[pool.strategy].shortLabel,
        ...stats.domains.map((d) => d.domain),
        ...stats.members.map((m) => `${m.label ?? ""} ${m.from_email ?? ""}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [pools, senders, poolSearch, statusFilter]);

  const toggleSender = (id: string) => {
    setSelectedSenderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setStrategy("round_robin");
    setSelectedSenderIds([]);
  };

  const startEdit = (pool: RotationPool) => {
    setEditingId(pool.id);
    setName(pool.name);
    setStrategy(pool.strategy);
    setSelectedSenderIds(pool.sender_ids);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Enter a pool name");
      return;
    }
    if (selectedSenderIds.length < 2) {
      toast.error("Select at least 2 SMTP senders to form a rotation pool");
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const res = await updatePool(editingId, {
          name: name.trim(),
          strategy,
          sender_ids: selectedSenderIds,
        });
        setPools((prev) => prev.map((p) => (p.id === editingId ? res.pool : p)));
        setSyncSource(res.source);
        toast.success(`Updated pool "${res.pool.name}"`);
      } else {
        const res = await createPool({
          name: name.trim(),
          strategy,
          sender_ids: selectedSenderIds,
          active: true,
        });
        setPools((prev) => [res.pool, ...prev]);
        setSyncSource(res.source);
        setSimPoolId(res.pool.id);
        toast.success(`Created rotation pool "${res.pool.name}"`);
      }
      resetForm();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (pool: RotationPool) => {
    setBusyPoolId(pool.id);
    try {
      const res = await updatePool(pool.id, { active: !pool.active });
      setPools((prev) => prev.map((p) => (p.id === pool.id ? { ...p, ...res.pool } : p)));
      setSyncSource(res.source);
      toast.success(res.pool.active ? `Activated "${pool.name}"` : `Paused "${pool.name}"`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyPoolId(null);
    }
  };

  const handleDelete = async (pool: RotationPool) => {
    setBusyPoolId(pool.id);
    try {
      const res = await deletePool(pool.id);
      setPools((prev) => prev.filter((p) => p.id !== pool.id));
      setSyncSource(res.source);
      if (simPoolId === pool.id) setSimPoolId(null);
      if (editingId === pool.id) resetForm();
      toast.success(`Deleted "${pool.name}"`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyPoolId(null);
    }
  };

  const simPool = useMemo(() => pools.find((p) => p.id === simPoolId) ?? null, [pools, simPoolId]);
  const simSequence = useMemo(
    () => (simPool ? buildRotationSequence(simPool, senders, simCount) : []),
    [simPool, senders, simCount],
  );
  const simDomainSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of simSequence) {
      counts.set(item.domain, (counts.get(item.domain) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [simSequence]);

  return (
    <AppShell title="Inbox Sharing">
      <div className="max-w-6xl space-y-6">
        <SectionAudioExplainer sectionId="rotation" />

        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Repeat className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Active Pools
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {globalMetrics.activePoolCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                / {globalMetrics.totalPoolCount} total
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Combined Daily Limit
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
              {globalMetrics.totalEffectiveCap}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                emails/day
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              Domains in Rotation
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
              {globalMetrics.uniqueDomainCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                unique
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Server
                className="h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              Pool Sync
            </div>
            <div className="mt-1.5 font-mono text-xs text-[var(--color-text-primary)]">
              {syncSource === "backend" ? "Synced to VPS API" : "Local workspace cache"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
              {syncSource === "backend"
                ? "/api/rotation-pools active"
                : "Auto-syncs when /api/rotation-pools is live"}
            </div>
          </div>
        </div>

        {/* Pool Builder / Editor */}
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Repeat className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
                {editingId ? "Edit Inbox Sharing Pool" : "Inbox Sharing (Create Rotation Pool)"}
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                Pick 2 or more email accounts so every email goes out from a different inbox
                automatically — safer for deliverability.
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
                <span>Pool name</span>
                <HelpTip
                  label="Pool name"
                  text="Give this group of shared email accounts a clear name."
                />
              </span>
              <div className="relative">
                <Tag
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  required
                  placeholder="e.g. Main Sales Inbox Group"
                  className={`${inp} pl-8`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </label>
            <label className="block">
              <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
                <span>How to take turns</span>
                <HelpTip
                  label="Rotation strategy"
                  text="Pick whether emails rotate one-by-one, go to the least-used inbox, or spread across domains."
                />
              </span>
              <div className="relative">
                <Repeat
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  className={`${inp} pl-8`}
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value as RotationStrategy)}
                >
                  {(Object.keys(STRATEGY_META) as RotationStrategy[]).map((key) => (
                    <option key={key} value={key}>
                      {STRATEGY_META[key].label}
                    </option>
                  ))}
                </select>
              </div>
              <span className="block mt-1 text-[11px] text-[var(--color-text-secondary)]">
                {STRATEGY_META[strategy].description}
              </span>
            </label>
          </div>

          {/* Sender Multi-Select Table */}
          <div className="rounded-md border border-[var(--color-border-subtle)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[var(--color-bg-elevated)] border-b border-[var(--color-border-subtle)]">
              <div className="font-mono text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
                Pick Inboxes ({selectedSenderIds.length} chosen)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      placeholder="Filter inboxes or domains…"
                      value={senderSearch}
                      onChange={(e) => setSenderSearch(e.target.value)}
                      className="pl-7 pr-2.5 py-1 rounded bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                    />
                  </div>
                  <HelpTip
                    label="Filter email accounts"
                    text="Type a name or website domain to quickly find inboxes to add."
                  />
                </div>
                {senders.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedSenderIds(senders.map((s) => s.id))}
                      className="text-xs font-mono text-[var(--color-cyan)] hover:underline px-1.5 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <CheckSquare className="h-3 w-3" aria-hidden="true" />
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedSenderIds([])}
                      className="text-xs font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] px-1.5 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>

            {loading ? (
              <div className="divide-y divide-[var(--color-border-subtle)]">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="px-4 py-3 flex items-center justify-between animate-pulse"
                  >
                    <div className="h-4 w-48 rounded bg-[var(--color-bg-elevated)]" />
                    <div className="h-4 w-24 rounded bg-[var(--color-bg-elevated)]" />
                  </div>
                ))}
              </div>
            ) : senders.length === 0 ? (
              <div className="px-4 py-8 text-center space-y-3">
                <div className="text-sm text-[var(--color-text-secondary)]">
                  No SMTP senders configured yet. Add at least two senders to group them into a
                  rotation pool.
                </div>
                <Link
                  to="/senders"
                  className="btn-gold inline-flex items-center gap-2 text-xs whitespace-nowrap"
                >
                  Configure SMTP Senders <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--color-bg-primary)]/40 text-left text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] font-mono">
                    <tr>
                      <th className="px-4 py-2 w-14">
                        <span className="inline-flex items-center gap-1">
                          <span>Pick</span>
                          <HelpTip
                            label="Pick inboxes"
                            text="Check at least 2 email accounts to share sending work between them."
                          />
                        </span>
                      </th>
                      <th className="px-4 py-2">Inbox</th>
                      <th className="px-4 py-2">Domain</th>
                      <th className="px-4 py-2 text-right">Today&apos;s Cap</th>
                      <th className="px-4 py-2 text-right">Warm-up</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {filteredSenders.map((s) => {
                      const checked = selectedSenderIds.includes(s.id);
                      const effCap = getSenderEffectiveLimit(s);
                      const maxCap = Math.max(1, Number(s.daily_cap ?? 50));
                      const domain = getSenderDomain(s);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => toggleSender(s.id)}
                          className={`cursor-pointer transition-colors ${
                            checked
                              ? "bg-[var(--color-cyan)]/5 hover:bg-[var(--color-cyan)]/10"
                              : "hover:bg-[var(--color-bg-elevated)]/60"
                          }`}
                        >
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSender(s.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-4 w-4 accent-[var(--color-gold)] rounded cursor-pointer"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-[var(--color-text-primary)]">
                              {s.label || s.from_email || s.id}
                            </div>
                            <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                              {s.from_email ?? s.host}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-[var(--color-cyan)]">
                            {domain}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                            {effCap} / {maxCap}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs text-[var(--color-text-secondary)]">
                            {s.warmup_enabled ? "Active" : "Full cap"}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredSenders.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-6 text-center text-xs text-[var(--color-text-secondary)]"
                        >
                          No senders match &ldquo;{senderSearch}&rdquo;.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
              {draftStats.count} sender{draftStats.count === 1 ? "" : "s"} ·{" "}
              {draftStats.domainCount} domain{draftStats.domainCount === 1 ? "" : "s"} ·{" "}
              <span className="text-[var(--color-cyan)]">
                {draftStats.effectiveCap} emails/day combined effective cap
              </span>
            </div>
            <button
              type="submit"
              disabled={saving || senders.length < 2}
              className="btn-gold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Spinner className="h-4 w-4" />
              ) : editingId ? (
                <Save className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              {editingId ? "Save Pool Changes" : "Create Rotation Pool"}
            </button>
          </div>
        </form>

        {/* Pools Directory */}
        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center gap-3">
              <h2 className="font-display font-semibold flex items-center gap-2">
                <Layers className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
                Saved Rotation Pools
              </h2>
              <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                {filteredPools.length} shown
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
                    placeholder="Search pools or domains…"
                    value={poolSearch}
                    onChange={(e) => setPoolSearch(e.target.value)}
                    className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                  />
                </div>
                <HelpTip
                  label="Search saved pools"
                  text="Type a pool name or domain to filter your saved inbox sharing groups."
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
                  <th className="px-4 py-2.5">Pool</th>
                  <th className="px-4 py-2.5">Domain Distribution</th>
                  <th className="px-4 py-2.5 text-right">Combined Daily Cap</th>
                  <th className="px-4 py-2.5 text-right">Rotated Sends</th>
                  <th className="px-4 py-2.5">State</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)]">
                {loading &&
                  [1, 2].map((row) => (
                    <tr key={row} className="animate-pulse">
                      <td className="px-4 py-3.5" colSpan={6}>
                        <div className="h-4 w-full rounded bg-[var(--color-bg-elevated)]" />
                      </td>
                    </tr>
                  ))}

                {!loading &&
                  filteredPools.map((pool) => {
                    const stats = getPoolStats(pool, senders);
                    const isSim = simPoolId === pool.id;
                    const busy = busyPoolId === pool.id;
                    return (
                      <tr
                        key={pool.id}
                        className={`align-top transition-colors ${
                          isSim
                            ? "bg-[var(--color-cyan)]/5"
                            : "hover:bg-[var(--color-bg-elevated)]/40"
                        }`}
                      >
                        <td className="px-4 py-3 space-y-1">
                          <div className="font-medium text-[var(--color-text-primary)]">
                            {pool.name}
                          </div>
                          <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                            {STRATEGY_META[pool.strategy].shortLabel} · {stats.members.length}{" "}
                            sender{stats.members.length === 1 ? "" : "s"} · {stats.minDelay}–
                            {stats.maxDelay}s delay
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {stats.domains.length === 0 ? (
                            <span className="text-xs text-[var(--color-error)]">
                              No matching senders found
                            </span>
                          ) : (
                            <div className="space-y-1 font-mono text-xs">
                              {stats.domains.map((d) => (
                                <div
                                  key={d.domain}
                                  className="flex items-center justify-between gap-4 max-w-xs"
                                >
                                  <span className="text-[var(--color-text-primary)] truncate">
                                    {d.domain}
                                  </span>
                                  <span className="text-[var(--color-text-secondary)] tabular-nums shrink-0">
                                    {d.count} inbox{d.count === 1 ? "" : "es"} · {d.dailyCapacity}
                                    /day
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <div className="text-[var(--color-cyan)] font-medium">
                            {stats.dailyCapacity} / day
                          </div>
                          <div className="text-[var(--color-text-secondary)]">
                            max {stats.maxCapacity}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[var(--color-text-primary)]">
                          {pool.total_sent ?? 0}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleActive(pool)}
                            className={`font-mono text-xs underline-offset-4 hover:underline inline-flex items-center gap-1.5 whitespace-nowrap ${
                              pool.active
                                ? "text-[var(--color-success)]"
                                : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {pool.active ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {pool.active ? "Active" : "Paused"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSimPoolId(isSim ? null : pool.id)}
                              className={`rounded border px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                                isSim
                                  ? "border-[var(--color-cyan)] text-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                                  : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                              }`}
                            >
                              <Play className="h-3 w-3" /> {isSim ? "Hide sequence" : "Simulate"}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(pool)}
                              className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                              aria-label={`Edit ${pool.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDelete(pool)}
                              className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
                              aria-label={`Delete ${pool.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                {!loading && filteredPools.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-[var(--color-text-secondary)]"
                    >
                      {pools.length === 0
                        ? "No rotation pools created yet. Select 2+ SMTP senders above to build your first pool."
                        : "No pools match your current filter."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive Rotation Sequence Preview */}
        {simPool && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3">
              <div>
                <h3 className="font-display text-base font-semibold">
                  Send Rotation Preview — {simPool.name}
                </h3>
                <p className="font-mono text-xs text-[var(--color-text-secondary)] mt-0.5">
                  Strategy: {STRATEGY_META[simPool.strategy].shortLabel} · Domain load across next{" "}
                  {simCount} emails:{" "}
                  {simDomainSummary.map(([dom, cnt]) => `${dom} (${cnt})`).join(" · ")}
                </p>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="text-[var(--color-text-secondary)]">Preview batch:</span>
                {[6, 12, 24].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSimCount(n)}
                    className={`px-2.5 py-1 rounded border tabular-nums ${
                      simCount === n
                        ? "border-[var(--color-cyan)] text-[var(--color-cyan)] bg-[var(--color-cyan)]/10"
                        : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {simSequence.length === 0 ? (
              <div className="text-xs text-[var(--color-text-secondary)] py-4">
                This pool currently has no active SMTP senders matched in your sender list.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead className="bg-[var(--color-bg-elevated)] text-left uppercase tracking-wider text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Email #</th>
                      <th className="px-3 py-2">Selected Inbox</th>
                      <th className="px-3 py-2">From Address</th>
                      <th className="px-3 py-2">Domain</th>
                      <th className="px-3 py-2 text-right">Inbox Load</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {simSequence.map((row) => (
                      <tr key={row.step}>
                        <td className="px-3 py-2 tabular-nums text-[var(--color-gold)]">
                          #{String(row.step).padStart(2, "0")}
                        </td>
                        <td className="px-3 py-2 text-[var(--color-text-primary)]">
                          {row.sender.label || row.sender.id}
                        </td>
                        <td className="px-3 py-2 text-[var(--color-text-secondary)]">
                          {row.sender.from_email ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-[var(--color-cyan)]">{row.domain}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[var(--color-text-secondary)]">
                          {row.senderDailyCount} / {row.senderEffectiveLimit} today
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

const inp =
  "w-full px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";
