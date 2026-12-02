import { useMemo, useState } from "react";
import { Code2, Columns2, Eye, Monitor, Smartphone } from "lucide-react";

interface SubjectSplitPreviewProps {
  subjectA: string;
  subjectB: string;
  senderName?: string;
  offerName?: string;
  niche?: string;
  snippetText?: string;
}

type ViewportFilter = "both" | "mobile" | "desktop";

const SAMPLE_PROSPECT = {
  first_name: "Alex",
  last_name: "Rivera",
  company: "Northstar Logistics",
  city: "Austin",
  state: "TX",
};

const MOBILE_SAFE_CHARS = 38;
const DESKTOP_SAFE_CHARS = 70;

function interpolateVariables(
  template: string,
  offerName: string,
  niche: string,
  useSampleData: boolean,
): string {
  if (!useSampleData) return template;
  return template
    .replace(/\{\{\s*first_name\s*\}\}/gi, SAMPLE_PROSPECT.first_name)
    .replace(/\{\{\s*last_name\s*\}\}/gi, SAMPLE_PROSPECT.last_name)
    .replace(/\{\{\s*company\s*\}\}/gi, SAMPLE_PROSPECT.company)
    .replace(/\{\{\s*city\s*\}\}/gi, SAMPLE_PROSPECT.city)
    .replace(/\{\{\s*state\s*\}\}/gi, SAMPLE_PROSPECT.state)
    .replace(/\{\{\s*offer\s*\}\}/gi, offerName.trim() || "Growth Partner Program")
    .replace(/\{\{\s*niche\s*\}\}/gi, niche.trim() || "B2B SaaS");
}

function truncateAt(text: string, maxChars: number): { visible: string; truncated: boolean } {
  if (text.length <= maxChars) return { visible: text, truncated: false };
  return {
    visible: `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`,
    truncated: true,
  };
}

