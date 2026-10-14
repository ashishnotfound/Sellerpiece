import { Bell, Check } from "lucide-react";
import { useWorkspace } from "../context";
import { filteredProducts, inventoryPlan } from "../domain/finance";
import { Empty, DataTable } from "../components/Shared";
export function Alerts() {
  const { workspace, filter, save, busy } = useWorkspace();
  const rows = filteredProducts(workspace, filter)
    .map((p) => ({ p, ...inventoryPlan(workspace, p, filter.end) }))
    .filter(
      (r) =>
        r.daysLeft !== null &&
        r.daysLeft <= workspace.preferences.lowStockDays &&
        !workspace.dismissedAlerts.includes(r.p.id),
    );
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>
          Inventory alerts<span className="count">{rows.length}</span>
        </h2>
      </div>
      <p className="panel-note">
        Generated from local inventory forecasts. Listing changes, Buy Box
        changes and external notifications require Amazon ingestion.
      </p>
      {rows.length ? (
        rows.map((r) => (
          <div className="alert-row" key={r.p.id}>
            <Bell size={18} />
            <div>
              <h3>{r.p.name}</h3>
              <p>
                {r.daysLeft} days of stock remaining · {r.reorder} units
                recommended · Lead time {r.p.leadDays} days
              </p>
            </div>
            <button
              className="button"
              disabled={busy}
              onClick={() => save(`alerts/${r.p.id}/dismiss`)}
            >
              <Check size={14} /> Dismiss
            </button>
          </div>
        ))
      ) : (
        <Empty
          title="You're all caught up"
          description="No active inventory alerts match the selected marketplace."
        />
      )}
      <div className="panel-heading">
        <h2>Automation errors & stops</h2>
      </div>
      <p className="panel-note">
        Tenant-wide repricer/PPC execution history. Simulation records are
        labeled; no external notification has been sent.
      </p>
      <DataTable
        rows={[...(workspace.automation?.executions ?? [])]
          .filter((e) => ["Rejected", "Stopped"].includes(e.status))
          .reverse()}
        rowKey={(e) => e.id}
        columns={[
          { key: "date", label: "Time", render: (e) => e.createdAt },
          { key: "module", label: "Module", render: (e) => e.module },
          { key: "entity", label: "Entity", render: (e) => e.entityId },
          { key: "status", label: "Status", render: (e) => e.status },
          { key: "reason", label: "Reason", render: (e) => e.reason },
        ]}
      />
    </section>
  );
}
