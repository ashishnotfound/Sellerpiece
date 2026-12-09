import { useMemo, useRef, useState } from "react";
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

const configSchema = z.object({
  metric: z.custom<StudioMetric>(
    (value) => typeof value === "string" && Object.hasOwn(studioMetrics, value),
  ),
  period: z.enum(["Daily", "Weekly", "Monthly"]),
  chart: z.enum(["Textured bars", "Line", "Area"]),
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
  period: "Daily",
  chart: "Textured bars",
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
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  return (
    <details
      className="sp-choice-popup"
      ref={ref}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && ref.current?.open) {
          event.stopPropagation();
          ref.current.open = false;
          summary.current?.focus();
        }
      }}
    >
      <summary ref={summary}>
        {label}: {options.find((option) => option.value === value)?.label}
      </summary>
      <div className="sp-choice-options" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            aria-pressed={value === option.value}
            onClick={() => {
              onChange(option.value);
              if (ref.current) ref.current.open = false;
              summary.current?.focus();
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
    </details>
  );
}

function Trend({
  points,
  average,
  previous,
  area,
  format,
}: {
  points: StudioPoint[];
  average: StudioPoint[];
  previous: StudioPoint[];
  area: boolean;
  format: (value: number | null) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const index = Math.min(active ?? points.length - 1, points.length - 1);
  const selected = points[index];
  const values = [
    0,
    ...points.flatMap((p) => (p.value === null ? [] : [p.value])),
    ...average.flatMap((p) => (p.value === null ? [] : [p.value])),
    ...previous.flatMap((p) => (p.value === null ? [] : [p.value])),
  ];
  const low = Math.min(...values),
    high = Math.max(...values);
  const x = (index: number) =>
    16 + (768 * index) / Math.max(points.length - 1, 1);
  const y = (value: number) => 184 - (166 * (value - low)) / (high - low || 1);
  function segments(series: StudioPoint[]) {
    const result: string[][] = [];
    let run: string[] = [];
    series.forEach((point, index) => {
      if (point.value === null) {
        if (run.length) result.push(run);
        run = [];
      } else run.push(x(index) + "," + y(point.value));
    });
    if (run.length) result.push(run);
    return result;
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
          if (event.pointerType !== "mouse") return;
          const box = event.currentTarget.getBoundingClientRect();
          setActive(
            Math.min(
              points.length - 1,
              Math.max(
                0,
                Math.round(
                  ((((event.clientX - box.left) / box.width) * 800 - 16) /
                    768) *
                    (points.length - 1),
                ),
              ),
            ),
          );
        }}
      >
        <line
          x1="16"
          x2="784"
          y1={y(0)}
          y2={y(0)}
          stroke="currentColor"
          opacity=".3"
        />
        {segments(points).map((run, index) => (
          <g key={index}>
            {area && run.length > 1 && (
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
                fill="var(--sp-plot-accent,var(--sp-accent))"
                opacity=".18"
              />
            )}
            <polyline
              points={run.join(" ")}
              stroke="var(--sp-plot-accent,var(--sp-accent))"
              strokeWidth="2.5"
              fill="none"
            />
          </g>
        ))}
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
            fill="var(--sp-plot-accent,var(--sp-accent))"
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
          onChange={(event) => setActive(Number(event.target.value))}
        />
      </label>
    </div>
  );
}

export default function IntelligenceStudio({ scope }: { scope: Scope }) {
  const key = preferenceKey(scope, "studio-views");
  const [saved, setSaved] = useState(() => savedViews(key));
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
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
  const result = useRead<FrontendFinance>(
    financeEndpoint(dates, currency, market),
    scope,
  );
  const showComparison =
    config.compare &&
    config.period === "Daily" &&
    config.chart !== "Textured bars";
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
  const length = zoom ? Math.min(zoom, series.length) : series.length;
  const offset = Math.min(pan, Math.max(0, series.length - length));
  const points = series.slice(offset, offset + length);
  const average = averaged.slice(offset, offset + length);
  const comparable =
    prior.read.state === "ready" && showComparison ? prior.read.data : null;
  const previous = useMemo(
    () =>
      comparable ? studioSeries(comparable.daily, config.metric, "Daily") : [],
    [comparable, config.metric],
  );
  const format = (value: number | null) =>
    value === null
      ? "Unavailable"
      : config.metric === "margin"
        ? value.toFixed(2) + "%"
        : config.metric === "units"
          ? value.toLocaleString("en-IN", { maximumFractionDigits: 2 })
          : money(Math.round(value), currency);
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
      <div className="sp-analysis-heading">
        <p>Explore recorded financial performance by period and marketplace.</p>
        <button
          className="sp-period-select"
          disabled={!points.length}
          onClick={exportCsv}
        >
          Export visible data
        </button>
      </div>
      <form
        className="sp-panel sp-analysis-toolbar sp-controls sp-module-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.start > draft.end || spanDays(draft) > 366) {
            setNotice("Choose a date range of 366 days or less.");
            return;
          }
          setDates(draft);
          setZoom(0);
          setPan(0);
          setNotice("");
        }}
      >
        <label>
          From
          <input
            required
            type="date"
            value={draft.start}
            onChange={(e) => setDraft({ ...draft, start: e.target.value })}
          />
        </label>
        <label>
          Through
          <input
            required
            type="date"
            value={draft.end}
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </label>
        <button type="submit" className="sp-period-select">
          Apply date range
        </button>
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
      </form>
      <section
        className={`sp-panel sp-studio-panel ${fullscreen ? "sp-studio-fullscreen" : ""}`}
        aria-label="Chart workspace"
        onKeyDown={(e) => {
          if (e.key === "Escape" && fullscreen) setFullscreen(false);
        }}
      >
        <header className="sp-analysis-heading">
          <h2>{studioMetrics[config.metric]}</h2>
          <button
            className="sp-period-select"
            aria-pressed={fullscreen}
            onClick={() => setFullscreen(!fullscreen)}
          >
            {fullscreen ? "Exit full screen" : "Full screen"}
          </button>
        </header>
        <div className="sp-studio-options">
          <Choice
            label="Metric"
            value={config.metric}
            options={Object.entries(studioMetrics).map(([value, label]) => ({
              value: value as StudioMetric,
              label,
            }))}
            onChange={(metric) => setConfig({ ...config, metric })}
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
            options={(["Textured bars", "Line", "Area"] as const).map((v) => ({
              value: v,
              label: v,
            }))}
            onChange={(chart) => setConfig({ ...config, chart })}
          />
          {config.period === "Daily" && config.chart !== "Textured bars" && (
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
          {config.period === "Daily" && config.chart !== "Textured bars" && (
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
                points={points}
                format={format}
              />
            ) : (
              <Trend
                points={points}
                average={average}
                previous={previous.slice(offset, offset + length)}
                area={config.chart === "Area"}
                format={format}
              />
            )}
            <div className="sp-studio-options">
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
                <label>
                  Pan date window
                  <input
                    type="range"
                    min={0}
                    max={series.length - length}
                    value={offset}
                    onChange={(event) => setPan(Number(event.target.value))}
                  />
                </label>
              )}
            </div>
          </>
        )}
      </section>
      <section
        className="sp-panel sp-analysis-support"
        aria-label="Saved chart views"
      >
        <h2>Saved chart views</h2>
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
