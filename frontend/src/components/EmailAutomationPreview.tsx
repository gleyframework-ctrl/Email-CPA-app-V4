import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Gift,
  Layers,
  Mail,
  Monitor,
  ShoppingCart,
  Smartphone,
  Sparkles,
  UserCheck,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { useCampaign } from "@/context/CampaignContext";

type TemplateId = "welcome" | "abandoned_cart" | "promotion" | "followup";
type DevicePreview = "desktop" | "mobile";

interface LeadPersona {
  id: string;
  firstName: string;
  company: string;
  city: string;
  email: string;
}

const PERSONAS: LeadPersona[] = [
  {
    id: "sarah",
    firstName: "Sarah",
    company: "Apex Remodeling",
    city: "Austin",
    email: "sarah@apexremodeling.io",
  },
  {
    id: "marcus",
    firstName: "Marcus",
    company: "Horizon Clinic",
    city: "Denver",
    email: "marcus@horizonclinic.com",
  },
  {
    id: "elena",
    firstName: "Elena",
    company: "SunGrid Home",
    city: "Phoenix",
    email: "elena@sungridhome.co",
  },
];

interface EmailTemplateSpec {
  id: TemplateId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  triggerBadge: string;
  delayLabel: string;
  estOpenPct: string;
  estCtrPct: string;
  accentColor: string;
  subject: (ctx: TemplateContext) => string;
  preheader: (ctx: TemplateContext) => string;
  eyebrow: string;
  headline: (ctx: TemplateContext) => string;
  greeting: (ctx: TemplateContext) => string;
  paragraphs: (ctx: TemplateContext) => string[];
  calloutTitle: (ctx: TemplateContext) => string;
  calloutBullets: (ctx: TemplateContext) => string[];
  ctaLabel: string;
  ctaUrl: (ctx: TemplateContext) => string;
  footerNote: string;
}

interface TemplateContext {
  firstName: string;
  company: string;
  city: string;
  offerName: string;
  payout: number;
}

