import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  Ban,
  Check,
  Download,
  ExternalLink,
  RefreshCw,
  ScanSearch,
  Search,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useCampaign } from "@/context/CampaignContext";
import { apiFetch, getDataMode, type DataMode } from "@/lib/api";

export const Route = createFileRoute("/leads")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Lead Management — Income Engine" },
      {
        name: "description",
        content:
          "Inspect all uploaded leads from /api/leads, monitor inferred niches, and manage active vs skipped outreach statuses.",
      },
    ],
  }),
  component: LeadManagementPage,
});

interface LeadRecord {
  id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  niche?: string;
  source_url?: string;
  buyer_stage?: string;
  sequence_step?: number;
  max_sequence_steps?: number;
  next_followup_at?: string;
  sequence_paused?: boolean;
  sequence_status?: string;
  status?: string;
  last_emailed_at?: string;
  created?: string;
  updated?: string;
}

type StatusFilter = "all" | "active" | "skipped";
type SortField = "email" | "niche" | "source_url" | "status" | "updated";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 50;

function deriveLeadStatus(lead: LeadRecord): {
  kind: "active" | "skipped";
  label: string;
  detail: string;
} {
  const explicit = String(lead.status || "")
    .trim()
    .toLowerCase();
  const seq = String(lead.sequence_status || "new")
    .trim()
    .toLowerCase();
  const paused = Boolean(lead.sequence_paused);

  const isSkipped =
    explicit === "skipped" ||
    paused ||
    seq === "skipped" ||
    seq === "paused" ||
    seq === "suppressed" ||
    seq === "bounced" ||
    seq === "replied_not_interested" ||
    seq === "replied_bounce";

  if (isSkipped) {
    let detail = "Filtered out";
    if (seq === "suppressed") detail = "Suppressed";
    else if (seq === "bounced" || seq === "replied_bounce") detail = "Bounced";
    else if (seq === "replied_not_interested") detail = "Opted out";
    else if (paused || seq === "paused") detail = "Paused";
    else if (seq === "skipped") detail = "Low relevance";
    return { kind: "skipped", label: "Skipped", detail };
  }

  let detail = "Ready";
  if (seq === "sent") detail = "Sent";
  else if (seq.startsWith("replied_")) detail = "Replied";
  else if (seq === "new") detail = "Ready";
  return { kind: "active", label: "Active", detail };
}

function formatLeadHost(rawUrl?: string): string {
  const val = String(rawUrl || "").trim();
  if (!val) return "";
  try {
    const normalized = val.includes("://") ? val : `https://${val}`;
    const u = new URL(normalized);
    return u.hostname.replace(/^www\./i, "") + (u.pathname !== "/" ? u.pathname : "");
  } catch {
    return val;
  }
}

