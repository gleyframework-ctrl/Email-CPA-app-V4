import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  DollarSign,
  Gift,
  Globe,
  Hash,
  Layers,
  Link2,
  Mail,
  MessageSquareText,
  Percent,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { SendTimeOptimizerWidget } from "@/components/SendTimeOptimizerWidget";
import { SubjectSplitPreview } from "@/components/SubjectSplitPreview";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { useCampaign } from "@/context/CampaignContext";
import { apiCall } from "@/lib/api";
import { type Offer } from "@/lib/demo/agents";
import { createExperiment, type WinnerMetric } from "@/lib/experiments";

export const Route = createFileRoute("/offer")({
  ssr: false,
  component: OfferPage,
});

interface OfferResult {
  id: string;
}

function OfferPage() {
  const { state, setState } = useCampaign();
  const navigate = useNavigate();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [creatingAnother, setCreatingAnother] = useState(false);
  const [form, setForm] = useState({
    name: "",
    url: "",
    payout: "",
    niche: "",
    landing_funnel_url: "",
    landing_conv_rate: "18.5",
    upsell_payout: "350",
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

  const loadOffers = async () => {
    try {
      const res = await apiCall<{ offers?: Offer[] }>("GET", "/api/offers");
      if (Array.isArray(res?.offers)) {
        setOffers(res.offers);
      }
    } catch {
      // ignore if live backend doesn't support GET /api/offers yet
    }
  };

  useEffect(() => {
    void loadOffers();
  }, [state.offerId]);

  const activateOffer = (offer: Offer) => {
    setCreatingAnother(false);
    setState((s) => ({
      ...s,
      offerId: offer.id,
      offerName: offer.name,
      offerPayout: offer.payout || 1250,
      offerNiche: offer.niche,
      landingFunnelUrl: offer.landing_funnel_url ?? offer.url,
      landingConvRate: offer.landing_conv_rate ?? 18.5,
      upsellPayout: offer.upsell_payout ?? 350,
      leadMagnet: offer.lead_magnet ?? "",
    }));
    toast.success(`Switched active CPA campaign offer to "${offer.name}"`);
  };

  const handleSeedPortfolio = async () => {
    const { seedMultiOfferPortfolio } = await import("@/lib/demo/server");
    const seeded = seedMultiOfferPortfolio();
    setOffers(seeded);
    if (!state.offerId && seeded[0]) {
      activateOffer(seeded[0]);
    } else {
      toast.success(`${seeded.length} multi-niche CPA offers synced in portfolio.`);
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
          setState((s) => ({ ...s, offerId: null, offerName: "" }));
        }
      }
      toast.success("Offer removed from portfolio.");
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

    const parsedLandingCvr = Math.max(1, Math.min(80, Number(form.landing_conv_rate) || 18.5));
    const parsedUpsell = Math.max(0, Number(form.upsell_payout) || 0);

    try {
      const result = await apiCall<OfferResult>("POST", "/api/offers", {
        name: form.name,
        url: form.url,
        payout: Number(form.payout),
        niche: form.niche,
        landing_funnel_url: form.landing_funnel_url.trim() || form.url,
        landing_conv_rate: parsedLandingCvr,
        upsell_payout: parsedUpsell,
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
        offerPayout: Number(form.payout) || 1250,
        offerNiche: form.niche.trim(),
        landingFunnelUrl: form.landing_funnel_url.trim() || form.url,
        landingConvRate: parsedLandingCvr,
        upsellPayout: parsedUpsell,
        leadMagnet: form.lead_magnet.trim(),
        activeExperimentId: experimentId,
        subjectA,
        subjectB,
      }));
      await loadOffers();
      toast.success(`Offer "${form.name.trim()}" added & activated.`);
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
      url: "",
      payout: "",
      niche: "",
      landing_funnel_url: "",
      landing_conv_rate: "18.5",
      upsell_payout: "350",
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
    url: string;
    payout: string;
    niche: string;
    landing_funnel_url: string;
    landing_conv_rate: string;
    upsell_payout: string;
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
      lead_magnet: prev.lead_magnet.trim() || `Free ${nicheLabel} ROI & Cost Benchmark`,
      landing_funnel_url:
        prev.landing_funnel_url.trim() ||
        prev.url.trim() ||
        `https://example.com/${nicheLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}/funnel`,
      warmup_questions:
        prev.warmup_questions.trim() ||
        `1. Are you taking on new ${nicheLabel} projects this month?\n2. What is your target cost per qualified inquiry?\n3. Would a 14-day pilot cohort fit your team's capacity?`,
      subject_a: `Quick question about {{company}} (${nicheLabel})`,
      subject_b: `{{first_name}}, 2-minute ${nicheLabel} idea for {{city}}`,
    }));
  };

  const showActiveCard = Boolean(state.offerId) && !creatingAnother;
  const previewSubjectA = showActiveCard ? state.subjectA : form.subject_a;
  const previewSubjectB = showActiveCard ? state.subjectB : form.subject_b;
  const activePayout = showActiveCard ? state.offerPayout || 1250 : Number(form.payout) || 1250;
  const activeLandingCvr = showActiveCard
    ? state.landingConvRate || 18.5
    : Number(form.landing_conv_rate) || 18.5;
  const activeUpsell = showActiveCard ? state.upsellPayout || 0 : Number(form.upsell_payout) || 0;

  const roiForecast = useMemo(() => {
    const leadBatch = 250;
    const emailCtr = 0.085;
    const funnelClicks = Math.max(4, Math.round(leadBatch * emailCtr));
    const conversions = Math.max(1, Math.round(funnelClicks * (activeLandingCvr / 100)));
    const effectiveUnitRevenue = activePayout + activeUpsell * 0.35;
    const projectedRevenue = Math.round(conversions * effectiveUnitRevenue);
    const estSendCost = 48;
    const roiPct = Math.round(((projectedRevenue - estSendCost) / estSendCost) * 100);
    return {
      leadBatch,
      funnelClicks,
      conversions,
      projectedRevenue,
      estSendCost,
      roiPct,
    };
  }, [activePayout, activeLandingCvr, activeUpsell]);

  return (
    <AppShell title="Step 1 — Pick Your Offer">
      <div className="max-w-6xl space-y-5">
        <WorkflowProgress currentStep={1} />
        <SectionAudioExplainer sectionId="offer" />

        {/* Saved Offers Bar (only shown once at least one offer is saved) */}
        {offers.length > 0 && (
          <section
            aria-label="Saved Offers"
            className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--color-cyan)]">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Your Saved Offers ({offers.length})</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {state.offerId && !creatingAnother && (
                  <button
                    type="button"
                    onClick={resetFormForNewOffer}
                    className="btn-gold px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Another Offer
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {offers.map((item) => {
                const isActive = state.offerId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`rounded-md border p-3 transition-colors ${
                      isActive
                        ? "border-[var(--color-gold)]/60 bg-[var(--color-gold)]/10"
                        : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display text-sm font-semibold text-[var(--color-text-primary)] truncate">
                          {item.name}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--color-text-secondary)] truncate">
                          {item.niche} · ${item.payout.toLocaleString()} per sale
                          {item.upsell_payout ? ` + $${item.upsell_payout} bonus` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteOffer(item.id)}
                        aria-label={`Delete ${item.name}`}
                        className="p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-[var(--color-cyan)] truncate">
                        Signup %: {item.landing_conv_rate ?? 18.5}%
                      </span>
                      {isActive ? (
                        <span className="inline-flex items-center gap-1 text-[var(--color-gold)]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Active
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => activateOffer(item)}
                          className="inline-flex items-center gap-1 text-[var(--color-cyan)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Use This Offer
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {!showActiveCard && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-sans font-medium text-[var(--color-cyan)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>1-Click Sample Offers (fastest way to start):</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {offers.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedPortfolio}
                  className="btn-gold px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Load 3 Sample Offers
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  applyPreset({
                    name: "Bathroom Refresh Partner Program",
                    url: "https://example.com/bathroom-refresh",
                    payout: "1250",
                    niche: "bathroom renovation",
                    landing_funnel_url: "https://example.com/bathroom-refresh/funnel",
                    landing_conv_rate: "18.5",
                    upsell_payout: "350",
                    lead_magnet: "Free 15-Minute Quote & Rebate Checklist",
                    warmup_questions:
                      "1. Are you booking new residential bath remodels this quarter?\n2. What is your ideal weekly lead volume?",
                    subject_a: "Quick question about {{company}} (bathroom renovation)",
                    subject_b: "{{first_name}}, 2-minute remodel lead plan for {{city}}",
                  })
                }
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
                Home Remodel ($1,250/sale)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset({
                    name: "Zero-Trust Cloud Audit",
                    url: "https://example.com/cloud-audit",
                    payout: "850",
                    niche: "B2B cloud security",
                    landing_funnel_url: "https://example.com/cloud-audit/soc2-funnel",
                    landing_conv_rate: "16.0",
                    upsell_payout: "250",
                    lead_magnet: "SOC 2 Gap Scorecard",
                    warmup_questions:
                      "1. When is your next SOC 2 readiness review?\n2. Would an automated posture scan help your DevSecOps team?",
                    subject_a: "SOC 2 gap check for {{company}}",
                    subject_b: "{{first_name}}, 15-min cloud security benchmark",
                  })
                }
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
                SaaS Security ($850/sale)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset({
                    name: "Commercial Solar Incentive Pilot",
                    url: "https://example.com/solar-pilot",
                    payout: "1400",
                    niche: "commercial solar",
                    landing_funnel_url: "https://example.com/solar-pilot/tax-credit-funnel",
                    landing_conv_rate: "21.0",
                    upsell_payout: "500",
                    lead_magnet: "2026 Commercial Tax Credit Calculator",
                    warmup_questions:
                      "1. Have you reviewed 2026 commercial tax credit eligibility?\n2. Are your facilities over 15,000 sq ft?",
                    subject_a: "2026 solar credit estimate for {{company}}",
                    subject_b: "{{first_name}}, utility savings model for {{city}}",
                  })
                }
                className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
                Commercial Solar ($1,400/sale)
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)] gap-6 items-start">
          <div>
            {showActiveCard ? (
              <div className="rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/5 p-6 space-y-4">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
                    Active Campaign Offer
                  </div>
                  <div className="font-display text-lg font-semibold text-[var(--color-text-primary)] mt-1">
                    {state.offerName || state.offerId}
                  </div>
                  <div className="font-mono text-xs text-[var(--color-gold)] mt-0.5">
                    ID: {state.offerId} · ${state.offerPayout.toLocaleString()} CPA
                  </div>
                </div>

                <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-1.5 text-xs font-mono">
                  <div className="flex items-center gap-1.5 uppercase tracking-wider text-[var(--color-cyan)]">
                    <Globe className="h-3.5 w-3.5" />
                    <span>Landing Page Funnel Variables</span>
                  </div>
                  <div className="text-[var(--color-text-primary)] truncate">
                    Funnel URL: {state.landingFunnelUrl || "Default offer URL"}
                  </div>
                  <div className="text-[var(--color-text-secondary)] tabular-nums">
                    Landing CVR:{" "}
                    <span className="text-[var(--color-success)]">{state.landingConvRate}%</span> ·
                    Backend Upsell:{" "}
                    <span className="text-[var(--color-gold)]">${state.upsellPayout}</span>
                  </div>
                  {state.leadMagnet && (
                    <div className="text-[var(--color-text-secondary)]">
                      Lead Magnet Hook:{" "}
                      <span className="text-[var(--color-text-primary)]">{state.leadMagnet}</span>
                    </div>
                  )}
                </div>

                {(state.subjectA || state.subjectB) && (
                  <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-1.5 text-xs">
                    <div className="font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
                      50/50 Subject Line Experiment Linked
                    </div>
                    <div className="font-mono text-[var(--color-text-primary)]">
                      Variant A (50%):{" "}
                      <span className="text-[var(--color-cyan)]">{state.subjectA}</span>
                    </div>
                    <div className="font-mono text-[var(--color-text-primary)]">
                      Variant B (50%):{" "}
                      <span className="text-[var(--color-gold)]">{state.subjectB}</span>
                    </div>
                    <div>
                      <Link
                        to="/experiments"
                        className="font-mono text-xs text-[var(--color-cyan)] hover:underline"
                      >
                        Manage in Campaign Experiments →
                      </Link>
                    </div>
                  </div>
                )}

                {state.recommendedLaunchDay && state.recommendedLaunchHour && (
                  <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-1 text-xs font-mono">
                    <div className="uppercase tracking-wider text-[var(--color-text-secondary)]">
                      Optimal Launch Schedule Applied
                    </div>
                    <div className="text-[var(--color-gold)] tabular-nums">
                      {state.recommendedLaunchDay}s at {state.recommendedLaunchHour} (
                      {state.recommendedLaunchTimezone ?? "Local"})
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
                  label="What are you promoting? (Offer Name)"
                  icon={Tag}
                  helpText="Type a friendly name for the product or service you want to tell people about."
                >
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Bathroom Remodel Free Quote"
                    className={`${inputCls} pl-8`}
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Website Link"
                    icon={Link2}
                    helpText="Paste the web address where people go when they click your email."
                  >
                    <input
                      required
                      type="url"
                      value={form.url}
                      onChange={(e) => setForm({ ...form, url: e.target.value })}
                      placeholder="https://example.com/offer"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Topic / Category"
                    icon={Briefcase}
                    helpText="Write the topic in two words, like home repair or solar, so emails match."
                  >
                    <input
                      required
                      value={form.niche}
                      onChange={(e) => setForm({ ...form, niche: e.target.value })}
                      placeholder="e.g. home renovation"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Pay per Sale ($)"
                    icon={DollarSign}
                    helpText="How many dollars you earn each time one person signs up or buys."
                  >
                    <input
                      required
                      type="number"
                      step="0.01"
                      value={form.payout}
                      onChange={(e) => setForm({ ...form, payout: e.target.value })}
                      placeholder="1250"
                      className={`${inputCls} pl-8`}
                    />
                  </Field>
                  <Field
                    label="Extra Bonus / Upsell ($)"
                    icon={Gift}
                    helpText="Extra money you can earn if a buyer grabs an add-on after signing up."
                  >
                    <input
                      type="number"
                      step="1"
                      value={form.upsell_payout}
                      onChange={(e) => setForm({ ...form, upsell_payout: e.target.value })}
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
                        ? "Hide extra landing page & subject test settings"
                        : "Optional: Customize landing page, warm-up questions & A/B subjects"}
                    </span>
                  </button>
                </div>

                {showAdvanced && (
                  <div className="space-y-4 pt-1">
                    {/* Landing Page Funnel Variables */}
                    <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[var(--color-cyan)] font-mono">
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Landing Page Details</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <Field
                            label="Landing Page Link"
                            icon={Globe}
                            helpText="A special signup page link if it is different from your main website link."
                          >
                            <input
                              type="url"
                              value={form.landing_funnel_url}
                              onChange={(e) =>
                                setForm({ ...form, landing_funnel_url: e.target.value })
                              }
                              placeholder="https://example.com/offer/funnel"
                              className={`${inputCls} pl-8`}
                            />
                          </Field>
                        </div>
                        <Field
                          label="Expected Signup %"
                          icon={Percent}
                          helpText="Out of 100 people who visit your page, how many usually sign up."
                        >
                          <input
                            type="number"
                            step="0.5"
                            min={1}
                            max={80}
                            value={form.landing_conv_rate}
                            onChange={(e) =>
                              setForm({ ...form, landing_conv_rate: e.target.value })
                            }
                            className={`${inputCls} pl-8`}
                          />
                        </Field>
                      </div>
                      <Field
                        label="Free Gift / Hook"
                        icon={Gift}
                        helpText="A small free guide or checklist you offer so people want to click."
                      >
                        <input
                          value={form.lead_magnet}
                          onChange={(e) => setForm({ ...form, lead_magnet: e.target.value })}
                          placeholder="e.g. Free 15-Minute Quote & Rebate Checklist"
                          className={`${inputCls} pl-8`}
                        />
                      </Field>
                    </div>

                    <Field
                      label="Warm-up Questions"
                      icon={MessageSquareText}
                      multiline
                      helpText="Friendly questions we can include inside your emails to start easy replies."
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
                            Test two subject lines automatically to see which gets more clicks.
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
                      <Field
                        label="Subject Line A (50% of emails)"
                        icon={Mail}
                        helpText="The first email title shown to half of your list."
                      >
                        <input
                          value={form.subject_a}
                          onChange={(e) => setForm({ ...form, subject_a: e.target.value })}
                          placeholder="e.g. Quick question about {{company}}"
                          className={`${inputCls} pl-8`}
                        />
                      </Field>
                      <Field
                        label="Subject Line B (50% of emails)"
                        icon={Mail}
                        helpText="The second email title shown to the other half so you see which wins."
                      >
                        <input
                          value={form.subject_b}
                          onChange={(e) => setForm({ ...form, subject_b: e.target.value })}
                          placeholder="e.g. Idea for {{first_name}} at {{company}}"
                          className={`${inputCls} pl-8`}
                        />
                      </Field>

                      <div className="pt-2 border-t border-[var(--color-border-subtle)]/70 space-y-2.5">
                        <div className="flex items-center gap-2">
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
                          <HelpTip
                            label="Auto-pick winning subject"
                            text="Turns on automatic testing so the better email title wins after enough sends."
                          />
                        </div>

                        {form.auto_declare_enabled && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <Field
                              label="Winner Metric"
                              icon={BarChart3}
                              compactLabel
                              helpText="How we decide which email title won: more clicks, more opens, or both."
                            >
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
                            <Field
                              label="Wait Time"
                              icon={Clock}
                              compactLabel
                              helpText="How many hours to wait before picking the winning subject line."
                            >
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
                            <Field
                              label="Min Emails"
                              icon={Hash}
                              compactLabel
                              helpText="Minimum number of emails to send before declaring a fair winner."
                            >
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

          <div className="space-y-6">
            <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--color-gold)]">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Full-Funnel Revenue &amp; ROI Model</span>
                </div>
                <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                  {roiForecast.leadBatch} leads → {roiForecast.funnelClicks} funnel clicks (
                  {activeLandingCvr}% CVR)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1 font-mono text-xs tabular-nums">
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Funnel Conversions
                  </div>
                  <div className="mt-1 text-base font-semibold text-[var(--color-text-primary)]">
                    {roiForecast.conversions} deals
                  </div>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    CPA + Upsell Revenue
                  </div>
                  <div className="mt-1 text-base font-semibold text-[var(--color-gold)]">
                    ${roiForecast.projectedRevenue.toLocaleString()}
                  </div>
                </div>
                <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 p-3">
                  <div className="text-[10px] uppercase text-[var(--color-text-secondary)]">
                    Projected Net ROI
                  </div>
                  <div className="mt-1 text-base font-semibold text-[var(--color-success)]">
                    +{roiForecast.roiPct.toLocaleString()}%
                  </div>
                </div>
              </div>
            </div>

            <SubjectSplitPreview
              subjectA={previewSubjectA}
              subjectB={previewSubjectB}
              offerName={showActiveCard ? state.offerName : form.name}
              niche={showActiveCard ? state.offerNiche : form.niche}
              snippetText={form.warmup_questions}
            />
            <SendTimeOptimizerWidget
              niche={showActiveCard ? state.offerNiche : form.niche}
              appliedDay={state.recommendedLaunchDay}
              appliedHour={state.recommendedLaunchHour}
              appliedTimezone={state.recommendedLaunchTimezone}
              onApplySchedule={({ day, hour, timezoneName }) =>
                setState((s) => ({
                  ...s,
                  recommendedLaunchDay: day,
                  recommendedLaunchHour: hour,
                  recommendedLaunchTimezone: timezoneName,
                }))
              }
            />
          </div>
        </div>
      </div>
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
