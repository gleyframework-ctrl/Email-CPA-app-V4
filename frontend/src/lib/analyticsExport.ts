import type { AnomalyEvaluationResult, DailyMetricSample } from "@/lib/anomalyDetection";
import type { OptimalSendRecommendation } from "@/lib/optimalSendTime";

export type ExportFormat = "pdf" | "csv";

export interface ExportSectionsConfig {
  executiveSummary: boolean;
  dailyTrend30: boolean;
  insights: boolean;
  leadActivity: boolean;
}

export interface ExportLeadRow {
  email: string;
  opens: number;
  clicks: number;
  replies: number;
  latest: string;
  isHot: boolean;
  isAutoPaused: boolean;
}

export interface AnalyticsExportPayload {
  reportTitle: string;
  stakeholderNotes: string;
  campaignId: string;
  campaignLabel: string;
  dataSource: "Live Campaign" | "Representative Baseline";
  generatedAt: string;
  recommendation: {
    title: string;
    text: string;
  };
  funnel: {
    sent: number;
    delivered: number;
    uniqueOpened: number;
    uniqueClicked: number;
    uniqueReplied: number;
    totalOpens: number;
    totalClicks: number;
    totalReplies: number;
    deliveryRatePct: number;
    openRatePct: number;
    clickIntentPct: number;
    ctor30Pct: number;
    replyRatePct: number;
  };
  peakDay: {
    label: string;
    opens: number;
    clicks: number;
  };
  dailyTrend30: DailyMetricSample[];
  anomalySummary: AnomalyEvaluationResult;
  optimalSendWindow: OptimalSendRecommendation;
  leads: ExportLeadRow[];
}

export const DEFAULT_EXPORT_SECTIONS: ExportSectionsConfig = {
  executiveSummary: true,
  dailyTrend30: true,
  insights: true,
  leadActivity: true,
};

export function slugifyFilenamePart(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "campaign-analytics";
}

export function buildExportFilename(payload: AnalyticsExportPayload, format: ExportFormat): string {
  const slug = slugifyFilenamePart(payload.campaignId.trim() || payload.campaignLabel);
  const dateStamp = payload.generatedAt.slice(0, 10) || new Date().toISOString().slice(0, 10);
  return `analytics-${slug}-${dateStamp}.${format}`;
}