export function SubjectSplitPreview({
  subjectA,
  subjectB,
  senderName = "Outreach Team",
  offerName = "",
  niche = "",
  snippetText = "",
}: SubjectSplitPreviewProps) {
  const [viewport, setViewport] = useState<ViewportFilter>("both");
  const [useSampleData, setUseSampleData] = useState(true);

  const preheader = useMemo(() => {
    const cleaned = snippetText.replace(/\s+/g, " ").trim();
    if (cleaned) return cleaned;
    if (offerName.trim() && niche.trim()) {
      return `Quick note regarding ${offerName.trim()} for ${niche.trim()} teams — open to a 2-min look?`;
    }
    return "Wanted to share a quick idea for your team this quarter — open to taking a look?";
  }, [snippetText, offerName, niche]);

  const variants = useMemo(
    () => [
      {
        key: "A" as const,
        label: "Variant A · 50% Split",
        accent: "text-[var(--color-cyan)]",
        borderAccent: "border-[var(--color-cyan)]/30",
        raw: subjectA.trim(),
        fallback: "Quick question about {{company}}",
      },
      {
        key: "B" as const,
        label: "Variant B · 50% Split",
        accent: "text-[var(--color-gold)]",
        borderAccent: "border-[var(--color-gold)]/30",
        raw: subjectB.trim(),
        fallback: "{{first_name}}, quick idea for {{company}}",
      },
    ],
    [subjectA, subjectB],
  );

  return (
    <section
      aria-label="A/B Subject Line Split-Pane Preview"
      className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden"
    >
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/60">
        <div>
          <h2 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
            How Your Subject Lines Look in an Inbox (A vs B)
          </h2>
          <p className="font-mono text-[11px] text-[var(--color-text-secondary)] mt-0.5 tabular-nums">
            Fits ~{MOBILE_SAFE_CHARS} letters on phones · ~{DESKTOP_SAFE_CHARS} letters on computers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setUseSampleData((v) => !v)}
            className={`px-2.5 py-1 rounded border text-xs font-mono inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              useSampleData
                ? "border-[var(--color-cyan)]/50 bg-[var(--color-cyan)]/10 text-[var(--color-cyan)]"
                : "border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            {useSampleData ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {useSampleData ? "Sample Name: On" : "Show Tags"}
          </button>

          <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] p-0.5 text-xs font-mono">
            {(
              [
                { key: "both", label: "Both", icon: Columns2 },
                { key: "desktop", label: "Desktop", icon: Monitor },
                { key: "mobile", label: "Mobile", icon: Smartphone },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setViewport(tab.key)}
                  className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    viewport === tab.key
                      ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Split-Pane Comparison Columns (Variant A | Variant B) */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--color-border-subtle)]">
        {variants.map((variant) => {
          const isPlaceholder = variant.raw.length === 0;
          const sourceText = isPlaceholder ? variant.fallback : variant.raw;
          const rendered = interpolateVariables(sourceText, offerName, niche, useSampleData);
          const charCount = rendered.length;
          const desktopView = truncateAt(rendered, DESKTOP_SAFE_CHARS);
          const mobileView = truncateAt(rendered, MOBILE_SAFE_CHARS);

          return (
            <div key={variant.key} className="p-4 space-y-4">
              {/* Variant Title & Diagnostics */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className={`font-mono text-xs font-semibold ${variant.accent}`}>
                    {variant.label}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--color-text-secondary)] mt-0.5 tabular-nums">
                    {isPlaceholder ? "Example template shown" : "Live input"} · {charCount} chars
                  </div>
                </div>
                <div className="text-right font-mono text-[11px] tabular-nums">
                  {mobileView.truncated ? (
                    <span className="text-[var(--color-gold)]">
                      Mobile trims -{charCount - MOBILE_SAFE_CHARS} chars
                    </span>
                  ) : (
                    <span className="text-[var(--color-success)]">Fits mobile</span>
                  )}
                </div>
              </div>

              {/* Desktop Inbox Preview */}
              {(viewport === "both" || viewport === "desktop") && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px] text-[var(--color-text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Monitor className="h-3.5 w-3.5" /> Desktop Inbox
                    </span>
                    <span className="tabular-nums">
                      {desktopView.truncated ? "Truncated >70 chars" : "Full line visible"}
                    </span>
                  </div>
                  <div
                    className={`rounded-md border ${variant.borderAccent} bg-[var(--color-bg-primary)] px-3 py-2.5`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--color-text-primary)] truncate">
                        {senderName}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--color-text-secondary)] shrink-0 tabular-nums">
                        9:14 AM
                      </span>
                    </div>
                    <div
                      className={`mt-1 text-sm font-medium leading-snug ${
                        isPlaceholder
                          ? "text-[var(--color-text-secondary)] italic"
                          : "text-[var(--color-text-primary)]"
                      }`}
                    >
                      {desktopView.visible}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--color-text-secondary)] truncate">
                      {preheader}
                    </div>
                  </div>
                </div>
              )}

              {/* Mobile Inbox Preview */}
              {(viewport === "both" || viewport === "mobile") && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px] text-[var(--color-text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Smartphone className="h-3.5 w-3.5" /> Mobile Inbox (320px)
                    </span>
                    <span className="tabular-nums">
                      {mobileView.truncated ? "Truncated >38 chars" : "Full line visible"}
                    </span>
                  </div>
                  <div className="mx-auto w-full max-w-[300px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)] p-2.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[var(--color-text-secondary)] pb-1.5 mb-2 border-b border-[var(--color-border-subtle)]">
                      <span>Inbox</span>
                      <span className="tabular-nums">9:14 AM</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <div className="h-7 w-7 shrink-0 rounded-full bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] flex items-center justify-center font-mono text-[10px] text-[var(--color-text-primary)]">
                        {senderName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--color-text-primary)] truncate">
                            {senderName}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--color-text-secondary)] shrink-0 tabular-nums">
                            Now
                          </span>
                        </div>
                        <div
                          className={`text-xs font-medium leading-snug mt-0.5 ${
                            isPlaceholder
                              ? "text-[var(--color-text-secondary)] italic"
                              : "text-[var(--color-text-primary)]"
                          }`}
                        >
                          {mobileView.visible}
                        </div>
                        <div className="text-[11px] text-[var(--color-text-secondary)] truncate mt-0.5">
                          {preheader}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
