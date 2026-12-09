import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Bell,
  BellOff,
  BookmarkCheck,
  Bot,
  Brain,
  Calculator,
  CalendarClock,
  Camera,
  CircleDollarSign,
  Coins,
  Compass,
  DollarSign,
  FileDown,
  Gift,
  GitCompareArrows,
  Inbox,
  Layers,
  Loader2,
  MailOpen,
  MessageSquareText,
  MousePointerClick,
  Percent,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DataChart, type DataChartSeries } from "@/components/DataChart";
import { HelpTip } from "@/components/HelpTip";
import {
  ProfitSimulatorWalkthroughModal,
  type WalkthroughStep,
} from "@/components/ProfitSimulatorWalkthroughModal";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { SkeletonContent } from "@/components/SkeletonContent";
import { StatusBadge } from "@/components/StatusBadge";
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
import { appendActivityLog } from "@/lib/activityLog";
import { appendLearningLog } from "@/lib/agentIntelligence";
import {
  buildComparisonOverlayData,
  buildRoiGrowthMilestones,
  buildScalingTrajectory,
  calculateSimulationBaseline,
  clearProfitSimulatorDraft,
  COMPARISON_PRESETS,
  DEFAULT_ROI_ALERT_THRESHOLD_PCT,
  DEFAULT_SIMULATOR_INPUTS,
  extractBenchmarksFromContexts,
  loadProfitSimulatorDraft,
  requestAiProfitSimulation,
  saveProfitSimulatorDraft,
  WHAT_IF_PRESETS,
  type ComparisonMetric,
  type ComparisonScenarioId,
  type ForecastHorizonMonths,
  type ProfitSimAiResult,
  type ProfitSimulatorInputs,
} from "@/lib/profitSimulator";
import { downloadProfitSimulatorPdf } from "@/lib/profitSimulatorPdf";
import {
  buildActiveStrategySummary,
  getTrainingContexts,
  subscribeStrategyTrainer,
  type TrainingContextEntry,
} from "@/lib/strategyTrainer";
import { cn } from "@/lib/utils";

export interface AgentProfitSimulatorProps {
  initialCpaPayout?: number;
  onApplyMissionPrompt?: (prompt: string) => void;
  className?: string;
}

const TRAJECTORY_SERIES: DataChartSeries[] = [
  {
    key: "baselineProfit",
    label: "Baseline Profit ($)",
    color: "cyan",
    kind: "area",
    yAxisId: "left",
  },
  {
    key: "optimizedProfit",
    label: "AI Context-Trained ($)",
    color: "gold",
    kind: "area",
    yAxisId: "left",
  },
  {
    key: "roiTrendPct",
    label: "ROI Growth Trend (%)",
    color: "success",
    kind: "line",
    dashed: true,
    yAxisId: "right",
  },
];

function getPresetIcon(presetId: string) {
  switch (presetId) {
    case "scale_3x":
      return TrendingUp;
    case "cro_lift":
      return MousePointerClick;
    case "high_ticket":
      return CircleDollarSign;
    case "deliverability_shield":
      return ShieldCheck;
    default:
      return Sparkles;
  }
}

