import { useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { z } from "zod";
import type { FrontendFinance } from "../domain/frontend-contract";
import {
  dateKey,
  financeEndpoint,
  formatDate,
  money,
  shiftDate,
  spanDays,
  useRead,
  type Currency,
  type Market,
  type Scope,
} from "./frontend";
import { ReadState, completeness } from "./shared";
import { TexturedHistory } from "./AnalysisWorkspace";
import {
  movingAverage,
  studioMetrics,
  studioSeries,
  type StudioMetric,
  type StudioPoint,
} from "./studio-series";
import { preferenceKey } from "./appearance";
import { DesignChoice as Choice } from "./DesignChoice";
import { ChartInvestigation } from "./ChartInvestigation";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { chartPresets } from "./chart-appearance";

const chartTypes = [
  "Textured bars",
  "Line",
  "Area",
  "Stepped",
  "Dot matrix",
  "Heatmap",
] as const;
const metricSchema = z.custom<StudioMetric>(
  (value) => typeof value === "string" && Object.hasOwn(studioMetrics, value),
);
const metricChoices = Object.entries(studioMetrics).map(([value, label]) => ({
  value: value as StudioMetric,
  label,
}));
const configSchema = z.object({
  metric: metricSchema,
  linked: z.union([z.literal("off"), metricSchema]).default("off"),
  period: z.enum(["Daily", "Weekly", "Monthly"]),
  chart: z.enum(chartTypes),
  appearance: z
    .enum(["Use workspace", ...chartPresets])
    .default("Use workspace"),
  grid: z.boolean().default(false),
  line: z.enum(["Fine", "Regular", "Bold"]).default("Regular"),
  average: z.union([z.literal(0), z.literal(7), z.literal(14), z.literal(30)]),
  compare: z.boolean().default(false),
});
type Configuration = z.infer<typeof configSchema>;
const savedSchema = z.object({
  version: z.literal(1),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        config: configSchema,
      }),
    )
    .max(10),
});
const defaultConfig: Configuration = {
  metric: "sales",
  linked: "off",
  period: "Daily",
  chart: "Textured bars",
  appearance: "Use workspace",
  grid: false,
  line: "Regular",
  average: 0,
  compare: false,
};
function savedViews(key: string) {
  try {
    return savedSchema.parse(JSON.parse(localStorage.getItem(key) ?? "null"))
      .items;
  } catch {
    return [];
  }
}
function Trend({
  points,
  average,
  previous,
  chart,
  grid,
  line,
  format,
  selectedDate,
  onInspect,
  onWindow,
}: {
  points: StudioPoint[];
  average: StudioPoint[];
  previous: StudioPoint[];
  chart: Configuration["chart"];
  grid: boolean;
  line: Configuration["line"];
  format: (value: number | null) => string;
  selectedDate?: string;
  onInspect: (date: string) => void;
  onWindow: (first: number, last: number) => void;
}) {
  const pattern = useId();
  const drag = useRef<number | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const match = points.findIndex(({ date }) => date === selectedDate);
  const index = match === -1 ? points.length - 1 : match;
  const selected = points[index];
  const values = [
    0,
    ...points.flatMap((p) => (p.value === null ? [] : [p.value])),
    ...average.flatMap((p) => (p.value === null ? [] : [p.value])),
    ...previous.flatMap((p) => (p.value === null ? [] : [p.value])),
  ];
  const low = Math.min(...values),
    high = Math.max(...values);
  const plotStart = 95;
  const plotWidth = 784 - plotStart;
  const x = (index: number) =>
    plotStart + (plotWidth * index) / Math.max(points.length - 1, 1);
  const y = (value: number) => 184 - (166 * (value - low)) / (high - low || 1);
  function segments(series: StudioPoint[], stepped = false) {
    const result: string[][] = [];
    let run: string[] = [];
    series.forEach((point, index) => {
      if (point.value === null) {
        if (run.length) result.push(run);
        run = [];
      } else {
        if (stepped && run.length)
          run.push(x(index) + "," + run.at(-1)!.split(",")[1]);
        run.push(x(index) + "," + y(point.value));
      }
    });
    if (run.length) result.push(run);
    return result;
  }
  function pointIndex(event: PointerEvent<SVGSVGElement>) {
    const plot = event.currentTarget;
    const matrix = plot.getScreenCTM();
    if (!matrix) return index;
    const pointer = plot.createSVGPoint();
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const fraction =
      (pointer.matrixTransform(matrix.inverse()).x - plotStart) / plotWidth;
    return Math.min(
      points.length - 1,
      Math.max(0, Math.round(fraction * (points.length - 1))),
    );
  }
  function inspect(index: number) {
    if (points[index]) onInspect(points[index].date);
  }
  if (!selected)
    return <p className="sp-empty">No financial data in this interval.</p>;
  return (
    <div className="sp-studio-trend">
      <p role="status">
        {formatDate(selected.date)} · {format(selected.value)}
        {average[index] ? " · Average " + format(average[index].value) : ""}
        {previous[index] && (
          <>
            {" "}
            · Previous {formatDate(previous[index].date)}:{" "}
            {format(previous[index].value)}
          </>
        )}
      </p>
      <svg
        viewBox="0 0 800 202"
        role="img"
        aria-label="Selected metric trend"
        onPointerMove={(event) => {
          if (event.pointerType !== "touch") inspect(pointIndex(event));
        }}
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse" || event.button !== 0) return;
          drag.current = pointIndex(event);
          setDragStart(drag.current);
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          const first = drag.current;
          const last = pointIndex(event);
          drag.current = null;
          setDragStart(null);
          if (first !== null && Math.abs(first - last) > 1)
            onWindow(Math.min(first, last), Math.max(first, last));
          else inspect(last);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setDragStart(null);
        }}
      >
        <defs>
          <linearGradient id={`${pattern}-area`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" className="sp-area-start" />
            <stop offset="1" className="sp-area-end" />
          </linearGradient>
        </defs>
        {(high === low
          ? [0]
          : grid
            ? [0, 0.25, 0.5, 0.75, 1]
            : [0, 0.5, 1]
        ).map((level) => {
          const value = low + (high - low) * level;
          return (
            <g key={level}>
              {grid && (
                <line
                  x1={plotStart}
                  x2="784"
                  y1={y(value)}
                  y2={y(value)}
                  className="sp-studio-gridline"
                />
              )}
              <text
                x={plotStart - 6}
                y={Math.max(13, y(value) + 3)}
                textAnchor="end"
                className="sp-studio-axis"
              >
                {format(value)}
              </text>
            </g>
          );
        })}
        <line
          x1={plotStart}
          x2="784"
          y1={y(0)}
          y2={y(0)}
          stroke="currentColor"
          opacity=".3"
        />
        {chart === "Dot matrix"
          ? points.map((point, index) => {
              const value = point.value;
              if (value === null || value === 0) return null;
              const magnitude = Math.abs(y(value) - y(0));
              const count =
                points.length > 90
                  ? 1
                  : Math.max(1, Math.floor(magnitude / 12));
              return (
                <g key={point.date} data-dot-date={point.date}>
                  {Array.from({ length: count }, (_, step) => (
                    <circle
                      key={step}
                      cx={x(index)}
                      cy={y(value) + Math.sign(value) * step * 10}
                      r="2.1"
                      className={`sp-studio-dot ${value < 0 ? "sp-dot-loss" : ""}`}
                    />
                  ))}
                </g>
              );
            })
          : segments(points, chart === "Stepped").map((run, index) => (
              <g key={index}>
                {chart === "Area" && run.length > 1 && (
                  <polygon
                    points={
                      run[0].split(",")[0] +
                      "," +
                      y(0) +
                      " " +
                      run.join(" ") +
                      " " +
                      run.at(-1)!.split(",")[0] +
                      "," +
                      y(0)
                    }
                    fill={`url(#${pattern}-area)`}
                  />
                )}
                <polyline
                  className="sp-studio-primary"
                  points={run.join(" ")}
                  stroke="var(--sp-visual-ink,var(--sp-plot-accent,var(--sp-accent)))"
                  strokeWidth={
                    line === "Fine" ? 1.5 : line === "Bold" ? 3.5 : 2.5
                  }
                  fill="none"
                />
              </g>
            ))}
        {dragStart !== null && (
          <rect
            x={Math.min(x(index), x(dragStart))}
            y="18"
            width={Math.abs(x(index) - x(dragStart))}
            height="166"
            className="sp-studio-range"
          />
        )}
        {segments(average).map((run, index) => (
          <polyline
            key={index}
            points={run.join(" ")}
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="5 4"
            fill="none"
          />
        ))}
        {segments(previous).map((run, index) => (
          <polyline
            key={index}
            points={run.join(" ")}
            stroke="currentColor"
            opacity=".7"
            strokeWidth="2"
            strokeDasharray="2 5"
            fill="none"
          />
        ))}
        <line
          x1={x(index)}
          x2={x(index)}
          y1="18"
          y2="184"
          stroke="currentColor"
          opacity=".5"
        />
        {selected.value !== null && (
          <circle
            cx={x(index)}
            cy={y(selected.value)}
            r="4"
            fill="var(--sp-visual-ink,var(--sp-plot-accent,var(--sp-accent)))"
          />
        )}
      </svg>
      <label>
        Inspect chart date{" "}
        <input
          type="range"
          min={0}
          max={points.length - 1}
          value={index}
          aria-valuetext={`${formatDate(selected.date)}, ${format(selected.value)}`}
          className="sp-analysis-range"
          onChange={(event) => inspect(Number(event.target.value))}
        />
      </label>
    </div>
  );
}

