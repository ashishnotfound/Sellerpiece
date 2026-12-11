import { useRef, useState } from "react";
import {
  productRankingOptions,
  type FrontendFinance,
  type FrontendInventoryHealth,
  type FrontendProductLeaders,
  type ProductLeader,
  type ProductRankingMetric,
  type SettlementSummary,
} from "../domain/frontend-contract";
import { DesignChoice } from "./DesignChoice";
import { financialMetrics, type CommandMetric } from "./command-layout";
import { completeness } from "./shared";
import { formatDate, money, type Currency, type Read } from "./frontend";
import { Spark, WidgetState } from "./CommandWidget";

const number = new Intl.NumberFormat();

type FinanceComparison = Read<FrontendFinance>;

const routes = {
  sales: "#Sales%20Intelligence",
  netSales: "#Profit%20%26%20loss",
  netProfit: "#Profit%20%26%20loss",
  units: "#Sales%20history",
  amazonFees: "#Amazon%20fees",
  advertising: "#Advertising",
};

const tones = {
  sales: "revenue",
  netSales: "revenue",
  netProfit: "positive",
  units: "units",
  amazonFees: "warning",
  advertising: "units",
};

const percent = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

function PeriodChange({
  value,
  previous,
  comparison,
  format,
  direction,
}: {
  value: number | null;
  previous: number | null;
  comparison: FinanceComparison;
  format: (value: number) => string;
  direction?: "higher" | "lower";
}) {
  if (comparison.state === "loading")
    return <small>Comparing periods...</small>;
  if (
    comparison.state === "ready" &&
    comparison.data.totals.completeness === "no_activity"
  )
    return <small>No activity recorded in the previous period</small>;
  if (value === null || previous === null)
    return <small>Previous-period comparison unavailable</small>;
  const delta = value - previous;
  if (!Number.isSafeInteger(delta))
    return <small>Change is outside the supported display range</small>;
  const rate = previous === 0 ? null : delta / Math.abs(previous);
  const tone =
    delta && direction
      ? (direction === "higher" ? delta > 0 : delta < 0)
        ? "positive"
        : "negative"
      : undefined;
  return (
    <small className="sp-cc-delta" data-tone={tone}>
      <strong>
        {delta < 0 ? "−" : delta > 0 ? "+" : ""}
        {format(Math.abs(delta))}
      </strong>
      {rate !== null && <span> ({percent.format(rate)})</span>}
      {rate === null && <span> from zero recorded</span>}
    </small>
  );
}

