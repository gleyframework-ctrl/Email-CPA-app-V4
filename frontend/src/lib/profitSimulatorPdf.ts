import type {
  ComparisonMetric,
  ComparisonOverlayPoint,
  ForecastHorizonMonths,
  ProfitBaselineMetrics,
  ProfitSimAiResult,
  ProfitSimulatorInputs,
  RoiMilestoneSummary,
  ScalingTrajectoryPoint,
} from "@/lib/profitSimulator";

export interface ProfitSimulatorPdfPayload {
  generatedAt: string;
  inputs: ProfitSimulatorInputs;
  baseline: ProfitBaselineMetrics;
  horizonMonths: ForecastHorizonMonths;
  chartViewMode: "trajectory" | "compare";
  trajectoryData: ScalingTrajectoryPoint[];
  roiMilestones: RoiMilestoneSummary[];
  roiThresholdPct: number;
  roiAlertsEnabled: boolean;
  activeStrategyDatasets: number;
  activeStrategyPatterns: number;
  comparison?: {
    modelBLabel: string;
    modelBDescription: string;
    modelBInputs: ProfitSimulatorInputs;
    modelBBaseline: ProfitBaselineMetrics;
    compareMetric: ComparisonMetric;
    overlayData: ComparisonOverlayPoint[];
  };
  aiResult?: ProfitSimAiResult | null;
}

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${Math.round(val / 1_000).toLocaleString()}k`;
  return `$${Math.round(val).toLocaleString()}`;
}

function formatCompactPct(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10_000) return `${(val / 1_000).toFixed(1)}k%`;
  return `${Math.round(val).toLocaleString()}%`;
}

export async function downloadProfitSimulatorPdf(
  payload: ProfitSimulatorPdfPayload,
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
  doc.text("AGENT PROFIT SIMULATOR · VISUAL FORECAST REPORT", marginX, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15.5);
  doc.text("Scaling Economics & ROI Growth Summary", marginX, 19.5);

  doc.setTextColor(203, 213, 225);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  const modeLabel =
    payload.chartViewMode === "compare" && payload.comparison
      ? `Compare Scenarios (${payload.comparison.modelBLabel})`
      : "Scaling Trajectory";
  const contextLabel =
    payload.activeStrategyDatasets > 0
      ? `${payload.activeStrategyPatterns} Strategy Rules Linked`
      : "Baseline Math";
  doc.text(
    `${payload.horizonMonths}-Month Horizon  |  ${modeLabel}  |  ${contextLabel}  |  ${generatedLabel}`,
    marginX,
    27,
  );

  let cursorY = 41;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 18) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, marginX, cursorY);
    doc.setDrawColor(226, 232, 240);
    doc.setLineDashPattern([], 0);
    doc.line(marginX, cursorY + 2, pageWidth - marginX, cursorY + 2);
    cursorY += 6.5;
  };

  const getLastFinalY = (fallback: number) => {
    const withTable = doc as unknown as { lastAutoTable?: { finalY?: number } };
    return withTable.lastAutoTable?.finalY ?? fallback;
  };

  // 1. 4-Column Live KPI Summary Strip
  drawSectionHeading("1. Monthly Profit & Capacity Snapshot");

  const kpis = [
    {
      label: "TOTAL SALES / MO",
      value: `$${payload.baseline.grossRevenue.toLocaleString()}`,
      sub: `${payload.baseline.conversions} est. buyers`,
      accent: [15, 23, 42] as const,
    },
    {
      label: "PROFIT AFTER COSTS",
      value: `$${payload.baseline.netProfit.toLocaleString()}`,
      sub: `After $${payload.baseline.totalCost.toLocaleString()} cost`,
      accent: payload.baseline.netProfit >= 0 ? ([22, 163, 74] as const) : ([220, 38, 38] as const),
    },
    {
      label: "RETURN (ROI)",
      value: `${payload.baseline.roiPct.toLocaleString()}%`,
      sub: `Break-even ${payload.baseline.breakEvenCvrPct}% CVR`,
      accent: [180, 130, 14] as const,
    },
    {
      label: "ACCOUNTS NEEDED",
      value: `${payload.baseline.requiredInboxes} inboxes`,
      sub: `@${payload.inputs.inboxDailyCap}/day safe cap`,
      accent: [2, 132, 199] as const,
    },
  ];

  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  ensureSpace(24);
  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineDashPattern([], 0);
    doc.roundedRect(x, cursorY, kpiW, 19, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, cursorY + 5);

    doc.setFontSize(12);
    doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.text(kpi.value, x + 3, cursorY + 12);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, x + 3, cursorY + 16.5);
  });
  cursorY += 24;

  // 2. Vector Chart: Historical Ramp (-3M -> Now) & Projected Growth + ROI Trend Line
  const isCompare = payload.chartViewMode === "compare" && Boolean(payload.comparison);
  drawSectionHeading(
    isCompare
      ? `2. Historical Ramp & ${payload.horizonMonths}-Month Scenario Comparison Chart`
      : `2. Historical Ramp & ${payload.horizonMonths}-Month Profit + ROI Trend Chart`,
  );

  const chartBoxHeight = 72;
  ensureSpace(chartBoxHeight + 28);

  // Outer Chart Frame
  doc.setFillColor(250, 252, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([], 0);
  doc.roundedRect(marginX, cursorY, contentWidth, chartBoxHeight, 2, 2, "FD");

  const plotLeft = marginX + 18;
  const plotRight = marginX + contentWidth - 18;
  const plotTop = cursorY + 13;
  const plotBottom = cursorY + chartBoxHeight - 12;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  // Determine chart points and series
  const points =
    isCompare && payload.comparison
      ? payload.comparison.overlayData.map((pt) => ({
          label: pt.month,
          primary: pt.modelAValue,
          secondary: pt.modelBValue,
          roiPct: pt.roiTrendPct,
        }))
      : payload.trajectoryData.map((pt) => ({
          label: pt.month,
          primary: pt.baselineProfit,
          secondary: pt.optimizedProfit,
          roiPct: pt.roiTrendPct,
        }));

  const showRightRoiAxis = !(isCompare && payload.comparison?.compareMetric === "roi");
  const primaryLabel = isCompare ? "Model A · Live Simulator" : "Baseline Profit ($)";
  const secondaryLabel =
    isCompare && payload.comparison
      ? `Model B · ${payload.comparison.modelBLabel}`
      : "AI Context-Trained ($)";
  const leftIsPercent = isCompare && payload.comparison?.compareMetric === "roi";

  const leftValues = points.flatMap((p) => [p.primary, p.secondary]);
  const maxLeft = Math.max(10, ...leftValues) * 1.12;
  const maxRoi = Math.max(100, ...points.map((p) => p.roiPct)) * 1.15;

  const xAt = (idx: number) =>
    points.length <= 1 ? plotLeft : plotLeft + (idx / (points.length - 1)) * plotW;
  const yLeft = (val: number) => plotBottom - (Math.max(0, val) / maxLeft) * plotH;
  const yRight = (val: number) => plotBottom - (Math.max(0, val) / maxRoi) * plotH;

  // Shade historical window (-3M -> Now)
  const nowIdx = points.findIndex((p) => p.label === "Now");
  if (nowIdx > 0) {
    const nowX = xAt(nowIdx);
    doc.setFillColor(241, 245, 249);
    doc.rect(plotLeft, plotTop, nowX - plotLeft, plotH, "F");
  }

  // Horizontal Gridlines & Axis Ticks
  const gridSteps = 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  for (let i = 0; i <= gridSteps; i++) {
    const ratio = i / gridSteps;
    const gy = plotBottom - ratio * plotH;
    doc.setDrawColor(226, 232, 240);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.line(plotLeft, gy, plotRight, gy);

    const leftTickVal = ratio * maxLeft;
    doc.setTextColor(100, 116, 139);
    doc.text(
      leftIsPercent ? formatCompactPct(leftTickVal) : formatCompactMoney(leftTickVal),
      plotLeft - 2,
      gy + 1,
      { align: "right" },
    );

    if (showRightRoiAxis) {
      const rightTickVal = ratio * maxRoi;
      doc.setTextColor(22, 163, 74);
      doc.text(formatCompactPct(rightTickVal), plotRight + 2, gy + 1, { align: "left" });
    }
  }

  // Vertical "Now / Projected ->" divider
  if (nowIdx >= 0) {
    const nowX = xAt(nowIdx);
    doc.setDrawColor(100, 116, 139);
    doc.setLineDashPattern([1.8, 1.5], 0);
    doc.line(nowX, plotTop, nowX, plotBottom);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text("Historical", nowX - 2, plotTop + 3.5, { align: "right" });
    doc.text("Projected ->", nowX + 2, plotTop + 3.5, { align: "left" });
  }

  // Draw Primary Line (Cyan)
  doc.setLineDashPattern([], 0);
  doc.setDrawColor(6, 182, 212);
  doc.setLineWidth(0.75);
  for (let i = 0; i < points.length - 1; i++) {
    doc.line(xAt(i), yLeft(points[i].primary), xAt(i + 1), yLeft(points[i + 1].primary));
  }
  points.forEach((p, idx) => {
    doc.setFillColor(6, 182, 212);
    doc.circle(xAt(idx), yLeft(p.primary), 0.9, "F");
  });

  // Draw Secondary Line (Gold/Amber)
  doc.setDrawColor(217, 155, 12);
  doc.setLineWidth(0.85);
  for (let i = 0; i < points.length - 1; i++) {
    doc.line(xAt(i), yLeft(points[i].secondary), xAt(i + 1), yLeft(points[i + 1].secondary));
  }
  points.forEach((p, idx) => {
    doc.setFillColor(217, 155, 12);
    doc.circle(xAt(idx), yLeft(p.secondary), 0.95, "F");
  });

  // Draw Dashed ROI Growth Trend Line (Emerald Green on Right Axis)
  if (showRightRoiAxis) {
    doc.setDrawColor(22, 163, 74);
    doc.setLineWidth(0.75);
    doc.setLineDashPattern([2.2, 1.4], 0);
    for (let i = 0; i < points.length - 1; i++) {
      doc.line(xAt(i), yRight(points[i].roiPct), xAt(i + 1), yRight(points[i + 1].roiPct));
    }
    doc.setLineDashPattern([], 0);
    points.forEach((p, idx) => {
      doc.setFillColor(22, 163, 74);
      doc.circle(xAt(idx), yRight(p.roiPct), 0.85, "F");
    });
  }

  // X-Axis Labels
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  points.forEach((p, idx) => {
    doc.text(p.label, xAt(idx), plotBottom + 5, { align: "center" });
  });

  // Chart Legend Bar (Top inside chart box)
  const legendY = cursorY + 6.5;
  let legendX = marginX + 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);

  // Legend item 1
  doc.setFillColor(6, 182, 212);
  doc.circle(legendX + 1.5, legendY - 1, 1.1, "F");
  doc.setTextColor(30, 41, 59);
  doc.text(primaryLabel, legendX + 4.5, legendY);
  legendX += doc.getTextWidth(primaryLabel) + 11;

  // Legend item 2
  doc.setFillColor(217, 155, 12);
  doc.circle(legendX + 1.5, legendY - 1, 1.1, "F");
  doc.text(secondaryLabel, legendX + 4.5, legendY);
  legendX += doc.getTextWidth(secondaryLabel) + 11;

  if (showRightRoiAxis) {
    doc.setDrawColor(22, 163, 74);
    doc.setLineWidth(0.8);
    doc.setLineDashPattern([1.6, 1.1], 0);
    doc.line(legendX, legendY - 1, legendX + 5, legendY - 1);
    doc.setLineDashPattern([], 0);
    doc.setTextColor(22, 163, 74);
    doc.text("ROI Growth Trend (%) [Right Axis]", legendX + 7, legendY);
  }

  doc.setLineWidth(0.2);
  cursorY += chartBoxHeight + 5;

  // 3. 6 / 12 / 24-Month ROI Growth Milestone Cards
  const milestoneGap = 3.5;
  const milestoneW = (contentWidth - milestoneGap * 2) / 3;
  ensureSpace(19);
  payload.roiMilestones.forEach((m, idx) => {
    const mx = marginX + idx * (milestoneW + milestoneGap);
    const active = m.horizonMonths === payload.horizonMonths;
    doc.setFillColor(active ? 240 : 248, active ? 253 : 250, active ? 244 : 252);
    doc.setDrawColor(active ? 34 : 226, active ? 197 : 232, active ? 94 : 240);
    doc.roundedRect(mx, cursorY, milestoneW, 15, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${m.label.toUpperCase()} ROI`, mx + 3, cursorY + 5);

    doc.setTextColor(22, 163, 74);
    const deltaStr = `${m.roiDeltaFromNowPct >= 0 ? "+" : ""}${m.roiDeltaFromNowPct.toLocaleString()}%`;
    doc.text(deltaStr, mx + milestoneW - 3, cursorY + 5, { align: "right" });

    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${m.roiPct.toLocaleString()}%`, mx + 3, cursorY + 11.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(180, 130, 14);
    doc.text(`$${m.netProfit.toLocaleString()}/mo`, mx + milestoneW - 3, cursorY + 11.5, {
      align: "right",
    });
  });
  cursorY += 21;

  // 4. Simulation Inputs & Funnel Breakdown Table
  drawSectionHeading("3. Scaling Variables & Funnel Economics");

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [["Input Parameter", "Active Value", "Funnel & Guardrail Context", "Value"]],
    body: [
      [
        "Money per Sale (CPA)",
        `$${payload.inputs.cpaPayout.toLocaleString()}`,
        "Projected Monthly Opens",
        payload.baseline.opens.toLocaleString(),
      ],
      [
        "Extra Upsell Bonus (LTV)",
        `$${payload.inputs.upsellLtv.toLocaleString()}`,
        "Projected Monthly Clicks",
        payload.baseline.clicks.toLocaleString(),
      ],
      [
        "Monthly Email Volume",
        `${payload.inputs.monthlyVolume.toLocaleString()} sends`,
        "Estimated Buyers / Mo",
        String(payload.baseline.conversions),
      ],
      [
        "Open / Click / Buyer Rate",
        `${payload.inputs.openRatePct}% / ${payload.inputs.ctrPct}% / ${payload.inputs.cvrPct}%`,
        "Monthly Infrastructure Cost",
        `$${payload.baseline.totalCost.toLocaleString()}`,
      ],
      [
        "Cost / 1K Sends & Daily Cap",
        `$${payload.inputs.costPerThousand} / ${payload.inputs.inboxDailyCap}/day`,
        "ROI Alert Goal",
        `${payload.roiThresholdPct.toLocaleString()}% (${payload.roiAlertsEnabled ? "Armed" : "Muted"})`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
    bodyStyles: { fontSize: 8.2, textColor: [30, 41, 59] },
    columnStyles: {
      0: { fontStyle: "bold" },
      2: { fontStyle: "bold" },
    },
  });
  cursorY = getLastFinalY(cursorY) + 8;

  // 5. Compare Scenarios Table (when provided)
  if (payload.comparison) {
    drawSectionHeading(`4. Scenario Comparison · Model A vs ${payload.comparison.modelBLabel}`);
    const deltaProfit = payload.comparison.modelBBaseline.netProfit - payload.baseline.netProfit;
    const deltaRev = payload.comparison.modelBBaseline.grossRevenue - payload.baseline.grossRevenue;
    const deltaRoi = payload.comparison.modelBBaseline.roiPct - payload.baseline.roiPct;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [
        [
          "Metric",
          "Model A (Live Simulator)",
          `Model B (${payload.comparison.modelBLabel})`,
          "Delta (B - A)",
        ],
      ],
      body: [
        [
          "Monthly Net Profit",
          `$${payload.baseline.netProfit.toLocaleString()}`,
          `$${payload.comparison.modelBBaseline.netProfit.toLocaleString()}`,
          `${deltaProfit >= 0 ? "+" : ""}$${deltaProfit.toLocaleString()}`,
        ],
        [
          "Monthly Gross Revenue",
          `$${payload.baseline.grossRevenue.toLocaleString()}`,
          `$${payload.comparison.modelBBaseline.grossRevenue.toLocaleString()}`,
          `${deltaRev >= 0 ? "+" : ""}$${deltaRev.toLocaleString()}`,
        ],
        [
          "Projected ROI",
          `${payload.baseline.roiPct.toLocaleString()}%`,
          `${payload.comparison.modelBBaseline.roiPct.toLocaleString()}%`,
          `${deltaRoi >= 0 ? "+" : ""}${deltaRoi.toLocaleString()}%`,
        ],
        [
          "Required Inboxes",
          `${payload.baseline.requiredInboxes} inboxes`,
          `${payload.comparison.modelBBaseline.requiredInboxes} inboxes`,
          `${payload.comparison.modelBBaseline.requiredInboxes - payload.baseline.requiredInboxes >= 0 ? "+" : ""}${payload.comparison.modelBBaseline.requiredInboxes - payload.baseline.requiredInboxes}`,
        ],
      ],
      theme: "grid",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
      bodyStyles: { fontSize: 8.2, textColor: [30, 41, 59] },
      columnStyles: { 0: { fontStyle: "bold" } },
    });
    cursorY = getLastFinalY(cursorY) + 8;
  }

  // 6. Optional AI "What-If" Forecast Section
  if (payload.aiResult) {
    const sectionNum = payload.comparison ? 5 : 4;
    drawSectionHeading(`${sectionNum}. AI "What-If" Scaling Scenarios (${payload.aiResult.model})`);

    const verdictLines = doc.splitTextToSize(payload.aiResult.executiveVerdict, contentWidth - 8);
    const boxH = Math.max(16, verdictLines.length * 4.2 + 9);
    ensureSpace(boxH + 6);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, cursorY, contentWidth, boxH, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(2, 132, 199);
    doc.text(
      `EXECUTIVE VERDICT · READINESS ${payload.aiResult.readinessScore}/100`,
      marginX + 4,
      cursorY + 5,
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(verdictLines, marginX + 4, cursorY + 10);
    cursorY += boxH + 5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [["Scenario", "Horizon", "Net Profit", "ROI", "Key Driver"]],
      body: payload.aiResult.scenarios.map((s) => [
        s.name,
        s.horizonLabel,
        `$${Math.round(s.projectedNetProfit).toLocaleString()}`,
        `${Math.round(s.projectedRoiPct)}%`,
        s.keyDriver,
      ]),
      theme: "striped",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59] },
      columnStyles: { 0: { fontStyle: "bold" } },
    });
  }

  // Footer across every page
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Income Engine · Agent Profit Simulator Report · Page ${page} of ${totalPages}`,
      marginX,
      pageHeight - 8,
    );
  }

  const dateStamp = payload.generatedAt.slice(0, 10) || new Date().toISOString().slice(0, 10);
  const filename = `profit-simulator-report-${payload.horizonMonths}m-${dateStamp}.pdf`;
  doc.save(filename);
  return filename;
}
