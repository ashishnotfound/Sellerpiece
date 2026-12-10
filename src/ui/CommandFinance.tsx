import type {
  FrontendFinance,
  FrontendProductLeaders,
} from "../domain/frontend-contract";
import { financialMetrics, type CommandMetric } from "./command-layout";
import { completeness } from "./shared";
import { formatDate, money, type Currency } from "./frontend";
import { Spark, WidgetState } from "./CommandWidget";

const number = new Intl.NumberFormat();

export function FinancialPulse({
  data,
  metrics,
}: {
  data: FrontendFinance;
  metrics: CommandMetric[];
}) {
  if (data.totals.completeness === "no_activity")
    return (
      <WidgetState
        title="No recorded financial activity"
        detail="Choose another period or marketplace to view financial trends."
      />
    );
  return (
    <>
      <div className="sp-cc-metrics">
        {metrics.map((key) => {
          const total = key === "units" ? data.units : data.totals[key];
          return (
            <div className="sp-cc-metric" key={key}>
              <span>{financialMetrics[key]}</span>
              <strong
                data-negative={(total !== null && total < 0) || undefined}
              >
                {key === "units"
                  ? number.format(data.units)
                  : money(total, data.currency)}
              </strong>
              {total === null && <small>Manufacturing costs missing</small>}
              <Spark
                label={`${financialMetrics[key]} by day`}
                values={data.daily.map((day) => day[key])}
              />
            </div>
          );
        })}
      </div>
      <p className="sp-cc-note">
        {data.totals.completeness === "missing_cost" &&
        metrics.includes("netProfit")
          ? "Incomplete financials"
          : completeness(data.totals)}{" "}
        · Amazon source coverage unverified
      </p>
    </>
  );
}

export function ProductPerformance({
  data,
  currency,
}: {
  data: FrontendProductLeaders;
  currency: Currency;
}) {
  if (!data.activeProducts)
    return (
      <WidgetState
        title="No product activity"
        detail="Product rankings appear once scoped orders or financial entries are recorded."
      />
    );
  const max = Math.max(1, ...data.leaders.map((row) => Math.abs(row.netSales)));
  return (
    <>
      <p className="sp-cc-note">
        Ranked by net sales · {number.format(data.activeProducts)} products with
        activity
      </p>
      <ol className="sp-cc-rank">
        {data.leaders.map((row, index) => (
          <li key={row.product.id}>
            <span className="sp-cc-rank-number">{index + 1}</span>
            <div className="sp-cc-rank-item">
              <div>
                <strong>{row.product.name}</strong>
                <small>
                  {row.product.sku} · {row.product.marketplace}
                </small>
              </div>
              <div className="sp-cc-rank-track" aria-hidden="true">
                <i
                  data-negative={row.netSales < 0 || undefined}
                  style={{ width: `${(Math.abs(row.netSales) / max) * 100}%` }}
                />
              </div>
            </div>
            <div className="sp-cc-rank-value">
              <strong data-negative={row.netSales < 0 || undefined}>
                {money(row.netSales, currency)}
              </strong>
              <small>{number.format(row.units)} units</small>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

export function Adjustments({ data }: { data: FrontendFinance }) {
  if (
    !data.daily.some(
      ({ refunds, reimbursement }) => refunds !== 0 || reimbursement !== 0,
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
            ["Reimbursements", "reimbursement"],
          ] as const
        ).map(([label, key]) => (
          <div className="sp-cc-metric" key={key}>
            <span>{label}</span>
            <strong>{money(data.totals[key], data.currency)}</strong>
            <Spark
              label={`${label} by posting day`}
              values={data.daily.map((day) => day[key])}
            />
          </div>
        ))}
      </div>
      <p className="sp-cc-note">
        Reconciled ledger · {formatDate(data.start)}–{formatDate(data.end)}
      </p>
    </>
  );
}