export default function IntelligenceStudio({
  scope,
  hybrid,
}: {
  scope: Scope;
  hybrid: boolean;
}) {
  const key = preferenceKey(scope, "studio-views");
  const [saved, setSaved] = useState(() => savedViews(key));
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [rangeError, setRangeError] = useState("");
  const rangeErrorId = useId();
  const [config, setConfig] = useState(defaultConfig);
  const [dates, setDates] = useState(() => {
    const end = dateKey(new Date());
    return { start: shiftDate(end, -29), end };
  });
  const [draft, setDraft] = useState(dates);
  const [market, setMarket] = useState<Market>("all");
  const [currency, setCurrency] = useState<Currency>("INR");
  const [zoom, setZoom] = useState(0);
  const [pan, setPan] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [inspection, setInspection] = useState("");
  const result = useRead<FrontendFinance>(
    financeEndpoint(dates, currency, market),
    scope,
  );
  const trendChart =
    config.chart !== "Textured bars" && config.chart !== "Heatmap";
  const showComparison =
    config.compare && config.period === "Daily" && trendChart;
  const priorDates = {
    start: shiftDate(dates.start, -spanDays(dates)),
    end: shiftDate(dates.start, -1),
  };
  const prior = useRead<FrontendFinance>(
    showComparison ? financeEndpoint(priorDates, currency, market) : null,
    scope,
  );
  const data = result.read.state === "ready" ? result.read.data : null;
  const series = useMemo(
    () => (data ? studioSeries(data.daily, config.metric, config.period) : []),
    [data, config.metric, config.period],
  );
  const averaged = useMemo(
    () =>
      config.period === "Daily" && config.average > 0
        ? movingAverage(series, config.average)
        : [],
    [series, config.average, config.period],
  );
  const linkedSeries = useMemo(
    () =>
      data && config.linked !== "off"
        ? studioSeries(data.daily, config.linked, config.period)
        : [],
    [data, config.linked, config.period],
  );
  const length = zoom ? Math.min(zoom, series.length) : series.length;
  const offset = Math.min(pan, Math.max(0, series.length - length));
  const points = series.slice(offset, offset + length);
  const selected =
    points.find((point) => point.date === inspection) ?? points.at(-1);
  const average = averaged.slice(offset, offset + length);
  const comparable =
    prior.read.state === "ready" && showComparison ? prior.read.data : null;
  const previous = useMemo(
    () =>
      comparable ? studioSeries(comparable.daily, config.metric, "Daily") : [],
    [comparable, config.metric],
  );
  const formatMetric = (value: number | null, metric: StudioMetric) =>
    value === null
      ? "Unavailable"
      : metric === "margin"
        ? value.toFixed(2) + "%"
        : metric === "units"
          ? value.toLocaleString("en-IN", { maximumFractionDigits: 2 })
          : money(Math.round(value), currency);
  const format = (value: number | null) => formatMetric(value, config.metric);
  const firstVisible = points[0];
  const lastVisible = points.at(-1);
  const visibleWindow =
    firstVisible && lastVisible
      ? `${formatDate(firstVisible.date)}–${formatDate(lastVisible.through)}`
      : undefined;

  function saveView() {
    const title = name.trim();
    if (!title) return;
    const items = [
      { name: title, config },
      ...saved.filter((item) => item.name !== title),
    ].slice(0, 10);
    setSaved(items);
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, items }));
      setNotice("Chart view saved in this browser.");
    } catch {
      setNotice(
        "Browser storage is unavailable. This view is available until reload.",
      );
    }
  }
  function exportCsv() {
    const unit =
      config.metric === "margin"
        ? "percent"
        : config.metric === "units"
          ? "count"
          : currency + "_minor_units";
    const csv = [
      "from,through,metric,unit,value",
      ...points.map((p) =>
        [p.date, p.through, config.metric, unit, p.value ?? ""].join(","),
      ),
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "sellerpiece-chart.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="sp-analysis-workspace sp-studio">
      <form
        className="sp-panel sp-analysis-toolbar sp-module-filters sp-studio-scope"
        aria-label="Chart filters"
        onSubmit={(event) => {
          event.preventDefault();
          const error =
            draft.start > draft.end
              ? "Start date must be on or before the end date."
              : spanDays(draft) > 366
                ? "Choose a date range of 366 days or less."
                : "";
          setRangeError(error);
          if (error) return;
          setDates(draft);
          setZoom(0);
          setPan(0);
        }}
      >
        <fieldset className="sp-studio-dates">
          <legend>Date range</legend>
          <div>
            <label>
              From
              <input
                required
                type="date"
                aria-invalid={Boolean(rangeError)}
                aria-describedby={rangeError ? rangeErrorId : undefined}
                value={draft.start}
                onChange={(e) => setDraft({ ...draft, start: e.target.value })}
              />
            </label>
            <label>
              Through
              <input
                required
                type="date"
                aria-invalid={Boolean(rangeError)}
                aria-describedby={rangeError ? rangeErrorId : undefined}
                value={draft.end}
                onChange={(e) => setDraft({ ...draft, end: e.target.value })}
              />
            </label>
            <button type="submit" className="sp-period-select">
              Apply date range
            </button>
          </div>
          {rangeError && (
            <p id={rangeErrorId} role="alert">
              {rangeError}
            </p>
          )}
        </fieldset>
        <fieldset className="sp-studio-series">
          <legend>Series scope</legend>
          <div>
            <Choice
              label="Marketplace"
              value={market}
              options={[
                { value: "all", label: "All" },
                { value: "IN", label: "India" },
                { value: "US", label: "United States" },
              ]}
              onChange={setMarket}
            />
            <Choice
              label="Currency"
              value={currency}
              options={[
                { value: "INR", label: "INR" },
                { value: "USD", label: "USD" },
              ]}
              onChange={setCurrency}
            />
          </div>
        </fieldset>
      </form>
      <section
        className={`sp-panel sp-studio-panel ${fullscreen ? "sp-studio-fullscreen" : ""}`}
        data-chart={
          config.appearance === "Use workspace"
            ? undefined
            : config.appearance.toLowerCase()
        }
        aria-label="Chart workspace"
        onKeyDown={(e) => {
          if (e.key === "Escape" && fullscreen) setFullscreen(false);
        }}
      >
        <header className="sp-analysis-heading">
          <h2>{studioMetrics[config.metric]}</h2>
          <div className="sp-studio-chart-actions">
            <button
              className="sp-period-select"
              disabled={!points.length}
              onClick={exportCsv}
            >
              Export visible data
            </button>
            <button
              className="sp-period-select"
              aria-pressed={fullscreen}
              onClick={() => setFullscreen(!fullscreen)}
            >
              {fullscreen ? "Exit full screen" : "Full screen"}
            </button>
          </div>
        </header>
        <div
          className="sp-studio-options sp-chart-toolbar"
          role="group"
          aria-label="Chart tools"
        >
          <Choice
            label="Metric"
            value={config.metric}
            options={metricChoices}
            onChange={(metric) =>
              setConfig({
                ...config,
                metric,
                linked: metric === config.linked ? "off" : config.linked,
              })
            }
          />
          <Choice
            label="Interval"
            value={config.period}
            options={(["Daily", "Weekly", "Monthly"] as const).map((v) => ({
              value: v,
              label: v,
            }))}
            onChange={(period) => {
              setConfig({ ...config, period });
              setPan(0);
              setZoom(0);
            }}
          />
          <Choice
            label="Chart"
            value={config.chart}
            options={chartTypes.map((v) => ({
              value: v,
              label: v,
            }))}
            onChange={(chart) => setConfig({ ...config, chart })}
          />
          <details className="sp-chart-inspector">
            <summary>Chart settings</summary>
            <div className="sp-chart-settings-fields">
              <Choice
                label="Chart appearance"
                value={config.appearance}
                options={(["Use workspace", ...chartPresets] as const).map(
                  (value) => ({ value, label: value }),
                )}
                onChange={(appearance) => setConfig({ ...config, appearance })}
              />
              <Choice
                label="Linked metric"
                value={config.linked}
                options={[
                  { value: "off", label: "Off" },
                  ...metricChoices.filter(
                    ({ value }) => value !== config.metric,
                  ),
                ]}
                onChange={(linked) => setConfig({ ...config, linked })}
              />
              {trendChart && (
                <>
                  {config.chart !== "Dot matrix" && (
                    <Choice
                      label="Line thickness"
                      value={config.line}
                      options={(["Fine", "Regular", "Bold"] as const).map(
                        (value) => ({ value, label: value }),
                      )}
                      onChange={(line) => setConfig({ ...config, line })}
                    />
                  )}
                  <label className="sp-motion-choice">
                    <input
                      type="checkbox"
                      checked={config.grid}
                      onChange={(event) =>
                        setConfig({ ...config, grid: event.target.checked })
                      }
                    />{" "}
                    Show chart grid
                  </label>
                </>
              )}
              {config.period === "Daily" && trendChart && (
                <Choice
                  label="Moving average"
                  value={String(config.average)}
                  options={[0, 7, 14, 30].map((v) => ({
                    value: String(v),
                    label: v ? v + " days" : "Off",
                  }))}
                  onChange={(average) =>
                    setConfig({
                      ...config,
                      average: Number(average) as Configuration["average"],
                    })
                  }
                />
              )}
              {config.period === "Daily" && trendChart && (
                <label className="sp-motion-choice">
                  <input
                    type="checkbox"
                    checked={config.compare}
                    onChange={(event) =>
                      setConfig({ ...config, compare: event.target.checked })
                    }
                  />{" "}
                  Compare previous period
                </label>
              )}
            </div>
          </details>
        </div>
        <ReadState {...result} label="financial series" />
        {showComparison && <ReadState {...prior} label="previous period" />}
        {data && (
          <>
            <p className="sp-finance-caption">
              {completeness(data.totals)} · Amazon source coverage unverified
            </p>
            {comparable && (
              <p className="sp-finance-caption">
                Dotted line · previous period, {formatDate(comparable.start)}–
                {formatDate(comparable.end)} · {completeness(comparable.totals)}
              </p>
            )}
            {config.chart === "Textured bars" ? (
              <TexturedHistory
                title="Metric by period"
                valueAxis
                points={points}
                format={format}
                selectedDate={selected?.date}
                onInspect={setInspection}
              />
            ) : config.chart === "Heatmap" ? (
              <ActivityHeatmap
                points={points}
                daily={config.period === "Daily"}
                selected={selected?.date}
                format={format}
                onInspect={setInspection}
              />
            ) : (
              <Trend
                points={points}
                average={average}
                previous={previous.slice(offset, offset + length)}
                chart={config.chart}
                grid={config.grid}
                line={config.line}
                format={format}
                selectedDate={selected?.date}
                onInspect={setInspection}
                onWindow={(first, last) => {
                  setPan(offset + first);
                  setZoom(last - first + 1);
                }}
              />
            )}
            {config.linked !== "off" && (
              <TexturedHistory
                title={studioMetrics[config.linked] + " by period"}
                points={linkedSeries.slice(offset, offset + length)}
                format={(value) =>
                  formatMetric(
                    value,
                    config.linked === "off" ? config.metric : config.linked,
                  )
                }
                selectedDate={selected?.date}
                onInspect={setInspection}
              />
            )}
            <div
              className="sp-studio-options sp-studio-viewport"
              role="group"
              aria-label="Chart view"
            >
              <button
                className="sp-period-select"
                disabled={length <= 7}
                onClick={() => {
                  setZoom(Math.max(7, Math.ceil(length / 2)));
                  setPan(
                    Math.min(
                      offset,
                      series.length - Math.max(7, Math.ceil(length / 2)),
                    ),
                  );
                }}
              >
                Zoom in
              </button>
              <button
                className="sp-period-select"
                disabled={!zoom}
                onClick={() => {
                  setZoom(0);
                  setPan(0);
                }}
              >
                Reset zoom
              </button>
              {series.length > length && (
                <label className="sp-studio-pan">
                  Pan date window
                  <input
                    type="range"
                    min={0}
                    max={series.length - length}
                    value={offset}
                    aria-valuetext={visibleWindow}
                    className="sp-analysis-range"
                    onChange={(event) => setPan(Number(event.target.value))}
                  />
                </label>
              )}
              {zoom > 0 && visibleWindow && (
                <span className="sp-visible-window">{visibleWindow}</span>
              )}
            </div>
            {hybrid && (
              <ChartInvestigation
                metric={studioMetrics[config.metric]}
                kind={
                  config.metric === "amazonFees"
                    ? "fees"
                    : config.metric === "refunds" ||
                        config.metric === "reimbursement"
                      ? "returns"
                      : config.metric === "margin" ||
                          config.metric === "netProfit"
                        ? "profit"
                        : "sales"
                }
                scope={dates}
                market={market}
                currency={currency}
                selection={
                  selected && {
                    start: selected.date,
                    end: selected.through,
                    value: format(selected.value),
                  }
                }
                comparison={comparable ? priorDates : undefined}
                coverage={completeness(data.totals)}
              />
            )}
          </>
        )}
      </section>
      <section
        className="sp-panel sp-analysis-support"
        aria-label="Saved chart views"
      >
        <header className="sp-saved-views-heading">
          <h2>Saved chart views</h2>
          <p>Keep a chart setup for this workspace in this browser.</p>
        </header>
        <div className="sp-studio-options">
          <label>
            View name
            <input
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <button
            className="sp-period-select"
            disabled={!name.trim()}
            onClick={saveView}
          >
            Save chart view
          </button>
          {saved.map((item) => (
            <button
              className="sp-period-select"
              key={item.name}
              onClick={() => {
                setConfig(item.config);
                setZoom(0);
                setPan(0);
                setName(item.name);
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
        {notice && <p role="status">{notice}</p>}
      </section>
    </div>
  );
}
