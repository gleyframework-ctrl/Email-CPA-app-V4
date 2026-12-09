import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  DollarSign,
  Eye,
  FileSpreadsheet,
  Filter,
  Gift,
  Globe,
  Hash,
  Layers,
  Link2,
  Mail,
  MapPin,
  MessageSquareText,
  Network,
  Percent,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { OfferStatusIndicator } from "@/components/OfferStatusIndicator";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useCampaign } from "@/context/CampaignContext";
import { apiCall, apiFetch, getDataMode, type DataMode } from "@/lib/api";
import { type Offer } from "@/lib/demo/agents";
import { createExperiment, type WinnerMetric } from "@/lib/experiments";
import { classifyOfferStatus, formatOfferStatusLabel } from "@/lib/offerStatus";

export const Route = createFileRoute("/offer")({
  ssr: false,
  component: OfferPage,
});

interface OfferResult {
  id: string;
}

const OFFER_TYPES = ["CPL", "SOI", "CPS", "CPA"] as const;
const NETWORK_OPTIONS = ["MaxBounty", "ClickDealer", "CPX", "Other"] as const;
const OFFER_STATUS_OPTIONS = ["Active", "Paused", "Testing"] as const;
type StatusFilter = "all" | "active" | "limited" | "paused" | "testing";

function getOfferPayout(offer: Partial<Offer>): number {
  const val = Number(offer.cpa_payout_usd ?? offer.payout ?? 0);
  return Number.isFinite(val) ? Math.max(0, val) : 0;
}

function getOfferUrl(offer: Partial<Offer>): string {
  return String(offer.tracking_url ?? offer.url ?? "").trim();
}

function getOfferConvRate(offer: Partial<Offer>): number {
  const val = Number(offer.conversion_rate_pct ?? offer.landing_conv_rate ?? 0);
  return Number.isFinite(val) ? Math.max(0, val) : 0;
}

function isPlaceholderOffer(offer: Offer): boolean {
  const niche = String(offer.niche ?? "")
    .trim()
    .toLowerCase();
  const payout = getOfferPayout(offer);
  const offerType = String(offer.offer_type ?? "").trim();
  return (niche === "" || niche === "general") && payout === 0 && offerType === "";
}

function formatActionLabel(offerType?: string): string {
  const upper = String(offerType || "CPL")
    .trim()
    .toUpperCase();
  if (upper === "CPL" || upper === "SOI") return "per lead";
  if (upper === "CPS") return "per sale";
  return "per action";
}

function offerTypeBadgeClass(offerType?: string): string {
  const upper = String(offerType || "CPL")
    .trim()
    .toUpperCase();
  if (upper === "CPL") {
    return "border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]";
  }
  if (upper === "SOI") {
    return "border-[var(--color-success)]/40 bg-[var(--color-success)]/10 text-[var(--color-success)]";
  }
  if (upper === "CPS") {
    return "border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 text-[var(--color-gold)]";
  }
  return "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]";
}

