import { useRef, useState } from "react";
import {
  Activity,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  Filter,
  MoreHorizontal,
  Sparkles,
} from "lucide-react";
import type {
  FrontendFinance,
  FrontendRecommendations,
  FrontendRecordMap,
  FrontendSyncStatus,
} from "../domain/frontend-contract";
import {
  dateKey,
  endpoint,
  financeEndpoint,
  formatDate,
  money,
  shiftDate,
  spanDays,
  useRead,
  type Currency,
  type Dates,
  type Market,
  type Scope,
} from "./frontend";

import { IconButton, ReadState, completeness } from "./shared";
import { ChartInvestigation } from "./ChartInvestigation";
import { DesignChoice } from "./DesignChoice";
import { FittedMoney } from "./FittedMoney";

type Filters = { currency: Currency; market: Market };
type Range = "Weekly" | "Monthly" | "Yearly" | "Range";
type Metric = "sales" | "netSales" | "netProfit" | "units";
const metrics: Record<Metric, string> = {
  sales: "Ordered sales",
  netSales: "Net sales",
  netProfit: "Net profit",
  units: "Units sold",
};
const ranges: Range[] = ["Weekly", "Monthly", "Yearly", "Range"];
const number = new Intl.NumberFormat("en-IN");

function bounds(range: Exclude<Range, "Range">, today: string): Dates {
  if (range === "Weekly") return { start: shiftDate(today, -6), end: today };
  if (range === "Monthly") return { start: shiftDate(today, -29), end: today };
  return { start: today.slice(0, 4) + "-01-01", end: today };
}

function points(data: FrontendFinance, metric: Metric, dates: Dates) {
  const interval = Math.ceil(spanDays(dates) / 12);
  const byDate = new Map(data.daily.map((row) => [row.date, row]));
  const groups = [];
  for (
    let start = dates.start;
    start <= dates.end;
    start = shiftDate(start, interval)
  ) {
    const last = shiftDate(start, interval - 1);
    const end = last > dates.end ? dates.end : last;
    const rows = [];
    for (let date = start; date <= end; date = shiftDate(date, 1)) {
      const row = byDate.get(date);
      if (row) rows.push(row);
    }
    groups.push({ start, end, rows, partial: end !== last });
  }
  return groups.map(({ start, end, rows: group, partial }) => {
    const active = group.filter((row) => row.completeness !== "no_activity");
    const source = metric === "netProfit" ? active : group;
    const amount =
      group.length === spanDays({ start, end }) &&
      source.length &&
      source.every((row) => row[metric] !== null)
        ? source.reduce((total, row) => total + (row[metric] ?? 0), 0)
        : null;
    return {
      start,
      end,
      amount,
      label: formatDate(
        start,
        interval >= 10
          ? { month: "short", day: "numeric" }
          : { day: "numeric" },
      ),
      partial,
      estimated:
        metric === "netProfit" &&
        active.some((row) => row.completeness === "estimated"),
    };
  });
}

