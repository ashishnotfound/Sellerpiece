import { Check, PackageSearch } from "lucide-react";
import { useWorkspace } from "../context";
import { filteredProducts, inventoryPlan } from "../domain/finance";
import { DataTable } from "../components/Shared";
import { formatDate } from "../ui/frontend";
export function Alerts({ embedded = false }: { embedded?: boolean }) {
  const { workspace, filter, save, busy } = useWorkspace();
  const rows = filteredProducts(workspace, filter)
    .map((p) => ({ p, ...inventoryPlan(workspace, p, filter.end) }))
    .filter(
      (r) =>
        r.daysLeft !== null &&
        r.daysLeft <= workspace.preferences.lowStockDays &&
        !workspace.dismissedAlerts.includes(r.p.id),
    )
    .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));
  const incidents = (workspace.automation?.executions ?? [])
    .filter((entry) => ["Rejected", "Stopped"].includes(entry.status))
    .reverse();
  return (
    <div className="sp-alert-workspace">
      <section
        className="panel sp-alert-panel"
        aria-labelledby="inventory-alert-heading"
      >
        <div className="panel-heading">
          <h2 id="inventory-alert-heading">Inventory alerts</h2>
          <a className="button" href={embedded ? "#Stock" : "#Inventory"}>
            <PackageSearch size={15} aria-hidden="true" /> Review stock
          </a>
        </div>
        <p className="panel-note">
          {rows.length} active · Estimates use recorded stock and 30 days of
          shipped or refunded orders.
        </p>
        {rows.length ? (
          <ul className="sp-alert-queue">
            {rows.map((r) => (
              <li key={r.p.id}>
                <div>
                  <h3>{r.p.name}</h3>
                  <p>
                    {r.p.sku} · {r.p.marketplace}
                  </p>
                  <p>
                    <strong>{r.daysLeft} days estimated</strong>
                    {" · "}
                    {r.reorder} units recommended · Lead time {r.p.leadDays}{" "}
                    days
                  </p>
                </div>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => save(`alerts/${r.p.id}/dismiss`)}
                  aria-label={`Dismiss alert for ${r.p.name}`}
                >
                  <Check size={14} aria-hidden="true" /> Dismiss
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sp-alert-empty">
            No active inventory alerts match the current filters.
          </p>
        )}
      </section>
      <section
        className="panel sp-alert-panel"
        aria-labelledby="execution-alert-heading"
      >
        <div className="panel-heading">
          <h2 id="execution-alert-heading">Automation errors & stops</h2>
        </div>
        <p className="panel-note">
          {incidents.length} recorded · Repricer and PPC execution history for
          this workspace, including simulations.
        </p>
        {incidents.length ? (
          <DataTable
            rows={incidents}
            rowKey={(e) => e.id}
            columns={[
              {
                key: "date",
                label: "Time",
                value: (e) => e.createdAt,
                render: (e) => (
                  <time dateTime={e.createdAt} title={e.createdAt}>
                    {formatDate(e.createdAt.slice(0, 10))}
                  </time>
                ),
              },
              {
                key: "module",
                label: "Module",
                render: (e) => (e.module === "ppc" ? "PPC" : "Repricer"),
              },
              { key: "entity", label: "Entity", render: (e) => e.entityId },
              { key: "status", label: "Status", render: (e) => e.status },
              { key: "reason", label: "Reason", render: (e) => e.reason },
            ]}
          />
        ) : (
          <p className="sp-alert-empty">
            No rejected or stopped executions recorded.
          </p>
        )}
      </section>
    </div>
  );
}