const TEMPLATES: EmailTemplateSpec[] = [
  {
    id: "welcome",
    label: "Welcome",
    icon: UserCheck,
    triggerBadge: "Trigger: Verified Lead Enters Flow",
    delayLabel: "Day 1 · Immediate",
    estOpenPct: "54.2%",
    estCtrPct: "14.8%",
    accentColor: "var(--color-cyan)",
    subject: ({ firstName, city }) => `Quick intro for ${firstName} — ${city} partner availability`,
    preheader: ({ offerName }) =>
      `How local teams in your area are unlocking ${offerName} leads without extra ad spend.`,
    eyebrow: "PARTNER WELCOME · DAY 1",
    headline: ({ offerName }) => `Welcome to faster, pre-qualified ${offerName} pipeline`,
    greeting: ({ firstName }) => `Hi ${firstName},`,
    paragraphs: ({ company, city, offerName }) => [
      `We noticed ${company} has strong local traction around ${city} and wanted to share how verified partners are capturing high-intent ${offerName} requests directly in their inbox.`,
      `Instead of competing on expensive paid clicks, our automated matching routes ready-to-book inquiries straight to your team with full location and budget context.`,
    ],
    calloutTitle: ({ city }) => `What's included in your ${city} partner brief`,
    calloutBullets: ({ offerName, payout }) => [
      `Exclusive routing preview for ${offerName} ($${payout.toLocaleString()} avg deal value)`,
      `Zero upfront retainer — pay only on qualified, verified partner actions`,
      `2-minute calendar sync so inquiries never sit unattended`,
    ],
    ctaLabel: "Activate Partner Preview",
    ctaUrl: ({ company }) =>
      `https://income-engine.app/partner/${company.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    footerNote: "Sent automatically upon lead verification · Auto-pauses immediately on reply",
  },
  {
    id: "abandoned_cart",
    label: "Abandoned Cart",
    icon: ShoppingCart,
    triggerBadge: "Trigger: Quote Started, Not Completed",
    delayLabel: "4h After Drop-Off",
    estOpenPct: "61.5%",
    estCtrPct: "19.4%",
    accentColor: "var(--color-gold)",
    subject: ({ firstName, offerName }) =>
      `${firstName}, your ${offerName} reservation is still held`,
    preheader: () => `Pick up right where you left off — your priority slot expires in 24 hours.`,
    eyebrow: "RECOVERY AUTOMATION · 4H TRIGGER",
    headline: ({ company }) => `You were one step away from locking in ${company}'s slot`,
    greeting: ({ firstName }) => `Hey ${firstName},`,
    paragraphs: ({ company, city, offerName }) => [
      `Looks like you started reviewing the ${offerName} program for ${company} earlier today but didn't finish confirming your ${city} territory allocation.`,
      `We saved your configuration and pre-qualified rate so you don't have to re-enter any business details. Your saved slot remains reserved for the next 24 hours.`,
    ],
    calloutTitle: () => `Saved Configuration Summary`,
    calloutBullets: ({ city, offerName, payout }) => [
      `Territory Reservation: ${city} Metro Priority Queue`,
      `Selected Offer Track: ${offerName} ($${payout.toLocaleString()} CPA benchmark)`,
      `Priority Onboarding Credit: Waived setup fee if confirmed today`,
    ],
    ctaLabel: "Resume & Claim Territory",
    ctaUrl: ({ company }) =>
      `https://income-engine.app/resume/${company.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    footerNote: "Automated cart/quote recovery trigger · Stops automatically once confirmed",
  },
  {
    id: "promotion",
    label: "Promotion",
    icon: Gift,
    triggerBadge: "Trigger: High-Intent Click Segment",
    delayLabel: "Day 6 · Offer Boost",
    estOpenPct: "48.9%",
    estCtrPct: "22.1%",
    accentColor: "var(--color-success)",
    subject: ({ city, payout }) =>
      `[${city} Partner Bonus] Unlock $${Math.round(payout * 0.2).toLocaleString()} bonus credit this week`,
    preheader: ({ offerName }) =>
      `Limited Q4 partner promotion on verified ${offerName} placements.`,
    eyebrow: "LIMITED PROMOTION · HIGH INTENT",
    headline: ({ payout }) =>
      `Partner Boost: +20% margin lift ($${Math.round(payout * 0.2).toLocaleString()} bonus credit)`,
    greeting: ({ firstName }) => `Hi ${firstName},`,
    paragraphs: ({ company, offerName, payout }) => [
      `Because ${company} engaged with our ${offerName} breakdown, you qualify for our Q4 partner acceleration incentive through Friday.`,
      `Every qualified conversion closed this month earns our standard $${payout.toLocaleString()} CPA benchmark plus an automatic $${Math.round(payout * 0.2).toLocaleString()} launch credit on your first batch.`,
    ],
    calloutTitle: () => `Promotional Window Perks`,
    calloutBullets: ({ city, payout }) => [
      `Bonus Credit: $${Math.round(payout * 0.2).toLocaleString()} unlocked on first 3 qualified conversions`,
      `Dedicated A/B Subject Optimization enabled for ${city} leads`,
      `Warm-up deliverability protection & automatic bounce scrubbing included`,
    ],
    ctaLabel: "Claim Partner Promotion",
    ctaUrl: ({ company }) =>
      `https://income-engine.app/promo/${company.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    footerNote: "Promotional automation wave · Includes 1-click preference opt-out",
  },
  {
    id: "followup",
    label: "Proof Follow-Up",
    icon: Zap,
    triggerBadge: "Trigger: Opened, No Reply (48h)",
    delayLabel: "Day 3 · Proof Nudge",
    estOpenPct: "51.0%",
    estCtrPct: "16.3%",
    accentColor: "var(--color-purple)",
    subject: ({ company, city }) => `Quick ${city} benchmark for ${company}`,
    preheader: () => `38% higher reply-to-close ratio when paired with local intent signals.`,
    eyebrow: "BEHAVIORAL FOLLOW-UP · DAY 3",
    headline: ({ city }) => `How similar ${city} teams doubled qualified replies in 14 days`,
    greeting: ({ firstName }) => `Hi ${firstName},`,
    paragraphs: ({ company, city, offerName }) => [
      `Following up quickly — teams in ${city} running ${offerName} campaigns saw a 3.4x lift in booked calls once they paired intent-matched openers with automated Day 3 proof nudges.`,
      `Happy to send over a 60-second breakdown customized for ${company} if you're open to comparing numbers this week.`,
    ],
    calloutTitle: ({ city }) => `${city} 14-Day Benchmark Snapshot`,
    calloutBullets: () => [
      `54% average unique open rate across warmed sender rotation pools`,
      `18.2% click-to-open intent on personalized local icebreakers`,
      `Automatic reply detection halts follow-ups the moment a prospect responds`,
    ],
    ctaLabel: "View 60-Second Case Study",
    ctaUrl: ({ company }) =>
      `https://income-engine.app/case/${company.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    footerNote: "Behavioral open-no-reply branch · Auto-suppressed on conversion or reply",
  },
];

export function EmailAutomationPreview() {
  const { state } = useCampaign();
  const [selectedId, setSelectedId] = useState<TemplateId>("welcome");
  const [personaId, setPersonaId] = useState<string>(PERSONAS[0].id);
  const [device, setDevice] = useState<DevicePreview>("desktop");
  const [abVariant, setAbVariant] = useState<"A" | "B">("A");
  const [copied, setCopied] = useState(false);

  const template = useMemo(
    () => TEMPLATES.find((t) => t.id === selectedId) ?? TEMPLATES[0],
    [selectedId],
  );
  const persona = useMemo(
    () => PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0],
    [personaId],
  );

  const ctx: TemplateContext = useMemo(
    () => ({
      firstName: persona.firstName,
      company: persona.company,
      city: persona.city,
      offerName: state.offerName?.trim() || "Premium Bathroom Refresh",
      payout: state.offerPayout || 1250,
    }),
    [persona, state.offerName, state.offerPayout],
  );

  const renderedSubject = useMemo(() => {
    const base = template.subject(ctx);
    if (abVariant === "A") return base;
    return `${ctx.company} × ${ctx.offerName} — ${base}`;
  }, [template, ctx, abVariant]);

  const renderedPreheader = template.preheader(ctx);
  const renderedHeadline = template.headline(ctx);
  const renderedGreeting = template.greeting(ctx);
  const renderedParagraphs = template.paragraphs(ctx);
  const renderedCalloutTitle = template.calloutTitle(ctx);
  const renderedCalloutBullets = template.calloutBullets(ctx);
  const renderedUrl = template.ctaUrl(ctx);

  const handleCopy = async () => {
    const text = [
      `Subject: ${renderedSubject}`,
      `Preheader: ${renderedPreheader}`,
      "",
      renderedGreeting,
      "",
      ...renderedParagraphs,
      "",
      `${renderedCalloutTitle}:`,
      ...renderedCalloutBullets.map((b) => `• ${b}`),
      "",
      `[${template.ctaLabel}] -> ${renderedUrl}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(`Copied "${template.label}" template to clipboard.`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  };

  return (
    <section
      id="email-automation-preview"
      className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-cyan)]">
            <Mail className="h-3.5 w-3.5" /> Email Automation Preview
          </div>
          <h2 className="mt-1 font-display text-lg font-semibold text-[var(--color-text-primary)]">
            Live-Rendered Sequence Templates
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
            Toggle automation triggers and lead personas to inspect the exact HTML email experience
            before dispatching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Persona Switcher */}
          <div className="inline-flex items-center gap-1.5">
            <div className="relative">
              <Users
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Preview lead persona"
                value={personaId}
                onChange={(e) => setPersonaId(e.target.value)}
                className="h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 font-mono text-xs text-[var(--color-text-primary)]"
              >
                {PERSONAS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.firstName} · {p.company} ({p.city})
                  </option>
                ))}
              </select>
            </div>
            <HelpTip
              label="Preview person"
              text="Pick a sample person to see how their real name and business fill into the email."
            />
          </div>

          {/* A/B Subject Toggle */}
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-xs">
            {(["A", "B"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAbVariant(v)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  abVariant === v
                    ? "bg-[var(--color-gold)]/15 text-[var(--color-gold)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                <span>Split {v}</span>
              </button>
            ))}
          </div>

          {/* Device Toggle */}
          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-xs">
            <button
              type="button"
              onClick={() => setDevice("desktop")}
              aria-label="Desktop email preview"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                device === "desktop"
                  ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setDevice("mobile")}
              aria-label="Mobile email preview"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                device === "mobile"
                  ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Mobile</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 font-mono text-xs text-[var(--color-text-primary)] hover:border-[var(--color-cyan)]/50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy Email"}
          </button>
        </div>
      </div>

      {/* Template Selector Tabs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {TEMPLATES.map((item) => {
          const Icon = item.icon;
          const active = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className={`flex flex-col items-start rounded-md border p-3 text-left transition-all cursor-pointer ${
                active
                  ? "border-[var(--color-cyan)]/60 bg-[var(--color-cyan)]/10 shadow-sm"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/50 hover:border-[var(--color-border-subtle)] hover:bg-[var(--color-bg-elevated)]"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  <Icon
                    className={`h-4 w-4 ${active ? "text-[var(--color-cyan)]" : "text-[var(--color-text-secondary)]"}`}
                  />
                  {item.label}
                </span>
                <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
                  {item.estCtrPct} CTR
                </span>
              </div>
              <span className="mt-1 font-mono text-[10px] text-[var(--color-text-secondary)] truncate w-full">
                {item.delayLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Email Canvas */}
      <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/80 p-4 sm:p-6">
        <div
          className={`mx-auto transition-all duration-300 ${
            device === "mobile" ? "max-w-[380px]" : "max-w-3xl"
          }`}
        >
          {/* Inbox Metadata Header */}
          <div className="rounded-t-lg border border-b-0 border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 space-y-1.5 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
                <span className="ml-2 text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                  {template.triggerBadge}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[10px] tabular-nums">
                <span className="text-[var(--color-success)]">Open {template.estOpenPct}</span>
                <span className="text-[var(--color-cyan)]">CTR {template.estCtrPct}</span>
              </div>
            </div>

            <div className="grid gap-1 text-[11px]">
              <div className="flex items-baseline gap-2">
                <span className="w-16 shrink-0 text-[var(--color-text-secondary)]">From:</span>
                <span className="text-[var(--color-text-primary)] truncate">
                  Alex Rivera · Partner Growth &lt;alex@growth-relay.io&gt;
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="w-16 shrink-0 text-[var(--color-text-secondary)]">To:</span>
                <span className="text-[var(--color-cyan)] truncate">
                  {persona.firstName} ({persona.email})
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="w-16 shrink-0 text-[var(--color-text-secondary)]">Subject:</span>
                <span className="font-semibold text-[var(--color-text-primary)]">
                  <span className="mr-1.5 text-[var(--color-gold)]">[{abVariant}]</span>
                  {renderedSubject}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="w-16 shrink-0 text-[var(--color-text-secondary)]">Preview:</span>
                <span className="text-[var(--color-text-secondary)] truncate">
                  {renderedPreheader}
                </span>
              </div>
            </div>
          </div>

          {/* Rendered Email Card Body */}
          <div className="rounded-b-lg border border-[var(--color-border-subtle)] bg-[#0f131b] p-5 sm:p-7 space-y-5 text-[var(--color-text-primary)] shadow-inner">
            {/* Brand Banner */}
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/5"
                  style={{ color: template.accentColor }}
                >
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <div className="font-display text-xs font-semibold tracking-wide text-white">
                    {ctx.offerName}
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-widest text-slate-400">
                    {template.eyebrow}
                  </div>
                </div>
              </div>
              <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-[var(--color-gold)]">
                ${ctx.payout.toLocaleString()} CPA
              </span>
            </div>

            {/* Email Hero Headline & Copy */}
            <div className="space-y-3">
              <h3
                className={`font-display font-semibold leading-snug text-white ${
                  device === "mobile" ? "text-lg" : "text-xl"
                }`}
              >
                {renderedHeadline}
              </h3>
              <p className="text-sm text-slate-200">{renderedGreeting}</p>
              {renderedParagraphs.map((para, idx) => (
                <p key={idx} className="text-sm leading-relaxed text-slate-300">
                  {para}
                </p>
              ))}
            </div>

            {/* Embedded Value Callout Card */}
            <div
              className="rounded-md border bg-white/[0.03] p-4 space-y-2.5"
              style={{ borderColor: "rgba(255,255,255,0.12)" }}
            >
              <div
                className="font-mono text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: template.accentColor }}
              >
                {renderedCalloutTitle}
              </div>
              <ul className="space-y-1.5 text-xs text-slate-200">
                {renderedCalloutBullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span style={{ color: template.accentColor }} className="mt-0.5 shrink-0">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Interactive CTA Button Preview */}
            <div className="pt-1 space-y-2">
              <button
                type="button"
                onClick={() =>
                  toast.info(`Tracked CTA URL (${renderedUrl}) is ready for live dispatch.`)
                }
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-md px-5 py-2.5 font-display text-sm font-semibold text-slate-950 transition-transform hover:scale-[1.01] whitespace-nowrap shrink-0 cursor-pointer"
                style={{ backgroundColor: template.accentColor }}
              >
                <span>{template.ctaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="font-mono text-[10px] text-slate-400 truncate">
                Tracked destination: {renderedUrl}
              </div>
            </div>

            {/* Email Compliance Footer */}
            <div className="border-t border-white/10 pt-4 text-[11px] leading-relaxed text-slate-400 space-y-1">
              <div>{template.footerNote}</div>
              <div>
                Partner Desk · {ctx.city} Growth Network ·{" "}
                <span className="underline decoration-slate-500">Unsubscribe in 1 click</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
