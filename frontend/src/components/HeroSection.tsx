import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Bot, CheckCircle2, Circle, Layers } from "lucide-react";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { useCampaign } from "@/context/CampaignContext";

const HERO_IMAGE_SRC = "/images/hero_campaign_pipeline_1795626460259.jpg";

export function HeroSection() {
  const { state } = useCampaign();
  const [imgFailed, setImgFailed] = useState(false);

  const primaryCta = !state.offerId
    ? { to: "/offer", label: "Start Step 1: Pick Offer" }
    : state.mergeStatus !== "complete"
      ? { to: "/upload", label: "Next: Add Leads (Step 2)" }
      : !state.jobId
        ? { to: "/pipeline", label: "Next: Write Emails (Step 3)" }
        : { to: "/results", label: "Next: Send Emails (Step 4)" };

  const stages = [
    { num: "Step 1", label: "Pick Offer", done: Boolean(state.offerId), to: "/offer" },
    {
      num: "Step 2",
      label: "Add Leads",
      done: state.mergeStatus === "complete",
      to: "/upload",
    },
    { num: "Step 3", label: "Write Emails", done: Boolean(state.jobId), to: "/pipeline" },
    {
      num: "Step 4",
      label: "Send Emails",
      done: Boolean(state.emails && state.emails.length > 0),
      to: "/results",
    },
  ];

  const completedCount = stages.filter((s) => s.done).length;

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]"
    >
      <div className="mx-auto max-w-screen-2xl px-6 py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-12">
          {/* Left Column: 3-Second Clarity & Two Clear Actions */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="font-mono text-xs tracking-wider text-[var(--color-cyan)]">
              4 Easy Steps · English &amp; العربية
            </p>

            <h1
              id="hero-heading"
              className="mt-3 font-display text-[clamp(2.1rem,3.8vw,3.3rem)] font-bold leading-[1.08] tracking-tight text-[var(--color-text-primary)] text-balance"
            >
              Turn any contact list into{" "}
              <span className="text-[var(--color-gold)]">ready-to-send emails</span> in 4 steps
            </h1>

            <p className="mt-4 max-w-xl font-sans text-base leading-relaxed text-[var(--color-text-secondary)]">
              Pick what you want to share, add your list of people, let the app write friendly
              emails, and click send—or let the AI helper do it for you.
            </p>

            <div
              data-tour-id="tour-hero-actions"
              className="mt-7 flex flex-wrap items-center gap-3.5 rounded-xl"
            >
              <Link
                to={primaryCta.to}
                className="btn-gold inline-flex items-center gap-2 px-6 py-3 font-sans text-sm font-semibold whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-cyan)]"
              >
                <span>{primaryCta.label}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/agent"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-5 py-3 font-sans text-sm font-semibold text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-cyan)]"
              >
                <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Let AI Do It For Me</span>
              </Link>

              <a
                href="#one-minute-guide"
                className="inline-flex items-center gap-1.5 px-2 py-2 font-sans text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-gold)] transition-colors whitespace-nowrap shrink-0"
              >
                <span>1-Min Guide (EN / العربية) →</span>
              </a>
            </div>

            <SectionAudioExplainer sectionId="hero-start" compact className="mt-6" />
          </div>

          {/* Right Column: Clickable 4-Step Progress Card */}
          <div className="lg:col-span-6 flex">
            <div className="relative flex w-full flex-col justify-end overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] min-h-[300px] lg:min-h-[400px]">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE_SRC}
                  alt="Visual flow from picking an offer to sending emails"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="absolute inset-0 h-full w-full object-cover opacity-80"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_30%_30%,rgba(232,197,71,0.16),transparent_55%),radial-gradient(circle_at_75%_65%,rgba(79,209,232,0.14),transparent_50%)] p-8"
                >
                  <Layers className="h-12 w-12 text-[var(--color-gold)] opacity-80" />
                </div>
              )}

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--color-bg-primary)] via-[var(--color-bg-primary)]/60 to-transparent"
              />

              <div
                data-tour-id="tour-checklist"
                className="relative z-10 border-t border-[var(--color-border-subtle)]/80 bg-[var(--color-bg-primary)]/92 backdrop-blur-sm px-6 py-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--color-border-subtle)]/70">
                  <span className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                    Tap any step to begin
                  </span>
                  <span className="font-mono text-xs text-[var(--color-text-secondary)] tabular-nums">
                    {completedCount} of {stages.length} done
                  </span>
                </div>

                <ol className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {stages.map((stage) => (
                    <li key={stage.num}>
                      <Link
                        to={stage.to}
                        className="group flex flex-col gap-1 rounded-lg border border-[var(--color-border-subtle)]/80 bg-[var(--color-bg-surface)]/85 p-3 transition-colors hover:border-[var(--color-gold)]/60"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                            {stage.num}
                          </span>
                          {stage.done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success)]" />
                          ) : (
                            <Circle className="h-3.5 w-3.5 text-[var(--color-text-secondary)]/50" />
                          )}
                        </div>
                        <span className="font-display text-sm font-semibold text-[var(--color-text-primary)] group-hover:text-[var(--color-gold)]">
                          {stage.label}
                        </span>
                        <span
                          className={`font-mono text-[11px] ${
                            stage.done
                              ? "text-[var(--color-success)]"
                              : "text-[var(--color-text-secondary)]"
                          }`}
                        >
                          {stage.done ? "Ready" : "Open →"}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
