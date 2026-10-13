import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "../context";
import { money } from "../domain/finance";
import {
  DataTable,
  exportCsv,
  ExportButton,
  Modal,
} from "../components/Shared";
export function Expenses() {
  const { workspace, filter, save, busy } = useWorkspace();
  const [add, setAdd] = useState(false);
  const rows = workspace.expenses.filter(
    (e) =>
      e.currency === filter.currency &&
      (filter.marketplace === "all" || e.marketplace === filter.marketplace),
  );
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Indirect expenses</h2>
        <div className="actions">
          <ExportButton
            onClick={() =>
              exportCsv(
                "expenses",
                [
                  "Name",
                  "Amount",
                  "Currency",
                  "Start date",
                  "Recurrence",
                  "Category",
                ],
                rows.map((e) => [
                  e.name,
                  e.amount / 100,
                  e.currency,
                  e.date,
                  e.recurrence,
                  e.category,
                ]),
              )
            }
          />
          <button className="button primary" onClick={() => setAdd(true)}>
            <Plus size={14} /> Add expense
          </button>
        </div>
      </div>
      <p className="panel-note">
        One-time costs are posted on their date. Monthly expenses repeat on the
        same calendar day, capped at the month’s last day.
      </p>
      <DataTable
        rows={rows}
        rowKey={(e) => e.id}
        columns={[
          {
            key: "name",
            label: "Expense",
            value: (e) => e.name,
            render: (e) => <strong>{e.name}</strong>,
          },
          {
            key: "amount",
            label: "Amount",
            numeric: true,
            value: (e) => e.amount,
            render: (e) => money(e.amount, e.currency),
          },
          { key: "category", label: "Category", render: (e) => e.category },
          {
            key: "date",
            label: "Start date",
            value: (e) => e.date,
            render: (e) => e.date,
          },
          {
            key: "recurrence",
            label: "Recurrence",
            render: (e) => <span className="badge">{e.recurrence}</span>,
          },
          {
            key: "action",
            label: "",
            render: (e) => (
              <button
                className="icon-button"
                aria-label={`Remove ${e.name}`}
                disabled={busy}
                onClick={() => save(`expenses/${e.id}`, undefined, "DELETE")}
              >
                <Trash2 size={15} />
              </button>
            ),
          },
        ]}
      />
      {add && (
        <Modal title="Add expense" onClose={() => setAdd(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await save("expenses", {
                  name: String(f.get("name")),
                  amount: Math.round(Number(f.get("amount")) * 100),
                  currency: filter.currency,
                  marketplace: filter.currency === "INR" ? "IN" : "US",
                  date: String(f.get("date")),
                  recurrence: String(f.get("recurrence")),
                  category: String(f.get("category")),
                  ...(f.get("endDate")
                    ? { endDate: String(f.get("endDate")) }
                    : {}),
                  ...(f.get("productId")
                    ? { productId: String(f.get("productId")) }
                    : {}),
                })
              )
                setAdd(false);
            }}
          >
            <label>
              Expense name
              <input
                name="name"
                placeholder="e.g. Warehouse rent"
                required
                maxLength={150}
              />
            </label>
            <div className="form-grid">
              <label>
                Amount ({filter.currency})
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  name="date"
                  defaultValue={filter.end}
                  required
                />
              </label>
              <label>
                Recurrence
                <select name="recurrence">
                  <option>Once</option>
                  <option>Monthly</option>
                </select>
              </label>
              <label>
                Category
                <select name="category">
                  {[
                    "Rent",
                    "Marketing",
                    "Software",
                    "Payroll",
                    "Shipping",
                    "Tax",
                    "Other",
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-grid">
              <label>
                Amortize until (one-time costs only)
                <input name="endDate" type="date" />
              </label>
              <label>
                Assign to product
                <select name="productId">
                  <option value="">Account-level expense</option>
                  {workspace.products
                    .filter((p) => p.currency === filter.currency)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <p className="hint">
              Saved to{" "}
              {filter.currency === "INR" ? "Amazon India" : "Amazon US"} in this
              workspace.
            </p>
            <button className="button primary" disabled={busy}>
              Save expense
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