function OfferPage() {
  const { state, setState } = useCampaign();
  const navigate = useNavigate();
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [dataMode, setDataMode] = useState<DataMode>(() => getDataMode());
  const [offers, setOffers] = useState<Offer[]>([]);
  const [realOffersOnly, setRealOffersOnly] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [creatingAnother, setCreatingAnother] = useState(false);
  const [importingPds, setImportingPds] = useState(false);
  const [seedingPds, setSeedingPds] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [roiLeadCount, setRoiLeadCount] = useState<string>("250");

  const [form, setForm] = useState({
    name: "",
    tracking_url: "",
    payout: "",
    niche: "",
    offer_type: "CPL",
    network: "MaxBounty",
    status: "Active",
    allowed_locations: "US",
    daily_cap: "",
    network_epc: "",
    conversion_rate_pct: "",
    description: "",
    landing_funnel_url: "",
    lead_magnet: "",
    warmup_questions: "",
    subject_a: "",
    subject_b: "",
    auto_declare_enabled: true,
    winner_metric: "ctr" as WinnerMetric,
    evaluation_hours: 24,
    min_sample_sends: 50,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const normalizeOffersList = useCallback((raw: unknown): Offer[] => {
    if (Array.isArray(raw)) return raw as Offer[];
    if (raw && typeof raw === "object" && "offers" in raw) {
      const inner = (raw as { offers?: unknown }).offers;
      if (Array.isArray(inner)) return inner as Offer[];
    }
    return [];
  }, []);

  const loadOffers = useCallback(async () => {
    try {
      const res = await apiCall<Offer[] | { offers?: Offer[] }>("GET", "/api/offers");
      setOffers(normalizeOffersList(res));
    } catch {
      // ignore transient errors on initial load
    }
  }, [normalizeOffersList]);

  useEffect(() => {
    const syncMode = () => setDataMode(getDataMode());
    syncMode();
    window.addEventListener("ie-data-mode-change", syncMode);
    return () => window.removeEventListener("ie-data-mode-change", syncMode);
  }, []);

  useEffect(() => {
    void loadOffers();
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void loadOffers();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadOffers();
      }
    }, 15000);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.clearInterval(intervalId);
    };
  }, [loadOffers, state.offerId, dataMode]);

  // Keep active CampaignContext aligned in real time with fetched / CSV-synced MaxBounty offer status & terms
  useEffect(() => {
    if (!state.offerId || offers.length === 0) return;
    const match = offers.find((o) => o.id === state.offerId);
    if (!match) return;
    const nextStatus = formatOfferStatusLabel(match.status);
    const nextPayout = getOfferPayout(match);
    const nextDailyCap = Number(match.daily_cap ?? 0) || 0;
    const nextEpc = Number(match.network_epc ?? 0) || 0;
    const nextConv = getOfferConvRate(match);
    const nextUrl = getOfferUrl(match);
    const nextLoc = String(match.allowed_locations ?? match.target_country ?? "US").trim();

    if (
      state.offerStatus !== nextStatus ||
      state.offerPayout !== nextPayout ||
      state.dailyCap !== nextDailyCap ||
      state.networkEpc !== nextEpc ||
      state.landingConvRate !== nextConv ||
      state.trackingUrl !== nextUrl ||
      state.allowedLocations !== nextLoc
    ) {
      setState((prev) => ({
        ...prev,
        offerStatus: nextStatus,
        offerPayout: nextPayout,
        dailyCap: nextDailyCap,
        networkEpc: nextEpc,
        landingConvRate: nextConv,
        trackingUrl: nextUrl || prev.trackingUrl,
        allowedLocations: nextLoc || prev.allowedLocations,
      }));
    }
  }, [
    offers,
    state.offerId,
    state.offerStatus,
    state.offerPayout,
    state.dailyCap,
    state.networkEpc,
    state.landingConvRate,
    state.trackingUrl,
    state.allowedLocations,
    setState,
  ]);

  const baseVisibleOffers = useMemo(
    () => (realOffersOnly ? offers.filter((o) => !isPlaceholderOffer(o)) : offers),
    [offers, realOffersOnly],
  );
  const statusCounts = useMemo(() => {
    const counts = { all: baseVisibleOffers.length, active: 0, limited: 0, paused: 0, testing: 0 };
    for (const o of baseVisibleOffers) {
      const cat = classifyOfferStatus(o.status);
      if (cat === "active") counts.active += 1;
      else if (cat === "limited") counts.limited += 1;
      else if (cat === "paused") counts.paused += 1;
      else if (cat === "testing") counts.testing += 1;
    }
    return counts;
  }, [baseVisibleOffers]);
  const visibleOffers = useMemo(() => {
    if (statusFilter === "all") return baseVisibleOffers;
    return baseVisibleOffers.filter((o) => classifyOfferStatus(o.status) === statusFilter);
  }, [baseVisibleOffers, statusFilter]);
  const placeholderCount = useMemo(
    () => offers.filter((o) => isPlaceholderOffer(o)).length,
    [offers],
  );

  const activateOffer = (offer: Offer) => {
    const payout = getOfferPayout(offer);
    const trackingUrl = getOfferUrl(offer);
    const convRate = getOfferConvRate(offer);
    const offerType =
      String(offer.offer_type ?? "CPL")
        .trim()
        .toUpperCase() || "CPL";
    const offerNetwork = String(offer.network ?? "MaxBounty").trim() || "MaxBounty";
    const offerStatus = formatOfferStatusLabel(offer.status);
    const allowedLocs = String(offer.allowed_locations ?? offer.target_country ?? "US").trim();

    setCreatingAnother(false);
    setState((s) => ({
      ...s,
      offerId: offer.id,
      offerName: offer.name,
      offerPayout: payout,
      offerNiche: offer.niche || "",
      offerType,
      offerNetwork,
      offerStatus,
      allowedLocations: allowedLocs,
      dailyCap: Number(offer.daily_cap ?? 0) || 0,
      networkEpc: Number(offer.network_epc ?? 0) || 0,
      trackingUrl,
      landingFunnelUrl: offer.landing_funnel_url ?? trackingUrl,
      landingConvRate: convRate,
      upsellPayout: Number(offer.upsell_payout ?? 0) || 0,
      leadMagnet: offer.lead_magnet ?? "",
    }));
    toast.success(
      `Selected "${offer.name}" ($${payout.toFixed(2)} ${offerType} · Status: ${offerStatus})`,
    );
  };

  const handleStatusChange = async (offerId: string, nextStatus: string) => {
    setUpdatingStatus(true);
    try {
      const updated = await apiCall<Offer>("PATCH", `/api/offers/${offerId}`, {
        status: nextStatus,
      });
      setOffers((prev) =>
        prev.map((item) => (item.id === offerId ? { ...item, status: updated.status } : item)),
      );
      if (state.offerId === offerId) {
        setState((prev) => ({
          ...prev,
          offerStatus: formatOfferStatusLabel(updated.status ?? nextStatus),
        }));
      }
      toast.success(`Offer status aligned to "${nextStatus}".`);
    } catch (err) {
      toast.error((err as Error).message || "Failed to update offer status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSeedMaxBounty = async () => {
    setSeedingPds(true);
    try {
      const res = await apiCall<{
        seeded?: number;
        skipped_duplicates?: number;
        offers?: Offer[];
      }>("POST", "/api/offers/seed-pds", {});
      const nextList = normalizeOffersList(res?.offers ?? res);
      if (nextList.length > 0) {
        setOffers(nextList);
      }
      await loadOffers();
      setStatusFilter("all");
      const seededCount = Number(res?.seeded ?? 0);
      const skippedCount = Number(res?.skipped_duplicates ?? 0);
      toast.success(
        seededCount > 0
          ? `✅ Seeded ${seededCount} MaxBounty ${seededCount === 1 ? "offer" : "offers"}${skippedCount > 0 ? ` (${skippedCount} already present)` : ""}`
          : "✅ All 3 MaxBounty offers are already in your Offer Library",
      );
      if (!state.offerId && nextList[0]) {
        activateOffer(nextList[0]);
      }
    } catch (err) {
      toast.error((err as Error).message || "Failed to seed MaxBounty offers.");
    } finally {
      setSeedingPds(false);
    }
  };

  const handleImportPdsFile = async (file: File) => {
    setImportingPds(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch("/api/offers/import-pds", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as {
        imported?: number;
        updated?: number;
        skipped_duplicates?: number;
        status_changes?: string[];
        offers?: Offer[];
        detail?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.detail || data.error || `Import failed (${res.status})`);
      }
      const nextList = normalizeOffersList(data.offers);
      if (nextList.length > 0) {
        setOffers(nextList);
      }
      await loadOffers();
      setStatusFilter("all");
      const imported = Number(data.imported ?? 0);
      const updated = Number(data.updated ?? 0);
      const skipped = Number(data.skipped_duplicates ?? 0);
      if (imported > 0) {
        toast.success(
          `✅ Imported ${imported} ${imported === 1 ? "offer" : "offers"}${updated > 0 ? ` · ${updated} updated` : ""}${skipped > 0 ? ` · ${skipped} unchanged` : ""}`,
        );
      } else if (updated > 0) {
        toast.success(
          `✅ Updated ${updated} ${updated === 1 ? "offer" : "offers"}${skipped > 0 ? ` · ${skipped} unchanged` : ""}`,
        );
      } else {
        toast.success(
          `✅ Imported CSV (${skipped} existing ${skipped === 1 ? "offer" : "offers"} already in library)`,
        );
      }
      if (!state.offerId && nextList[0]) {
        activateOffer(nextList[0]);
      }
    } catch (err) {
      toast.error((err as Error).message || "Failed to import Product Development Sheet.");
    } finally {
      setImportingPds(false);
      if (csvInputRef.current) {
        csvInputRef.current.value = "";
      }
    }
  };

  const handlePurgePlaceholders = async () => {
    setPurging(true);
    try {
      const res = await apiCall<{
        deleted_count?: number;
        kept_count?: number;
      }>("POST", "/api/offers/cleanup", {});
      await loadOffers();
      const deleted = Number(res?.deleted_count ?? 0);
      const kept = Number(res?.kept_count ?? 0);
      toast.success(`Purged ${deleted} placeholder offer(s). Kept ${kept} real offer(s).`);
    } catch (err) {
      toast.error((err as Error).message || "Cleanup failed.");
    } finally {
      setPurging(false);
      setPurgeConfirmOpen(false);
    }
  };

  const handleDeleteOffer = async (id: string) => {
    try {
      await apiCall("DELETE", `/api/offers/${id}`);
      const remaining = offers.filter((o) => o.id !== id);
      setOffers(remaining);
      if (state.offerId === id) {
        if (remaining[0]) {
          activateOffer(remaining[0]);
        } else {
          setState((s) => ({
            ...s,
            offerId: null,
            offerName: "",
            offerPayout: 0,
            landingConvRate: 0,
          }));
        }
      }
      toast.success("Offer removed from Offer Library.");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const subjectA = form.subject_a.trim();
    const subjectB = form.subject_b.trim();

    if ((subjectA && !subjectB) || (!subjectA && subjectB)) {
      setError("Provide both Subject Line A and Subject Line B to enable a 50/50 split test.");
      setSubmitting(false);
      return;
    }

    const parsedPayout = Math.max(0, Number(form.payout) || 0);
    const parsedConvRate = Math.max(0, Math.min(100, Number(form.conversion_rate_pct) || 0));
    const parsedDailyCap = Math.max(0, Math.round(Number(form.daily_cap) || 0));
    const parsedNetworkEpc = Math.max(0, Number(form.network_epc) || 0);

    try {
      const result = await apiCall<OfferResult>("POST", "/api/offers", {
        name: form.name.trim(),
        tracking_url: form.tracking_url.trim(),
        url: form.tracking_url.trim(),
        cpa_payout_usd: parsedPayout,
        payout: parsedPayout,
        niche: form.niche.trim(),
        offer_type: form.offer_type,
        network: form.network,
        status: form.status,
        allowed_locations: form.allowed_locations.trim() || "US",
        target_country: form.allowed_locations.trim() || "US",
        daily_cap: parsedDailyCap,
        network_epc: parsedNetworkEpc,
        conversion_rate_pct: parsedConvRate,
        landing_conv_rate: parsedConvRate,
        description: form.description.trim(),
        landing_funnel_url: form.landing_funnel_url.trim() || form.tracking_url.trim(),
        lead_magnet: form.lead_magnet.trim(),
        warmup_questions: form.warmup_questions,
        ...(subjectA && subjectB
          ? {
              subject_a: subjectA,
              subject_b: subjectB,
              auto_declare_enabled: form.auto_declare_enabled,
              winner_metric: form.winner_metric,
              evaluation_hours: form.evaluation_hours,
              min_sample_sends: form.min_sample_sends,
            }
          : {}),
      });

      let experimentId: string | null = null;
      if (subjectA && subjectB) {
        const expRes = await createExperiment({
          name: `${form.name.trim()} — Subject Split`,
          offer_id: result.id,
          subject_a: subjectA,
          subject_b: subjectB,
          split_ratio: 0.5,
          active: true,
          auto_declare_enabled: form.auto_declare_enabled,
          winner_metric: form.winner_metric,
          evaluation_hours: form.evaluation_hours,
          min_sample_sends: form.min_sample_sends,
        });
        experimentId = expRes.experiment.id;
      }

      setCreatingAnother(false);
      setState((s) => ({
        ...s,
        offerId: result.id,
        offerName: form.name.trim(),
        offerPayout: parsedPayout,
        offerNiche: form.niche.trim(),
        offerType: form.offer_type,
        offerNetwork: form.network,
        offerStatus: form.status,
        allowedLocations: form.allowed_locations.trim() || "US",
        dailyCap: parsedDailyCap,
        networkEpc: parsedNetworkEpc,
        trackingUrl: form.tracking_url.trim(),
        landingFunnelUrl: form.landing_funnel_url.trim() || form.tracking_url.trim(),
        landingConvRate: parsedConvRate,
        upsellPayout: 0,
        leadMagnet: form.lead_magnet.trim(),
        activeExperimentId: experimentId,
        subjectA,
        subjectB,
      }));
      await loadOffers();
      toast.success(`Offer "${form.name.trim()}" added & selected.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const resetFormForNewOffer = () => {
    setCreatingAnother(true);
    setForm({
      name: "",
      tracking_url: "",
      payout: "",
      niche: "",
      offer_type: "CPL",
      network: "MaxBounty",
      status: "Active",
      allowed_locations: "US",
      daily_cap: "",
      network_epc: "",
      conversion_rate_pct: "",
      description: "",
      landing_funnel_url: "",
      lead_magnet: "",
      warmup_questions: "",
      subject_a: "",
      subject_b: "",
      auto_declare_enabled: true,
      winner_metric: "ctr",
      evaluation_hours: 24,
      min_sample_sends: 50,
    });
  };

  const applyPreset = (preset: {
    name: string;
    tracking_url: string;
    payout: string;
    niche: string;
    offer_type: string;
    network: string;
    allowed_locations: string;
    daily_cap: string;
    network_epc: string;
    conversion_rate_pct: string;
    lead_magnet: string;
    warmup_questions: string;
    subject_a: string;
    subject_b: string;
  }) => {
    setForm((prev) => ({ ...prev, ...preset }));
    setError(null);
  };

  const autoFillAngles = () => {
    const nicheLabel = form.niche.trim() || "home services";
    setForm((prev) => ({
      ...prev,
      lead_magnet: prev.lead_magnet.trim() || `Free ${nicheLabel} Estimate & Eligibility Check`,
      landing_funnel_url: prev.landing_funnel_url.trim() || prev.tracking_url.trim(),
      warmup_questions:
        prev.warmup_questions.trim() ||
        `1. Are you comparing quotes for ${nicheLabel} this month?\n2. Which ZIP or state are you located in?`,
      subject_a: `Quick question about {{company}} (${nicheLabel})`,
      subject_b: `{{first_name}}, 2-minute ${nicheLabel} quote check in {{city}}`,
    }));
  };

  const showActiveCard = Boolean(state.offerId) && !creatingAnother;
  const activePayout = showActiveCard
    ? Math.max(0, Number(state.offerPayout) || 0)
    : Math.max(0, Number(form.payout) || 0);
  const activeConvRate = showActiveCard
    ? Math.max(0, Number(state.landingConvRate) || 0)
    : Math.max(0, Number(form.conversion_rate_pct) || 0);
  const activeOfferType = showActiveCard ? state.offerType || "CPL" : form.offer_type || "CPL";

  const roiForecast = useMemo(() => {
    const leads = Math.max(0, Math.round(Number(roiLeadCount) || 0));
    if (leads <= 0 || activePayout <= 0 || activeConvRate <= 0) {
      return {
        leads,
        convRate: activeConvRate,
        payout: activePayout,
        conversions: 0,
        projectedRevenue: 0,
        epcEstimate: 0,
      };
    }
    const exactConversions = leads * (activeConvRate / 100);
    const conversions = Math.round(exactConversions);
    const projectedRevenue = Math.round(exactConversions * activePayout * 100) / 100;
    const epcEstimate = Math.round((activeConvRate / 100) * activePayout * 100) / 100;
    return {
      leads,
      convRate: activeConvRate,
      payout: activePayout,
      conversions,
      projectedRevenue,
      epcEstimate,
    };
  }, [roiLeadCount, activePayout, activeConvRate]);

  return (
    <AppShell title="Step 1 — Pick Your Offer">
      <div className="max-w-6xl space-y-5">
        <WorkflowProgress currentStep={1} />
        <SectionAudioExplainer sectionId="offer" />

        {/* Hidden CSV input for Product Development Sheet */}
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImportPdsFile(file);
          }}
        />

        {/* Offer Library Management Bar */}
        <section
          aria-label="Offer Library Controls"
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--color-cyan)]">
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Offer Library · CPA / CPL / SOI / CPS</span>
              </div>
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Import your MaxBounty Product Development Sheet CSV, seed verified MaxBounty offers,
                or purge $0 placeholder rows.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                disabled={importingPds}
                className="btn-gold px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {importingPds ? "Importing CSV…" : "Import Product Development Sheet (CSV)"}
              </button>
              <button
                type="button"
                onClick={handleSeedMaxBounty}
                disabled={seedingPds}
                className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
                {seedingPds ? "Seeding…" : "Seed Real MaxBounty Offers"}
              </button>
              <button
                type="button"
                onClick={() => setPurgeConfirmOpen(true)}
                disabled={purging}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-error)]/40 bg-[var(--color-error)]/10 px-3 py-1.5 text-xs font-medium text-[var(--color-error)] hover:bg-[var(--color-error)]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {purging ? "Purging…" : "Purge 72 Placeholder Offers"}
              </button>
            </div>
          </div>

          {/* Saved Offers Grid */}
          <div className="pt-2 border-t border-[var(--color-border-subtle)]/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--color-text-secondary)]">
                <Layers className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
                <span>
                  Showing {visibleOffers.length} of {offers.length} offer(s)
                  {realOffersOnly && placeholderCount > 0
                    ? ` (${placeholderCount} placeholder hidden)`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1.5">
                  <Filter
                    className={`h-3.5 w-3.5 ${
                      statusFilter === "active"
                        ? "text-green-400"
                        : statusFilter === "limited"
                          ? "text-orange-400"
                          : statusFilter === "paused"
                            ? "text-zinc-400"
                            : "text-[var(--color-cyan)]"
                    }`}
                    aria-hidden="true"
                  />
                  <label htmlFor="offer-status-filter" className="sr-only">
                    Filter offers by status
                  </label>
                  <select
                    id="offer-status-filter"
                    aria-label="Filter offers by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-mono cursor-pointer transition-colors bg-[var(--color-bg-elevated)] ${
                      statusFilter === "active"
                        ? "border-green-500/50 text-green-400"
                        : statusFilter === "testing"
                          ? "border-amber-500/50 text-amber-400"
                          : statusFilter === "limited"
                            ? "border-orange-500/50 text-orange-400"
                            : statusFilter === "paused"
                              ? "border-zinc-500/50 text-zinc-300"
                              : "border-[var(--color-border-subtle)] text-[var(--color-text-primary)]"
                    }`}
                  >
                    <option value="all">All Statuses ({statusCounts.all})</option>
                    <option value="active">Active ({statusCounts.active})</option>
                    <option value="paused">Paused ({statusCounts.paused})</option>
                    <option value="testing">Testing ({statusCounts.testing})</option>
                    <option value="limited">Limited ({statusCounts.limited})</option>
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-mono text-[var(--color-text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={realOffersOnly}
                    onChange={(e) => setRealOffersOnly(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--color-cyan)] rounded cursor-pointer"
                  />
                  Real offers only
                </label>
                {state.offerId && !creatingAnother && (
                  <button
                    type="button"
                    onClick={resetFormForNewOffer}
                    className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Another Offer
                  </button>
                )}
              </div>
            </div>

            {visibleOffers.length === 0 ? (
              <div className="rounded-md border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/30 p-5 text-center space-y-2">
                <div className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  {statusFilter === "all"
                    ? "No real CPA offers in your library yet"
                    : `No ${statusFilter} offers match this filter`}
                </div>
                <p className="text-xs text-[var(--color-text-secondary)] max-w-lg mx-auto">
                  {statusFilter === "all"
                    ? "Upload your Product Development Sheet CSV, click “Seed Real MaxBounty Offers” to load HavenRenovate ($5 CPL) & HomeFix.Expert ($27.75 CPS), or create a custom CPA offer below."
                    : "Re-import your latest MaxBounty PDS CSV or switch the status filter back to All Statuses."}
                </p>
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="btn-outline px-3 py-1 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Show All Statuses
                  </button>
                )}
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleOffers.map((item) => {
                  const isSelected = state.offerId === item.id;
                  const payout = getOfferPayout(item);
                  const offerType = String(item.offer_type || "CPL")
                    .trim()
                    .toUpperCase();
                  const network = String(item.network || "MaxBounty").trim();
                  const convRate = getOfferConvRate(item);
                  const locations = String(
                    item.allowed_locations || item.target_country || "US",
                  ).trim();
                  const statusCat = classifyOfferStatus(item.status);

                  return (
                    <div
                      key={item.id}
                      className={`rounded-md border p-3 transition-colors ${
                        isSelected
                          ? "border-[var(--color-gold)]/70 bg-[var(--color-gold)]/10"
                          : statusCat === "paused"
                            ? "border-zinc-500/35 bg-zinc-900/30 opacity-85"
                            : statusCat === "limited"
                              ? "border-orange-500/40 bg-orange-500/5"
                              : "border-green-500/25 bg-[var(--color-bg-elevated)]/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${offerTypeBadgeClass(offerType)}`}
                              >
                                {offerType}
                              </span>
                              <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
                                {network}
                              </span>
                            </div>
                            <OfferStatusIndicator
                              status={item.status}
                              dailyCap={item.daily_cap}
                              compact
                            />
                          </div>
                          <div className="font-display text-sm font-semibold text-[var(--color-text-primary)] truncate">
                            {item.name}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--color-gold)] tabular-nums">
                            $
                            {payout.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}{" "}
                            {formatActionLabel(offerType)}
                            {item.niche ? ` · ${item.niche}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteOffer(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="text-[var(--color-text-secondary)] truncate">
                          {locations}
                          {convRate > 0 ? ` · ${convRate}% CVR` : ""}
                          {item.daily_cap ? ` · Cap ${item.daily_cap}/d` : ""}
                        </span>
                        {isSelected ? (
                          <span className="inline-flex items-center gap-1 text-[var(--color-gold)] shrink-0 font-semibold">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Selected
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => activateOffer(item)}
                            className={`inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0 cursor-pointer ${
                              statusCat === "paused"
                                ? "text-[var(--color-text-secondary)]"
                                : "text-[var(--color-cyan)]"
                            }`}
                          >
                            {statusCat === "paused" ? "Select (Paused)" : "Use This Offer"}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Practice Mode Sample Presets ONLY — never shown in Live Mode */}
        {dataMode === "demo" && !showActiveCard && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-sans font-medium text-[var(--color-cyan)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Practice Mode Quick Presets:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  applyPreset({
                    name: "HavenRenovate Bathroom (Practice)",
                    tracking_url: "https://www.mb103.com/lnk.asp?o=havenrenovate-bathroom",
                    payout: "5.00",
                    niche: "Bathroom Remodeling",
                    offer_type: "CPL",
                    network: "MaxBounty",
                    allowed_locations: "US",
                    daily_cap: "100",
                    network_epc: "0.45",
                    conversion_rate_pct: "12",
                    lead_magnet: "Free Bathroom Remodel Estimate",
                    warmup_questions:
                      "1. Are you planning a bathroom refresh this quarter?\n2. Which ZIP code are you located in?",
                    subject_a: "Quick bath remodel estimate for {{city}} homeowners",
                    subject_b: "{{first_name}}, free local bathroom quote check",
                  })
                }
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
                HavenRenovate Bath ($5 CPL)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset({
                    name: "HomeFix.Expert (Practice)",
                    tracking_url: "https://www.mb103.com/lnk.asp?o=homefix-expert",
                    payout: "27.75",
                    niche: "Home Services & Repair",
                    offer_type: "CPS",
                    network: "MaxBounty",
                    allowed_locations: "US",
                    daily_cap: "50",
                    network_epc: "0.88",
                    conversion_rate_pct: "4.5",
                    lead_magnet: "Verified Local Home Repair Match",
                    warmup_questions:
                      "1. Need trusted home repair quotes in {{city}}?\n2. What type of project is top priority?",
                    subject_a: "Home repair availability in {{city}}",
                    subject_b: "{{first_name}}, quick HomeFix estimate check",
                  })
                }
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
                HomeFix.Expert ($27.75 CPS)
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,500px)_minmax(0,1fr)] gap-6 items-start">
          <div>
            {showActiveCard ? (
              <div className="rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/5 p-6 space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${offerTypeBadgeClass(state.offerType)}`}
                      >
                        {state.offerType || "CPL"}
                      </span>
                      <span className="text-xs font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
                        Selected CPA Offer · {state.offerNetwork || "MaxBounty"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <OfferStatusIndicator status={state.offerStatus} dailyCap={state.dailyCap} />
                      {state.offerId && (
                        <select
                          aria-label="Change offer status"
                          disabled={updatingStatus}
                          value={
                            OFFER_STATUS_OPTIONS.find(
                              (opt) =>
                                opt.toLowerCase() === (state.offerStatus || "Active").toLowerCase(),
                            ) ?? ""
                          }
                          onChange={(e) => {
                            if (state.offerId && e.target.value) {
                              void handleStatusChange(state.offerId, e.target.value);
                            }
                          }}
                          className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--color-text-secondary)] cursor-pointer"
                        >
                          {!OFFER_STATUS_OPTIONS.some(
                            (opt) =>
                              opt.toLowerCase() === (state.offerStatus || "Active").toLowerCase(),
                          ) && <option value="">{state.offerStatus || "Custom"}</option>}
                          {OFFER_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                  <div className="font-display text-lg font-semibold text-[var(--color-text-primary)] mt-1.5">
                    {state.offerName || state.offerId}
                  </div>
                  <div className="font-mono text-xs text-[var(--color-gold)] mt-0.5 tabular-nums">
                    $
                    {activePayout.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    {formatActionLabel(state.offerType)} · {state.offerNiche || "General CPA"}
                  </div>
                  {classifyOfferStatus(state.offerStatus) === "paused" && (
                    <div className="mt-2 rounded border border-zinc-500/40 bg-zinc-500/10 px-2.5 py-1.5 text-xs text-zinc-300">
                      This offer is marked <strong>{state.offerStatus}</strong> in your MaxBounty
                      CSV. Re-import a refreshed PDS CSV or pick an Active offer before sending.
                    </div>
                  )}
                  {classifyOfferStatus(state.offerStatus) === "limited" && (
                    <div className="mt-2 rounded border border-orange-500/45 bg-orange-500/10 px-2.5 py-1.5 text-xs text-orange-400">
                      This offer has status <strong>{state.offerStatus}</strong>
                      {state.dailyCap > 0 ? ` (Daily cap: ${state.dailyCap}/day)` : ""}. Monitor
                      volume caps during wave dispatch.
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-1.5 text-xs font-mono">
                  <div className="flex items-center gap-1.5 uppercase tracking-wider text-[var(--color-cyan)]">
                    <Globe className="h-3.5 w-3.5" />
                    <span>Offer Specifications</span>
                  </div>
                  <div className="text-[var(--color-text-primary)] truncate">
                    Affiliate Link: {state.trackingUrl || state.landingFunnelUrl || "Not set"}
                  </div>
                  <div className="text-[var(--color-text-secondary)] tabular-nums">
                    Locations:{" "}
                    <span className="text-[var(--color-text-primary)]">
                      {state.allowedLocations || "US"}
                    </span>{" "}
                    · Daily Cap:{" "}
                    <span className="text-[var(--color-text-primary)]">
                      {state.dailyCap > 0 ? `${state.dailyCap}/day` : "Uncapped"}
                    </span>
                  </div>
                  <div className="text-[var(--color-text-secondary)] tabular-nums">
                    Network EPC:{" "}
                    <span className="text-[var(--color-cyan)]">
                      ${(state.networkEpc || 0).toFixed(2)}
                    </span>{" "}
                    · Conversion Rate:{" "}
                    <span className="text-[var(--color-success)]">{activeConvRate}%</span>
                  </div>
                </div>

                {(state.subjectA || state.subjectB) && (
                  <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-1.5 text-xs">
                    <div className="font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
                      50/50 Subject Line Experiment Linked
                    </div>
                    <div className="font-mono text-[var(--color-text-primary)]">
                      Variant A: <span className="text-[var(--color-cyan)]">{state.subjectA}</span>
                    </div>
                    <div className="font-mono text-[var(--color-text-primary)]">
                      Variant B: <span className="text-[var(--color-gold)]">{state.subjectB}</span>
                    </div>
                    <div>
                      <Link
                        to="/experiments"
                        className="font-mono text-xs text-[var(--color-cyan)] hover:underline"
                      >
                        Manage in Subject A/B Tests →
                      </Link>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn-gold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    onClick={() => navigate({ to: "/upload" })}
                  >
                    Next: Step 2 (Add Leads)
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    className="btn-outline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    onClick={resetFormForNewOffer}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add another offer
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <Field
                  label="Offer Name"
                  icon={Tag}
                  helpText="Product or service name from your affiliate network sheet (e.g. HavenRenovate Bathroom)."
                >
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. HavenRenovate Bathroom"
                    className={`${inputCls} pl-8`}
                  />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Affiliate / Tracking Link"
                    icon={Link2}
                    helpText="Your unique affiliate tracking link where clicks are credited."
                  >
                    <input
                      required
                      type="url"
                      value={form.tracking_url}
                      onChange={(e) => setForm({ ...form, tracking_url: e.target.value })}
                      placeholder="https://www.mb103.com/lnk.asp?..."
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Topic / Niche"
                    icon={Briefcase}
                    helpText="Specific niche like Bathroom Remodeling or Window Replacement for relevance matching."
                  >
                    <input
                      required
                      value={form.niche}
                      onChange={(e) => setForm({ ...form, niche: e.target.value })}
                      placeholder="e.g. Bathroom Remodeling"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Field
                    label="Payout per Action ($)"
                    icon={DollarSign}
                    helpText="Commission paid per qualified lead (CPL/SOI) or conversion (CPS/CPA)."
                  >
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.payout}
                      onChange={(e) => setForm({ ...form, payout: e.target.value })}
                      placeholder="5.00"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Offer Type"
                    icon={Activity}
                    helpText="Commission trigger: CPL (lead), SOI (single opt-in), CPS (sale), or CPA."
                  >
                    <select
                      value={form.offer_type}
                      onChange={(e) => setForm({ ...form, offer_type: e.target.value })}
                      className={`${inputCls} pl-8`}
                    >
                      {OFFER_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Network"
                    icon={Network}
                    helpText="Affiliate network providing this offer."
                  >
                    <select
                      value={form.network}
                      onChange={(e) => setForm({ ...form, network: e.target.value })}
                      className={`${inputCls} pl-8`}
                    >
                      {NETWORK_OPTIONS.map((net) => (
                        <option key={net} value={net}>
                          {net}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Offer Status"
                    icon={CheckCircle2}
                    helpText="Offer availability status (Active, Paused, or Testing)."
                  >
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className={`${inputCls} pl-8`}
                    >
                      {OFFER_STATUS_OPTIONS.map((stOpt) => (
                        <option key={stOpt} value={stOpt}>
                          {stOpt}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Field
                    label="Allowed Locations"
                    icon={MapPin}
                    compactLabel
                    helpText="Eligible GEO countries or states (e.g. US, CA)."
                  >
                    <input
                      value={form.allowed_locations}
                      onChange={(e) => setForm({ ...form, allowed_locations: e.target.value })}
                      placeholder="US"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Daily Cap"
                    icon={Hash}
                    compactLabel
                    helpText="Maximum daily conversions allowed by the advertiser (0 = uncapped)."
                  >
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.daily_cap}
                      onChange={(e) => setForm({ ...form, daily_cap: e.target.value })}
                      placeholder="100"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Network EPC ($)"
                    icon={DollarSign}
                    compactLabel
                    helpText="Average earnings per click reported by the network."
                  >
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.network_epc}
                      onChange={(e) => setForm({ ...form, network_epc: e.target.value })}
                      placeholder="0.45"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Conversion Rate %"
                    icon={Percent}
                    compactLabel
                    helpText="Expected action conversion rate (%) for your target leads."
                  >
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={form.conversion_rate_pct}
                      onChange={(e) => setForm({ ...form, conversion_rate_pct: e.target.value })}
                      placeholder="12.0"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                </div>

                {/* Optional Advanced Controls Toggle */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--color-cyan)] hover:underline cursor-pointer"
                  >
                    {showAdvanced ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {showAdvanced
                        ? "Hide extra notes & A/B subject test settings"
                        : "Optional: Add requirements note, warm-up questions & A/B subjects"}
                    </span>
                  </button>
                </div>

                {showAdvanced && (
                  <div className="space-y-4 pt-1">
                    <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[var(--color-cyan)] font-mono">
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Offer Notes &amp; Funnel Hook</span>
                      </div>
                      <Field
                        label="Landing Funnel Override URL"
                        icon={Globe}
                        helpText="Optional custom bridge or pre-lander URL if different from your main affiliate link."
                      >
                        <input
                          type="url"
                          value={form.landing_funnel_url}
                          onChange={(e) => setForm({ ...form, landing_funnel_url: e.target.value })}
                          placeholder="https://..."
                          className={`${inputCls} pl-8`}
                        />
                      </Field>
                      <Field
                        label="Offer Hook / Lead Magnet"
                        icon={Gift}
                        helpText="Short value proposition highlighted in your outreach copy."
                      >
                        <input
                          value={form.lead_magnet}
                          onChange={(e) => setForm({ ...form, lead_magnet: e.target.value })}
                          placeholder="e.g. Free 60-Second Remodel Estimate"
                          className={`${inputCls} pl-8`}
                        />
                      </Field>
                    </div>

                    <Field
                      label="Warm-up Questions"
                      icon={MessageSquareText}
                      multiline
                      helpText="Conversation prompts our copywriter can weave into Day 1–3 follow-ups."
                    >
                      <textarea
                        rows={3}
                        value={form.warmup_questions}
                        onChange={(e) => setForm({ ...form, warmup_questions: e.target.value })}
                        placeholder="Enter warm-up questions for prospects…"
                        className={`${inputCls} pl-8`}
                      />
                    </Field>

                    <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-cyan)] font-mono">
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Subject Line Split Test (50/50)</span>
                          </div>
                          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                            Preview side-by-side inbox rendering in Step 3 (Write Emails).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={autoFillAngles}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-gold)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Wand2 className="h-3 w-3" aria-hidden="true" />
                          Auto-fill ideas
                        </button>
                      </div>
                      <Field label="Subject Line A (50%)" icon={Mail}>
                        <input
                          value={form.subject_a}
                          onChange={(e) => setForm({ ...form, subject_a: e.target.value })}
                          placeholder="e.g. Quick question about {{company}}"
                          className={`${inputCls} pl-8`}
                        />
                      </Field>
                      <Field label="Subject Line B (50%)" icon={Mail}>
                        <input
                          value={form.subject_b}
                          onChange={(e) => setForm({ ...form, subject_b: e.target.value })}
                          placeholder="e.g. Idea for {{first_name}} in {{city}}"
                          className={`${inputCls} pl-8`}
                        />
                      </Field>

                      <div className="pt-2 border-t border-[var(--color-border-subtle)]/70 space-y-2.5">
                        <label className="inline-flex items-center gap-2 text-xs font-sans text-[var(--color-text-primary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.auto_declare_enabled}
                            onChange={(e) =>
                              setForm({ ...form, auto_declare_enabled: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[var(--color-gold)] rounded cursor-pointer"
                          />
                          Automatically pick the winning subject line for everyone else
                        </label>

                        {form.auto_declare_enabled && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <Field label="Winner Metric" icon={BarChart3} compactLabel>
                              <select
                                value={form.winner_metric}
                                onChange={(e) =>
                                  setForm({
                                    ...form,
                                    winner_metric: e.target.value as WinnerMetric,
                                  })
                                }
                                className={`${inputCls} pl-8`}
                              >
                                <option value="ctr">Most Clicks (CTR)</option>
                                <option value="open_rate">Most Opens</option>
                                <option value="combined">Opens + Clicks</option>
                              </select>
                            </Field>
                            <Field label="Wait Time" icon={Clock} compactLabel>
                              <select
                                value={form.evaluation_hours}
                                onChange={(e) =>
                                  setForm({ ...form, evaluation_hours: Number(e.target.value) })
                                }
                                className={`${inputCls} pl-8`}
                              >
                                <option value={4}>4 hours</option>
                                <option value={12}>12 hours</option>
                                <option value={24}>24 hours</option>
                                <option value={48}>48 hours</option>
                                <option value={72}>72 hours</option>
                              </select>
                            </Field>
                            <Field label="Min Emails" icon={Hash} compactLabel>
                              <input
                                type="number"
                                min={2}
                                max={5000}
                                value={form.min_sample_sends}
                                onChange={(e) =>
                                  setForm({
                                    ...form,
                                    min_sample_sends: Math.max(2, Number(e.target.value) || 50),
                                  })
                                }
                                className={`${inputCls} pl-8`}
                              />
                            </Field>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {error && <div className="text-sm text-[var(--color-error)]">{error}</div>}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-gold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {submitting ? "Saving…" : "Save Offer & Continue"}
                  </button>
                  {creatingAnother && state.offerId && (
                    <button
                      type="button"
                      onClick={() => setCreatingAnother(false)}
                      className="btn-outline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>

          {/* Right Column: Live CPA ROI Model ONLY */}
          <div className="space-y-6">
            <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--color-gold)]">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>CPA Offer ROI Calculator</span>
                </div>
                <span className="font-mono text-xs text-[var(--color-text-secondary)]">
                  Formula: leads × conv% × payout
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                    Leads Emailed
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={roiLeadCount}
                    onChange={(e) => setRoiLeadCount(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-3 py-2">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                    Conversion Rate
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-semibold text-[var(--color-cyan)] tabular-nums">
                    {activeConvRate > 0 ? `${activeConvRate}%` : "0% (not set)"}
                  </span>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-3 py-2">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                    Payout ({activeOfferType})
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-semibold text-[var(--color-gold)] tabular-nums">
                    {activePayout > 0 ? `$${activePayout.toFixed(2)}` : "$0.00 (not set)"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1 font-mono text-xs tabular-nums">
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Est. Actions ({activeOfferType})
                  </div>
                  <div className="mt-1 text-base font-semibold text-[var(--color-text-primary)]">
                    {roiForecast.conversions.toLocaleString()}
                  </div>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Projected Revenue
                  </div>
                  <div className="mt-1 text-base font-semibold text-[var(--color-gold)]">
                    $
                    {roiForecast.projectedRevenue.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Est. Rev / Lead
                  </div>
                  <div className="mt-1 text-base font-semibold text-[var(--color-success)]">
                    ${roiForecast.epcEstimate.toFixed(2)}
                  </div>
                </div>
              </div>

              {(activePayout === 0 || activeConvRate === 0) && (
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 px-3 py-2.5 text-xs text-[var(--color-text-secondary)] flex items-center gap-2">
                  <Eye className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0" />
                  <span>
                    Select an offer from your Offer Library or enter both Payout per Action ($) and
                    Conversion Rate % to preview projected earnings.
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--color-border-subtle)]/70 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
                <span>
                  Inbox subject previews live in{" "}
                  <Link to="/pipeline" className="text-[var(--color-cyan)] hover:underline">
                    Step 3 (Write Emails)
                  </Link>
                  ; send-time optimization lives in{" "}
                  <Link to="/analytics" className="text-[var(--color-cyan)] hover:underline">
                    Step 5 (See Results)
                  </Link>
                  .
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Purge Dialog (never uses window.confirm) */}
      <AlertDialog open={purgeConfirmOpen} onOpenChange={setPurgeConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Purge placeholder offers?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes every saved offer with an empty or &ldquo;General&rdquo; niche, $0.00
              payout, and no Offer Type (such as imported placeholder cards). Real MaxBounty CPL,
              SOI, and CPS offers will be kept safely.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={purging}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={purging}
              onClick={(e) => {
                e.preventDefault();
                void handlePurgePlaceholders();
              }}
              className="bg-[var(--color-error)] text-white hover:bg-[var(--color-error)]/90"
            >
              {purging ? "Purging…" : "Yes, Purge Placeholders"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

const inputCls =
  "w-full px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";

function Field({
  label,
  icon: Icon,
  helpText,
  multiline = false,
  compactLabel = false,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  helpText?: string;
  multiline?: boolean;
  compactLabel?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div
        className={`flex items-center gap-1.5 ${compactLabel ? "text-[10px]" : "text-xs"} uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono`}
      >
        <span>{label}</span>
        {helpText && <HelpTip label={label} text={helpText} />}
      </div>
      {Icon ? (
        <div className="relative">
          <Icon
            className={`pointer-events-none absolute left-2.5 ${
              multiline ? "top-2.5" : "top-1/2 -translate-y-1/2"
            } h-3.5 w-3.5 text-[var(--color-text-secondary)]`}
            aria-hidden="true"
          />
          {children}
        </div>
      ) : (
        children
      )}
    </label>
  );
}
