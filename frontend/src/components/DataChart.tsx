import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";

export type DataChartVariant = "area" | "bar" | "composed";
export type DataChartTokenColor = "cyan" | "gold" | "purple" | "success" | "error";

export interface DataChartSeries {
  key: string;
  label?: string;
  color?: DataChartTokenColor | (string & {});
  kind?: "area" | "bar" | "line";
  dashed?: boolean;
  yAxisId?: "left" | "right";
}

export interface DataChartProps<
  T extends Record<string, unknown> = Record<string, unknown>,
> extends React.HTMLAttributes<HTMLDivElement> {
  data: T[];
  xKey: keyof T & string;
  series: DataChartSeries[];
  variant?: DataChartVariant;
  height?: number;
  showGrid?: boolean;
  showAxes?: boolean;
  showLegend?: boolean;
  emptyMessage?: string;
  valueFormatter?: (value: number) => string;
  rightValueFormatter?: (value: number) => string;
  referenceX?: string;
  referenceLabel?: string;
}

const TOKEN_COLORS: Record<DataChartTokenColor, string> = {
  cyan: "var(--color-cyan)",
  gold: "var(--color-gold)",
  purple: "var(--color-purple)",
  success: "var(--color-success)",
  error: "var(--color-error)",
};

const DEFAULT_COLOR_CYCLE: DataChartTokenColor[] = ["cyan", "gold", "purple", "success", "error"];

const AXIS_TICK_STYLE = {
  fill: "var(--color-text-secondary)",
  fontSize: 11,
  fontFamily: "var(--font-mono)",
} as const;

const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  backgroundColor: "var(--color-popover)",
  border: "1px solid var(--color-border-subtle)",
  borderRadius: "var(--radius-md)",
  color: "var(--color-popover-foreground)",
  fontSize: "12px",
  fontFamily: "var(--font-mono)",
  boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.45)",
};

function resolveSeriesColor(color: DataChartSeries["color"], index: number): string {
  const chosen = color ?? DEFAULT_COLOR_CYCLE[index % DEFAULT_COLOR_CYCLE.length];
  if (chosen in TOKEN_COLORS) {
    return TOKEN_COLORS[chosen as DataChartTokenColor];
  }
  return chosen;
}

