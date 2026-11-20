import { useState } from "react";
import { useWorkspace } from "../context";
import { money, percent, productAnalytics } from "../domain/finance";
import type { Product } from "../domain/types";
import { DataTable, ExportButton, exportCsv, ProductArt } from "./Shared";
import { ProductDetail } from "./ProductDetail";
export function ProductsTable({ title = "Products" }: { title?: string }) {
  const { workspace, filter } = useWorkspace();
  const [selected, setSelected] = useState<Product | null>(null);
  const rows = productAnalytics(workspace, filter);
  return (
    <section className="panel products-panel">
      <div className="panel-heading">
        <h2>
          {title}
          <span className="count">{rows.length}</span>
        </h2>
        <ExportButton
          onClick={() =>
            exportCsv(
              "product-profitability",
              [
                "Product",
                "SKU",
                "ASIN",
                "Currency",
                "Sales",
                "Units",
                "Refunds",
                "Advertising",
                "Net profit",
                "Margin %",
                "ROI %",
                "Accuracy",
              ],
              rows.map((r) => [
                r.product.name,
                r.product.sku,
                r.product.asin,
                filter.currency,
                r.sales / 100,
                r.units,
                r.refundCount,
                r.advertising / 100,
                r.profitComplete ? r.netProfit / 100 : null,
                r.profitComplete ? r.margin : null,
                r.profitComplete ? r.roi : null,
                r.profitComplete ? "Complete cost" : "Incomplete profit — missing cost",
              ]),
            )
          }
        />
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.product.id}
        defaultSort="sales"
        onRow={(r) => setSelected(r.product)}
        columns={[
          {
            key: "product",
            label: "Product",
            value: (r) => r.product.name,
            render: (r) => (
              <div className="product-cell">
                <ProductArt {...r.product} />
                <div>
                  <strong>{r.product.name}</strong>
                  <small>
                    {r.product.asin}{" "}
                    <span className="muted">· {r.product.sku}</span>
                  </small>
                </div>
              </div>
            ),
          },
          {
            key: "sales",
            label: "Sales",
            numeric: true,
            value: (r) => r.sales,
            render: (r) => money(r.sales, filter.currency),
          },
          {
            key: "units",
            label: "Units",
            numeric: true,
            value: (r) => r.units,
            render: (r) => r.units,
          },
          {
            key: "refunds",
            label: "Refunds",
            numeric: true,
            value: (r) => r.refundCount,
            render: (r) => r.refundCount,
          },
          {
            key: "ads",
            label: "Adv. cost",
            numeric: true,
            value: (r) => r.advertising,
            render: (r) => money(-r.advertising, filter.currency),
          },
          {
            key: "profit",
            label: "Net profit",
            numeric: true,
            value: (r) => r.netProfit,
            render: (r) => (
              <strong className={r.netProfit < 0 ? "negative" : "positive"}>
                {r.profitComplete ? money(r.netProfit, filter.currency) : "Incomplete — missing cost"}
              </strong>
            ),
          },
          {
            key: "margin",
            label: "Margin",
            numeric: true,
            value: (r) => r.margin ?? 0,
            render: (r) => r.profitComplete ? percent(r.margin) : "Incomplete — missing cost",
          },
          {
            key: "roi",
            label: "ROI",
            numeric: true,
            value: (r) => r.roi ?? 0,
            render: (r) => r.profitComplete ? percent(r.roi) : "Incomplete — missing cost",
          },
        ]}
      />
      {selected && (
        <ProductDetail product={selected} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}
