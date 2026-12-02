import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  MessageSquareText,
  Radar,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildExportFilename,
  DEFAULT_EXPORT_SECTIONS,
  downloadAnalyticsCsv,
  downloadAnalyticsPdf,
  type AnalyticsExportPayload,
  type ExportFormat,
  type ExportSectionsConfig,
} from "@/lib/analyticsExport";
import { HelpTip } from "@/components/HelpTip";
import { Spinner } from "@/components/Spinner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface AnalyticsExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payload: Omit<AnalyticsExportPayload, "reportTitle" | "stakeholderNotes">;
  initialFormat?: ExportFormat;
}

export function AnalyticsExportModal({
  open,
  onOpenChange,
  payload,
  initialFormat = "pdf",
}: AnalyticsExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [reportTitle, setReportTitle] = useState(
    () => `Campaign Performance Report — ${payload.campaignLabel}`,
  );
  const [stakeholderNotes, setStakeholderNotes] = useState("");
  const [sections, setSections] = useState<ExportSectionsConfig>(DEFAULT_EXPORT_SECTIONS);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (open) {
      setFormat(initialFormat);
      setReportTitle(`Campaign Performance Report — ${payload.campaignLabel}`);
    }
  }, [open, initialFormat, payload.campaignLabel]);

  const fullPayload: AnalyticsExportPayload = useMemo(
    () => ({
      ...payload,
      reportTitle: reportTitle.trim() || `Campaign Performance Report — ${payload.campaignLabel}`,
      stakeholderNotes,
    }),
    [payload, reportTitle, stakeholderNotes],
  );

  const selectedSectionCount = Object.values(sections).filter(Boolean).length;
  const previewFilename = useMemo(
    () => buildExportFilename(fullPayload, format),
    [fullPayload, format],
  );

  const toggleSection = (key: keyof ExportSectionsConfig) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = async (targetFormat: ExportFormat) => {
    if (selectedSectionCount === 0) {
      toast.error("Select at least one report section to export.");
      return;
    }

    setExporting(true);
    try {
      const filename =
        targetFormat === "csv"
          ? downloadAnalyticsCsv(fullPayload, sections)
          : await downloadAnalyticsPdf(fullPayload, sections);

      toast.success(`Exported ${targetFormat.toUpperCase()} stakeholder report (${filename}).`);
      onOpenChange(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Export failed";
      toast.error(`Unable to generate ${targetFormat.toUpperCase()} export: ${msg}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-lg font-semibold">
            <Download className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
            <span>Download Your Campaign Report</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-[var(--color-text-secondary)]">
            Save your campaign numbers, 30-day charts, and interested leads as a PDF or spreadsheet.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Format Selector */}
          <div className="space-y-1.5">
            <span className="block font-mono text-[11px] text-[var(--color-text-secondary)]">
              File Format
            </span>
            <div className="grid grid-cols-2 gap-2 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1">
              <button
                type="button"
                onClick={() => setFormat("pdf")}
                className={`flex items-center justify-center gap-2 rounded px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  format === "pdf"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] border border-[var(--color-cyan)]/40"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <FileText className="h-3.5 w-3.5 text-[var(--color-cyan)]" />
                <span>PDF Executive Report</span>
              </button>
              <button
                type="button"
                onClick={() => setFormat("csv")}
                className={`flex items-center justify-center gap-2 rounded px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  format === "csv"
                    ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] border border-[var(--color-success)]/40"
                    : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--color-success)]" />
                <span>CSV Spreadsheet</span>
              </button>
            </div>
          </div>

          {/* Report Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="export-report-title"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-text-secondary)]"
            >
              <span>Report Title</span>
              <HelpTip
                label="Report title"
                text="Type the headline you want printed at the top of your downloaded report."
              />
            </label>
            <div className="relative">
              <FileText
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <Input
                id="export-report-title"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="Campaign Performance Report"
                className="bg-[var(--color-bg-primary)] border-[var(--color-border-subtle)] pl-8"
              />
            </div>
          </div>

          {/* Stakeholder Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="export-stakeholder-notes"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-text-secondary)]"
            >
              <span>Notes (Optional)</span>
              <HelpTip
                label="Report notes"
                text="Add any short comments or takeaways you want saved inside this report."
              />
            </label>
            <div className="relative">
              <MessageSquareText
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <Textarea
                id="export-stakeholder-notes"
                value={stakeholderNotes}
                onChange={(e) => setStakeholderNotes(e.target.value)}
                rows={2}
                placeholder="Add any extra notes, goals, or next steps…"
                className="resize-none bg-[var(--color-bg-primary)] border-[var(--color-border-subtle)] pl-8 text-xs"
              />
            </div>
          </div>

          {/* Section Checkboxes */}
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-text-secondary)]">
              <span>Included Sections ({selectedSectionCount}/4)</span>
              <HelpTip
                label="Included sections"
                text="Check or uncheck boxes to pick which parts of your data go into the file."
              />
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  {
                    key: "executiveSummary",
                    label: "Summary & Email Funnel",
                    detail: `${payload.funnel.openRatePct.toFixed(1)}% open rate`,
                    icon: BarChart3,
                  },
                  {
                    key: "dailyTrend30",
                    label: "30-Day Daily Trend",
                    detail: `${payload.dailyTrend30.length} daily rows`,
                    icon: TrendingUp,
                  },
                  {
                    key: "insights",
                    label: "Alerts & Best Send Times",
                    detail: `${payload.anomalySummary.summaries.length} checked metrics`,
                    icon: Radar,
                  },
                  {
                    key: "leadActivity",
                    label: "Interested Leads List",
                    detail: `${payload.leads.length} leads`,
                    icon: Users,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <label
                    key={item.key}
                    className="flex items-start gap-2.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 px-3 py-2 cursor-pointer hover:border-[var(--color-cyan)]/35 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={sections[item.key]}
                      onChange={() => toggleSection(item.key)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-cyan)] rounded cursor-pointer"
                    />
                    <Icon
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-cyan)]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--color-text-primary)]">
                        {item.label}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                        {item.detail}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Scope Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 px-3 py-2 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            <span className="truncate">File: {previewFilename}</span>
            <span className="shrink-0">{payload.dataSource}</span>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleExport(format === "pdf" ? "csv" : "pdf")}
            disabled={exporting || selectedSectionCount === 0}
            className="whitespace-nowrap shrink-0"
          >
            {format === "pdf" ? (
              <>
                <FileSpreadsheet className="h-4 w-4" /> Quick CSV
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" /> Quick PDF
              </>
            )}
          </Button>
          <Button
            type="button"
            onClick={() => handleExport(format)}
            disabled={exporting || selectedSectionCount === 0}
            className="whitespace-nowrap shrink-0"
          >
            {exporting ? <Spinner /> : <Download className="h-4 w-4" />}
            Download {format.toUpperCase()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