export function DataChart<T extends Record<string, unknown>>({
  data,
  xKey,
  series,
  variant = "area",
  height = 220,
  showGrid = true,
  showAxes = true,
  showLegend = series.length > 1,
  emptyMessage = "No metric samples available",
  valueFormatter,
  rightValueFormatter,
  referenceX,
  referenceLabel,
  className,
  ...props
}: DataChartProps<T>) {
  const [mounted, setMounted] = React.useState(false);
  const rawId = React.useId();
  const gradientPrefix = React.useMemo(() => rawId.replace(/:/g, ""), [rawId]);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const hasRightAxis = React.useMemo(() => series.some((s) => s.yAxisId === "right"), [series]);

  const seriesAxisByKey = React.useMemo(() => {
    const map = new Map<string, "left" | "right">();
    series.forEach((s) => {
      map.set(s.key, s.yAxisId ?? "left");
    });
    return map;
  }, [series]);

  const formatTooltipValue = React.useCallback(
    (value: unknown, _name: unknown, item: { dataKey?: unknown }) => {
      const num = typeof value === "number" ? value : Number(value);
      const dataKey = typeof item?.dataKey === "string" ? item.dataKey : "";
      const axis = seriesAxisByKey.get(dataKey) ?? "left";

      if (axis === "right" && rightValueFormatter && Number.isFinite(num)) {
        return rightValueFormatter(num);
      }
      if (valueFormatter && Number.isFinite(num)) {
        return valueFormatter(num);
      }
      return String(value ?? "");
    },
    [rightValueFormatter, seriesAxisByKey, valueFormatter],
  );

  if (data.length === 0) {
    return (
      <div
        style={{ height }}
        className={cn(
          "theme-transition flex items-center justify-center rounded-md border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/30 px-4 text-xs text-[var(--color-text-secondary)]",
          className,
        )}
        {...props}
      >
        {emptyMessage}
      </div>
    );
  }

  const chartMargin = {
    top: 10,
    right: hasRightAxis && showAxes ? -6 : 6,
    left: showAxes ? -12 : 2,
    bottom: 0,
  };

  return (
    <div className={cn("flex flex-col gap-2.5 w-full", className)} {...props}>
      {showLegend && series.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-mono text-[11px] text-[var(--color-text-secondary)]">
          {series.map((s, idx) => {
            const color = resolveSeriesColor(s.color, idx);
            return (
              <span key={s.key} className="inline-flex items-center gap-1.5">
                {s.kind === "line" || s.dashed ? (
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-0 border-t-2 shrink-0"
                    style={{
                      borderColor: color,
                      borderTopStyle: s.dashed ? "dashed" : "solid",
                    }}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                )}
                <span>{s.label ?? s.key}</span>
              </span>
            );
          })}
        </div>
      )}

      <div style={{ height }} className="w-full min-w-0">
        {!mounted ? (
          <div className="skeleton-pulse h-full w-full" aria-hidden="true" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {variant === "bar" ? (
              <BarChart data={data} margin={chartMargin}>
                {showGrid && (
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                )}
                <XAxis
                  dataKey={xKey}
                  hide={!showAxes}
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK_STYLE}
                />
                <YAxis
                  hide={!showAxes}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={valueFormatter}
                  tick={AXIS_TICK_STYLE}
                />
                <Tooltip
                  cursor={{ fill: "var(--color-bg-elevated)", opacity: 0.45 }}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  formatter={formatTooltipValue}
                />
                {series.map((s, idx) => {
                  const color = resolveSeriesColor(s.color, idx);
                  return (
                    <Bar
                      key={s.key}
                      dataKey={s.key}
                      name={s.label ?? s.key}
                      fill={color}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  );
                })}
              </BarChart>
            ) : variant === "composed" ? (
              <ComposedChart data={data} margin={chartMargin}>
                <defs>
                  {series.map((s, idx) => {
                    const color = resolveSeriesColor(s.color, idx);
                    const gradId = `${gradientPrefix}-grad-${idx}`;
                    return (
                      <linearGradient key={gradId} id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity={0.32} />
                        <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                      </linearGradient>
                    );
                  })}
                </defs>
                {showGrid && (
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                )}
                <XAxis
                  dataKey={xKey}
                  hide={!showAxes}
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK_STYLE}
                />
                <YAxis
                  yAxisId="left"
                  hide={!showAxes}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={valueFormatter}
                  tick={AXIS_TICK_STYLE}
                />
                {hasRightAxis && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    hide={!showAxes}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={rightValueFormatter}
                    tick={AXIS_TICK_STYLE}
                  />
                )}
                {referenceX && (
                  <ReferenceLine
                    x={referenceX}
                    yAxisId="left"
                    stroke="var(--color-text-secondary)"
                    strokeDasharray="3 3"
                    strokeOpacity={0.6}
                    label={
                      referenceLabel
                        ? {
                            value: referenceLabel,
                            position: "insideTopRight",
                            fill: "var(--color-text-secondary)",
                            fontSize: 10,
                            fontFamily: "var(--font-mono)",
                          }
                        : undefined
                    }
                  />
                )}
                <Tooltip
                  cursor={{ stroke: "var(--color-border-subtle)", strokeDasharray: "3 3" }}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  formatter={formatTooltipValue}
                />
                {series.map((s, idx) => {
                  const color = resolveSeriesColor(s.color, idx);
                  const gradId = `${gradientPrefix}-grad-${idx}`;
                  const yAxisId = s.yAxisId ?? "left";
                  const kind = s.kind ?? "area";

                  if (kind === "line") {
                    return (
                      <Line
                        key={s.key}
                        yAxisId={yAxisId}
                        type="monotone"
                        dataKey={s.key}
                        name={s.label ?? s.key}
                        stroke={color}
                        strokeWidth={2}
                        strokeDasharray={s.dashed ? "5 4" : undefined}
                        dot={{ r: 2.5, strokeWidth: 0, fill: color }}
                        activeDot={{ r: 4.5, strokeWidth: 0, fill: color }}
                      />
                    );
                  }

                  if (kind === "bar") {
                    return (
                      <Bar
                        key={s.key}
                        yAxisId={yAxisId}
                        dataKey={s.key}
                        name={s.label ?? s.key}
                        fill={color}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={28}
                      />
                    );
                  }

                  return (
                    <Area
                      key={s.key}
                      yAxisId={yAxisId}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label ?? s.key}
                      stroke={color}
                      strokeWidth={2}
                      strokeDasharray={s.dashed ? "5 4" : undefined}
                      fill={`url(#${gradId})`}
                      activeDot={{ r: 4, strokeWidth: 0, fill: color }}
                    />
                  );
                })}
              </ComposedChart>
            ) : (
              <AreaChart data={data} margin={chartMargin}>
                <defs>
                  {series.map((s, idx) => {
                    const color = resolveSeriesColor(s.color, idx);
                    const gradId = `${gradientPrefix}-grad-${idx}`;
                    return (
                      <linearGradient key={gradId} id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity={0.34} />
                        <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                      </linearGradient>
                    );
                  })}
                </defs>
                {showGrid && (
                  <CartesianGrid
                    stroke="var(--color-border-subtle)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                )}
                <XAxis
                  dataKey={xKey}
                  hide={!showAxes}
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK_STYLE}
                />
                <YAxis
                  hide={!showAxes}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={valueFormatter}
                  tick={AXIS_TICK_STYLE}
                />
                <Tooltip
                  cursor={{ stroke: "var(--color-border-subtle)", strokeDasharray: "3 3" }}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  formatter={formatTooltipValue}
                />
                {series.map((s, idx) => {
                  const color = resolveSeriesColor(s.color, idx);
                  const gradId = `${gradientPrefix}-grad-${idx}`;
                  return (
                    <Area
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label ?? s.key}
                      stroke={color}
                      strokeWidth={2}
                      fill={`url(#${gradId})`}
                      activeDot={{ r: 4, strokeWidth: 0, fill: color }}
                    />
                  );
                })}
              </AreaChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export default DataChart;
