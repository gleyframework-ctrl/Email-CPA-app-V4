import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Bell,
  Bot,
  Brain,
  ChevronDown,
  ChevronRight,
  Flame,
  ListChecks,
  Mail,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Split,
  TableProperties,
  Target,
  Upload,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { useCampaign, type CampaignState } from "@/context/CampaignContext";
import { useNotifications } from "@/lib/notifications";
import { useSmartSegments } from "@/lib/smartSegments";
import { StatusDot } from "@/components/ui/status-dot";

type StepDot = "gray" | "cyan" | "gold";

interface Step {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  dot: (s: CampaignState) => StepDot;
}

const STEPS: Step[] = [
  {
    to: "/offer",
    label: "1. Pick Offer",
    icon: Target,
    dot: (s) => (s.offerId ? "gold" : "gray"),
  },
  {
    to: "/upload",
    label: "2. Add Leads",
    icon: Upload,
    dot: (s) =>
      s.mergeStatus === "complete"
        ? "gold"
        : s.extractedFileId || s.validatedFileId
          ? "cyan"
          : "gray",
  },
  {
    to: "/pipeline",
    label: "3. Write Emails",
    icon: Workflow,
    dot: (s) => (s.jobId ? "cyan" : "gray"),
  },
  {
    to: "/results",
    label: "4. Send Emails",
    icon: ListChecks,
    dot: (s) => (s.emails && s.emails.length > 0 ? "gold" : "gray"),
  },
  {
    to: "/analytics",
    label: "5. See Results",
    icon: BarChart3,
    dot: () => "gray",
  },
];

const EXTRA_ROUTES = [
  "/leads",
  "/senders",
  "/warmup",
  "/rotation",
  "/experiments",
  "/notifications",
  "/segments",
  "/seeds",
  "/settings",
];

export interface AppSidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function AppSidebar({ mobileOpen = false, onCloseMobile }: AppSidebarProps) {
  const { state, reset } = useCampaign();
  const { unreadCount } = useNotifications();
  const { priorityContacts } = useSmartSegments();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [toolsOpen, setToolsOpen] = useState(() => EXTRA_ROUTES.includes(pathname));

  const navContent = (
    <div className="flex h-full flex-col bg-[var(--color-bg-surface)]">
      {/* Primary AI Shortcuts */}
      <div className="px-3 pt-4 pb-3 space-y-1.5 border-b border-[var(--color-border-subtle)]">
        <div className="px-2 pb-1 text-xs font-medium text-[var(--color-text-secondary)]">
          Quick Start with AI
        </div>
        <Link
          to="/agent"
          onClick={onCloseMobile}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium border transition-colors ${
            pathname === "/agent"
              ? "border-[var(--color-gold)]/50 bg-[var(--color-gold)]/12 text-[var(--color-gold)]"
              : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60 text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/40"
          }`}
        >
          <Bot className="h-4 w-4 shrink-0 text-[var(--color-gold)]" aria-hidden="true" />
          <span className="flex-1 whitespace-nowrap">AI Assistant</span>
        </Link>
        <Link
          to="/intelligence"
          onClick={onCloseMobile}
          className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
            pathname === "/intelligence"
              ? "bg-[var(--color-bg-elevated)] text-[var(--color-cyan)]"
              : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
          }`}
        >
          <Brain className="h-4 w-4 shrink-0 text-[var(--color-cyan)]" aria-hidden="true" />
          <span className="flex-1 whitespace-nowrap">AI Tips &amp; Goals</span>
        </Link>
        <Link
          to="/leads"
          onClick={onCloseMobile}
          className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
            pathname === "/leads"
              ? "bg-[var(--color-bg-elevated)] text-[var(--color-gold)]"
              : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
          }`}
        >
          <TableProperties
            className="h-4 w-4 shrink-0 text-[var(--color-gold)]"
            aria-hidden="true"
          />
          <span className="flex-1 whitespace-nowrap">Lead Management</span>
        </Link>
      </div>

      {/* 5 Easy Steps */}
      <nav
        aria-label="Campaign steps navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
      >
        <div className="px-2 pb-1.5 text-xs font-medium text-[var(--color-text-secondary)]">
          Step-by-Step Guide
        </div>
        {STEPS.map((step) => {
          const active = pathname === step.to;
          const Icon = step.icon;
          return (
            <Link
              key={step.to}
              to={step.to}
              onClick={onCloseMobile}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                active
                  ? "bg-[var(--color-bg-elevated)] text-[var(--color-gold)] font-medium"
                  : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 whitespace-nowrap">{step.label}</span>
              <StatusDot variant={step.dot(state)} />
            </Link>
          );
        })}

        {/* Collapsible Extra Tools */}
        <div className="pt-4 mt-4 border-t border-[var(--color-border-subtle)]">
          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            aria-expanded={toolsOpen}
            className="w-full flex items-center justify-between px-2 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            <span>More Tools</span>
            {toolsOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {toolsOpen && (
            <div className="mt-1 space-y-1">
              <Link
                to="/senders"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/senders"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Email Accounts</span>
              </Link>
              <Link
                to="/warmup"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/warmup"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Warm-Up Helper</span>
              </Link>
              <Link
                to="/rotation"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/rotation"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Inbox Sharing</span>
              </Link>
              <Link
                to="/experiments"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/experiments"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Split className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Subject A/B Tests</span>
              </Link>
              <Link
                to="/segments"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/segments"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 whitespace-nowrap">Hot Leads</span>
                {priorityContacts.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-[var(--color-cyan)]">
                    {priorityContacts.length}
                  </span>
                )}
              </Link>
              <Link
                to="/seeds"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/seeds"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Test Inboxes</span>
              </Link>
              <Link
                to="/notifications"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/notifications"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 whitespace-nowrap">Alerts</span>
                {unreadCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-[var(--color-gold)]">
                    {unreadCount}
                  </span>
                )}
              </Link>
              <Link
                to="/settings"
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  pathname === "/settings"
                    ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] font-medium"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Settings</span>
              </Link>
            </div>
          )}
        </div>
      </nav>

      {/* Bottom Start Over Action */}
      <div className="px-3 py-3 border-t border-[var(--color-border-subtle)]">
        <button
          type="button"
          onClick={() => {
            reset();
            onCloseMobile?.();
          }}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
        >
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Start Fresh</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 border-r border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] flex-col">
        {navContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-black/55" onClick={onCloseMobile}>
          <aside
            aria-label="Sidebar menu"
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] h-full border-r border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border-subtle)]">
              <span className="font-display text-base font-semibold text-[var(--color-gold)]">
                Menu
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close sidebar menu"
                className="rounded-md p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">{navContent}</div>
          </aside>
        </div>
      )}
    </>
  );
}