export function FinancialPulse({
  data,
  metrics,
  comparison,
}: {
  data: FrontendFinance;
  metrics: CommandMetric[];
  comparison: FinanceComparison;
}) {
  if (data.totals.completeness === "no_activity")
    return (
      <WidgetState
        title="No recorded financial activity"
        detail="Choose another period or marketplace to view financial trends."
      />
    );
  const prior = comparison.state === "ready" ? comparison.data : undefined;
  return (
    <>
      <div className="sp-cc-metrics sp-cc-pulse">
        {metrics.map((key) => {
          const profit = key === "netProfit";
          const available =
            !profit || data.totals.completeness !== "missing_cost";
          const total = !available
            ? null
            : key === "units"
              ? data.units
              : data.totals[key];
          const previous =
            !prior || (profit && prior.totals.completeness === "missing_cost")
              ? null
              : key === "units"
                ? prior.units
                : prior.totals[key];
          const format = (value: number) =>
            key === "units"
              ? number.format(value)
              : money(value, data.currency, 2);
          return (
            <div className="sp-cc-metric" data-series={tones[key]} key={key}>
              <a className="sp-cc-metric-link" href={routes[key]}>
                {financialMetrics[key]} <span aria-hidden="true">↗</span>
              </a>
              <strong
                data-negative={(total !== null && total < 0) || undefined}
              >
                {total === null ? "Unavailable" : format(total)}
              </strong>
              {total === null ? (
                <>
                  <small>
                    {data.totals.completeness === "missing_cost"
                      ? "Manufacturing costs missing"
                      : "No verified profit in this period"}
                  </small>
                  <a className="sp-text-link sp-cc-resolution" href="#Products">
                    Review manufacturing costs
                  </a>
                </>
              ) : (
                <>
                  <PeriodChange
                    value={total}
                    previous={previous}
                    comparison={comparison}
                    format={format}
                    direction={
                      key === "amazonFees" || key === "advertising"
                        ? undefined
                        : "higher"
                    }
                  />
                  <Spark
                    label={`${financialMetrics[key]} by day`}
                    dates={data.daily.map((day) => day.date)}
                    values={data.daily.map((day) =>
                      profit &&
                      ["missing_cost", "no_activity"].includes(day.completeness)
                        ? null
                        : day[key],
                    )}
                    format={format}
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
      <p className="sp-cc-note">
        {completeness(data.totals)} ·{" "}
        <a className="sp-text-link" href="/connect-amazon">
          Review Amazon source coverage
        </a>
        {prior && (
          <>
            {" "}
            · Compared with {formatDate(prior.start)}–{formatDate(prior.end)}
          </>
        )}
      </p>
    </>
  );
}

const rankingLabels: Record<ProductRankingMetric, string> = {
  netSales: "Net sales",
  netProfit: "Net profit",
  margin: "Profit margin",
  units: "Units sold",
  growth: "Revenue growth",
};
const marginFormat = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});
const marginFor = (row: ProductLeader) =>
  row.netProfit !== null && row.netSales > 0
    ? row.netProfit / row.netSales
    : null;

export function ProductRankingChoice({
  rankBy,
  onRank,
}: {
  rankBy: ProductRankingMetric;
  onRank: (metric: ProductRankingMetric) => void;
}) {
  return (
    <div className="sp-cc-product-options">
      <DesignChoice
        label="Rank by"
        value={rankBy}
        options={productRankingOptions.map((value) => ({
          value,
          label: rankingLabels[value],
        }))}
        onChange={onRank}
      />
    </div>
  );
}

export function ProductPerformance({
  data,
  currency,
  inventory,
  rankBy,
}: {
  data: FrontendProductLeaders;
  currency: Currency;
  inventory?: FrontendInventoryHealth;
  rankBy: ProductRankingMetric;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<ProductLeader>();
  const pool = new Map(
    [...data.leaders, ...(data.rankedProducts ?? [])].map((row) => [
      row.product.id,
      row,
    ]),
  );
  const ranked =
    rankBy === "netSales"
      ? data.leaders
      : (data.rankings?.[rankBy] ?? []).flatMap((id) => {
          const row = pool.get(id);
          return row ? [row] : [];
        });
  const score = (row: ProductLeader) =>
    rankBy === "margin"
      ? marginFor(row)
      : rankBy === "growth"
        ? (row.growth?.rate ?? null)
        : row[rankBy];
  const format = (amount: number) =>
    rankBy === "units"
      ? number.format(amount)
      : rankBy === "margin"
        ? marginFormat.format(amount)
        : rankBy === "growth"
          ? percent.format(amount)
          : money(amount, currency);
  const max = Math.max(
    1e-10,
    ...ranked.map((row) => Math.abs(score(row) ?? 0)),
  );
  return (
    <div className="sp-cc-product-split">
      <div>
        <div className="sp-cc-product-header">
          <h4>Top-performing products</h4>
        </div>
        <p className="sp-cc-note">
          {number.format(data.activeProducts)} products with activity
          {rankBy === "growth" &&
            " · Net sales vs. previous period, positive baseline required"}
        </p>
        {ranked.length ? (
          <ol className="sp-cc-rank">
            {ranked.map((row, index) => {
              const value = score(row);
              return (
                <li key={row.product.id}>
                  <span className="sp-cc-rank-number">{index + 1}</span>
                  <div className="sp-cc-rank-item">
                    <button
                      type="button"
                      className="sp-cc-product-button"
                      onClick={() => {
                        setSelected(row);
                        dialog.current?.showModal();
                      }}
                    >
                      {row.product.name}
                    </button>
                    <small>
                      {row.product.sku} · {row.product.marketplace}
                    </small>
                    <div className="sp-cc-rank-track" aria-hidden="true">
                      <i
                        data-negative={
                          (value !== null && value < 0) || undefined
                        }
                        style={{
                          width: `${value === null ? 0 : (Math.abs(value) / max) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="sp-cc-rank-value">
                    <strong
                      data-negative={(value !== null && value < 0) || undefined}
                    >
                      {value === null ? "Unavailable" : format(value)}
                    </strong>
                    <small>
                      {row.completeness === "estimated" &&
                      (rankBy === "margin" || rankBy === "netProfit")
                        ? "Estimated"
                        : `${number.format(row.units)} units`}
                    </small>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <WidgetState
            title={
              data.activeProducts
                ? "No comparable values for this metric"
                : "No product activity"
            }
            detail="Try another ranking metric, marketplace or period."
          />
        )}
      </div>
      <div className="sp-cc-product-attention">
        <h4>Products requiring attention</h4>
        {!inventory && <p className="sp-cc-note">Stock checks unavailable.</p>}
        {!!inventory?.risks.length && (
          <ul className="sp-cc-rows" aria-label="Stock risks">
            {inventory.risks.slice(0, 3).map((row) => (
              <li key={row.id}>
                <div>
                  <strong>{row.name}</strong>
                  <small>{row.sku}</small>
                </div>
                <a
                  className="sp-cc-badge"
                  data-tone={row.stock ? "warning" : "negative"}
                  href="#Stock"
                >
                  {row.stock ? `${row.stock} left` : "Out of stock"}
                </a>
              </li>
            ))}
          </ul>
        )}
        {!!data.attention?.length && (
          <ul className="sp-cc-rows" aria-label="Negative profitability">
            {data.attention.slice(0, 3).map((row) => (
              <li key={row.product.id}>
                <div>
                  <button
                    type="button"
                    className="sp-cc-product-button"
                    onClick={() => {
                      setSelected(row);
                      dialog.current?.showModal();
                    }}
                  >
                    {row.product.name}
                  </button>
                  <small>
                    {row.completeness === "estimated"
                      ? "Estimated loss"
                      : "Recorded net loss"}
                  </small>
                </div>
                <strong data-negative="true">
                  {money(row.netProfit, currency)}
                </strong>
              </li>
            ))}
          </ul>
        )}
        {inventory && !inventory.risks.length && !data.attention?.length && (
          <p className="sp-cc-note">
            No stock risks or known net losses surfaced in the available
            records.
          </p>
        )}
        <p className="sp-cc-note">Stock and reconciled profitability checks</p>
      </div>
      <dialog
        className="sp-record-drawer"
        aria-label="Product performance details"
        ref={dialog}
      >
        <header>
          <h3>{selected?.product.name}</h3>
          <button
            type="button"
            className="sp-cc-action"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </header>
        {selected && (
          <>
            <p>
              {selected.product.sku} · {selected.product.asin} ·{" "}
              {selected.product.marketplace}
            </p>
            <dl>
              <div>
                <dt>Net sales</dt>
                <dd>{money(selected.netSales, currency)}</dd>
              </div>
              <div>
                <dt>Net profit</dt>
                <dd>
                  {selected.netProfit === null
                    ? "Unavailable"
                    : money(selected.netProfit, currency)}
                </dd>
              </div>
              <div>
                <dt>Profit margin</dt>
                <dd>
                  {marginFor(selected) === null
                    ? "Unavailable"
                    : marginFormat.format(marginFor(selected)!)}
                </dd>
              </div>
              <div>
                <dt>Units sold</dt>
                <dd>{number.format(selected.units)}</dd>
              </div>
              {selected.growth && (
                <div>
                  <dt>Previous net sales</dt>
                  <dd>{money(selected.growth.previous, currency)}</dd>
                </div>
              )}
            </dl>
            <p className="sp-cc-note">
              {completeness(selected)} · Amazon source coverage unverified
            </p>
            <a
              className="sp-cc-action"
              href="#Product%20profitability"
              onClick={() => dialog.current?.close()}
            >
              Open product profitability
            </a>
          </>
        )}
      </dialog>
    </div>
  );
}

export function Adjustments({
  data,
  comparison,
  settlement,
}: {
  data: FrontendFinance;
  comparison: FinanceComparison;
  settlement?: SettlementSummary;
}) {
  const prior = comparison.state === "ready" ? comparison.data : undefined;
  if (
    !settlement?.discrepancies &&
    ![data, prior].some(
      (period) =>
        period &&
        (period.totals.refunds !== 0 || period.totals.reimbursement !== 0),
    )
  )
    return (
      <WidgetState
        title="No recorded adjustments"
        detail="No refunds or reimbursements are recorded for the selected scope."
      />
    );
  return (
    <>
      <div className="sp-cc-metrics sp-cc-adjustments">
        {(
          [
            ["Refunds", "refunds"],
            ["Recorded reimbursements", "reimbursement"],
          ] as const
        ).map(([label, key]) => (
          <div className="sp-cc-metric" key={key}>
            <a
              className="sp-cc-metric-link"
              href={key === "refunds" ? "#Refunds" : "#Reimbursements"}
            >
              {label} <span aria-hidden="true">↗</span>
            </a>
            <strong>{money(data.totals[key], data.currency)}</strong>
            <PeriodChange
              value={data.totals[key]}
              previous={prior?.totals[key] ?? null}
              comparison={comparison}
              format={(value) => money(value, data.currency, 2)}
              direction={key === "refunds" ? "lower" : "higher"}
            />
            <Spark
              label={`${label} by posting day`}
              dates={data.daily.map((day) => day.date)}
              values={data.daily.map((day) => day[key])}
              format={(value) => money(value, data.currency, 2)}
            />
          </div>
        ))}
      </div>
      <p className="sp-cc-note">
        Reconciled ledger · {formatDate(data.start)}–{formatDate(data.end)}.
        {data.totals.completeness === "estimated" &&
          " Some ledger amounts are estimated."}
      </p>
      {settlement && (
        <p className="sp-cc-note">
          <a className="sp-text-link" href="#Settlements">
            {settlement.discrepancies} settlement discrepancies
          </a>{" "}
          based on recorded receipts
        </p>
      )}
      <a className="sp-text-link sp-cc-resolution" href="#Amazon%20fees">
        Investigate recorded fee changes
      </a>
    </>
  );
}
