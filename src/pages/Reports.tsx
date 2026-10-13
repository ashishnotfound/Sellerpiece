import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { useWorkspace } from "../context";
import { analytics, dailyAnalytics, productAnalytics } from "../domain/finance";
import { exportCsv } from "../components/Shared";
import { metricRows } from "../components/FinancialRows";
export function Reports() {
  const { workspace, filter } = useWorkspace();
  const [metrics, setMetrics] = useState(["sales", "netProfit", "margin"]);
  function download(type: string) {
    if (type === "products") {
      const rows = productAnalytics(workspace, filter);
      exportCsv(
        "custom-product-report",
        ["SKU", "Currency", ...metrics],
        rows.map((r) => [
          r.product.sku,
          filter.currency,
          ...metrics.map((m) => {
            const value = r[m as keyof typeof r];
            return typeof value === "number"
              ? m === "margin" || m === "roi" || m === "tacos"
                ? value
                : value / 100
              : null;
          }),
        ]),
      );
    } else if (type === "daily")
      exportCsv(
        "daily-performance",
        ["Date", "Currency", "Sales", "Net profit", "Advertising", "Units"],
        dailyAnalytics(workspace, filter).map((d) => [
          d.date,
          filter.currency,
          d.sales,
          d.profit,
          d.advertising,
          d.units,
        ]),
      );
    else {
      const s = analytics(workspace, filter);
      exportCsv(
        "financial-ledger",
        [
          "Event ID",
          "Date",
          "SKU",
          "Order",
          "Kind",
          "Amount (minor units)",
          "Currency",
          "Status",
        ],
        s.events.map((e) => [
          e.id,
          e.date,
          workspace.products.find((p) => p.id === e.productId)?.sku ?? "",
          e.orderId ?? "",
          e.kind,
          e.amount,
          e.currency,
          e.status,
        ]),
      );
    }
  }
  return (
    <section className="panel reports">
      <div className="panel-heading">
        <h2>Reports & exports</h2>
      </div>
      <p className="panel-note">
        Every export uses the active date, marketplace, product and currency
        filters. Monetary report values use major currency units unless labeled
        otherwise.
      </p>
      <div className="report-options">
        <h3>Custom product report</h3>
        <div className="metric-selection">
          {[
            ...metricRows.filter(
              (m) => !["payout", "grossProfit"].includes(m.key),
            ),
            { key: "margin", label: "Margin %" },
            { key: "roi", label: "ROI %" },
            { key: "tacos", label: "TACOS %" },
          ].map((m) => (
            <label key={m.key} className="check">
              <input
                type="checkbox"
                checked={metrics.includes(m.key)}
                onChange={(e) =>
                  setMetrics(
                    e.target.checked
                      ? [...metrics, m.key]
                      : metrics.filter((x) => x !== m.key),
                  )
                }
              />
              {m.label}
            </label>
          ))}
        </div>
        <button
          className="button primary"
          disabled={!metrics.length}
          onClick={() => download("products")}
        >
          <Download size={15} /> Download custom report
        </button>
      </div>
      {[
        [
          "daily",
          "Daily performance",
          "Daily sales, profit, ad spend and units.",
        ],
        [
          "ledger",
          "Financial ledger",
          "Event-level records for reconciliation and review.",
        ],
      ].map(([type, title, desc]) => (
        <div key={type} className="report-row">
          <FileSpreadsheet size={24} />
          <div>
            <h3>{title}</h3>
            <p>{desc}</p>
          </div>
          <button className="button" onClick={() => download(type)}>
            <Download size={14} /> Download CSV
          </button>
        </div>
      ))}
    </section>
  );
}
