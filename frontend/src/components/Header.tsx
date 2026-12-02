import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Headphones,
  Menu,
  Send,
  Target,
  Upload,
  X,
} from "lucide-react";
import { useCampaign } from "@/context/CampaignContext";
import { useSpotlightTour } from "@/context/SpotlightTourContext";
import { ThemeToggle } from "@/components/ThemeToggle";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/agent", label: "AI Assistant", icon: Bot },
  { to: "/offer", label: "Pick Offer", icon: Target },
  { to: "/upload", label: "Add Leads", icon: Upload },
  { to: "/results", label: "Send & View", icon: Send },
  { to: "/analytics", label: "See Results", icon: BarChart3 },
];

function BrandLogo() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1.5"
        y="1.5"
        width="25"
        height="25"
        rx="6"
        fill="var(--color-bg-elevated)"
        stroke="var(--color-border-subtle)"
        strokeWidth="1.5"
      />
      <path
        d="M7.5 18.5L12.5 10.5L16 15L20.5 8.5"
        stroke="var(--color-gold)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 8.5H20.5V11.5"
        stroke="var(--color-cyan)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Header() {
  const { state } = useCampaign();
  const { startTour } = useSpotlightTour();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [mobileOpen, setMobileOpen] = useState(false);

  const primaryAction = !state.offerId
    ? { to: "/offer", label: "Start Step 1" }
    : state.mergeStatus !== "complete"
      ? { to: "/upload", label: "Next: Add Leads" }
      : !state.jobId
        ? { to: "/pipeline", label: "Next: Write Emails" }
        : { to: "/results", label: "Send & View" };

  return (
    <header className="theme-transition sticky top-0 z-40 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between gap-8 px-6">
        {/* Zone 1: Logo & Wordmark */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-cyan)]"
        >
          <BrandLogo />
          <span className="font-display text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">
            Income <span className="text-[var(--color-gold)]">Engine</span>
          </span>
        </Link>

        {/* Zone 2: Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 font-sans text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.to;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex items-center gap-1.5 py-5 whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-cyan)] ${
                  active
                    ? "text-[var(--color-gold)]"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0 h-0.5 transition-opacity duration-150 ${
                    active
                      ? "bg-[var(--color-gold)] opacity-100"
                      : "bg-[var(--color-cyan)] opacity-0"
                  }`}
                />
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Tour / Listen, Theme Toggle, Primary Action & Mobile Toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => startTour()}
            title="Start guided spotlight tour with audio"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-3 text-xs font-semibold text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Tour / Listen</span>
          </button>
          <ThemeToggle />
          <Link
            to={primaryAction.to}
            className="btn-gold hidden sm:inline-flex items-center gap-1.5 font-sans text-xs font-semibold px-4 py-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-cyan)]"
          >
            <span>{primaryAction.label}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-cyan)]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-6 py-4 space-y-2">
          <nav aria-label="Mobile navigation" className="flex flex-col space-y-1 font-sans">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.to;
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 min-h-[44px] px-3 rounded-md text-sm font-medium transition-colors ${
                    active
                      ? "bg-[var(--color-bg-elevated)] text-[var(--color-gold)]"
                      : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="pt-2 border-t border-[var(--color-border-subtle)] space-y-2">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                startTour();
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-4 text-sm font-semibold text-[var(--color-cyan)] cursor-pointer"
            >
              <Headphones className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Tour / Listen</span>
            </button>
            <Link
              to={primaryAction.to}
              onClick={() => setMobileOpen(false)}
              className="btn-gold w-full min-h-[44px] inline-flex items-center justify-center gap-2 font-sans text-sm font-semibold"
            >
              <span>{primaryAction.label}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
