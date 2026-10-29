import { useState } from "react";
import { useWorkspace } from "../context";
import { filteredProducts, inventoryPlan } from "../domain/finance";
import type { Product } from "../domain/types";
import {
  inventoryObservation,
  inventorySources,
} from "../domain/inventory-observations";
import {
  DataTable,
  ExportButton,
  exportCsv,
  Modal,
  ProductArt,
} from "../components/Shared";
export function Inventory() {
  const { workspace, filter, save, busy } = useWorkspace();
  const [tab, setTab] = useState("Planner");
  const [onlyLow, setOnlyLow] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [editing, setEditing] = useState(false);
  const products = filteredProducts(workspace, filter);
  const sourceInventory =
    workspace.quality?.amazonReadImports ||
    products.some(
      (p) => p.amazonObservedAt || inventorySources.some((s) => p[s.key]),
    );
  const rows = products
    .map((p) => ({ p, ...inventoryPlan(workspace, p, filter.end) }))
    .filter((r) => !onlyLow || r.status !== "Healthy");
  return (
    <>
      <div className="subtabs">
        {["Planner", "Purchase orders"].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Planner" ? (
        <section className="panel">
          <div className="panel-heading">
            <h2>Inventory planner</h2>
            <ExportButton
              onClick={() =>
                exportCsv(
                  "inventory",
                  [
                    "SKU",
                    sourceInventory ? "Saved stock (unclassified)" : "Stock",
                    sourceInventory
                      ? "Saved inbound (unclassified)"
                      : "Inbound",
                    ...(sourceInventory
                      ? inventorySources.flatMap((s) => [
                          s.label,
                          s.title + " observed at",
                          s.title + " source",
                        ])
                      : []),
                    "Units/day",
                    "Days of stock",
                    "Recommended reorder",
                  ],
                  rows.map((r) => [
                    r.p.sku,
                    r.p.amazonMissing?.includes("stock")
                      ? "Unavailable"
                      : r.p.stock,
                    r.p.amazonMissing?.includes("inbound")
                      ? "Unavailable"
                      : r.p.inbound,
                    ...(sourceInventory
                      ? inventorySources.flatMap((s) => {
                          const value = inventoryObservation(
                            r.p,
                            s.key,
                            workspace.repricerAccount,
                          );
                          return value
                            ? [
                                value.quantity,
                                value.observedAt,
                                `${value.source} · ${value.channel} · ${value.marketplaceId} · request ${value.requestId ?? "unavailable"}`,
                              ]
                            : ["Unavailable", "Unavailable", "Unavailable"];
                        })
                      : []),
                    r.p.amazonObservedAt ? "Unavailable" : r.velocity,
                    r.p.amazonObservedAt ? "Unavailable" : r.daysLeft,
                    r.p.amazonObservedAt ? "Unavailable" : r.reorder,
                  ]),
                )
              }
            />
          </div>
          <div className="local-filters">
            <label className="check">
              <input
                type="checkbox"
                checked={onlyLow}
                onChange={(e) => setOnlyLow(e.target.checked)}
              />{" "}
              Show items requiring attention
            </label>
            <span>
              Forecast based on 30-day shipped sales, supplier lead time and
              safety stock.
            </span>
          </div>
          {sourceInventory && (
            <p className="muted">
              Last observed FBM and FBA quantities are separate snapshots, never
              a combined warehouse total. DEFAULT is merchant fulfillment and
              does not identify Easy Ship enrollment. Missing sources are
              unavailable; retained observations keep their original timestamps.
              Saved stock/inbound is unclassified manual or legacy data.
            </p>
          )}
          <DataTable
            rows={rows}
            rowKey={(r) => r.p.id}
            defaultSort="days"
            columns={[
              {
                key: "product",
                label: "Product",
                value: (r) => r.p.name,
                render: (r) => (
                  <div className="product-cell">
                    <ProductArt {...r.p} />
                    <div>
                      <strong>{r.p.name}</strong>
                      <small>{r.p.sku}</small>
                    </div>
                  </div>
                ),
              },
              {
                key: "stock",
                label: sourceInventory ? "Saved stock" : "Available",
                numeric: true,
                value: (r) => r.p.stock,
                render: (r) => (
                  <button
                    className="text-button"
                    onClick={() => {
                      setSelected(r.p);
                      setEditing(true);
                    }}
                  >
                    {r.p.amazonMissing?.includes("stock")
                      ? "Unavailable"
                      : r.p.stock}
                  </button>
                ),
              },
              {
                key: "inbound",
                label: sourceInventory ? "Saved inbound" : "Inbound",
                numeric: true,
                render: (r) =>
                  r.p.amazonMissing?.includes("inbound")
                    ? "Unavailable"
                    : r.p.inbound,
              },
              ...(sourceInventory
                ? inventorySources.map((s) => ({
                    key: s.key,
                    label: s.title,
                    numeric: true,
                    value: (r: { p: Product }) =>
                      inventoryObservation(
                        r.p,
                        s.key,
                        workspace.repricerAccount,
                      )?.quantity ?? -1,
                    render: (r: { p: Product }) => {
                      const value = inventoryObservation(
                        r.p,
                        s.key,
                        workspace.repricerAccount,
                      );
                      return value ? (
                        <div>
                          <strong>{value.quantity}</strong>
                          <small>
                            {value.source === "listings-fulfillmentAvailability"
                              ? "Listings Items"
                              : "FBA Inventory"}{" "}
                            · {value.channel} · {value.marketplace}
                            <br />
                            {value.observedAt}
                          </small>
                        </div>
                      ) : (
                        "Unavailable"
                      );
                    },
                  }))
                : []),
              {
                key: "velocity",
                label: "Units / day",
                numeric: true,
                value: (r) => r.velocity,
                render: (r) =>
                  r.p.amazonObservedAt ? "—" : r.velocity.toFixed(1),
              },
              {
                key: "days",
                label: "Days of stock",
                numeric: true,
                value: (r) => r.daysLeft ?? 9999,
                render: (r) =>
                  r.p.amazonObservedAt ? "—" : (r.daysLeft ?? "—"),
              },
              {
                key: "status",
                label: "Status",
                render: (r) => (
                  <span
                    className={
                      "badge " + (r.status === "Healthy" ? "good" : "warn")
                    }
                  >
                    {r.p.amazonObservedAt ? "Snapshot only" : r.status}
                  </span>
                ),
              },
              {
                key: "reorder",
                label: "Reorder",
                numeric: true,
                value: (r) => r.reorder,
                render: (r) => (
                  <button
                    className="button small"
                    disabled={!!r.p.amazonObservedAt}
                    onClick={() => {
                      setSelected(r.p);
                      setEditing(false);
                    }}
                  >
                    Plan order{r.reorder > 0 ? " · " + r.reorder : ""}
                  </button>
                ),
              },
            ]}
          />
        </section>
      ) : (
        <section className="panel">
          <div className="panel-heading">
            <h2>Purchase orders</h2>
          </div>
          <DataTable
            rows={workspace.purchaseOrders.filter((o) =>
              products.some((p) => p.id === o.productId),
            )}
            rowKey={(o) => o.id}
            columns={[
              {
                key: "id",
                label: "Reference",
                render: (o) => "PO-" + o.id.slice(0, 8).toUpperCase(),
              },
              {
                key: "product",
                label: "Product",
                render: (o) => products.find((p) => p.id === o.productId)?.name,
              },
              {
                key: "qty",
                label: "Quantity",
                numeric: true,
                render: (o) => o.quantity,
              },
              { key: "expected", label: "Expected", render: (o) => o.expected },
              {
                key: "status",
                label: "Status",
                render: (o) => <span className="badge">{o.status}</span>,
              },
              {
                key: "action",
                label: "Action",
                render: (o) =>
                  o.status !== "Received" ? (
                    <button
                      className="button small"
                      disabled={busy}
                      onClick={() =>
                        save(
                          `purchase-orders/${o.id}`,
                          {
                            status:
                              o.status === "Draft" ? "Ordered" : "Received",
                          },
                          "PATCH",
                        )
                      }
                    >
                      {o.status === "Draft" ? "Mark ordered" : "Receive stock"}
                    </button>
                  ) : (
                    "Received"
                  ),
              },
            ]}
          />
        </section>
      )}
      {selected && (
        <Modal
          title={editing ? "Inventory settings" : "Plan purchase order"}
          onClose={() => setSelected(null)}
        >
          <h3>{selected.name}</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const body = editing
                ? {
                    stock: Number(f.get("stock")),
                    inbound: Number(f.get("inbound")),
                    leadDays: Number(f.get("leadDays")),
                    safetyDays: Number(f.get("safetyDays")),
                  }
                : {
                    productId: selected.id,
                    quantity: Number(f.get("quantity")),
                    expected: String(f.get("expected")),
                  };
              if (
                await save(
                  editing ? `products/${selected.id}` : "purchase-orders",
                  body,
                  editing ? "PATCH" : "POST",
                )
              )
                setSelected(null);
            }}
          >
            {editing ? (
              <div className="form-grid">
                {[
                  ["stock", "Available stock", selected.stock],
                  ["inbound", "Inbound units", selected.inbound],
                  ["leadDays", "Lead time (days)", selected.leadDays],
                  ["safetyDays", "Safety stock (days)", selected.safetyDays],
                ].map(([key, label, value]) => (
                  <label key={key}>
                    {label}
                    <input
                      name={String(key)}
                      type="number"
                      min={key === "leadDays" ? 1 : 0}
                      max="100000"
                      defaultValue={value}
                      required
                    />
                  </label>
                ))}
              </div>
            ) : (
              <div className="form-grid">
                <label>
                  Quantity
                  <input
                    name="quantity"
                    type="number"
                    min="1"
                    required
                    defaultValue={Math.max(
                      1,
                      inventoryPlan(workspace, selected, filter.end).reorder,
                    )}
                  />
                </label>
                <label>
                  Expected arrival
                  <input
                    name="expected"
                    type="date"
                    required
                    defaultValue={new Date(
                      Date.now() + selected.leadDays * 86400000,
                    )
                      .toISOString()
                      .slice(0, 10)}
                  />
                </label>
              </div>
            )}
            <button className="button primary" disabled={busy}>
              {editing ? "Save inventory" : "Create draft order"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