function RevenuePanel({
  scope,
  filters,
  setFilters,
  today,
  hybrid,
}: {
  scope: Scope;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  today: string;
  hybrid: boolean;
}) {
  const [range, setRange] = useState<Range>("Monthly");
  const [custom, setCustom] = useState(() => bounds("Monthly", today));
  const [metric, setMetric] = useState<Metric>("sales");
  const [selected, setSelected] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [compare, setCompare] = useState(true);
  const [rangeError, setRangeError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState({
    ...custom,
    ...filters,
    metric,
    compare,
    range,
  });
  const dates = range === "Range" ? custom : bounds(range, today);
  function openFilters(nextRange: Range, trigger: HTMLElement) {
    opener.current = trigger;
    const nextDates = nextRange === "Range" ? dates : bounds(nextRange, today);
    setDraft({ ...nextDates, ...filters, metric, range: nextRange, compare });
    setRangeError("");
    dialog.current?.showModal();
    setFilterOpen(true);
  }
  const previousEnd = shiftDate(dates.start, -1);
  const { read, retry } = useRead<FrontendFinance>(
    financeEndpoint(dates, filters.currency, filters.market),
    scope,
  );
  const previous = useRead<FrontendFinance>(
    compare
      ? financeEndpoint(
          { start: shiftDate(dates.start, -spanDays(dates)), end: previousEnd },
          filters.currency,
          filters.market,
        )
      : null,
    scope,
  ).read;
  const data = read.state === "ready" ? read.data : undefined;
  const value = data
    ? metric === "units"
      ? data.units
      : data.totals[metric]
    : null;
  const prev =
    previous.state === "ready"
      ? metric === "units"
        ? previous.data.units
        : previous.data.totals[metric]
      : null;
  const comparableProfit =
    metric !== "netProfit" ||
    (data?.totals.completeness === "complete" &&
      previous.state === "ready" &&
      previous.data.totals.completeness === "complete");
  const change =
    value !== null && prev !== null && prev > 0 && comparableProfit
      ? ((value - prev) * 100) / prev
      : null;
  const metricName = metrics[metric];
  const title = metric === "sales" ? "Ordered sales revenue" : metricName;
  const chart = data ? points(data, metric, dates) : [];
  const min = Math.min(0, ...chart.map(({ amount }) => amount ?? 0));
  const max = Math.max(0, ...chart.map(({ amount }) => amount ?? 0));
  const spread = max - min || 1;
  const position = (amount: number) => ((amount - min) * 100) / spread;
  const amountText = (amount: number | null) =>
    amount !== null && metric === "units"
      ? number.format(amount)
      : money(amount, filters.currency);
  const active = chart.some((point) => point.start === selected)
    ? selected
    : [...chart].reverse().find((point) => point.amount !== null)?.start;
  const activePoint = chart.find((point) => point.start === active);
  const compact = new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
  });

  return (
    <section
      className="sp-panel sp-revenue-panel"
      aria-labelledby="sp-revenue-heading"
    >
      <div className="sp-panel-heading sp-revenue-heading">
        <div>
          <h2 id="sp-revenue-heading">{title}</h2>
          <div className="sp-revenue-total">
            <span>
              {data && value === null ? "Unavailable" : amountText(value)}
            </span>
            {change !== null && (
              <span
                className={`sp-growth ${change < 0 ? "sp-negative" : change === 0 ? "sp-neutral" : ""}`}
              >
                {change > 0 ? "↗" : change < 0 ? "↘" : "→"}{" "}
                {Math.abs(change).toFixed(1)}%
              </span>
            )}
            {change !== null && (
              <span className="sp-last-period">
                vs {amountText(prev)} last period
              </span>
            )}
          </div>
        </div>
        <div className="sp-chart-tools">
          <div
            className="sp-segmented"
            role="group"
            aria-label={`${metricName} period`}
          >
            {ranges.map((item) => (
              <button
                key={item}
                aria-pressed={range === item}
                className={range === item ? "sp-active" : ""}
                onClick={(event) => {
                  if (item === "Range") {
                    openFilters(item, event.currentTarget);
                    return;
                  }
                  setRange(item);
                  setSelected("");
                }}
              >
                {item}
              </button>
            ))}
          </div>
          <IconButton
            label="Chart filters"
            onClick={(event) => openFilters(range, event.currentTarget)}
            expanded={filterOpen}
            className={filterOpen ? "sp-selected-icon" : ""}
          >
            <Filter size={14} />
          </IconButton>
        </div>
      </div>
      <ReadState read={read} retry={retry} label={title.toLowerCase()} />
      {data && (
        <div className="sp-chart-area">
          <div className="sp-y-labels" aria-hidden="true">
            {[4, 3, 2, 1, 0].map((level) => (
              <span key={level}>
                {compact.format(
                  max === min
                    ? 0
                    : (min + (spread * level) / 4) /
                        (metric === "units" ? 1 : 100),
                )}
              </span>
            ))}
          </div>
          <div
            className="sp-bar-chart"
            style={{
              gridTemplateColumns: `repeat(${chart.length},minmax(0,1fr))`,
            }}
          >
            {chart.map((item) => {
              const label =
                item.start === item.end
                  ? formatDate(item.start)
                  : `${formatDate(item.start)}–${formatDate(item.end)}`;
              return (
                <button
                  className={`sp-bar-column ${active === item.start ? "sp-chosen" : ""}`}
                  key={item.start}
                  data-partial={item.partial || undefined}
                  onClick={() => setSelected(item.start)}
                  aria-pressed={active === item.start}
                  aria-label={`${label}, ${metrics[metric]}: ${item.amount === null ? "Unavailable" : amountText(item.amount)}${item.estimated ? ", estimated" : ""}${item.partial ? ", partial interval" : ""}`}
                >
                  <span className="sp-bar-track">
                    {item.amount !== null && (
                      <span
                        className={`sp-bar ${item.amount < 0 ? "sp-hybrid-negative" : ""}`}
                        style={{
                          bottom: `${position(Math.min(item.amount, 0))}%`,
                          height: `${Math.max(0.65, (Math.abs(item.amount) * 100) / spread)}%`,
                        }}
                      />
                    )}
                  </span>
                  {active === item.start && item.amount !== null && (
                    <span
                      className="sp-bar-tip"
                      aria-hidden="true"
                      style={{
                        bottom: `clamp(37px, ${position(Math.max(item.amount, 0))}%, calc(100% - 20px))`,
                      }}
                    >
                      {amountText(item.amount)}
                    </span>
                  )}
                  <span className="sp-month-label">
                    {item.label}
                    {item.partial ? "*" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="sp-grid-lines" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      )}
      {chart.length > 1 && (
        <div
          className="sp-overview-chart-stepper"
          role="group"
          aria-label={`Inspect ${metricName.toLowerCase()} chart`}
        >
          {([-1, 1] as const).map((delta) => {
            const index = chart.findIndex((point) => point.start === active);
            const next = chart[index + delta];
            return (
              <IconButton
                key={delta}
                label={
                  delta < 0 ? "Previous chart interval" : "Next chart interval"
                }
                disabled={!next}
                onClick={() => next && setSelected(next.start)}
              >
                {delta < 0 ? (
                  <ChevronLeft size={16} />
                ) : (
                  <ChevronRight size={16} />
                )}
              </IconButton>
            );
          })}
        </div>
      )}
      <p className="sp-finance-caption" aria-live="polite">
        {metrics[metric]}
        {data ? ` · ${completeness(data.totals)}` : ""}
        {chart.some((point) => point.partial) && " · * Partial final interval"}
        {activePoint && (
          <>
            {" "}
            · {formatDate(activePoint.start)}
            {activePoint.start !== activePoint.end
              ? `–${formatDate(activePoint.end)}`
              : ""}{" "}
            <span className="sp-chart-highlight">
              {amountText(activePoint.amount)}
              {activePoint.estimated ? " estimated" : ""}
              {activePoint.partial ? " · Partial interval" : ""}
            </span>
          </>
        )}
      </p>
      {metric === "netProfit" && data && data.totals.netProfit === null && (
        <p className="sp-finance-caption">
          <a className="sp-text-link" href="#Profit & loss">
            Review financial completeness
          </a>
        </p>
      )}
      {hybrid && data && (
        <ChartInvestigation
          metric={metrics[metric]}
          kind={metric === "netProfit" ? "profit" : "sales"}
          scope={dates}
          market={filters.market}
          currency={filters.currency}
          selection={
            activePoint && {
              start: activePoint.start,
              end: activePoint.end,
              value: amountText(activePoint.amount),
            }
          }
          comparison={
            previous.state === "ready" && compare
              ? { start: previous.data.start, end: previous.data.end }
              : undefined
          }
          coverage={completeness(data.totals)}
        />
      )}
      <dialog
        ref={dialog}
        className="sp-overview-filter-dialog"
        aria-labelledby="sp-overview-filter-heading"
        onClose={() => {
          setFilterOpen(false);
          opener.current?.focus();
        }}
      >
        <form
          className="sp-controls"
          onSubmit={(event) => {
            event.preventDefault();
            const days = spanDays(draft);
            if (days < 1 || days > 366 || !Number.isFinite(days)) {
              setRangeError("Choose an inclusive range of 1–366 days.");
              return;
            }
            setRangeError("");
            if (draft.range === "Range")
              setCustom({ start: draft.start, end: draft.end });
            setRange(draft.range);
            setMetric(draft.metric);
            setFilters({ currency: draft.currency, market: draft.market });
            setCompare(draft.compare);
            setSelected("");
            dialog.current?.close();
          }}
        >
          <h3 id="sp-overview-filter-heading">Chart filters</h3>
          <label>
            Metric{" "}
            <select
              value={draft.metric}
              onChange={(event) =>
                setDraft({ ...draft, metric: event.target.value as Metric })
              }
            >
              {Object.entries(metrics).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Currency{" "}
            <select
              value={draft.currency}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  currency: event.target.value as Currency,
                })
              }
            >
              <option value="INR">INR</option>
              <option value="USD">USD</option>
            </select>
          </label>
          <label>
            Marketplace{" "}
            <select
              value={draft.market}
              onChange={(event) =>
                setDraft({ ...draft, market: event.target.value as Market })
              }
            >
              <option value="all">All marketplaces</option>
              <option value="IN">India</option>
              <option value="US">United States</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.compare}
              onChange={(event) =>
                setDraft({ ...draft, compare: event.target.checked })
              }
            />{" "}
            Compare to previous period
          </label>
          {draft.range === "Range" && (
            <>
              <label>
                Start{" "}
                <input
                  type="date"
                  required
                  value={draft.start}
                  onChange={(event) =>
                    setDraft({ ...draft, start: event.target.value })
                  }
                />
              </label>
              <label>
                End{" "}
                <input
                  type="date"
                  required
                  value={draft.end}
                  onChange={(event) =>
                    setDraft({ ...draft, end: event.target.value })
                  }
                />
              </label>
              {rangeError && <span role="alert">{rangeError}</span>}
            </>
          )}
          <div className="sp-overview-filter-actions">
            <button
              type="button"
              className="sp-period-select"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="sp-period-select">
              Apply
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

function CalendarPanel({
  scope,
  filters,
  today,
}: {
  scope: Scope;
  filters: Filters;
  today: string;
}) {
  const [month, setMonth] = useState(() => today.slice(0, 7) + "-01");
  const [selected, setSelected] = useState(today);
  const start = new Date(month);
  const monthAt = (offset: number) =>
    dateKey(
      new Date(
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1),
      ),
    );
  const end = shiftDate(monthAt(1), -1);
  const days = spanDays({ start: month, end });
  const offset = (start.getUTCDay() + 6) % 7;
  const { read, retry } = useRead<FrontendFinance>(
    financeEndpoint(
      { start: selected, end: selected },
      filters.currency,
      filters.market,
    ),
    scope,
  );
  const daily =
    read.state === "ready"
      ? read.data.daily.find((entry) => entry.date === selected)
      : undefined;
  function navigate(amount: number) {
    const next = monthAt(amount);
    setMonth(next);
    setSelected(next);
  }

  return (
    <section
      className="sp-panel sp-calendar-panel"
      aria-label="Business performance calendar"
    >
      <div className="sp-calendar-title">
        <IconButton label="Previous month" onClick={() => navigate(-1)}>
          <ChevronLeft size={14} />
        </IconButton>
        <strong>{formatDate(month, { month: "long", year: "numeric" })}</strong>
        <IconButton label="Next month" onClick={() => navigate(1)}>
          <ChevronRight size={14} />
        </IconButton>
      </div>
      <div
        className="sp-calendar-grid"
        style={{
          gridTemplateRows: `22px repeat(${Math.ceil((offset + days) / 7)},minmax(0,1fr))`,
        }}
      >
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
          <span className="sp-weekday" title={name} key={name}>
            {name[0]}
          </span>
        ))}
        {Array.from({ length: offset }, (_, index) => (
          <span key={`blank${index}`} />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const date = shiftDate(month, index);
          return (
            <button
              aria-label={formatDate(date, {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
              aria-pressed={selected === date}
              aria-current={today === date ? "date" : undefined}
              data-recorded={
                (daily?.date === date &&
                  daily.completeness !== "no_activity") ||
                undefined
              }
              tabIndex={selected === date ? 0 : -1}
              onKeyDown={(event) => {
                const offsets: Record<string, number> = {
                  ArrowLeft: -1,
                  ArrowRight: 1,
                  ArrowUp: -7,
                  ArrowDown: 7,
                };
                const delta = offsets[event.key];
                if (!delta && event.key !== "Home" && event.key !== "End")
                  return;
                event.preventDefault();
                const target =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? days - 1
                      : Math.max(0, Math.min(days - 1, index + delta));
                const buttons =
                  event.currentTarget.parentElement?.querySelectorAll("button");
                buttons?.item(target)?.focus();
              }}
              key={date}
              className={selected === date ? "sp-day-active" : ""}
              onClick={() => setSelected(date)}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      <ReadState read={read} retry={retry} label="daily financials" />
      {daily && (
        <div className="sp-daily-total" aria-live="polite">
          <span className="sp-mini-chart">
            <ChartNoAxesColumn size={17} />
          </span>
          <div>
            <strong>{money(daily.netSales, filters.currency)}</strong>
            <span className="sp-daily-label">Net sales</span>
          </div>
          <small>
            {daily.units} units · Profit{" "}
            <span
              className={
                daily.netProfit === null || daily.netProfit === 0
                  ? "sp-fin-neutral"
                  : daily.netProfit < 0
                    ? "sp-fin-loss"
                    : "sp-fin-gain"
              }
            >
              {money(daily.netProfit, filters.currency)}
            </span>
            {daily.completeness === "estimated" ? " est." : ""}
          </small>
        </div>
      )}
    </section>
  );
}

const colors = ["#f6a01b", "#f16a2b", "#46c58a", "#39b9a0", "#a386fb"];

function SpendingPanel({
  scope,
  filters,
  today,
}: {
  scope: Scope;
  filters: Filters;
  today: string;
}) {
  const [period, setPeriod] = useState("Last 30 Days");
  const start =
    period === "This Year"
      ? today.slice(0, 4) + "-01-01"
      : shiftDate(today, period === "Last 7 Days" ? -6 : -29);
  const { read, retry } = useRead<FrontendFinance>(
    financeEndpoint({ start, end: today }, filters.currency, filters.market),
    scope,
  );
  const data = read.state === "ready" ? read.data.totals : undefined;
  const categories = [
    { label: "Amazon fees", value: data?.amazonFees },
    { label: "Manufacturing costs", value: data?.cogs },
    { label: "Advertising", value: data?.advertising },
    { label: "Shipping", value: data?.shipping },
    { label: "Operating expenses", value: data?.expenses },
  ];
  const positiveTotal = categories.reduce(
    (sum, row) => sum + Math.max(0, row.value ?? 0),
    0,
  );
  const charges = categories.reduce((sum, row) => sum + (row.value ?? 0), 0);
  let angle = 0;
  const segments = categories.flatMap(({ value }, index) => {
    if (!value || value < 0) return [];
    const previous = angle;
    angle += (value * 360) / positiveTotal;
    return [`${colors[index]} ${previous}deg ${angle}deg`];
  });
  const largest = categories.reduce((first, row) =>
    (row.value ?? 0) > (first.value ?? 0) ? row : first,
  );
  return (
    <section
      className="sp-panel sp-spending-panel"
      aria-labelledby="sp-spending-heading"
    >
      <div className="sp-panel-heading">
        <h2 id="sp-spending-heading">Spending</h2>
        <DesignChoice
          label="Period"
          value={period}
          onChange={setPeriod}
          options={["Last 7 Days", "Last 30 Days", "This Year"].map(
            (value) => ({ value, label: value }),
          )}
        />
      </div>
      <ReadState read={read} retry={retry} label="spending" />
      {data && (
        <>
          <div className="sp-spending-content">
            <div className="sp-donut-wrap">
              <div
                className="sp-donut"
                style={{
                  background: segments.length
                    ? `conic-gradient(from -88deg,${segments.join(",")})`
                    : "var(--sp-edge)",
                }}
              >
                <div className="sp-donut-center">
                  <FittedMoney
                    label="Recorded spend"
                    amount={charges}
                    currency={filters.currency}
                  />
                  <span>Recorded spend</span>
                </div>
              </div>
              {positiveTotal > 0 && largest.value !== undefined && (
                <div className="sp-donut-tag" title={largest.label}>
                  <span>◆ {money(largest.value, filters.currency)}</span>
                  <b>
                    {Math.round((largest.value * 100) / positiveTotal)}% of
                    charges
                  </b>
                </div>
              )}
            </div>
            <div className="sp-legend">
              {categories.map(({ label, value }, index) => {
                const text =
                  label === "Manufacturing costs" && data.missingCostLines
                    ? value
                      ? `${money(value, filters.currency)} known`
                      : "Unknown"
                    : money(value ?? null, filters.currency);
                return (
                  <div key={label} title={`${label}: ${text}`}>
                    <i style={{ background: colors[index] }} />
                    <span>
                      {label}
                      <small>{text}</small>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="sp-spending-note">
            <span aria-hidden="true">◐</span>
            <p>
              {completeness(data)}.{" "}
              {categories.some(({ value }) => (value ?? 0) < 0)
                ? "Net spend includes credits. The ring shows charges."
                : "Amazon source coverage is unverified."}
            </p>
          </div>
        </>
      )}
    </section>
  );
}

function SummaryPanel({ scope, hybrid }: { scope: Scope; hybrid: boolean }) {
  const status = useRead<FrontendSyncStatus>("/status", scope);
  const recommendations = useRead<FrontendRecommendations>(
    "/recommendations",
    scope,
  );
  const [expanded, setExpanded] = useState(false);
  const completed =
    recommendations.read.state === "ready" && recommendations.read.data.enabled
      ? recommendations.read.data.jobs.find((job) => job.state === "completed")
      : undefined;
  const latest =
    status.read.state === "ready" ? status.read.data.jobs[0] : undefined;
  const lastSuccess =
    status.read.state === "ready" ? status.read.data.asOfLastSuccess : null;
  const featured = hybrid ? completed : undefined;
  return (
    <section
      className="sp-panel sp-summary-panel"
      aria-labelledby="sp-summary-heading"
    >
      <div className="sp-panel-heading">
        <h2 id="sp-summary-heading">
          <Sparkles size={14} className="sp-sparkle" /> Business insights
        </h2>
        <IconButton
          label="Synchronization details"
          onClick={() => setExpanded(!expanded)}
          expanded={expanded}
        >
          <MoreHorizontal size={16} />
        </IconButton>
      </div>
      <ReadState {...status} label="synchronization status" />
      <ReadState {...recommendations} label="recommendations" />
      {recommendations.read.state === "ready" && !featured && (
        <p className="sp-summary-copy">
          {!recommendations.read.data.enabled
            ? "Recommendation runs are unavailable for this workspace."
            : completed
              ? "A completed recommendation run is available."
              : "No completed recommendation runs yet."}
        </p>
      )}
      {featured && (
        <dl className="sp-insight-findings">
          <div>
            <dt>Recommendations</dt>
            <dd>{number.format(featured.recommended)}</dd>
          </div>
          <div>
            <dt>Held for review</dt>
            <dd>{number.format(featured.held)}</dd>
          </div>
          <div>
            <dt>Processed</dt>
            <dd>{number.format(featured.processed)}</dd>
          </div>
        </dl>
      )}
      {expanded && (
        <p className="sp-expanded-copy">
          {latest
            ? `Latest job: ${latest.provider}, ${latest.status}.${latest.status === "running" && latest.recovery === "operator_review_if_interrupted" ? " Interrupted legacy jobs require operator review." : ""}`
            : "No synchronization job is available."}
        </p>
      )}
      <div className={featured ? "sp-hybrid-sync-line" : "sp-summary-stats"}>
        <div>
          <span>Last successful Amazon sync</span>
          <strong>
            {lastSuccess ? (
              <time title={lastSuccess} dateTime={lastSuccess}>
                {formatDate(lastSuccess)}
              </time>
            ) : (
              "—"
            )}
          </strong>
        </div>
        {!featured && (
          <div>
            <span>Recommendations in latest completed run</span>
            <strong>{completed?.recommended ?? "—"}</strong>
          </div>
        )}
      </div>
      <div className="sp-ask-form sp-insight-link">
        <Activity size={14} />
        <a href="#Alerts">Inventory alerts ↗</a>
        <a href="#Repricer">Recommendations ↗</a>
      </div>
    </section>
  );
}

function SettlementsPanel({
  scope,
  filters,
}: {
  scope: Scope;
  filters: Filters;
}) {
  const { read, retry } = useRead<FrontendRecordMap["settlements"][]>(
    endpoint("/records/settlements", {
      limit: "3",
      currency: filters.currency,
      marketplace: filters.market === "all" ? "" : filters.market,
    }),
    scope,
  );
  const payoutCount = read.state === "ready" ? read.data.length : 0;
  const receivedCount =
    read.state === "ready"
      ? read.data.filter((item) => item.status === "Received").length
      : 0;
  return (
    <section
      className="sp-panel sp-invoices-panel"
      aria-labelledby="sp-settlements-heading"
    >
      <div className="sp-panel-heading">
        <h2 id="sp-settlements-heading">Settlements</h2>
      </div>
      <div className="sp-score-bar">
        <span>{payoutCount ? "Payouts received" : "Amazon payouts"}</span>
        <i aria-hidden="true">
          {payoutCount > 0 && (
            <b style={{ width: `${(receivedCount / payoutCount) * 100}%` }} />
          )}
        </i>
        {payoutCount > 0 && (
          <strong>
            {receivedCount} of {payoutCount} shown
          </strong>
        )}
      </div>
      <ReadState read={read} retry={retry} label="settlements" />
      {read.state === "ready" && (
        <div className="sp-invoice-list">
          {read.data.length ? (
            read.data.map((item) => (
              <div className="sp-invoice-row" key={item.id}>
                <div className="sp-invoice-date">
                  <strong>
                    {formatDate(item.receivedDate ?? item.expectedDate)}
                  </strong>
                  <span>{item.receivedDate ? "Received" : "Expected"}</span>
                </div>
                <span
                  className={`sp-status ${item.status === "Received" ? "sp-green" : "sp-yellow"}`}
                >
                  <i />
                  {item.status}
                </span>
                <span className="sp-invoice-name" title={item.reference}>
                  {item.reference}
                </span>
                <div className="sp-invoice-amount">
                  <FittedMoney
                    label="Settlement amount"
                    currency={item.currency}
                    amount={
                      item.status === "Received"
                        ? (item.receivedAmount ?? null)
                        : item.expectedAmount
                    }
                  />
                </div>
              </div>
            ))
          ) : (
            <p className="sp-summary-copy">
              No settlements in this marketplace and currency.
            </p>
          )}
        </div>
      )}
      <a className="sp-view-all" href="#Settlements">
        View all settlements <span>↗</span>
      </a>
    </section>
  );
}

export default function SellerDashboard({
  scope,
  hybrid,
}: {
  scope: Scope;
  hybrid: boolean;
}) {
  const [filters, setFilters] = useState<Filters>({
    currency: "INR",
    market: "all",
  });
  const [today] = useState(() => dateKey(new Date()));
  return (
    <div className="sp-dashboard-content">
      <div className="sp-top-grid">
        <RevenuePanel
          scope={scope}
          filters={filters}
          setFilters={setFilters}
          today={today}
          hybrid={hybrid}
        />
        <CalendarPanel scope={scope} filters={filters} today={today} />
      </div>
      <div className="sp-bottom-grid">
        <SummaryPanel scope={scope} hybrid={hybrid} />
        <SpendingPanel scope={scope} filters={filters} today={today} />
        <SettlementsPanel scope={scope} filters={filters} />
      </div>
    </div>
  );
}
