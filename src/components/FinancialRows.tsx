import { money, percent, type Summary } from "../domain/finance";
import type { Currency } from "../domain/types";
export const metricRows: {
  key: keyof Summary;
  label: string;
  cost?: boolean;
  strong?: boolean;
}[] = [
  { key: "sales", label: "Sales" },
  { key: "discounts", label: "Promotions", cost: true },
  { key: "refunds", label: "Refunds", cost: true },
  { key: "netSales", label: "Net sales", strong: true },
  { key: "advertising", label: "Advertising cost", cost: true },
  { key: "shipping", label: "Shipping costs", cost: true },
  { key: "fees", label: "Amazon fees", cost: true },
  { key: "cogs", label: "Cost of goods", cost: true },
  { key: "taxes", label: "Non-recoverable taxes", cost: true },
  { key: "reimbursements", label: "Reimbursements" },
  { key: "grossProfit", label: "Gross profit", strong: true },
  { key: "expenses", label: "Indirect expenses", cost: true },
  { key: "netProfit", label: "Net profit", strong: true },
  { key: "payout", label: "Estimated payout" },
];
export function FinancialRows({
  summary,
  currency,
}: {
  summary: Summary;
  currency: Currency;
}) {
  return (
    <div className="financial-rows">
      {metricRows.map((row) => (
        <div key={row.key} className={row.strong ? "strong" : ""}>
          <span>{row.label}</span>
          <span>
            {money(
              (summary[row.key] as number) * (row.cost ? -1 : 1),
              currency,
            )}
          </span>
        </div>
      ))}
      <div>
        <span>TACOS</span>
        <span>{percent(summary.tacos)}</span>
      </div>
      <div>
        <span>Margin</span>
        <span>{percent(summary.margin)}</span>
      </div>
      <div>
        <span>ROI</span>
        <span>{percent(summary.roi)}</span>
      </div>
    </div>
  );
}
