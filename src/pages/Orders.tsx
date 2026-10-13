import { useState } from "react";
import { useWorkspace } from "../context";
import { analytics, filteredProducts, money } from "../domain/finance";
import type { Order } from "../domain/types";
import {
  DataTable,
  exportCsv,
  ExportButton,
  Modal,
} from "../components/Shared";
import { FinancialRows } from "../components/FinancialRows";
export function Orders({ returns = false }: { returns?: boolean }) {
  const { workspace, filter } = useWorkspace();
  const [status, setStatus] = useState("All");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Order | null>(null);
  const ids = new Set(filteredProducts(workspace, filter).map((p) => p.id));
  const rows = workspace.orders.filter(
    (o) =>
      ids.has(o.productId) &&
      o.date >= filter.start &&
      o.date <= filter.end &&
      (status === "All" || o.status === status) &&
      (!returns || o.status === "Refunded") &&
      o.id.includes(query),
  );
  const orderSummary = selected
    ? analytics(
        {
          ...workspace,
          events: workspace.events.filter((e) => e.orderId === selected.id),
          expenses: [],
          orders: [selected],
        },
        filter,
        selected.productId,
      )
    : null;
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>
          {returns ? "Returns & refunds" : "Orders"}
          <span className="count">{rows.length}</span>
        </h2>
        <ExportButton
          onClick={() =>
            exportCsv(
              returns ? "returns" : "orders",
              [
                "Order",
                "Date",
                "Product",
                "Status",
                "Fulfillment",
                "Payment",
                "Units",
                "Sales",
                "Currency",
              ],
              rows.map((o) => [
                o.id,
                o.date,
                workspace.products.find((p) => p.id === o.productId)?.name ??
                  o.productId,
                o.status,
                o.fulfillment,
                o.payment,
                o.units,
                o.sales / 100,
                o.currency,
              ]),
            )
          }
        />
      </div>
      <div className="local-filters">
        <input
          aria-label="Search order ID"
          placeholder="Search order ID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!returns && (
          <select
            aria-label="Order status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {["All", "Shipped", "Pending", "Refunded", "Cancelled"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
        <span>
          {returns
            ? "Refunded amounts and COGS credits are recorded separately."
            : "Pending order costs are estimates. COD receipts are not counted as additional sales."}
        </span>
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        defaultSort="date"
        pageSize={12}
        onRow={setSelected}
        columns={[
          {
            key: "id",
            label: "Order ID",
            value: (o) => o.id,
            render: (o) => <span className="link-color">{o.id}</span>,
          },
          {
            key: "date",
            label: "Date",
            value: (o) => o.date,
            render: (o) => o.date,
          },
          {
            key: "product",
            label: "Product",
            render: (o) =>
              workspace.products.find((p) => p.id === o.productId)?.name,
          },
          {
            key: "status",
            label: "Status",
            value: (o) => o.status,
            render: (o) => (
              <span
                className={
                  "badge " +
                  (o.status === "Shipped"
                    ? "good"
                    : o.status === "Refunded"
                      ? "warn"
                      : "")
                }
              >
                {o.status}
              </span>
            ),
          },
          {
            key: "fulfillment",
            label: "Fulfillment",
            render: (o) => (
              <>
                {o.fulfillment}
                <small>{o.payment}</small>
              </>
            ),
          },
          {
            key: "units",
            label: "Units",
            numeric: true,
            value: (o) => o.units,
            render: (o) => o.units,
          },
          {
            key: "sales",
            label: "Sales",
            numeric: true,
            value: (o) => o.sales,
            render: (o) => money(o.sales, o.currency),
          },
        ]}
      />
      {selected && orderSummary && (
        <Modal title={`Order ${selected.id}`} onClose={() => setSelected(null)}>
          <div className="detail-meta">
            <span>{selected.date}</span>
            <span>
              {selected.fulfillment} · {selected.payment}
            </span>
            <span className="badge">{selected.status}</span>
          </div>
          <FinancialRows summary={orderSummary} currency={selected.currency} />
          <p className="hint">
            Order contribution excludes campaign spend and unallocated indirect
            expenses. Sellable return COGS are reversed only where a credit
            exists.
          </p>
        </Modal>
      )}
    </section>
  );
}