export function AgentProfitSimulator({
  initialCpaPayout,
  onApplyMissionPrompt,
  className,
}: AgentProfitSimulatorProps) {
  const [initialDraft] = useState(() => loadProfitSimulatorDraft());

  const [inputs, setInputs] = useState<ProfitSimulatorInputs>(
    () =>
      initialDraft?.inputs ?? {
        ...DEFAULT_SIMULATOR_INPUTS,
        cpaPayout: initialCpaPayout && initialCpaPayout > 0 ? initialCpaPayout : 5,
      },
  );
  const [contexts, setContexts] = useState<TrainingContextEntry[]>(() => getTrainingContexts());
  const [whatIfPrompt, setWhatIfPrompt] = useState(
    () => initialDraft?.whatIfPrompt ?? WHAT_IF_PRESETS[0].prompt,
  );
  const [isSimulating, setIsSimulating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<ProfitSimAiResult | null>(
    () => initialDraft?.aiResult ?? null,
  );

  // ROI threshold notification trigger state
  const [roiThresholdPct, setRoiThresholdPct] = useState<number>(
    () => initialDraft?.roiThresholdPct ?? DEFAULT_ROI_ALERT_THRESHOLD_PCT,
  );
  const [roiAlertsEnabled, setRoiAlertsEnabled] = useState<boolean>(
    () => initialDraft?.roiAlertsEnabled ?? true,
  );

  // Compare Scenarios & Horizon state
  const [chartViewMode, setChartViewMode] = useState<"trajectory" | "compare">(
    () => initialDraft?.chartViewMode ?? "trajectory",
  );
  const [horizonMonths, setHorizonMonths] = useState<ForecastHorizonMonths>(
    () => initialDraft?.horizonMonths ?? 12,
  );
  const [compareScenarioId, setCompareScenarioId] = useState<ComparisonScenarioId>(
    () => initialDraft?.compareScenarioId ?? "high_ticket",
  );
  const [compareMetric, setCompareMetric] = useState<ComparisonMetric>(
    () => initialDraft?.compareMetric ?? "profit",
  );
  const [snapshotInputs, setSnapshotInputs] = useState<ProfitSimulatorInputs | null>(
    () => initialDraft?.snapshotInputs ?? null,
  );
  const [customModelBInputs, setCustomModelBInputs] = useState<ProfitSimulatorInputs>(
    () =>
      initialDraft?.customModelBInputs ?? {
        ...DEFAULT_SIMULATOR_INPUTS,
        cpaPayout: 2400,
        cvrPct: 4.5,
      },
  );
  const [customModelBLabel, setCustomModelBLabel] = useState<string>(
    () => initialDraft?.customModelBLabel ?? "Custom Model B",
  );
  const [isWalkthroughOpen, setIsWalkthroughOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

  // Local storage Draft persistence state
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(() => Boolean(initialDraft));
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(
    () => initialDraft?.savedAt ?? null,
  );
  const isFirstDraftRenderRef = useRef(true);
  const suppressNextDraftSaveRef = useRef(false);

  // Walkthrough target refs (one per highlighted simulator component)
  const slidersSectionRef = useRef<HTMLDivElement | null>(null);
  const roiAlertSectionRef = useRef<HTMLDivElement | null>(null);
  const kpisSectionRef = useRef<HTMLDivElement | null>(null);
  const chartSectionRef = useRef<HTMLDivElement | null>(null);
  const aiEngineSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setContexts(getTrainingContexts());
    return subscribeStrategyTrainer(() => {
      setContexts(getTrainingContexts());
    });
  }, []);

  // Notify once if a saved Draft was resumed from local storage
  useEffect(() => {
    if (!initialDraft) return;
    toast.info("Resumed your saved simulator Draft.", { duration: 3000 });
  }, [initialDraft]);

  // Automatically persist simulation state as a Draft in localStorage
  useEffect(() => {
    if (isFirstDraftRenderRef.current) {
      isFirstDraftRenderRef.current = false;
      return;
    }
    if (suppressNextDraftSaveRef.current) {
      suppressNextDraftSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      const saved = saveProfitSimulatorDraft({
        inputs,
        whatIfPrompt,
        roiThresholdPct,
        roiAlertsEnabled,
        chartViewMode,
        horizonMonths,
        compareScenarioId,
        compareMetric,
        snapshotInputs,
        customModelBInputs,
        customModelBLabel,
        aiResult,
      });
      if (saved) {
        setHasSavedDraft(true);
        setDraftSavedAt(saved.savedAt);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    inputs,
    whatIfPrompt,
    roiThresholdPct,
    roiAlertsEnabled,
    chartViewMode,
    horizonMonths,
    compareScenarioId,
    compareMetric,
    snapshotInputs,
    customModelBInputs,
    customModelBLabel,
    aiResult,
  ]);

  // Auto-launch the guided tour once for first-time visitors
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (window.localStorage.getItem("ie_profit_sim_walkthrough_seen_v1") === "1") {
        return;
      }
      const timer = window.setTimeout(() => {
        setIsWalkthroughOpen(true);
      }, 350);
      return () => window.clearTimeout(timer);
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const strategySummary = useMemo(() => buildActiveStrategySummary(contexts), [contexts]);
  const baseline = useMemo(() => calculateSimulationBaseline(inputs), [inputs]);
  const trajectoryData = useMemo(
    () => buildScalingTrajectory(inputs, baseline, strategySummary.totalPatterns, horizonMonths),
    [inputs, baseline, strategySummary.totalPatterns, horizonMonths],
  );
  const roiMilestones = useMemo(
    () => buildRoiGrowthMilestones(inputs, baseline, strategySummary.totalPatterns),
    [inputs, baseline, strategySummary.totalPatterns],
  );

  // Resolve Model B inputs & label for Compare Scenarios
  const modelBResolved = useMemo(() => {
    if (compareScenarioId === "snapshot") {
      return {
        label: "Captured Snapshot",
        description: "Frozen snapshot of your earlier Model A inputs.",
        inputs: snapshotInputs ?? inputs,
      };
    }
    if (compareScenarioId === "custom") {
      return {
        label: customModelBLabel,
        description: "Custom Model B override parameters.",
        inputs: customModelBInputs,
      };
    }
    const preset =
      COMPARISON_PRESETS.find((p) => p.id === compareScenarioId) ?? COMPARISON_PRESETS[0];
    return {
      label: preset.label,
      description: preset.description,
      inputs: preset.apply(inputs, contexts),
    };
  }, [compareScenarioId, contexts, customModelBInputs, customModelBLabel, inputs, snapshotInputs]);

  const modelBBaseline = useMemo(
    () => calculateSimulationBaseline(modelBResolved.inputs),
    [modelBResolved.inputs],
  );

  const comparisonOverlayData = useMemo(
    () =>
      buildComparisonOverlayData(
        inputs,
        baseline,
        modelBResolved.inputs,
        modelBBaseline,
        strategySummary.totalPatterns,
        compareMetric,
        horizonMonths,
      ),
    [
      inputs,
      baseline,
      modelBResolved.inputs,
      modelBBaseline,
      strategySummary.totalPatterns,
      compareMetric,
      horizonMonths,
    ],
  );

  const comparisonSeries = useMemo<DataChartSeries[]>(() => {
    const baseSeries: DataChartSeries[] = [
      {
        key: "modelAValue",
        label: "Model A · Live Simulator",
        color: "cyan",
        kind: "area",
        yAxisId: "left",
      },
      {
        key: "modelBValue",
        label: `Model B · ${modelBResolved.label}`,
        color: "gold",
        kind: "area",
        yAxisId: "left",
      },
    ];

    if (compareMetric !== "roi") {
      baseSeries.push({
        key: "roiTrendPct",
        label: "ROI Growth Trend (%)",
        color: "success",
        kind: "line",
        dashed: true,
        yAxisId: "right",
      });
    }

    return baseSeries;
  }, [compareMetric, modelBResolved.label]);

  const isAboveThreshold = baseline.roiPct >= roiThresholdPct;
  const wasAboveThresholdRef = useRef<boolean>(isAboveThreshold);

  useEffect(() => {
    if (!roiAlertsEnabled) {
      wasAboveThresholdRef.current = isAboveThreshold;
      return;
    }

    if (isAboveThreshold && !wasAboveThresholdRef.current) {
      toast.success(
        `ROI Alert: Projected ${baseline.roiPct.toLocaleString()}% ROI exceeded ${roiThresholdPct.toLocaleString()}% threshold`,
        {
          description: `Est. Net Profit $${baseline.netProfit.toLocaleString()}/mo across ${baseline.conversions} conversions.`,
        },
      );
      appendActivityLog({
        source: "agent_mission",
        title: "Profit Simulator ROI Threshold Exceeded",
        method: "SIM",
        endpoint: "profit_simulator",
        outcome: "success",
        summary: `Projected ROI (${baseline.roiPct.toLocaleString()}%) crossed ${roiThresholdPct.toLocaleString()}% target.`,
        details: {
          projected_roi_pct: baseline.roiPct,
          threshold_pct: roiThresholdPct,
          net_profit: baseline.netProfit,
        },
      });
    }

    wasAboveThresholdRef.current = isAboveThreshold;
  }, [
    baseline.conversions,
    baseline.netProfit,
    baseline.roiPct,
    isAboveThreshold,
    roiAlertsEnabled,
    roiThresholdPct,
  ]);

  const updateField = <K extends keyof ProfitSimulatorInputs>(
    key: K,
    value: ProfitSimulatorInputs[K],
  ) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
  };

  const updateModelBField = <K extends keyof ProfitSimulatorInputs>(
    key: K,
    value: ProfitSimulatorInputs[K],
  ) => {
    setCustomModelBInputs((prev) => ({
      ...(compareScenarioId === "custom" ? prev : modelBResolved.inputs),
      [key]: value,
    }));
    setCustomModelBLabel("Custom Model B");
    setCompareScenarioId("custom");
  };

  const handleSnapshotModelA = () => {
    setSnapshotInputs({ ...inputs });
    setCompareScenarioId("snapshot");
    setChartViewMode("compare");
    toast.success("Captured Model A snapshot as Model B for side-by-side comparison.");
  };

  const handlePromoteModelB = () => {
    setInputs({ ...modelBResolved.inputs });
    toast.success(`Promoted "${modelBResolved.label}" inputs to Live Simulator (Model A).`);
  };

  const handleCompareAiScenario = (
    name: string,
    projectedCvrPct: number,
    projectedVolume: number,
  ) => {
    setCustomModelBInputs({
      ...inputs,
      cvrPct: Math.min(30, Math.max(0.5, Number(projectedCvrPct.toFixed(1)))),
      monthlyVolume: Math.min(50_000, Math.max(500, Math.round(projectedVolume))),
    });
    setCustomModelBLabel(name);
    setCompareScenarioId("custom");
    setChartViewMode("compare");
    toast.success(`Overlaid "${name}" as Model B on the comparison chart.`);
  };

  const handleLoadContextBenchmarks = () => {
    const next = extractBenchmarksFromContexts(contexts, inputs);
    setInputs(next);
    toast.success(
      `Loaded case study benchmarks (${next.openRatePct}% open · ${next.ctrPct}% CTR · ${next.cvrPct}% CVR).`,
    );
  };

  const handleReset = () => {
    suppressNextDraftSaveRef.current = true;
    clearProfitSimulatorDraft();
    setHasSavedDraft(false);
    setDraftSavedAt(null);
    setInputs({
      ...DEFAULT_SIMULATOR_INPUTS,
      cpaPayout: initialCpaPayout && initialCpaPayout > 0 ? initialCpaPayout : 5,
    });
    setWhatIfPrompt(WHAT_IF_PRESETS[0].prompt);
    setRoiThresholdPct(DEFAULT_ROI_ALERT_THRESHOLD_PCT);
    setRoiAlertsEnabled(true);
    setChartViewMode("trajectory");
    setHorizonMonths(12);
    setCompareScenarioId("high_ticket");
    setCompareMetric("profit");
    setSnapshotInputs(null);
    setCustomModelBInputs({
      ...DEFAULT_SIMULATOR_INPUTS,
      cpaPayout: 2400,
      cvrPct: 4.5,
    });
    setCustomModelBLabel("Custom Model B");
    setAiResult(null);
    setAiError(null);
    setIsResetModalOpen(false);
    toast.info("Simulation reset to default values and saved Draft cleared.");
  };

  const handleClearDraft = () => {
    clearProfitSimulatorDraft();
    setHasSavedDraft(false);
    setDraftSavedAt(null);
    toast.info("Saved Draft cleared from local storage.");
  };

  const handleDownloadPdfReport = async () => {
    setIsExportingPdf(true);
    try {
      const filename = await downloadProfitSimulatorPdf({
        generatedAt: new Date().toISOString(),
        inputs,
        baseline,
        horizonMonths,
        chartViewMode,
        trajectoryData,
        roiMilestones,
        roiThresholdPct,
        roiAlertsEnabled,
        activeStrategyDatasets: strategySummary.activeDatasets,
        activeStrategyPatterns: strategySummary.totalPatterns,
        comparison:
          chartViewMode === "compare"
            ? {
                modelBLabel: modelBResolved.label,
                modelBDescription: modelBResolved.description,
                modelBInputs: modelBResolved.inputs,
                modelBBaseline,
                compareMetric,
                overlayData: comparisonOverlayData,
              }
            : undefined,
        aiResult,
      });

      appendActivityLog({
        source: "agent_mission",
        title: "Downloaded Profit Simulator PDF Report",
        method: "EXPORT",
        endpoint: filename,
        outcome: "success",
        summary: `Exported ${horizonMonths}M forecast report (${baseline.roiPct.toLocaleString()}% ROI · $${baseline.netProfit.toLocaleString()}/mo net).`,
      });
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to generate PDF report.";
      toast.error(msg);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleRunAiProjection = async (overridePrompt?: string) => {
    const promptToRun = (overridePrompt ?? whatIfPrompt).trim();
    setIsSimulating(true);
    setAiError(null);
    const startedAt = performance.now();

    try {
      const result = await requestAiProfitSimulation({
        inputs,
        baseline,
        whatIfPrompt: promptToRun,
        strategyContextBrief: strategySummary.contextBrief,
        activePatterns: strategySummary.topPatterns.map((p) => ({
          category: p.category,
          patternName: p.patternName,
          finding: p.finding,
          optimizationRule: p.optimizationRule,
          benchmarkMetric: p.benchmarkMetric,
        })),
      });

      setAiResult(result);

      appendActivityLog({
        source: "agent_mission",
        title: "AI Profit What-If Simulation",
        method: "POST",
        endpoint: "/api/ai/simulate",
        outcome: "success",
        durationMs: Math.round(performance.now() - startedAt),
        summary: `Readiness ${result.readinessScore}/100 · ${result.executiveVerdict.slice(0, 120)}`,
        details: {
          model: result.model,
          baseline_roi_pct: baseline.roiPct,
          scenarios_count: result.scenarios.length,
        },
      });

      appendLearningLog({
        category: "Revenue Routing",
        observation: `[Profit Simulator] ${result.bottleneckDiagnosis}`,
        adjustment:
          result.scalingLevers[0]?.actionStep ??
          "Calibrate daily inbox pool and funnel CTA before scaling volume.",
        impactLabel: result.scalingLevers[0]?.expectedLift ?? `${result.readinessScore}/100 ready`,
        status: "Monitoring",
      });

      toast.success(`AI projected ${result.scenarios.length} scaling scenarios.`);

      if (roiAlertsEnabled) {
        const winningScenario = [...result.scenarios]
          .filter((s) => s.projectedRoiPct >= roiThresholdPct)
          .sort((a, b) => b.projectedRoiPct - a.projectedRoiPct)[0];

        if (winningScenario) {
          toast.success(
            `AI Scenario "${winningScenario.name}" exceeds ${roiThresholdPct.toLocaleString()}% ROI threshold`,
            {
              description: `Projected ${Math.round(winningScenario.projectedRoiPct).toLocaleString()}% ROI · $${Math.round(winningScenario.projectedNetProfit).toLocaleString()} net profit.`,
            },
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to run AI profit simulation.";
      setAiError(msg);
      toast.error(msg);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleApplyScenarioToSliders = (cvrPct: number, volume: number) => {
    setInputs((prev) => ({
      ...prev,
      cvrPct: Math.min(30, Math.max(0.5, Number(cvrPct.toFixed(1)))),
      monthlyVolume: Math.min(50_000, Math.max(500, Math.round(volume))),
    }));
    toast.success("Applied AI scenario assumptions to simulator controls.");
  };

  const markWalkthroughSeen = () => {
    try {
      window.localStorage.setItem("ie_profit_sim_walkthrough_seen_v1", "1");
    } catch {
      // Ignore storage access restrictions
    }
  };

  const handleCloseWalkthrough = () => {
    markWalkthroughSeen();
    setIsWalkthroughOpen(false);
  };

  const handleCompleteWalkthrough = () => {
    markWalkthroughSeen();
    setIsWalkthroughOpen(false);
    toast.success("Quick tour complete! Slide any number or run an AI scenario.");
  };

  const walkthroughSteps = useMemo<WalkthroughStep[]>(
    () => [
      {
        id: "sliders",
        title: "Step 1: Pick Your Numbers",
        summary:
          "Drag these sliders to set how much you earn per sale, how many emails you send each month, and how many people open, click, and buy.",
        tryItTip: 'Slide "Money per Sale" or "Emails / Month" to see instant results.',
        targetRef: slidersSectionRef,
      },
      {
        id: "roi-alert",
        title: "Step 2: Set Your Profit Goal Alert",
        summary:
          "Pick a return goal percentage here. Whenever your plan beats your goal, a green celebration alert pops up automatically.",
        tryItTip: "Click the bell button to turn alerts on or off, or type your own % goal.",
        targetRef: roiAlertSectionRef,
      },
      {
        id: "kpis",
        title: "Step 3: See Your Monthly Profit",
        summary:
          "These four boxes add up your total sales, real profit after costs, return percentage (ROI), and how many email accounts you need.",
        tryItTip: 'Watch "Profit After Costs" in green to make sure your plan stays profitable.',
        targetRef: kpisSectionRef,
      },
      {
        id: "compare-chart",
        title: "Step 4: Compare Two Plans Side-by-Side",
        summary:
          'View your 6-month growth curve, or use "Compare Scenarios" (shown here) to place Model A and Model B on the same chart.',
        tryItTip:
          'Switch between Profit, Revenue, and ROI, or click "Promote Model B" to keep the winner.',
        targetRef: chartSectionRef,
        onEnter: () => setChartViewMode("compare"),
      },
      {
        id: "ai-engine",
        title: "Step 5: Ask AI to Test Big Ideas",
        summary:
          'Pick a quick button or type any "what-if" question. Our AI spots hidden limits and builds 3 custom scaling plans for you.',
        tryItTip: 'Tap any preset button, then click "Compare on Chart" on your favorite AI plan.',
        targetRef: aiEngineSectionRef,
      },
    ],
    [],
  );

  return (
    <section
      id="agent-profit-simulator"
      aria-label="Agent Profit Simulator"
      className={cn("glass-panel theme-transition p-5 space-y-6", className)}
    >
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-border-subtle)] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-cyan)]">
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agent Profit Simulator · Gemini Quantitative Forecaster</span>
          </div>
          <h3 className="text-display text-xl font-semibold text-[var(--color-text-primary)]">
            See Your Monthly Profit &amp; Test New Ideas
          </h3>
          <p className="text-xs text-[var(--color-text-secondary)] max-w-2xl">
            Move the sliders to estimate how much money your emails can make, compare two plans
            side-by-side, or let AI test &ldquo;what-if&rdquo; ideas for you.
          </p>
          {hasSavedDraft && draftSavedAt && (
            <div className="flex items-center gap-1.5 pt-0.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
              <BookmarkCheck
                className="h-3.5 w-3.5 text-[var(--color-success)]"
                aria-hidden="true"
              />
              <span>
                Draft saved locally ·{" "}
                {new Date(draftSavedAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <StatusBadge
            status={strategySummary.activeDatasets > 0 ? "active" : "idle"}
            label={
              strategySummary.activeDatasets > 0
                ? `${strategySummary.totalPatterns} Context Rules Linked`
                : "Baseline Math Only"
            }
            size="md"
          />
          <button
            type="button"
            onClick={() => setIsWalkthroughOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-gold)]/45 bg-[var(--color-gold)]/10 px-3 py-1.5 font-mono text-xs text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quick Tour</span>
          </button>
          <button
            type="button"
            onClick={handleLoadContextBenchmarks}
            disabled={contexts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-cyan)]/40 bg-[var(--color-cyan)]/10 px-3 py-1.5 font-mono text-xs text-[var(--color-cyan)] hover:bg-[var(--color-cyan)]/20 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Brain className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sync Case Study Benchmarks</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdfReport}
            disabled={isExportingPdf}
            className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-semibold disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingPdf ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Generating PDF…</span>
              </>
            ) : (
              <>
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download PDF Report</span>
              </>
            )}
          </button>
          {hasSavedDraft && (
            <button
              type="button"
              onClick={handleClearDraft}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1.5 font-mono text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:border-[var(--color-error)]/40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Draft</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsResetModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1.5 font-mono text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:border-[var(--color-error)]/45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Simulation</span>
          </button>
        </div>
      </div>

      <SectionAudioExplainer sectionId="simulator" />

      {/* Main 2-Column Interactive Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Variable Sliders */}
        <div
          ref={slidersSectionRef}
          className="xl:col-span-5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-sans text-xs font-semibold text-[var(--color-gold)]">
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              <span>1. Adjust Your Numbers</span>
            </div>
            <span className="font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
              Needs {baseline.requiredInboxes} email account
              {baseline.requiredInboxes === 1 ? "" : "s"}
            </span>
          </div>

          <div className="space-y-3.5">
            {/* Money per Sale */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <DollarSign
                    className="h-3.5 w-3.5 text-[var(--color-gold)] shrink-0"
                    aria-hidden="true"
                  />
                  <label htmlFor="sim-cpa-payout" className="cursor-pointer">
                    Payout per Action ($)
                  </label>
                  <HelpTip
                    label="Payout per Action"
                    text="How much commission you earn each time a lead qualifies or converts (e.g., $5 CPL or $27.75 CPS)."
                  />
                </span>
                <span className="font-semibold text-[var(--color-gold)]">
                  ${inputs.cpaPayout.toLocaleString()}
                </span>
              </div>
              <input
                id="sim-cpa-payout"
                type="range"
                min={1}
                max={2500}
                step={0.5}
                value={inputs.cpaPayout}
                onChange={(e) => updateField("cpaPayout", Number(e.target.value))}
                className="w-full accent-[var(--color-gold)] cursor-pointer"
              />
            </div>

            {/* Upsell Bonus */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <Gift
                    className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                    aria-hidden="true"
                  />
                  <label htmlFor="sim-upsell-ltv" className="cursor-pointer">
                    Extra Upsell Bonus ($)
                  </label>
                  <HelpTip
                    label="Extra Upsell Bonus"
                    text="Average extra money you earn when a buyer grabs an add-on or second offer."
                  />
                </span>
                <span className="font-semibold text-[var(--color-text-primary)]">
                  ${inputs.upsellLtv.toLocaleString()}
                </span>
              </div>
              <input
                id="sim-upsell-ltv"
                type="range"
                min={0}
                max={2500}
                step={50}
                value={inputs.upsellLtv}
                onChange={(e) => updateField("upsellLtv", Number(e.target.value))}
                className="w-full accent-[var(--color-cyan)] cursor-pointer"
              />
            </div>

            {/* Monthly Volume */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <Send
                    className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                    aria-hidden="true"
                  />
                  <label htmlFor="sim-monthly-volume" className="cursor-pointer">
                    Emails / Month
                  </label>
                  <HelpTip
                    label="Emails per Month"
                    text="Total number of emails you plan to send over 30 days."
                  />
                </span>
                <span className="font-semibold text-[var(--color-cyan)]">
                  {inputs.monthlyVolume.toLocaleString()} people
                </span>
              </div>
              <input
                id="sim-monthly-volume"
                type="range"
                min={500}
                max={50000}
                step={500}
                value={inputs.monthlyVolume}
                onChange={(e) => updateField("monthlyVolume", Number(e.target.value))}
                className="w-full accent-[var(--color-cyan)] cursor-pointer"
              />
            </div>

            {/* Open Rate & CTR */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <MailOpen
                      className="h-3.5 w-3.5 text-[var(--color-text-secondary)] shrink-0"
                      aria-hidden="true"
                    />
                    <label htmlFor="sim-open-rate" className="cursor-pointer">
                      Open Rate
                    </label>
                    <HelpTip
                      label="Open Rate"
                      text="Out of 100 people who get your email, how many open and read it."
                    />
                  </span>
                  <span className="font-semibold text-[var(--color-text-primary)]">
                    {inputs.openRatePct}%
                  </span>
                </div>
                <input
                  id="sim-open-rate"
                  type="range"
                  min={10}
                  max={75}
                  step={0.5}
                  value={inputs.openRatePct}
                  onChange={(e) => updateField("openRatePct", Number(e.target.value))}
                  className="w-full accent-[var(--color-cyan)] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <MousePointerClick
                      className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                      aria-hidden="true"
                    />
                    <label htmlFor="sim-click-rate" className="cursor-pointer">
                      Click Rate %
                    </label>
                    <HelpTip
                      label="Click Rate"
                      text="Out of 100 people who open your email, how many click your link."
                    />
                  </span>
                  <span className="font-semibold text-[var(--color-cyan)]">{inputs.ctrPct}%</span>
                </div>
                <input
                  id="sim-click-rate"
                  type="range"
                  min={1}
                  max={25}
                  step={0.2}
                  value={inputs.ctrPct}
                  onChange={(e) => updateField("ctrPct", Number(e.target.value))}
                  className="w-full accent-[var(--color-cyan)] cursor-pointer"
                />
              </div>
            </div>

            {/* Buyer Rate */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <ShoppingCart
                    className="h-3.5 w-3.5 text-[var(--color-success)] shrink-0"
                    aria-hidden="true"
                  />
                  <label htmlFor="sim-buyer-rate" className="cursor-pointer">
                    Buyer Rate % (clickers who buy)
                  </label>
                  <HelpTip
                    label="Buyer Rate"
                    text="Out of 100 people who click your link, how many actually buy."
                  />
                </span>
                <span className="font-semibold text-[var(--color-success)]">{inputs.cvrPct}%</span>
              </div>
              <input
                id="sim-buyer-rate"
                type="range"
                min={0.5}
                max={30}
                step={0.1}
                value={inputs.cvrPct}
                onChange={(e) => updateField("cvrPct", Number(e.target.value))}
                className="w-full accent-[var(--color-success)] cursor-pointer"
              />
            </div>

            {/* Infra Cost & Daily Cap */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1 text-xs">
                <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                  <Coins className="h-3 w-3 text-[var(--color-gold)] shrink-0" aria-hidden="true" />
                  <label htmlFor="sim-cost-per-1k" className="cursor-pointer">
                    Cost / 1K Sends ($)
                  </label>
                  <HelpTip
                    label="Cost per 1,000 Sends"
                    text="How much money it costs to send 1,000 emails with your sending setup."
                  />
                </div>
                <div className="relative">
                  <DollarSign
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    id="sim-cost-per-1k"
                    type="number"
                    min={5}
                    max={500}
                    value={inputs.costPerThousand}
                    onChange={(e) =>
                      updateField("costPerThousand", Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-gold)]"
                  />
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                  <ShieldCheck
                    className="h-3 w-3 text-[var(--color-cyan)] shrink-0"
                    aria-hidden="true"
                  />
                  <label htmlFor="sim-daily-cap" className="cursor-pointer">
                    Safe Daily Cap / Inbox
                  </label>
                  <HelpTip
                    label="Safe Daily Cap per Inbox"
                    text="Maximum emails each email account sends per day so messages avoid spam."
                  />
                </div>
                <div className="relative">
                  <Inbox
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    id="sim-daily-cap"
                    type="number"
                    min={10}
                    max={250}
                    value={inputs.inboxDailyCap}
                    onChange={(e) =>
                      updateField("inboxDailyCap", Math.max(10, Number(e.target.value) || 25))
                    }
                    className="w-full h-9 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-3 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-cyan)]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Break-Even & Funnel Math Readout */}
          <div className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/45 p-3 font-mono text-[11px] space-y-1 tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">Funnel Flow:</span>
              <span className="text-[var(--color-text-primary)]">
                {baseline.opens.toLocaleString()} opens → {baseline.clicks.toLocaleString()} clicks
                →{" "}
                <strong className="text-[var(--color-success)]">{baseline.conversions} conv</strong>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">
                Break-Even CVR / Infra Spend:
              </span>
              <span className="text-[var(--color-cyan)]">
                {baseline.breakEvenCvrPct}% CVR · ${baseline.totalCost.toLocaleString()}/mo
              </span>
            </div>
          </div>
        </div>

        {/* Right: ROI Threshold Trigger + KPIs + Trajectory / Compare Scenarios Chart */}
        <div className="xl:col-span-7 space-y-4">
          {/* ROI Threshold Notification Trigger Bar */}
          <div
            ref={roiAlertSectionRef}
            className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const next = !roiAlertsEnabled;
                  setRoiAlertsEnabled(next);
                  toast.info(
                    next
                      ? `ROI threshold alerts armed at ${roiThresholdPct.toLocaleString()}%.`
                      : "ROI threshold alerts muted.",
                  );
                }}
                aria-pressed={roiAlertsEnabled}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                  roiAlertsEnabled
                    ? "border-[var(--color-gold)]/50 bg-[var(--color-gold)]/15 text-[var(--color-gold)]"
                    : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]",
                )}
              >
                {roiAlertsEnabled ? (
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{roiAlertsEnabled ? "ROI Alert Armed" : "ROI Alert Muted"}</span>
              </button>

              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-text-secondary)]">
                <Target
                  className="h-3.5 w-3.5 text-[var(--color-gold)] shrink-0"
                  aria-hidden="true"
                />
                <label htmlFor="sim-roi-threshold" className="cursor-pointer">
                  Goal (%):
                </label>
                <div className="relative">
                  <input
                    id="sim-roi-threshold"
                    type="number"
                    min={100}
                    max={50000}
                    step={250}
                    value={roiThresholdPct}
                    onChange={(e) =>
                      setRoiThresholdPct(Math.max(50, Number(e.target.value) || 1000))
                    }
                    aria-label="ROI notification threshold percentage"
                    className="w-24 h-7 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-2.5 pr-6 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-gold)]"
                  />
                  <Percent
                    className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                </div>
                <HelpTip
                  label="ROI Goal Alert Threshold"
                  text="Your profit goal percentage—when your plan beats this number, a green alert pops up."
                />
              </div>
            </div>

            <StatusBadge
              status={!roiAlertsEnabled ? "idle" : isAboveThreshold ? "active" : "busy"}
              label={
                !roiAlertsEnabled
                  ? "Alerts Muted"
                  : isAboveThreshold
                    ? `Triggered (${baseline.roiPct.toLocaleString()}% ≥ ${roiThresholdPct.toLocaleString()}%)`
                    : `Monitoring (${baseline.roiPct.toLocaleString()}% / ${roiThresholdPct.toLocaleString()}%)`
              }
            />
          </div>

          <div ref={kpisSectionRef} className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="glass-panel theme-transition p-3.5">
              <div className="flex items-center gap-1.5 font-sans text-xs text-[var(--color-text-secondary)]">
                <CircleDollarSign
                  className="h-3.5 w-3.5 text-[var(--color-text-secondary)] shrink-0"
                  aria-hidden="true"
                />
                <span>Total Sales / Mo</span>
              </div>
              <div className="mt-1 text-display text-lg font-semibold text-[var(--color-text-primary)]">
                ${baseline.grossRevenue.toLocaleString()}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]">
                {baseline.conversions} est. buyers
              </div>
            </div>

            <div className="glass-panel theme-transition p-3.5">
              <div className="flex items-center gap-1.5 font-sans text-xs text-[var(--color-text-secondary)]">
                <Wallet
                  className="h-3.5 w-3.5 text-[var(--color-success)] shrink-0"
                  aria-hidden="true"
                />
                <span>Profit After Costs</span>
              </div>
              <div
                className={`mt-1 text-display text-lg font-semibold ${
                  baseline.netProfit >= 0
                    ? "text-[var(--color-success)]"
                    : "text-[var(--color-error)]"
                }`}
              >
                ${baseline.netProfit.toLocaleString()}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]">
                After ${baseline.totalCost.toLocaleString()} cost
              </div>
            </div>

            <div
              className={cn(
                "glass-panel theme-transition p-3.5",
                roiAlertsEnabled && isAboveThreshold ? "border-[var(--color-gold)]/55" : "",
              )}
            >
              <div className="flex items-center gap-1.5 font-sans text-xs text-[var(--color-text-secondary)]">
                <TrendingUp
                  className="h-3.5 w-3.5 text-[var(--color-gold)] shrink-0"
                  aria-hidden="true"
                />
                <span>Return (ROI)</span>
              </div>
              <div className="mt-1 text-display text-lg font-semibold text-[var(--color-gold)]">
                {baseline.roiPct.toLocaleString()}%
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]">
                Break-even {baseline.breakEvenCvrPct}%
              </div>
            </div>

            <div className="glass-panel theme-transition p-3.5">
              <div className="flex items-center gap-1.5 font-sans text-xs text-[var(--color-text-secondary)]">
                <Inbox
                  className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                  aria-hidden="true"
                />
                <span>Accounts Needed</span>
              </div>
              <div className="mt-1 text-display text-lg font-semibold text-[var(--color-cyan)]">
                {baseline.requiredInboxes} inboxes
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]">
                @{inputs.inboxDailyCap}/day limit
              </div>
            </div>
          </div>

          <div
            ref={chartSectionRef}
            className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/55 p-4 space-y-3.5"
          >
            {/* View Mode & Horizon Toggle Header */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-text-primary)]">
                {chartViewMode === "compare" ? (
                  <GitCompareArrows
                    className="h-3.5 w-3.5 text-[var(--color-cyan)] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <TrendingUp
                    className="h-3.5 w-3.5 text-[var(--color-gold)] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {chartViewMode === "compare"
                    ? `Compare Scenarios · ${horizonMonths}-Month ROI & Profit Overlay`
                    : `${horizonMonths}-Month Scaling Profit & Historical ROI Trend`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* 6 / 12 / 24 Month Horizon Selector */}
                <div
                  role="group"
                  aria-label="Forecast horizon"
                  className="inline-flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/75 p-0.5 font-mono text-[11px]"
                >
                  {([6, 12, 24] as const).map((months) => (
                    <button
                      key={months}
                      type="button"
                      onClick={() => setHorizonMonths(months)}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        horizonMonths === months
                          ? "bg-[var(--color-bg-surface)] text-[var(--color-success)] border border-[var(--color-success)]/40"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
                      )}
                    >
                      <CalendarClock className="h-3 w-3" aria-hidden="true" />
                      <span>{months}M</span>
                    </button>
                  ))}
                </div>

                {/* Trajectory vs Compare Mode */}
                <div className="inline-flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/75 p-0.5 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setChartViewMode("trajectory")}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                      chartViewMode === "trajectory"
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-gold)] border border-[var(--color-gold)]/40"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
                    )}
                  >
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                    <span>Trajectory</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartViewMode("compare")}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                      chartViewMode === "compare"
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-cyan)] border border-[var(--color-cyan)]/40"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
                    )}
                  >
                    <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
                    <span>Compare Scenarios</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 6 / 12 / 24 Month Projected ROI Growth Milestones */}
            <div className="grid grid-cols-3 gap-2.5">
              {roiMilestones.map((m) => {
                const isSelected = horizonMonths === m.horizonMonths;
                return (
                  <button
                    key={m.horizonMonths}
                    type="button"
                    onClick={() => setHorizonMonths(m.horizonMonths)}
                    className={cn(
                      "text-left rounded-md border px-3 py-2 transition-colors tabular-nums cursor-pointer",
                      isSelected
                        ? "border-[var(--color-success)]/50 bg-[var(--color-success)]/10"
                        : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 hover:border-[var(--color-border-strong)]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[var(--color-text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock
                          className="h-3 w-3 text-[var(--color-success)]"
                          aria-hidden="true"
                        />
                        <span>{m.label} ROI</span>
                      </span>
                      <span className="text-[var(--color-success)]">
                        {m.roiDeltaFromNowPct >= 0 ? "+" : ""}
                        {m.roiDeltaFromNowPct.toLocaleString()}%
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--color-text-primary)]">
                        {m.roiPct.toLocaleString()}%
                      </span>
                      <span className="font-mono text-[10px] text-[var(--color-gold)]">
                        ${m.netProfit.toLocaleString()}/mo
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {chartViewMode === "trajectory" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                    Includes -3M to Now historical ramp + {horizonMonths}M dashed ROI trend line
                  </span>
                  <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                    +{Math.min(28, strategySummary.totalPatterns * 4.5).toFixed(0)}% context
                    multiplier
                  </span>
                </div>
                <DataChart
                  data={trajectoryData}
                  xKey="month"
                  series={TRAJECTORY_SERIES}
                  variant="composed"
                  height={225}
                  valueFormatter={(v) => `$${Math.round(v).toLocaleString()}`}
                  rightValueFormatter={(v) => `${Math.round(v).toLocaleString()}%`}
                  referenceX="Now"
                  referenceLabel="Projected →"
                />
              </>
            ) : (
              <div className="space-y-3.5">
                {/* Model B Selector & Metric Switcher */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 p-3">
                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--color-gold)]">
                        <Layers className="h-3 w-3" aria-hidden="true" />
                        <label htmlFor="sim-model-b-select" className="cursor-pointer">
                          Model B Comparison Plan
                        </label>
                        <HelpTip
                          label="Model B Comparison Plan"
                          text="Pick a backup plan to compare side-by-side against your live numbers on the chart."
                        />
                      </span>
                      <button
                        type="button"
                        onClick={handleSnapshotModelA}
                        className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--color-cyan)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Camera className="h-3 w-3" aria-hidden="true" />
                        <span>Snapshot Current as Model B</span>
                      </button>
                    </div>
                    <div className="relative">
                      <Layers
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-gold)]"
                        aria-hidden="true"
                      />
                      <select
                        id="sim-model-b-select"
                        aria-label="Select Model B comparison scenario"
                        value={compareScenarioId}
                        onChange={(e) =>
                          setCompareScenarioId(e.target.value as ComparisonScenarioId)
                        }
                        className="w-full h-8 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-8 pr-2.5 font-mono text-xs text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-gold)]"
                      >
                        {COMPARISON_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                        {snapshotInputs && (
                          <option value="snapshot">Captured Snapshot (Frozen Model A)</option>
                        )}
                        <option value="custom">{customModelBLabel} (Editable)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5 shrink-0">
                    <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                      Overlay Metric
                    </span>
                    <div className="inline-flex rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 font-mono text-[11px]">
                      {(
                        [
                          { id: "profit", label: "Profit ($)", Icon: Wallet },
                          { id: "revenue", label: "Revenue ($)", Icon: BarChart3 },
                          { id: "roi", label: "ROI (%)", Icon: Percent },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setCompareMetric(m.id)}
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                            compareMetric === m.id
                              ? "bg-[var(--color-cyan)]/15 text-[var(--color-cyan)]"
                              : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
                          )}
                        >
                          <m.Icon className="h-3 w-3" aria-hidden="true" />
                          <span>{m.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Compact Model B Override Levers */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/50 p-2.5">
                  <div className="space-y-1 text-[11px]">
                    <div className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                      <DollarSign className="h-3 w-3 text-[var(--color-gold)]" aria-hidden="true" />
                      <label htmlFor="sim-model-b-cpa" className="cursor-pointer">
                        Model B Sale ($)
                      </label>
                      <HelpTip
                        label="Model B Sale Price"
                        text="Money earned per sale in your second comparison plan."
                      />
                    </div>
                    <div className="relative">
                      <DollarSign
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-gold)]/80"
                        aria-hidden="true"
                      />
                      <input
                        id="sim-model-b-cpa"
                        type="number"
                        min={100}
                        max={5000}
                        step={50}
                        value={modelBResolved.inputs.cpaPayout}
                        onChange={(e) =>
                          updateModelBField(
                            "cpaPayout",
                            Math.max(50, Number(e.target.value) || 100),
                          )
                        }
                        className="w-full h-7 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2 font-mono text-xs text-[var(--color-gold)] tabular-nums focus:outline-none focus:border-[var(--color-gold)]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                      <Send className="h-3 w-3 text-[var(--color-cyan)]" aria-hidden="true" />
                      <label htmlFor="sim-model-b-vol" className="cursor-pointer">
                        Model B Vol / Mo
                      </label>
                      <HelpTip
                        label="Model B Monthly Volume"
                        text="Total monthly emails sent in your second comparison plan."
                      />
                    </div>
                    <div className="relative">
                      <Send
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                        aria-hidden="true"
                      />
                      <input
                        id="sim-model-b-vol"
                        type="number"
                        min={500}
                        max={50000}
                        step={500}
                        value={modelBResolved.inputs.monthlyVolume}
                        onChange={(e) =>
                          updateModelBField(
                            "monthlyVolume",
                            Math.min(50000, Math.max(500, Number(e.target.value) || 500)),
                          )
                        }
                        className="w-full h-7 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2 font-mono text-xs text-[var(--color-text-primary)] tabular-nums focus:outline-none focus:border-[var(--color-cyan)]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
                      <ShoppingCart
                        className="h-3 w-3 text-[var(--color-success)]"
                        aria-hidden="true"
                      />
                      <label htmlFor="sim-model-b-cvr" className="cursor-pointer">
                        Model B Buyer %
                      </label>
                      <HelpTip
                        label="Model B Buyer Rate"
                        text="Percentage of link clickers who buy in your second comparison plan."
                      />
                    </div>
                    <div className="relative">
                      <Percent
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-success)]/85"
                        aria-hidden="true"
                      />
                      <input
                        id="sim-model-b-cvr"
                        type="number"
                        min={0.5}
                        max={30}
                        step={0.1}
                        value={modelBResolved.inputs.cvrPct}
                        onChange={(e) =>
                          updateModelBField(
                            "cvrPct",
                            Math.min(30, Math.max(0.5, Number(e.target.value) || 1)),
                          )
                        }
                        className="w-full h-7 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-7 pr-2 font-mono text-xs text-[var(--color-success)] tabular-nums focus:outline-none focus:border-[var(--color-success)]"
                      />
                    </div>
                  </div>
                </div>

                {/* Overlaid Multi-Series Comparison Chart */}
                <DataChart
                  data={comparisonOverlayData}
                  xKey="month"
                  series={comparisonSeries}
                  variant="composed"
                  height={225}
                  showLegend
                  valueFormatter={(v) =>
                    compareMetric === "roi"
                      ? `${Math.round(v).toLocaleString()}%`
                      : `$${Math.round(v).toLocaleString()}`
                  }
                  rightValueFormatter={(v) => `${Math.round(v).toLocaleString()}%`}
                  referenceX="Now"
                  referenceLabel="Projected →"
                />

                {/* Side-by-Side Delta Readout + Promote Action */}
                <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/40 p-3 space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-[11px] tabular-nums">
                    <div>
                      <div className="text-[10px] text-[var(--color-text-secondary)]">
                        Δ Monthly Profit
                      </div>
                      <div
                        className={cn(
                          "font-semibold",
                          modelBBaseline.netProfit - baseline.netProfit >= 0
                            ? "text-[var(--color-success)]"
                            : "text-[var(--color-error)]",
                        )}
                      >
                        {modelBBaseline.netProfit - baseline.netProfit >= 0 ? "+" : ""}$
                        {(modelBBaseline.netProfit - baseline.netProfit).toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--color-text-secondary)]">
                        Δ Monthly Revenue
                      </div>
                      <div
                        className={cn(
                          "font-semibold",
                          modelBBaseline.grossRevenue - baseline.grossRevenue >= 0
                            ? "text-[var(--color-cyan)]"
                            : "text-[var(--color-error)]",
                        )}
                      >
                        {modelBBaseline.grossRevenue - baseline.grossRevenue >= 0 ? "+" : ""}$
                        {(modelBBaseline.grossRevenue - baseline.grossRevenue).toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--color-text-secondary)]">
                        Δ Projected ROI
                      </div>
                      <div
                        className={cn(
                          "font-semibold",
                          modelBBaseline.roiPct - baseline.roiPct >= 0
                            ? "text-[var(--color-gold)]"
                            : "text-[var(--color-error)]",
                        )}
                      >
                        {modelBBaseline.roiPct - baseline.roiPct >= 0 ? "+" : ""}
                        {(modelBBaseline.roiPct - baseline.roiPct).toLocaleString()}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--color-text-secondary)]">
                        Model B Inboxes
                      </div>
                      <div className="font-semibold text-[var(--color-text-primary)]">
                        {modelBBaseline.requiredInboxes} vs {baseline.requiredInboxes}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2">
                    <span className="text-[11px] text-[var(--color-text-secondary)]">
                      {modelBResolved.description}
                    </span>
                    <button
                      type="button"
                      onClick={handlePromoteModelB}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--color-gold)]/45 bg-[var(--color-gold)]/10 px-2.5 py-1 font-mono text-[11px] text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                      <span>Promote Model B to Simulator</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AI What-If Scenario Engine */}
      <div
        ref={aiEngineSectionRef}
        className="rounded-lg border border-[var(--color-cyan)]/35 bg-[var(--color-bg-primary)]/70 p-4 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-cyan)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                AI &ldquo;What-If&rdquo; Business Scaling Engine (Gemini 4 Deep Reasoning)
              </span>
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              Ask a scaling question or pick a stress-test preset to model diminishing returns,
              deliverability ceilings, and AI-optimized ROI trajectories.
            </p>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-2">
          {WHAT_IF_PRESETS.map((preset) => {
            const PresetIcon = getPresetIcon(preset.id);
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isSimulating}
                onClick={() => {
                  setWhatIfPrompt(preset.prompt);
                  handleRunAiProjection(preset.prompt);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/70 px-2.5 py-1.5 font-mono text-[11px] text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/60 hover:text-[var(--color-gold)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PresetIcon className="h-3.5 w-3.5 text-[var(--color-gold)]" aria-hidden="true" />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        {/* Prompt Input & Trigger */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleRunAiProjection();
          }}
          className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
        >
          <div className="flex-1 space-y-1 text-xs">
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--color-text-secondary)]">
              <MessageSquareText
                className="h-3 w-3 text-[var(--color-cyan)] shrink-0"
                aria-hidden="true"
              />
              <label htmlFor="sim-what-if-prompt" className="cursor-pointer">
                Ask AI a &ldquo;What-If&rdquo; Scaling Question
              </label>
              <HelpTip
                label="Custom What-If Question"
                text="Type any scaling idea in plain words and let AI predict what happens next."
              />
            </div>
            <div className="relative">
              <Wand2
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-cyan)]"
                aria-hidden="true"
              />
              <input
                id="sim-what-if-prompt"
                type="text"
                value={whatIfPrompt}
                onChange={(e) => setWhatIfPrompt(e.target.value)}
                placeholder="e.g. What if we double volume to 10,000 leads/mo and promote Variant B subject hooks?"
                className="w-full h-10 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] pl-9 pr-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/65 focus:outline-none focus:border-[var(--color-cyan)]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={isSimulating}
            className="btn-gold h-10 inline-flex items-center justify-center gap-2 px-5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSimulating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Simulating Scenarios…</span>
              </>
            ) : (
              <>
                <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Project AI Scenarios</span>
              </>
            )}
          </button>
        </form>

        {isSimulating && (
          <div className="pt-2">
            <SkeletonContent showHeader={false} metricsCount={3} lines={3} />
          </div>
        )}

        {aiError && !isSimulating && (
          <div className="rounded-md border border-[var(--color-error)]/40 bg-[var(--color-error)]/10 p-3.5 flex items-start gap-2.5 text-xs text-[var(--color-text-primary)]">
            <AlertTriangle className="h-4 w-4 text-[var(--color-error)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[var(--color-error)]">
                AI Projection Unavailable
              </div>
              <p className="text-[var(--color-text-secondary)]">{aiError}</p>
            </div>
          </div>
        )}

        {aiResult && !isSimulating && (
          <div className="space-y-4 border-t border-[var(--color-border-subtle)] pt-4">
            {/* Executive Verdict & Bottleneck */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="lg:col-span-2 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/80 p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-gold)]">
                    AI Executive Verdict · {aiResult.model}
                  </span>
                  <StatusBadge
                    status={aiResult.readinessScore >= 70 ? "active" : "busy"}
                    label={`Scaling Readiness: ${aiResult.readinessScore}/100`}
                  />
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-text-primary)]">
                  {aiResult.executiveVerdict}
                </p>
              </div>

              <div className="rounded-md border border-[var(--color-gold)]/35 bg-[var(--color-gold)]/5 p-3.5 space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-gold)]">
                  Primary Bottleneck Diagnosis
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                  {aiResult.bottleneckDiagnosis}
                </p>
              </div>
            </div>

            {/* 3 What-If Scenario Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {aiResult.scenarios.map((scenario, idx) => (
                <div
                  key={`${scenario.name}_${idx}`}
                  className={`glass-panel theme-transition p-4 flex flex-col justify-between gap-3 ${
                    idx === 1 ? "border-[var(--color-gold)]/50" : ""
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-display text-sm font-semibold text-[var(--color-text-primary)]">
                        {scenario.name}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--color-cyan)]">
                        {scenario.horizonLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-2.5 font-mono text-[11px] tabular-nums">
                      <div>
                        <div className="text-[10px] text-[var(--color-text-secondary)]">
                          Revenue
                        </div>
                        <div className="font-semibold text-[var(--color-text-primary)]">
                          ${Math.round(scenario.projectedRevenue).toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--color-text-secondary)]">
                          Net Profit
                        </div>
                        <div className="font-semibold text-[var(--color-success)]">
                          ${Math.round(scenario.projectedNetProfit).toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--color-text-secondary)]">ROI</div>
                        <div className="font-semibold text-[var(--color-gold)]">
                          {Math.round(scenario.projectedRoiPct)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--color-text-secondary)]">
                          CVR / Vol
                        </div>
                        <div className="font-semibold text-[var(--color-cyan)]">
                          {scenario.projectedCvrPct}% · {scenario.projectedVolume.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--color-text-primary)] leading-relaxed">
                      <strong className="text-[var(--color-cyan)]">Driver:</strong>{" "}
                      {scenario.keyDriver}
                    </p>
                    <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                      <strong className="text-[var(--color-gold)]">Guardrail:</strong>{" "}
                      {scenario.riskNote}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyScenarioToSliders(
                          scenario.projectedCvrPct,
                          scenario.projectedVolume,
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] py-1.5 px-2 font-mono text-[11px] text-[var(--color-cyan)] hover:border-[var(--color-cyan)]/50 whitespace-nowrap cursor-pointer"
                    >
                      <Sliders className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Apply to Sliders</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCompareAiScenario(
                          scenario.name,
                          scenario.projectedCvrPct,
                          scenario.projectedVolume,
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 py-1.5 px-2 font-mono text-[11px] text-[var(--color-gold)] hover:bg-[var(--color-gold)]/20 whitespace-nowrap cursor-pointer"
                    >
                      <GitCompareArrows className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Compare on Chart</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Optimization Levers + Agent Execution Handoff */}
            <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/75 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-text-secondary)]">
                  Recommended Scaling Levers
                </div>
                {onApplyMissionPrompt && aiResult.recommendedMissionPrompt && (
                  <button
                    type="button"
                    onClick={() => onApplyMissionPrompt(aiResult.recommendedMissionPrompt)}
                    className="btn-gold inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Load Plan into AI Agent</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {aiResult.scalingLevers.map((lever, idx) => (
                  <div
                    key={`${lever.title}_${idx}`}
                    className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/60 p-2.5 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--color-text-primary)]">
                        {lever.title}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--color-gold)]">
                        {lever.expectedLift}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                      {lever.actionStep}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <ProfitSimulatorWalkthroughModal
        open={isWalkthroughOpen}
        steps={walkthroughSteps}
        onClose={handleCloseWalkthrough}
        onComplete={handleCompleteWalkthrough}
      />

      <AlertDialog open={isResetModalOpen} onOpenChange={setIsResetModalOpen}>
        <AlertDialogContent className="border-[var(--color-border-subtle)] bg-[#12161f] text-[var(--color-text-primary)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-display text-base font-semibold text-[var(--color-text-primary)]">
              <AlertTriangle
                className="h-4 w-4 text-[var(--color-error)] shrink-0"
                aria-hidden="true"
              />
              <span>Reset Simulation to Defaults?</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
              This will clear all custom slider inputs, comparison overrides, AI scenario results,
              and your auto-saved browser Draft, returning every control to its starting default:
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]/70 px-3 py-2.5 font-mono text-[11px] text-[var(--color-text-secondary)] tabular-nums">
            ${initialCpaPayout && initialCpaPayout > 0 ? initialCpaPayout.toLocaleString() : "5"}{" "}
            Payout · 5,000 Emails/Mo · 44% Open · 10.5% Click · 6.2% Conversion
          </div>

          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel className="inline-flex items-center gap-1.5 border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] font-mono text-xs text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface)] whitespace-nowrap cursor-pointer">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Keep My Numbers</span>
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 border border-[var(--color-error)]/55 bg-[var(--color-error)]/15 font-mono text-xs font-semibold text-[var(--color-error)] hover:bg-[var(--color-error)]/25 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Yes, Reset Simulation</span>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

export default AgentProfitSimulator;