function toSafeHref(rawUrl?: string): string | null {
  const val = String(rawUrl || "").trim();
  if (!val) return null;
  const candidate = val.includes("://") ? val : `https://${val}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatLeadDate(iso?: string): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function LeadManagementPage() {
  const { state: campaignState } = useCampaign();
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scanningNiche, setScanningNiche] = useState(false);
  const [targetOfferNiche, setTargetOfferNiche] = useState(() => campaignState.offerNiche || "");
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<DataMode>("live");

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [nicheFilter, setNicheFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("updated");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);
  const [updatingIds, setUpdatingIds] = useState<Record<string, boolean>>({});

  const fetchLeads = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await apiFetch("/api/leads", { method: "GET" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Failed to load leads (${res.status})`);
      }
      const data = (await res.json()) as unknown;
      const items = Array.isArray(data)
        ? (data as LeadRecord[])
        : data && typeof data === "object" && Array.isArray((data as { items?: unknown[] }).items)
          ? (data as { items: LeadRecord[] }).items
          : [];
      setLeads(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load leads from /api/leads");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setMode(getDataMode());
    void fetchLeads();

    const handleReload = () => {
      setMode(getDataMode());
      void fetchLeads(true);
    };
    window.addEventListener("ie-data-mode-change", handleReload);
    window.addEventListener("ie-api-base-change", handleReload);
    return () => {
      window.removeEventListener("ie-data-mode-change", handleReload);
      window.removeEventListener("ie-api-base-change", handleReload);
    };
  }, [fetchLeads]);

  const metrics = useMemo(() => {
    let active = 0;
    let skipped = 0;
    let enriched = 0;
    const nicheSet = new Set<string>();

    for (const lead of leads) {
      const st = deriveLeadStatus(lead);
      if (st.kind === "active") active += 1;
      else skipped += 1;

      const niche = String(lead.niche || "").trim();
      if (niche) {
        enriched += 1;
        nicheSet.add(niche);
      }
    }

    const nichePct = leads.length > 0 ? Math.round((enriched / leads.length) * 100) : 0;
    return {
      total: leads.length,
      active,
      skipped,
      uniqueNiches: nicheSet.size,
      nicheCoveragePct: nichePct,
      nicheOptions: Array.from(nicheSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = leads.filter((lead) => {
      const st = deriveLeadStatus(lead);
      if (statusFilter !== "all" && st.kind !== statusFilter) return false;

      const nicheVal = String(lead.niche || "").trim();
      if (nicheFilter === "__unassigned__" && nicheVal !== "") return false;
      if (nicheFilter !== "all" && nicheFilter !== "__unassigned__" && nicheVal !== nicheFilter) {
        return false;
      }

      if (!q) return true;
      const fullName = `${lead.first_name || ""} ${lead.last_name || ""}`.trim().toLowerCase();
      return (
        lead.email.toLowerCase().includes(q) ||
        fullName.includes(q) ||
        String(lead.company || "")
          .toLowerCase()
          .includes(q) ||
        nicheVal.toLowerCase().includes(q) ||
        String(lead.source_url || "")
          .toLowerCase()
          .includes(q)
      );
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === "email") {
        cmp = a.email.localeCompare(b.email);
      } else if (sortField === "niche") {
        cmp = String(a.niche || "").localeCompare(String(b.niche || ""));
      } else if (sortField === "source_url") {
        cmp = formatLeadHost(a.source_url).localeCompare(formatLeadHost(b.source_url));
      } else if (sortField === "status") {
        cmp = deriveLeadStatus(a).kind.localeCompare(deriveLeadStatus(b).kind);
      } else {
        const aTime = Date.parse(a.updated || a.created || "") || 0;
        const bTime = Date.parse(b.updated || b.created || "") || 0;
        cmp = aTime - bTime;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [leads, statusFilter, nicheFilter, search, sortField, sortDir]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, nicheFilter, search, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLeads = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredLeads.slice(start, start + PAGE_SIZE);
  }, [filteredLeads, safePage]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "updated" ? "desc" : "asc");
    }
  };

  const handleToggleLeadStatus = async (lead: LeadRecord) => {
    const current = deriveLeadStatus(lead);
    const nextKind: "active" | "skipped" = current.kind === "active" ? "skipped" : "active";
    setUpdatingIds((prev) => ({ ...prev, [lead.id]: true }));
    try {
      const res = await apiFetch(`/api/leads/${encodeURIComponent(lead.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextKind,
          sequence_status: nextKind === "skipped" ? "skipped" : "new",
          sequence_paused: nextKind === "skipped",
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `Update failed (${res.status})`);
      }
      setLeads((prev) =>
        prev.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                status: nextKind,
                sequence_status: nextKind === "skipped" ? "skipped" : "new",
                sequence_paused: nextKind === "skipped",
              }
            : item,
        ),
      );
      toast.success(
        nextKind === "skipped" ? `Marked ${lead.email} as skipped.` : `Reactivated ${lead.email}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update lead status");
    } finally {
      setUpdatingIds((prev) => ({ ...prev, [lead.id]: false }));
    }
  };

  const handleExportCsv = () => {
    if (filteredLeads.length === 0) {
      toast.error("No leads match the current view to export.");
      return;
    }
    const headers = [
      "email",
      "first_name",
      "last_name",
      "company",
      "niche",
      "buyer_stage",
      "sequence_step",
      "max_sequence_steps",
      "source_url",
      "status",
      "sequence_status",
      "updated",
    ];
    const lines = [headers.join(",")];
    for (const lead of filteredLeads) {
      const st = deriveLeadStatus(lead);
      lines.push(
        [
          lead.email,
          lead.first_name || "",
          lead.last_name || "",
          lead.company || "",
          lead.niche || "",
          lead.buyer_stage || "",
          String(lead.sequence_step ?? 0),
          String(lead.max_sequence_steps ?? 7),
          lead.source_url || "",
          st.kind,
          lead.sequence_status || "new",
          lead.updated || lead.created || "",
        ]
          .map((v) => csvEscape(String(v)))
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `leads_${statusFilter}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredLeads.length} leads to CSV.`);
  };

  const handleRunClassifyScan = async () => {
    if (leads.length === 0) {
      toast.error("Upload leads before running the AI niche & relevance scan.");
      return;
    }
    setScanningNiche(true);
    try {
      const res = await apiFetch("/api/leads/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offer_niche: targetOfferNiche.trim(),
          offer_name: campaignState.offerName || "",
          limit: 150,
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `Classification scan failed (${res.status})`);
      }
      const data = (await res.json()) as {
        scanned?: number;
        active?: number;
        skipped?: number;
        offer_niche?: string;
        leads?: LeadRecord[];
      };
      if (Array.isArray(data.leads)) {
        setLeads(data.leads);
      } else {
        await fetchLeads(true);
      }
      toast.success(
        `Scanned ${data.scanned ?? leads.length} leads for ${data.offer_niche || "active offer"}: ${data.active ?? 0} active, ${data.skipped ?? 0} skipped.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to run AI classification scan");
    } finally {
      setScanningNiche(false);
    }
  };

  const resetFilters = () => {
    setStatusFilter("all");
    setNicheFilter("all");
    setSearch("");
  };

  const hasActiveFilters = statusFilter !== "all" || nicheFilter !== "all" || search.trim() !== "";

  return (
    <AppShell title="Lead Management">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Header Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
              Uploaded Leads Directory
            </h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              Review all leads stored via /api/leads, inspect inferred industry niches, and audit
              active versus skipped outreach records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchLeads(true)}
              disabled={refreshing || loading}
              className="btn-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredLeads.length === 0}
              className="btn-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <Link
              to="/upload"
              className="btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload Leads</span>
            </Link>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <section
          aria-label="Lead summary metrics"
          className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]"
        >
          <div className="px-5 py-4">
            <div className="text-xs font-medium text-[var(--color-text-secondary)]">
              Total Uploaded Leads
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
                {loading ? "—" : metrics.total.toLocaleString()}
              </span>
              <span className="text-xs text-[var(--color-text-secondary)]">
                {mode === "demo" ? "Practice data" : "Synced records"}
              </span>
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs font-medium text-[var(--color-text-secondary)]">
              Active Leads
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--color-success)]">
                {loading ? "—" : metrics.active.toLocaleString()}
              </span>
              <span className="text-xs text-[var(--color-text-secondary)]">
                Eligible for outreach
              </span>
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs font-medium text-[var(--color-text-secondary)]">
              Skipped Leads
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--color-error)]">
                {loading ? "—" : metrics.skipped.toLocaleString()}
              </span>
              <span className="text-xs text-[var(--color-text-secondary)]">Filtered or paused</span>
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs font-medium text-[var(--color-text-secondary)]">
              Inferred Niches
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--color-cyan)]">
                {loading ? "—" : metrics.uniqueNiches.toLocaleString()}
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                {loading ? "" : `${metrics.nicheCoveragePct}% classified`}
              </span>
            </div>
          </div>
        </section>

        {/* AI Niche & Relevance Pre-Classification Toolbar */}
        <section
          aria-label="AI lead pre-classification"
          className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-5 py-3.5"
        >
          <div className="min-w-0">
            <div className="text-sm font-medium text-[var(--color-text-primary)]">
              Pre-Outreach AI Niche &amp; Buyer Stage Filter
            </div>
            <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              Classify niches, infer buyer stage (Awareness, Comparison, Decision), and gate
              low-relevance URLs before sending.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="text"
              value={targetOfferNiche}
              onChange={(e) => setTargetOfferNiche(e.target.value)}
              placeholder="Offer niche (e.g. Home Services)"
              aria-label="Target offer niche for AI classification"
              className="w-56 px-3 py-1.5 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:border-[var(--color-cyan)]"
            />
            <button
              type="button"
              onClick={() => void handleRunClassifyScan()}
              disabled={scanningNiche || loading || leads.length === 0}
              className="btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ScanSearch
                className={`h-3.5 w-3.5 ${scanningNiche ? "animate-pulse" : ""}`}
                aria-hidden="true"
              />
              <span>{scanningNiche ? "Scanning Leads…" : "Run AI Niche & Relevance Scan"}</span>
            </button>
          </div>
        </section>

        {/* Data Table Container */}
        <section className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          {/* Filter & Search Toolbar */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <div
              role="group"
              aria-label="Filter leads by status"
              className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1"
            >
              {(
                [
                  { id: "all", label: "All", count: metrics.total },
                  { id: "active", label: "Active", count: metrics.active },
                  { id: "skipped", label: "Skipped", count: metrics.skipped },
                ] as const
              ).map((tab) => {
                const isSelected = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    aria-pressed={isSelected}
                    className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] shadow-sm"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                      {tab.count.toLocaleString()}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[230px] flex-1 sm:flex-initial">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search email, company, niche, URL…"
                  aria-label="Search uploaded leads"
                  className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:border-[var(--color-cyan)]"
                />
              </div>

              <select
                value={nicheFilter}
                onChange={(e) => setNicheFilter(e.target.value)}
                aria-label="Filter by inferred niche"
                className="px-3 py-1.5 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-xs text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-cyan)] cursor-pointer"
              >
                <option value="all">All Niches</option>
                <option value="__unassigned__">Pending Inference</option>
                {metrics.nicheOptions.map((niche) => (
                  <option key={niche} value={niche}>
                    {niche}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[var(--color-cyan)] hover:bg-[var(--color-bg-elevated)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="px-5 py-6 border-b border-[var(--color-border-subtle)] bg-[var(--color-error)]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[var(--color-error)]">
                  Unable to load leads from /api/leads
                </div>
                <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => void fetchLeads()}
                className="btn-outline px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Data Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-xs font-medium text-[var(--color-text-secondary)]">
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort("email")}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <span>Lead &amp; Company</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort("niche")}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <span>Inferred Niche</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">Stage &amp; Cadence</th>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort("source_url")}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <span>Source Website</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort("status")}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <span>Status</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort("updated")}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <span>Added</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--color-border-subtle)] text-xs">
                {loading &&
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="h-12">
                      <td className="px-4 py-3">
                        <div className="h-3.5 w-48 skeleton-pulse" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3.5 w-32 skeleton-pulse" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3.5 w-28 skeleton-pulse" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3.5 w-36 skeleton-pulse" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3.5 w-24 skeleton-pulse" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3.5 w-20 skeleton-pulse" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="ml-auto h-7 w-16 skeleton-pulse" />
                      </td>
                    </tr>
                  ))}

                {!loading &&
                  pagedLeads.map((lead) => {
                    const st = deriveLeadStatus(lead);
                    const fullName = [lead.first_name, lead.last_name]
                      .filter(Boolean)
                      .join(" ")
                      .trim();
                    const secondaryIdentity = [fullName, lead.company].filter(Boolean).join(" · ");
                    const hostLabel = formatLeadHost(lead.source_url);
                    const safeHref = toSafeHref(lead.source_url);
                    const isUpdating = Boolean(updatingIds[lead.id]);
                    const stepNum = Math.max(0, Number(lead.sequence_step ?? 0));
                    const maxSteps = Math.max(1, Number(lead.max_sequence_steps ?? 7));

                    return (
                      <tr
                        key={lead.id || lead.email}
                        className="hover:bg-[var(--color-bg-elevated)]/45 transition-colors"
                      >
                        <td className="px-4 py-3 min-w-[220px]">
                          <div className="font-mono text-[var(--color-text-primary)] truncate max-w-[280px]">
                            {lead.email}
                          </div>
                          {secondaryIdentity && (
                            <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)] truncate max-w-[280px]">
                              {secondaryIdentity}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 min-w-[160px]">
                          {lead.niche && lead.niche.trim() ? (
                            <span className="text-[var(--color-text-primary)] font-medium">
                              {lead.niche}
                            </span>
                          ) : (
                            <span className="text-[var(--color-text-secondary)]">
                              Pending inference
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="text-[var(--color-text-primary)]">
                            {lead.buyer_stage || "Awareness"}
                          </span>
                          <span
                            className="mx-1.5 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          >
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[var(--color-text-secondary)]">
                            {stepNum > 0 ? `Touch ${stepNum}/${maxSteps}` : `0/${maxSteps} ready`}
                          </span>
                        </td>

                        <td className="px-4 py-3 min-w-[160px]">
                          {safeHref && hostLabel ? (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={lead.source_url}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-cyan)] hover:underline max-w-[210px] truncate"
                            >
                              <span className="truncate">{hostLabel}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-[var(--color-text-secondary)]">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={
                              st.kind === "active"
                                ? "font-medium text-[var(--color-success)]"
                                : "font-medium text-[var(--color-error)]"
                            }
                          >
                            {st.label}
                          </span>
                          <span
                            className="mx-1.5 text-[var(--color-text-secondary)]"
                            aria-hidden="true"
                          >
                            ·
                          </span>
                          <span className="text-[var(--color-text-secondary)]">{st.detail}</span>
                        </td>

                        <td className="px-4 py-3 font-mono tabular-nums text-[var(--color-text-secondary)] whitespace-nowrap">
                          {formatLeadDate(lead.updated || lead.created)}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => void handleToggleLeadStatus(lead)}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                              st.kind === "active"
                                ? "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:border-[var(--color-error)]/50"
                                : "border-[var(--color-success)]/45 text-[var(--color-success)] hover:bg-[var(--color-success)]/10"
                            }`}
                          >
                            {st.kind === "active" ? (
                              <>
                                <Ban className="h-3 w-3" aria-hidden="true" />
                                <span>{isUpdating ? "Saving…" : "Skip"}</span>
                              </>
                            ) : (
                              <>
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>{isUpdating ? "Saving…" : "Activate"}</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                {!loading && !error && leads.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-14 text-center">
                      <div className="mx-auto max-w-md space-y-3">
                        <div className="font-display text-base font-semibold text-[var(--color-text-primary)]">
                          No uploaded leads yet
                        </div>
                        <p className="text-xs text-[var(--color-text-secondary)]">
                          Upload a CSV lead list to populate /api/leads with contacts, inferred
                          niches, source URLs, and active or skipped outreach statuses.
                        </p>
                        <div className="pt-1">
                          <Link
                            to="/upload"
                            className="btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Upload Leads CSV</span>
                          </Link>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}

                {!loading && !error && leads.length > 0 && filteredLeads.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center">
                      <div className="space-y-2">
                        <p className="text-sm text-[var(--color-text-secondary)]">
                          No leads match your current filters.
                        </p>
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="btn-outline px-3 py-1.5 text-xs cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {!loading && filteredLeads.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-secondary)]">
              <div className="font-mono tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredLeads.length)} of{" "}
                {filteredLeads.length.toLocaleString()} leads
              </div>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn-outline px-2.5 py-1 text-xs disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-mono tabular-nums">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn-outline px-2.5 py-1 text-xs disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
