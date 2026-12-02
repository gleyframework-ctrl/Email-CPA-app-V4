import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Mail,
  Pause,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { errMsg } from "@/lib/senders";
import {
  createSeedList,
  deleteSeedList,
  getActiveSeedEmails,
  getProviderBreakdown,
  listSeedLists,
  parseSeedEmails,
  updateSeedList,
  type SeedList,
} from "@/lib/seedLists";

export const Route = createFileRoute("/seeds")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Seed Lists — Income Engine" },
      {
        name: "description",
        content:
          "Manage test seed email addresses automatically CC'd on every campaign send to monitor deliverability.",
      },
      { property: "og:title", content: "Seed Lists — Income Engine" },
      {
        property: "og:description",
        content:
          "Manage test seed email addresses automatically CC'd on every campaign send to monitor deliverability.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SeedListsPage,
});

type StatusFilter = "all" | "active" | "paused";

function SeedListsPage() {
  const [lists, setLists] = useState<SeedList[]>([]);
  const [syncSource, setSyncSource] = useState<"backend" | "local">("backend");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Create / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [rawEmails, setRawEmails] = useState("");
  const [autoCc, setAutoCc] = useState(true);

  // Directory filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const res = await listSeedLists();
      setLists(res.lists);
      setSyncSource(res.source);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const parsedDraft = useMemo(() => parseSeedEmails(rawEmails), [rawEmails]);
  const draftProviders = useMemo(
    () => getProviderBreakdown(parsedDraft.valid),
    [parsedDraft.valid],
  );

  const activeSeedEmails = useMemo(() => getActiveSeedEmails(lists), [lists]);
  const activeProviders = useMemo(() => getProviderBreakdown(activeSeedEmails), [activeSeedEmails]);

  const metrics = useMemo(() => {
    const activeLists = lists.filter((l) => l.active && l.auto_cc).length;
    return {
      activeLists,
      totalLists: lists.length,
      activeAddressCount: activeSeedEmails.length,
      providerCount: activeProviders.length,
    };
  }, [lists, activeSeedEmails, activeProviders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lists.filter((list) => {
      const isAutoOn = list.active && list.auto_cc;
      if (statusFilter === "active" && !isAutoOn) return false;
      if (statusFilter === "paused" && isAutoOn) return false;
      if (!q) return true;
      const hay = `${list.name} ${list.emails.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [lists, search, statusFilter]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setRawEmails("");
    setAutoCc(true);
  };

  const startEdit = (list: SeedList) => {
    setEditingId(list.id);
    setName(list.name);
    setRawEmails(list.emails.join("\n"));
    setAutoCc(list.auto_cc);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Enter a seed list name");
      return;
    }
    if (parsedDraft.valid.length === 0) {
      toast.error("Enter at least one valid test email address");
      return;
    }
    if (parsedDraft.invalid.length > 0) {
      toast.error(`Fix invalid email entries: ${parsedDraft.invalid.slice(0, 3).join(", ")}`);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const res = await updateSeedList(editingId, {
          name: name.trim(),
          emails: parsedDraft.valid,
          auto_cc: autoCc,
          active: true,
        });
        setLists((prev) => prev.map((item) => (item.id === editingId ? res.list : item)));
        setSyncSource(res.source);
        toast.success(`Updated seed list "${res.list.name}"`);
      } else {
        const res = await createSeedList({
          name: name.trim(),
          emails: parsedDraft.valid,
          auto_cc: autoCc,
          active: true,
        });
        setLists((prev) => [res.list, ...prev]);
        setSyncSource(res.source);
        toast.success(`Saved seed list "${res.list.name}" (${res.list.emails.length} addresses)`);
      }
      resetForm();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoCc = async (list: SeedList) => {
    setBusyId(list.id);
    const nextEnabled = !(list.active && list.auto_cc);
    try {
      const res = await updateSeedList(list.id, {
        active: nextEnabled,
        auto_cc: nextEnabled,
      });
      setLists((prev) =>
        prev.map((item) => (item.id === list.id ? { ...item, ...res.list } : item)),
      );
      setSyncSource(res.source);
      toast.success(
        nextEnabled ? `Auto-CC enabled for "${list.name}"` : `Paused Auto-CC for "${list.name}"`,
      );
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (list: SeedList) => {
    setBusyId(list.id);
    try {
      const res = await deleteSeedList(list.id);
      setLists((prev) => prev.filter((item) => item.id !== list.id));
      setSyncSource(res.source);
      if (editingId === list.id) resetForm();
      if (expandedId === list.id) setExpandedId(null);
      toast.success(`Deleted "${list.name}"`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell title="Test Inboxes (Seeds)">
      <div className="max-w-6xl space-y-6">
        <SectionAudioExplainer sectionId="seeds" />

        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <CheckCircle2
                className="h-3.5 w-3.5 text-[var(--color-success)]"
                aria-hidden="true"
              />
              Active Test Lists
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {metrics.activeLists}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                / {metrics.totalLists} total
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              Active Test Inboxes
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
              {metrics.activeAddressCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                CC&apos;d per send
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
              Inbox Providers
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-[var(--color-gold)]">
              {metrics.providerCount}
              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                {activeProviders.length > 0
                  ? activeProviders
                      .slice(0, 3)
                      .map((p) => p.provider)
                      .join(" · ")
                  : "inbox providers"}
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Server
                className="h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              Sync Status
            </div>
            <div className="mt-1.5 font-mono text-xs text-[var(--color-text-primary)]">
              {syncSource === "backend" ? "Synced to VPS API" : "Local workspace cache"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
              {syncSource === "backend"
                ? "/api/seed-lists active"
                : "Auto-syncs when /api/seed-lists is live"}
            </div>
          </div>
        </div>

        {/* Add / Edit Seed List Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
                {editingId ? "Edit Test Inboxes" : "Add Test Inboxes"}
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                Paste test email addresses you own (Gmail, Outlook, Yahoo). Every campaign
                automatically sends a copy here so you can check if your emails land in Inbox
                instead of Spam.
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

          <label className="block max-w-md">
            <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
              <span>Test list name</span>
              <HelpTip
                label="Test list name"
                text="Give this group of test inboxes a simple name, like My Gmail Checks."
              />
            </span>
            <div className="relative">
              <Tag
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <input
                required
                placeholder="e.g. My Gmail & Outlook Test Inboxes"
                className={`${inp} pl-8`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </label>

          <label className="block">
            <div className="flex items-center justify-between mb-1">
              <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] font-mono">
                <span>Test email addresses (one per line or comma-separated)</span>
                <HelpTip
                  label="Test email addresses"
                  text="Paste your own test emails so you can verify your campaign lands in the main inbox."
                />
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--color-cyan)]">
                {parsedDraft.valid.length} valid address{parsedDraft.valid.length === 1 ? "" : "es"}
              </span>
            </div>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <textarea
                rows={5}
                required
                placeholder={"seed1@gmail.com\nseed2@outlook.com\nseed3@yahoo.com"}
                className={`${inp} pl-8 font-mono text-xs leading-relaxed`}
                value={rawEmails}
                onChange={(e) => setRawEmails(e.target.value)}
              />
            </div>
          </label>

          {(draftProviders.length > 0 || parsedDraft.invalid.length > 0) && (
            <div className="space-y-1 text-xs font-mono">
              {draftProviders.length > 0 && (
                <div className="text-[var(--color-text-secondary)] tabular-nums">
                  Provider mix:{" "}
                  {draftProviders.map((p) => `${p.provider} (${p.count})`).join(" · ")}
                </div>
              )}
              {parsedDraft.invalid.length > 0 && (
                <div className="text-[var(--color-error)]">
                  Invalid entries ({parsedDraft.invalid.length}):{" "}
                  {parsedDraft.invalid.slice(0, 5).join(", ")}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCc}
                  onChange={(e) => setAutoCc(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-gold)] rounded cursor-pointer"
                />
                <span>Send a test copy to these addresses every time I send a campaign</span>
              </label>
              <HelpTip
                label="Auto-send test copy"
                text="When checked, your test inboxes automatically get a copy on every send so you can check inbox placement."
              />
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
              {editingId ? "Update Test List" : "Save Test List"}
            </button>
          </div>
        </form>

        {/* Active Auto-CC Preview Banner */}
        {activeSeedEmails.length > 0 && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3 space-y-1.5">
            <div className="font-mono text-xs uppercase tracking-wider text-[var(--color-cyan)] tabular-nums flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Active Test Inboxes ({activeSeedEmails.length} addresses CC&apos;d on every send)
            </div>
            <div className="font-mono text-xs text-[var(--color-text-secondary)] break-all">
              {activeSeedEmails.join(", ")}
            </div>
          </div>
        )}

        {/* Seed Lists Directory */}
        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center gap-3">
              <h2 className="font-display font-semibold flex items-center gap-2">
                <Mail className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
                Saved Test Lists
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
                    placeholder="Search lists or emails…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 pr-2.5 py-1.5 rounded bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs focus:outline-none focus:border-[var(--color-cyan)]"
                  />
                </div>
                <HelpTip
                  label="Search test lists"
                  text="Type a list name or email address to filter your saved test inboxes."
                />
              </div>
              <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 text-xs font-mono">
                {(
                  [
                    { key: "all", label: "All", Icon: Layers },
                    { key: "active", label: "Auto-CC On", Icon: CheckCircle2 },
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
                  <th className="px-4 py-2.5">Seed List</th>
                  <th className="px-4 py-2.5">Addresses</th>
                  <th className="px-4 py-2.5">Auto-CC</th>
                  <th className="px-4 py-2.5 text-right">Campaigns CC&apos;d</th>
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
                  filtered.map((list) => {
                    const providers = getProviderBreakdown(list.emails);
                    const isExpanded = expandedId === list.id;
                    const autoOn = list.active && list.auto_cc;
                    const busy = busyId === list.id;

                    return (
                      <tr
                        key={list.id}
                        className="align-top hover:bg-[var(--color-bg-elevated)]/40"
                      >
                        <td className="px-4 py-3 space-y-1">
                          <div className="font-medium text-[var(--color-text-primary)]">
                            {list.name}
                          </div>
                          <div className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                            {list.emails.length} address{list.emails.length === 1 ? "" : "es"} ·{" "}
                            {providers.map((p) => `${p.provider} (${p.count})`).join(" · ")}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs max-w-md">
                          <div className="text-[var(--color-text-primary)] break-all">
                            {(isExpanded ? list.emails : list.emails.slice(0, 3)).join(", ")}
                            {!isExpanded && list.emails.length > 3 && (
                              <span className="text-[var(--color-text-secondary)]">
                                {" "}
                                +{list.emails.length - 3} more
                              </span>
                            )}
                          </div>
                          {list.emails.length > 3 && (
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : list.id)}
                              className="mt-1 text-[11px] text-[var(--color-cyan)] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp className="h-3 w-3" aria-hidden="true" /> Collapse
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-3 w-3" aria-hidden="true" /> Show all
                                  addresses
                                </>
                              )}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleAutoCc(list)}
                            className={`font-mono text-xs underline-offset-4 hover:underline inline-flex items-center gap-1.5 whitespace-nowrap ${
                              autoOn
                                ? "text-[var(--color-success)]"
                                : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {autoOn ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {autoOn ? "Auto-CC Enabled" : "Paused"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[var(--color-text-primary)]">
                          {list.total_seeded}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(list)}
                              className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]"
                              aria-label={`Edit ${list.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDelete(list)}
                              className="rounded border border-[var(--color-border-subtle)] p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-bg-elevated)]"
                              aria-label={`Delete ${list.name}`}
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
                      {lists.length === 0
                        ? "No seed lists configured yet. Paste your Gmail, Outlook, or Yahoo test addresses above to auto-CC on every campaign send."
                        : "No seed lists match your current filter."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

const inp =
  "w-full px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";