function sanitizeFormulaCell(value: string): string {
  if (/^[=+@\t\r]/.test(value)) {
    return `'${value}`;
  }
  if (value.startsWith("-") && !/^-\d+(\.\d+)?%?$/.test(value.trim())) {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(raw: string | number | boolean): string {
  const str = sanitizeFormulaCell(String(raw ?? ""));
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(cells: Array<string | number | boolean>): string {
  return cells.map(escapeCsvCell).join(",");
}

export function buildAnalyticsCsv(
  payload: AnalyticsExportPayload,
  sections: ExportSectionsConfig,
): string {
  const lines: string[] = [];
  const generatedLabel = new Date(payload.generatedAt).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  lines.push(csvRow(["Report Title", payload.reportTitle]));
  lines.push(csvRow(["Campaign", payload.campaignLabel]));
  lines.push(csvRow(["Data Source", payload.dataSource]));
  lines.push(csvRow(["Generated At", generatedLabel]));
  if (payload.stakeholderNotes.trim()) {
    lines.push(csvRow(["Stakeholder Notes", payload.stakeholderNotes.trim()]));
  }
  lines.push("");

  if (sections.executiveSummary) {
    lines.push(csvRow(["SECTION: EXECUTIVE SUMMARY & FUNNEL CONVERSION"]));
    lines.push(csvRow(["Metric", "Value", "Notes"]));
    lines.push(csvRow(["Sent", payload.funnel.sent, "Total campaign dispatches"]));
    lines.push(
      csvRow([
        "Delivered",
        payload.funnel.delivered,
        `${payload.funnel.deliveryRatePct}% delivery rate`,
      ]),
    );
    lines.push(
      csvRow([
        "Unique Opened",
        payload.funnel.uniqueOpened,
        `${payload.funnel.openRatePct.toFixed(1)}% open rate (${payload.funnel.totalOpens} total opens)`,
      ]),
    );
    lines.push(
      csvRow([
        "Unique Clicked",
        payload.funnel.uniqueClicked,
        `${payload.funnel.clickIntentPct.toFixed(1)}% click intent (${payload.funnel.totalClicks} total clicks)`,
      ]),
    );
    lines.push(
      csvRow([
        "Unique Replied",
        payload.funnel.uniqueReplied,
        `${payload.funnel.replyRatePct.toFixed(1)}% reply rate (${payload.funnel.totalReplies} total replies)`,
      ]),
    );
    lines.push(
      csvRow(["30-Day Click-to-Open Rate (CTOR)", `${payload.funnel.ctor30Pct}%`, "30-day window"]),
    );
    lines.push(
      csvRow([
        "30-Day Peak Engagement Day",
        payload.peakDay.label,
        `${payload.peakDay.opens} opens / ${payload.peakDay.clicks} clicks`,
      ]),
    );
    lines.push(
      csvRow([
        "Recommended Next Action",
        payload.recommendation.title,
        payload.recommendation.text,
      ]),
    );
    lines.push("");
  }

  if (sections.dailyTrend30) {
    lines.push(csvRow(["SECTION: 30-DAY DAILY PERFORMANCE TREND"]));
    lines.push(csvRow(["Date", "Day Label", "Email Opens", "Email Clicks", "Click-to-Open %"]));
    for (const day of payload.dailyTrend30) {
      lines.push(csvRow([day.dateKey, day.label, day.opens, day.clicks, `${day.ctor}%`]));
    }
    lines.push("");
  }

  if (sections.insights) {
    lines.push(csvRow(["SECTION: ANOMALY DETECTION (30-DAY ROLLING BASELINE)"]));
    lines.push(
      csvRow([
        "Metric",
        "Current Day",
        "30-Day Rolling Avg",
        "Delta vs Avg",
        "Std Dev",
        "Z-Score",
        "Status",
      ]),
    );
    for (const item of payload.anomalySummary.summaries) {
      const unit = item.unit === "%" ? "%" : "";
      lines.push(
        csvRow([
          item.label,
          `${item.currentValue}${unit}`,
          `${item.rollingAvg30}${unit}`,
          `${item.deltaPct > 0 ? `+${item.deltaPct}` : item.deltaPct}%`,
          item.stdDev30,
          item.zScore > 0 ? `+${item.zScore}` : item.zScore,
          item.status,
        ]),
      );
    }
    lines.push("");

    lines.push(csvRow(["SECTION: OPTIMAL SEND TIME INSIGHT"]));
    lines.push(csvRow(["Parameter", "Recommendation"]));
    lines.push(
      csvRow([
        "Best Trigger Window",
        `${payload.optimalSendWindow.windowStartTime} - ${payload.optimalSendWindow.windowEndTime} (${payload.optimalSendWindow.timezoneName})`,
      ]),
    );
    lines.push(csvRow(["Peak Hour", payload.optimalSendWindow.peakHourLabel]));
    lines.push(csvRow(["Top Converting Day", payload.optimalSendWindow.bestWeekday]));
    lines.push(
      csvRow(["Expected Engagement Lift", `+${payload.optimalSendWindow.liftPct}% vs baseline`]),
    );
    lines.push(csvRow(["Confidence", payload.optimalSendWindow.confidence]));
    lines.push("");
  }

  if (sections.leadActivity) {
    lines.push(csvRow(["SECTION: ENGAGED LEAD ACTIVITY"]));
    lines.push(
      csvRow(["Lead Email", "Opens", "Clicks", "Replies", "Lead Status", "Latest Signal"]),
    );
    for (const lead of payload.leads) {
      const status = lead.isAutoPaused
        ? "Auto-Paused (Replied)"
        : lead.isHot
          ? "Hot Lead"
          : "Engaged";
      lines.push(
        csvRow([
          lead.email,
          lead.opens,
          lead.clicks,
          lead.replies,
          status,
          lead.latest ? new Date(lead.latest).toLocaleString("en-US") : "Just now",
        ]),
      );
    }
    lines.push("");
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadAnalyticsCsv(
  payload: AnalyticsExportPayload,
  sections: ExportSectionsConfig,
): string {
  const csv = buildAnalyticsCsv(payload, sections);
  const filename = buildExportFilename(payload, "csv");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export async function downloadAnalyticsPdf(
  payload: AnalyticsExportPayload,
  sections: ExportSectionsConfig,
): Promise<string> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const generatedLabel = new Date(payload.generatedAt).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  // Top Header Band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, "F");

  doc.setTextColor(56, 189, 248);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("STAKEHOLDER PERFORMANCE REPORT", marginX, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  const titleLines = doc.splitTextToSize(
    payload.reportTitle.trim() || "Campaign Performance Report",
    contentWidth,
  );
  doc.text(titleLines[0] ?? "Campaign Performance Report", marginX, 19);

  doc.setTextColor(203, 213, 225);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `${payload.campaignLabel}  |  ${payload.dataSource}  |  Generated ${generatedLabel}`,
    marginX,
    27,
  );

  let cursorY = 42;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 18) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(title, marginX, cursorY);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, cursorY + 2, pageWidth - marginX, cursorY + 2);
    cursorY += 7;
  };

  const getLastFinalY = (fallback: number) => {
    const withTable = doc as unknown as { lastAutoTable?: { finalY?: number } };
    return withTable.lastAutoTable?.finalY ?? fallback;
  };

  if (payload.stakeholderNotes.trim()) {
    const noteLines = doc.splitTextToSize(payload.stakeholderNotes.trim(), contentWidth - 8);
    const boxHeight = Math.max(14, noteLines.length * 4.5 + 8);
    ensureSpace(boxHeight + 6);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, cursorY, contentWidth, boxHeight, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text("STAKEHOLDER SUMMARY NOTE", marginX + 4, cursorY + 5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(noteLines, marginX + 4, cursorY + 10);
    cursorY += boxHeight + 7;
  }

  if (sections.executiveSummary) {
    drawSectionHeading("1. Executive Summary & Conversion Funnel");

    // 4-Column KPI Strip
    const kpis = [
      { label: "SENT", value: payload.funnel.sent.toLocaleString() },
      { label: "OPEN RATE", value: `${payload.funnel.openRatePct.toFixed(1)}%` },
      { label: "30D CTOR", value: `${payload.funnel.ctor30Pct}%` },
      { label: "REPLY RATE", value: `${payload.funnel.replyRatePct.toFixed(1)}%` },
    ];
    const gap = 3;
    const cardW = (contentWidth - gap * 3) / 4;
    ensureSpace(22);
    kpis.forEach((kpi, idx) => {
      const x = marginX + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, cursorY, cardW, 17, 1.5, 1.5, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(kpi.label, x + 3.5, cursorY + 5.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(kpi.value, x + 3.5, cursorY + 13);
    });
    cursorY += 22;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [["Funnel Stage", "Count", "Conversion / Context"]],
      body: [
        ["Dispatched (Sent)", payload.funnel.sent.toLocaleString(), "100% baseline"],
        [
          "Delivered",
          payload.funnel.delivered.toLocaleString(),
          `${payload.funnel.deliveryRatePct}% delivery rate`,
        ],
        [
          "Unique Opens",
          payload.funnel.uniqueOpened.toLocaleString(),
          `${payload.funnel.openRatePct.toFixed(1)}% open rate (${payload.funnel.totalOpens} total events)`,
        ],
        [
          "Unique Clicks",
          payload.funnel.uniqueClicked.toLocaleString(),
          `${payload.funnel.clickIntentPct.toFixed(1)}% click intent (${payload.funnel.totalClicks} total events)`,
        ],
        [
          "Unique Replies",
          payload.funnel.uniqueReplied.toLocaleString(),
          `${payload.funnel.replyRatePct.toFixed(1)}% reply rate (${payload.funnel.totalReplies} total replies)`,
        ],
        ["Next Step Guidance", payload.recommendation.title, payload.recommendation.text],
      ],
      theme: "grid",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 46, fontStyle: "bold" },
        1: { cellWidth: 34 },
      },
    });
    cursorY = getLastFinalY(cursorY) + 9;
  }

  if (sections.insights) {
    drawSectionHeading("2. Anomaly Detection & Optimal Send Time");

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [["Monitored Metric", "Latest Day", "30d Rolling Avg", "Delta", "Z-Score", "Status"]],
      body: payload.anomalySummary.summaries.map((item) => {
        const unit = item.unit === "%" ? "%" : "";
        return [
          item.label,
          `${item.currentValue}${unit}`,
          `${item.rollingAvg30}${unit}`,
          `${item.deltaPct > 0 ? `+${item.deltaPct}` : item.deltaPct}%`,
          item.zScore > 0 ? `+${item.zScore}` : String(item.zScore),
          item.status.toUpperCase(),
        ];
      }),
      theme: "grid",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    });
    cursorY = getLastFinalY(cursorY) + 5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [["Optimal Trigger Window", "Peak Hour", "Top Weekday", "Expected Lift", "Confidence"]],
      body: [
        [
          `${payload.optimalSendWindow.windowStartTime} - ${payload.optimalSendWindow.windowEndTime} (${payload.optimalSendWindow.timezoneName})`,
          payload.optimalSendWindow.peakHourLabel,
          payload.optimalSendWindow.bestWeekday,
          `+${payload.optimalSendWindow.liftPct}%`,
          payload.optimalSendWindow.confidence,
        ],
      ],
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    });
    cursorY = getLastFinalY(cursorY) + 9;
  }

  if (sections.dailyTrend30) {
    drawSectionHeading("3. 30-Day Daily Performance Trend");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [["Date", "Day", "Email Opens", "Email Clicks", "Click-to-Open %"]],
      body: payload.dailyTrend30.map((day) => [
        day.dateKey,
        day.label,
        day.opens,
        day.clicks,
        `${day.ctor}%`,
      ]),
      theme: "striped",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    cursorY = getLastFinalY(cursorY) + 9;
  }

  if (sections.leadActivity) {
    drawSectionHeading(`4. Engaged Lead Activity (${payload.leads.length} leads)`);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [["Lead Email", "Opens", "Clicks", "Replies", "Status", "Latest Signal"]],
      body:
        payload.leads.length > 0
          ? payload.leads.map((lead) => [
              lead.email,
              lead.opens,
              lead.clicks,
              lead.replies,
              lead.isAutoPaused ? "Auto-Paused" : lead.isHot ? "Hot Lead" : "Engaged",
              lead.latest ? new Date(lead.latest).toLocaleString("en-US") : "Just now",
            ])
          : [["No tracking events recorded yet", "-", "-", "-", "-", "-"]],
      theme: "striped",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  // Page footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Income Engine · Stakeholder Analytics Report · Page ${page} of ${totalPages}`,
      marginX,
      pageHeight - 8,
    );
  }

  const filename = buildExportFilename(payload, "pdf");
  doc.save(filename);
  return filename;
}
