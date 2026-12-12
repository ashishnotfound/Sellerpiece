import { useState } from "react";
import type {
  FrontendFinance,
  SettlementSummary,
} from "../domain/frontend-contract";
import {
  endpoint,
  financeEndpoint,
  formatDate,
  money,
  spanDays,
  useRead,
  type Currency,
  type Dates,
  type Market,
  type Scope,
} from "./frontend";
import { ChartInvestigation } from "./ChartInvestigation";
import { DesignChoice } from "./DesignChoice";
import { ReadState, completeness } from "./shared";

export type AnalysisFilter = Dates & { currency: Currency; market: Market };
type Point = { date: string; value: number | null; comparison?: number };

export function MetricStrip({
  metrics,
}: {
  metrics: { label: string; value: string | number; note?: string }[];
}) {
  return (
    <dl className="sp-analysis-metrics">
      {metrics.map(({ label, value, note }) => (
        <div key={label} className="sp-panel">
          <dt>{label}</dt>
          <dd>{value}</dd>
          {note && <dd className="sp-metric-note">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function TexturedHistory({
  title,
  points,
  format,
  controls,
  selectedDate,
  onInspect,
  valueAxis = false,
}: {
  title: string;
  points: Point[];
  format: (value: number | null) => string;
  controls?: React.ReactNode;
  selectedDate?: string;
  onInspect?: (date: string) => void;
  valueAxis?: boolean;
}) {
  const [selected, setSelected] = useState("");
  const hasLosses = points.some(({ value }) => value !== null && value < 0);
  const usableHeight = hasLosses ? 34 : 77;
  const scale = Math.max(
    1,
    ...points.flatMap(({ value, comparison }) => [
      Math.abs(value ?? 0),
      Math.abs(comparison ?? 0),
    ]),
  );
  const active =
    points.find(({ date }) => date === (selectedDate ?? selected)) ??
    points.at(-1);
  const tick = Math.max(1, Math.ceil(points.length / 7));
  function inspect(date: string) {
    setSelected(date);
    onInspect?.(date);
  }
  return (
    <section className="sp-panel sp-analysis-plot" aria-label={title}>
      <header>
        <div>
          <h2>{title}</h2>
          {active && (
            <p className="sp-plot-readout" aria-live="polite">
              <time dateTime={active.date}>{formatDate(active.date)}</time>
              <strong>
                {format(active.value)}
                {active.comparison !== undefined && (
                  <span className="sp-plot-series-label"> received</span>
                )}
              </strong>
              {active.comparison !== undefined && (
                <span>{format(active.comparison)} expected</span>
              )}
            </p>
          )}
        </div>
        {controls}
      </header>
      {points.length ? (
        <div className={valueAxis ? "sp-scaled-analysis" : undefined}>
          {valueAxis && (
            <div
              className="sp-analysis-value-axis"
              aria-label="Chart value scale"
            >
              {(hasLosses ? [1, 0.5, 0, -0.5, -1] : [1, 0.5, 0]).map(
                (fraction) => (
                  <span
                    key={fraction}
                    style={{
                      top: hasLosses
                        ? `${50 - fraction * usableHeight}%`
                        : `calc(${100 - fraction * usableHeight}% - 29px)`,
                    }}
                  >
                    {format(Math.round(scale * fraction))}
                  </span>
                ),
              )}
            </div>
          )}
          <div
            className="sp-analysis-chart"
            role="group"
            aria-label="Chart dates"
            aria-description="Use Left and Right to inspect adjacent dates, or Home and End for the first and last dates."
          >
            <div
              className="sp-analysis-bars"
              style={{
                gridTemplateColumns: `repeat(${points.length},minmax(${points.length > 20 ? 11 : 22}px,1fr))`,
              }}
            >
              {points.map(({ date, value, comparison }, i) => (
                <button
                  type="button"
                  className={`sp-bar-column ${active?.date === date ? "sp-chosen" : ""}`}
                  key={date}
                  aria-pressed={active?.date === date}
                  tabIndex={active?.date === date ? 0 : -1}
                  aria-label={`${formatDate(date)}: ${format(value)}${comparison === undefined ? "" : ", expected " + format(comparison)}`}
                  onClick={() => inspect(date)}
                  onKeyDown={(event) => {
                    const last = points.length - 1;
                    const next =
                      event.key === "ArrowLeft"
                        ? Math.max(0, i - 1)
                        : event.key === "ArrowRight"
                          ? Math.min(last, i + 1)
                          : event.key === "Home"
                            ? 0
                            : event.key === "End"
                              ? last
                              : null;
                    if (next === null) return;
                    event.preventDefault();
                    const button =
                      event.currentTarget.parentElement?.children.item(next);
                    if (button instanceof HTMLButtonElement) button.focus();
                    inspect(points[next].date);
                  }}
                >
                  {comparison !== undefined && (
                    <span
                      className="sp-comparison-bar"
                      style={{
                        height: `${(Math.abs(comparison) / scale) * usableHeight}%`,
                      }}
                    />
                  )}
                  {value !== null && value !== 0 && (
                    <span
                      className={`sp-bar ${value < 0 ? "sp-loss-bar" : ""}`}
                      style={{
                        height: `${Math.max(1, (Math.abs(value) / scale) * usableHeight)}%`,
                        ...(hasLosses
                          ? value < 0
                            ? { top: "50%", bottom: "auto" }
                            : { bottom: "50%" }
                          : {}),
                      }}
                    />
                  )}
                  {i % tick === 0 && (
                    <span className="sp-axis-date">{formatDate(date)}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <p className="sp-empty">No activity in this date range.</p>
      )}
    </section>
  );
}

export function SalesAnalysis({
  scope,
  filter,
}: {
  scope: Scope;
  filter: AnalysisFilter;
}) {
  const [metric, setMetric] = useState<"sales" | "units" | "netProfit">(
    "sales",
  );
  const { read, retry } = useRead<FrontendFinance>(
    financeEndpoint(
      { start: filter.start, end: filter.end },
      filter.currency,
      filter.market,
    ),
    scope,
  );
  if (read.state !== "ready")
    return (
      <div className="sp-panel sp-analysis-status">
        <ReadState read={read} retry={retry} label="sales activity" />
      </div>
    );
  const { totals, orderCount, units, daily } = read.data;
  const format = (value: number | null) =>
    metric === "units"
      ? value === null
        ? "—"
        : new Intl.NumberFormat("en-IN").format(value)
      : money(value, filter.currency);
  return (
    <>
      <MetricStrip
        metrics={[
          {
            label: "Ordered sales",
            value: money(totals.sales, filter.currency),
          },
          { label: "Total orders", value: orderCount.toLocaleString("en-IN") },
          { label: "Units sold", value: units.toLocaleString("en-IN") },
          {
            label: "Net profit",
            value: money(totals.netProfit, filter.currency),
            note: completeness(totals),
          },
        ]}
      />
      <TexturedHistory
        title="Sales activity"
        points={daily.map((day) => ({ date: day.date, value: day[metric] }))}
        format={format}
        controls={
          <DesignChoice
            label="Metric"
            value={metric}
            options={[
              { value: "sales", label: "Ordered sales" },
              { value: "units", label: "Units sold" },
              { value: "netProfit", label: "Net profit" },
            ]}
            onChange={setMetric}
          />
        }
      />
    </>
  );
}

export function FinanceActivityAnalysis({
  scope,
  filter,
  metric,
}: {
  scope: Scope;
  filter: AnalysisFilter;
  metric: "amazonFees" | "expenses";
}) {
  const [selected, setSelected] = useState("");
  const bounded = spanDays(filter) <= 366;
  const result = useRead<FrontendFinance>(
    bounded ? financeEndpoint(filter, filter.currency, filter.market) : null,
    scope,
  );
  const fees = metric === "amazonFees";
  const title = fees
    ? "Reconciled Amazon fees"
    : "Allocated operating expenses";
  if (!bounded)
    return (
      <p className="sp-read-state">
        The summary is available for a range of 366 days or less. The record
        list below still uses your selected dates.
      </p>
    );
  if (result.read.state !== "ready")
    return <ReadState {...result} label={title.toLowerCase()} />;
  const { totals, daily, expenseBreakdown } = result.read.data;
  const format = (value: number | null) => money(value, filter.currency);
  const current = daily.find(({ date }) => date === selected) ?? daily.at(-1);
  return (
    <div className="sp-finance-activity">
      <div className="sp-finance-activity-summary">
        <MetricStrip
          metrics={[
            {
              label: title,
              value: format(totals[metric]),
              note: "Selected period · " + completeness(totals),
            },
          ]}
        />
        <p className="sp-finance-caption">
          {fees
            ? "The total reconciles actual fees and remaining estimates. The ledger below lists individual recorded entries."
            : "Recurring expenses are allocated to the dates they cover. The history below lists original expense records."}{" "}
          Amazon source coverage is unverified.
        </p>
        {!fees && expenseBreakdown.length > 0 && (
          <ul
            className="sp-finance-activity-categories"
            aria-label="Allocated expense categories"
          >
            {expenseBreakdown.map(({ category, amount }) => (
              <li key={category}>
                <span>{category}</span>
                <strong>{format(amount)}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <TexturedHistory
          title={fees ? "Fees by posting day" : "Operating expenses by day"}
          points={daily.map(({ date, ...day }) => ({
            date,
            value: day[metric],
          }))}
          format={format}
          onInspect={setSelected}
        />
        <ChartInvestigation
          metric={title}
          kind={fees ? "fees" : "expenses"}
          scope={filter}
          market={filter.market}
          currency={filter.currency}
          selection={
            current && {
              start: current.date,
              end: current.date,
              value: format(current[metric]),
            }
          }
          coverage={
            completeness(totals) + " · Amazon source coverage unverified"
          }
        />
      </div>
    </div>
  );
}

export function SettlementAnalysis({
  scope,
  filter,
}: {
  scope: Scope;
  filter: AnalysisFilter;
}) {
  const { read, retry } = useRead<SettlementSummary>(
    endpoint("/settlements/summary", {
      start: filter.start,
      end: filter.end,
      currency: filter.currency,
      marketplace: filter.market === "all" ? "" : filter.market,
    }),
    scope,
  );
  if (read.state !== "ready")
    return (
      <div className="sp-panel sp-analysis-status">
        <ReadState read={read} retry={retry} label="payout totals" />
      </div>
    );
  const { data } = read,
    format = (value: number | null) => money(value, filter.currency);
  return (
    <>
      <MetricStrip
        metrics={[
          {
            label: "Received payouts",
            value: format(data.received),
            note: data.unverifiedReceipts ? "Known receipts only" : undefined,
          },
          { label: "Expected payouts", value: format(data.expected) },
          {
            label: "Outstanding",
            value: format(data.outstanding),
            note: `${data.pending} pending`,
          },
          {
            label: "Reconciliation differences",
            value: data.discrepancies,
            note: `${data.unverifiedReceipts} missing receipt amounts`,
          },
        ]}
      />
      <div className="sp-analysis-split">
        <TexturedHistory
          title="Payout history"
          format={format}
          points={data.timeline.map(({ date, received, expected }) => ({
            date,
            value: received,
            comparison: expected,
          }))}
        />
        <aside className="sp-panel sp-analysis-support">
          <h2>Upcoming payouts</h2>
          <p>
            {data.pending} pending · {data.settled} received
          </p>
          {data.upcoming.length ? (
            <ul>
              {data.upcoming.map((row, i) => (
                <li key={row.reference + i}>
                  <span>
                    {row.reference}
                    <small>{formatDate(row.expectedDate)}</small>
                  </span>
                  <strong>{format(row.expectedAmount)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p>No upcoming payouts in this date range.</p>
          )}
          {data.unverifiedReceipts > 0 && (
            <p>Some received payouts still need a recorded receipt amount.</p>
          )}
        </aside>
      </div>
    </>
  );
}

export function ReturnsAnalysis({
  scope,
  filter,
}: {
  scope: Scope;
  filter: AnalysisFilter;
}) {
  const { read, retry } = useRead<FrontendFinance>(
    financeEndpoint(
      { start: filter.start, end: filter.end },
      filter.currency,
      filter.market,
    ),
    scope,
  );
  if (read.state !== "ready")
    return (
      <div className="sp-panel sp-analysis-status">
        <ReadState
          read={read}
          retry={retry}
          label="refund and reimbursement totals"
        />
      </div>
    );
  const format = (value: number | null) => money(value, filter.currency);
  const { totals, daily } = read.data;
  return (
    <>
      <MetricStrip
        metrics={[
          { label: "Recorded refunds", value: format(totals.refunds) },
          {
            label: "Recorded reimbursements",
            value: format(totals.reimbursement),
          },
          { label: "Financial completeness", value: completeness(totals) },
        ]}
      />
      <TexturedHistory
        title="Recorded refund activity"
        points={daily.map((day) => ({ date: day.date, value: day.refunds }))}
        format={format}
      />
    </>
  );
}
