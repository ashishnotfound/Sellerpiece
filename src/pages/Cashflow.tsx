import { chartTooltipStyle } from "../ui/chart-appearance";
import { formatDate } from "../ui/frontend";
import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { useWorkspace } from "../context";
import { cashflow, reconcileSettlement } from "../domain/cashflow";
import { money } from "../domain/finance";
import type { CashEntry, Settlement } from "../domain/types";
import {
  DataTable,
  Modal,
  ExportButton,
  exportCsv,
} from "../components/Shared";

const categories: CashEntry["category"][] = [
  "Amazon payout",
  "Investment",
  "Expense",
  "Goods purchase",
  "Dividend",
  "Opening balance",
  "Adjustment",
];
export function Cashflow() {
  const { workspace, filter, save, busy } = useWorkspace();
  const [tab, setTab] = useState("Cash entries");
  const [grouping, setGrouping] = useState<"Daily" | "Monthly">("Monthly");
  const [editing, setEditing] = useState<CashEntry | "new" | null>(null);
  const [addSettlement, setAddSettlement] = useState(false);
  const [receipt, setReceipt] = useState<Settlement | null>(null);
  const summary = cashflow(workspace, filter, grouping);
  const baseline = (workspace.cashEntries ?? []).reduce<string | null>(
    (earliest, entry) => {
      if (
        entry.deleted ||
        entry.category !== "Opening balance" ||
        entry.currency !== filter.currency ||
        (filter.marketplace !== "all" &&
          entry.marketplace !== filter.marketplace)
      )
        return earliest;
      return earliest === null || entry.date < earliest ? entry.date : earliest;
    },
    null,
  );
  const openingKnown = baseline !== null && baseline < filter.start;
  const closingKnown = baseline !== null && baseline <= filter.end;
  const balanceKnownAt = (date: string) =>
    baseline !== null &&
    date >= (grouping === "Monthly" ? baseline.slice(0, 7) : baseline);
  const hasChartData = summary.rows.length > 0 || openingKnown;
  const formatPeriod = (period: string) =>
    grouping === "Monthly"
      ? formatDate(`${period}-01`, { month: "short", year: "numeric" })
      : formatDate(period);
  const settlements = (workspace.settlements ?? []).filter(
    (s) =>
      s.currency === filter.currency &&
      (filter.marketplace === "all" || s.marketplace === filter.marketplace),
  );
  const chart = summary.timeline.map((r) => ({
    ...r,
    inflows: r.inflows / 100,
    outflows: -r.outflows / 100,
    net: r.net / 100,
    balance: balanceKnownAt(r.date) ? r.balance / 100 : null,
  }));
  return (
    <>
      <section className="panel sp-cash-workspace">
        <div className="panel-heading">
          <h2>Cash on hand</h2>
          <div className="actions">
            <label>
              Group by{" "}
              <select
                aria-label="Cashflow grouping"
                disabled={!hasChartData}
                value={grouping}
                onChange={(e) => setGrouping(e.target.value as typeof grouping)}
              >
                <option>Daily</option>
                <option>Monthly</option>
              </select>
            </label>
            <button
              className="button primary"
              onClick={() => setEditing("new")}
            >
              <Plus size={14} />
              Add cash entry
            </button>
          </div>
        </div>
        <p className="panel-note">
          Cash reflects recorded receipts and payments. Revenue, profit and cash
          are separate. Product search does not affect this account-level
          ledger.
        </p>
        <dl className="cash-summary">
          {[
            {
              label: "Closing cash",
              amount: closingKnown ? summary.closing : null,
              missing: "Balance unavailable",
            },
            {
              label: "Opening cash",
              amount: openingKnown ? summary.opening : null,
              missing: "Not recorded",
            },
            { label: "Money in", amount: summary.inflows },
            { label: "Money out", amount: summary.outflows },
            { label: "Net cashflow", amount: summary.net },
          ].map(({ label, amount, missing }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {amount === null ? (
                  <span className="sp-cash-unavailable">{missing}</span>
                ) : (
                  money(amount, filter.currency)
                )}
              </dd>
            </div>
          ))}
        </dl>
        {!openingKnown && (
          <p className="sp-cash-empty">
            Use Add cash entry and select Opening balance to record a starting
            balance for this scope.
          </p>
        )}
        {hasChartData ? (
          <>
            <div
              role="img"
              aria-label={
                closingKnown
                  ? "Recorded cash inflows, outflows, net cashflow and cash balance"
                  : "Recorded cash inflows, outflows and net cashflow"
              }
            >
              <ResponsiveContainer width="100%" height={290}>
                <ComposedChart
                  data={chart}
                  margin={{ top: 15, right: 25, bottom: 10, left: 10 }}
                >
                  <CartesianGrid
                    stroke="var(--sp-rule, #eef0f3)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatPeriod}
                    minTickGap={16}
                    tick={{ fontSize: 11, fill: "var(--sp-caption, #626d7b)" }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--sp-caption, #626d7b)" }}
                    width={70}
                  />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    labelFormatter={(period) =>
                      typeof period === "string" ? formatPeriod(period) : period
                    }
                    formatter={(value) =>
                      money(Number(value) * 100, filter.currency)
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    name="Money in"
                    dataKey="inflows"
                    fill="var(--sp-positive, #27815f)"
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                  <Bar
                    name="Money out"
                    dataKey="outflows"
                    fill="var(--sp-negative, #ba424c)"
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                  <Line
                    name="Net cashflow"
                    dataKey="net"
                    stroke="var(--sp-caption, #666666)"
                    dot={false}
                    isAnimationActive={false}
                  />
                  {closingKnown && (
                    <Line
                      name="Cash on hand"
                      dataKey="balance"
                      stroke="var(--sp-visual-ink, #477cd6)"
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <details className="chart-accessible">
              <summary>View cashflow chart data as table</summary>
              <DataTable
                rows={summary.timeline}
                rowKey={(r) => r.date}
                columns={[
                  {
                    key: "date",
                    label: "Period",
                    value: (r) => r.date,
                    render: (r) => (
                      <time dateTime={r.date} title={r.date}>
                        {formatPeriod(r.date)}
                      </time>
                    ),
                  },
                  ...(["inflows", "outflows", "net", "balance"] as const).map(
                    (key) => ({
                      key,
                      label: {
                        inflows: "Money in",
                        outflows: "Money out",
                        net: "Net cashflow",
                        balance: "Cash on hand",
                      }[key],
                      numeric: true,
                      render: (r: (typeof summary.timeline)[number]) =>
                        key === "balance" && !balanceKnownAt(r.date)
                          ? "Unavailable"
                          : money(r[key], filter.currency),
                    }),
                  ),
                ]}
              />
            </details>
          </>
        ) : (
          <p className="sp-cash-empty">
            No opening balance or cash activity recorded for this scope.
          </p>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div
            className="subtabs cash-tabs"
            role="group"
            aria-label="Cashflow views"
          >
            {["Cash entries", "Settlements", "Forecast"].map((name) => (
              <button
                key={name}
                className={tab === name ? "active" : ""}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="actions">
            {tab === "Settlements" && (
              <button
                className="button primary"
                onClick={() => setAddSettlement(true)}
              >
                Add settlement
              </button>
            )}
            <ExportButton
              onClick={() => {
                if (tab === "Cash entries")
                  exportCsv(
                    "cash-entries",
                    [
                      "Date",
                      "Name",
                      "Category",
                      "Direction",
                      "Amount",
                      "Currency",
                      "Settlement",
                    ],
                    summary.rows.map((e) => [
                      e.date,
                      e.name,
                      e.category,
                      e.direction,
                      e.amount / 100,
                      e.currency,
                      e.settlementId ?? "",
                    ]),
                  );
                else if (tab === "Settlements")
                  exportCsv(
                    "settlements",
                    [
                      "Reference",
                      "Start",
                      "End",
                      "Expected date",
                      "Expected amount",
                      "Received date",
                      "Received amount",
                      "Difference",
                      "Status",
                      "Currency",
                    ],
                    settlements.map((s) => [
                      s.reference,
                      s.periodStart,
                      s.periodEnd,
                      s.expectedDate,
                      s.expectedAmount / 100,
                      s.receivedDate ?? "",
                      s.receivedAmount === undefined
                        ? null
                        : s.receivedAmount / 100,
                      reconcileSettlement(s).difference === null
                        ? null
                        : reconcileSettlement(s).difference! / 100,
                      reconcileSettlement(s).status,
                      s.currency,
                    ]),
                  );
                else
                  exportCsv(
                    "cash-forecast",
                    [
                      "Reference",
                      "Expected date",
                      "Overdue",
                      "Amount",
                      "Projected cash",
                      "Currency",
                    ],
                    summary.forecast.map((s) => [
                      s.reference,
                      s.date,
                      s.overdue ? "Yes" : "No",
                      s.amount / 100,
                      closingKnown ? s.balance / 100 : null,
                      filter.currency,
                    ]),
                  );
              }}
            />
          </div>
        </div>
        {tab === "Cash entries" ? (
          <DataTable
            rows={summary.rows}
            rowKey={(e) => e.id}
            defaultSort="date"
            columns={[
              {
                key: "date",
                label: "Date",
                value: (e) => e.date,
                render: (e) => e.date,
              },
              {
                key: "name",
                label: "Transaction",
                value: (e) => e.name,
                render: (e) => <strong>{e.name}</strong>,
              },
              {
                key: "category",
                label: "Category",
                value: (e) => e.category,
                render: (e) => e.category,
              },
              {
                key: "direction",
                label: "Direction",
                render: (e) => e.direction,
              },
              {
                key: "amount",
                label: "Amount",
                numeric: true,
                value: (e) => e.amount,
                render: (e) => money(e.amount, e.currency),
              },
              {
                key: "actions",
                label: "Actions",
                render: (e) =>
                  e.settlementId ? (
                    <span className="badge">Settlement receipt</span>
                  ) : (
                    <div className="actions">
                      <button
                        className="icon-button"
                        aria-label={`Edit ${e.name}`}
                        onClick={() => setEditing(e)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Remove ${e.name}`}
                        disabled={busy}
                        onClick={() =>
                          save(`cash-entries/${e.id}`, undefined, "DELETE")
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ),
              },
            ]}
          />
        ) : tab === "Settlements" ? (
          <>
            <p className="panel-note">
              All settlement history for the selected currency and marketplace.
              Bank receipts must be confirmed from your records. A difference
              needs review; it is not automatically posted as a profit expense.
            </p>
            <DataTable
              rows={settlements}
              rowKey={(s) => s.id}
              defaultSort="date"
              columns={[
                {
                  key: "reference",
                  label: "Settlement",
                  value: (s) => s.reference,
                  render: (s) => (
                    <>
                      <strong>{s.reference}</strong>
                      <small className="cell-sub">
                        {s.periodStart} – {s.periodEnd}
                      </small>
                    </>
                  ),
                },
                {
                  key: "date",
                  label: "Expected date",
                  value: (s) => s.expectedDate,
                  render: (s) => s.expectedDate,
                },
                {
                  key: "expected",
                  label: "Expected payout",
                  numeric: true,
                  value: (s) => s.expectedAmount,
                  render: (s) => money(s.expectedAmount, s.currency),
                },
                {
                  key: "received",
                  label: "Received cash",
                  numeric: true,
                  render: (s) =>
                    s.receivedAmount === undefined ? (
                      "—"
                    ) : (
                      <>
                        {money(s.receivedAmount, s.currency)}
                        <small className="cell-sub">{s.receivedDate}</small>
                      </>
                    ),
                },
                {
                  key: "difference",
                  label: "Difference",
                  numeric: true,
                  render: (s) =>
                    reconcileSettlement(s).difference === null
                      ? "—"
                      : money(reconcileSettlement(s).difference!, s.currency),
                },
                {
                  key: "status",
                  label: "Reconciliation",
                  render: (s) => (
                    <span className="badge">
                      {reconcileSettlement(s).status}
                    </span>
                  ),
                },
                {
                  key: "actions",
                  label: "Actions",
                  render: (s) =>
                    s.status === "Pending" ? (
                      <button
                        className="text-button"
                        onClick={() => setReceipt(s)}
                      >
                        Record receipt
                      </button>
                    ) : (
                      "Receipt recorded"
                    ),
                },
              ]}
            />
          </>
        ) : (
          <>
            <p className="panel-note">
              Next 90 days from {filter.end}. Forecast uses entered pending
              settlements only; it does not predict unrecorded expenses or
              payouts. Overdue settlements appear on the first forecast day.
              Pending total: {money(summary.pending, filter.currency)}.
            </p>
            <DataTable
              rows={summary.forecast}
              rowKey={(s) => s.id}
              columns={[
                { key: "date", label: "Forecast date", render: (s) => s.date },
                {
                  key: "reference",
                  label: "Settlement",
                  render: (s) => s.reference,
                },
                {
                  key: "overdue",
                  label: "Timing",
                  render: (s) =>
                    s.overdue ? "Overdue estimate" : "Scheduled estimate",
                },
                {
                  key: "amount",
                  label: "Expected cash",
                  numeric: true,
                  render: (s) => money(s.amount, filter.currency),
                },
                {
                  key: "balance",
                  label: "Projected cash",
                  numeric: true,
                  render: (s) =>
                    closingKnown
                      ? money(s.balance, filter.currency)
                      : "Unavailable",
                },
              ]}
            />
          </>
        )}
      </section>
      {editing && (
        <CashEntryForm
          entry={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {addSettlement && (
        <Modal title="Add settlement" onClose={() => setAddSettlement(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await save("settlements", {
                  reference: String(f.get("reference")),
                  currency: filter.currency,
                  marketplace: filter.currency === "INR" ? "IN" : "US",
                  periodStart: String(f.get("start")),
                  periodEnd: String(f.get("end")),
                  expectedDate: String(f.get("expected")),
                  expectedAmount: Math.round(Number(f.get("amount")) * 100),
                })
              )
                setAddSettlement(false);
            }}
          >
            <label>
              Settlement reference
              <input name="reference" required maxLength={100} />
            </label>
            <div className="form-grid">
              <label>
                Period start
                <input
                  name="start"
                  type="date"
                  defaultValue={filter.start}
                  required
                />
              </label>
              <label>
                Period end
                <input
                  name="end"
                  type="date"
                  defaultValue={filter.end}
                  required
                />
              </label>
              <label>
                Expected payout date
                <input
                  name="expected"
                  type="date"
                  defaultValue={filter.end}
                  required
                />
              </label>
              <label>
                Expected amount ({filter.currency})
                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  min="-1000000000"
                  max="1000000000"
                  required
                />
              </label>
            </div>
            <p className="hint">
              Enter the net disbursement from your settlement record. This does
              not add revenue or received cash.
            </p>
            <button className="button primary" disabled={busy}>
              Save settlement
            </button>
          </form>
        </Modal>
      )}
      {receipt && (
        <Modal
          title="Record settlement receipt"
          onClose={() => setReceipt(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await save(`settlements/${receipt.id}/receipt`, {
                  date: String(f.get("date")),
                  amount: Math.round(Number(f.get("amount")) * 100),
                })
              )
                setReceipt(null);
            }}
          >
            <p>
              {receipt.reference} · Expected{" "}
              {money(receipt.expectedAmount, receipt.currency)}
            </p>
            <label>
              Bank receipt date
              <input
                name="date"
                type="date"
                required
                defaultValue={filter.end}
              />
            </label>
            <label>
              Received amount ({receipt.currency})
              <input
                name="amount"
                type="number"
                step="0.01"
                min="-1000000000"
                max="1000000000"
                required
                defaultValue={receipt.expectedAmount / 100}
              />
            </label>
            <p className="hint">
              Confirm the amount from your bank records. Receipt history is
              final; corrections use separate cash adjustments.
            </p>
            <button className="button primary" disabled={busy}>
              Confirm receipt
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
function CashEntryForm({
  entry,
  onClose,
}: {
  entry?: CashEntry;
  onClose: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const { filter, save, busy } = useWorkspace();
  const currency = entry?.currency ?? filter.currency;
  return (
    <Modal
      title={entry ? "Edit cash entry" : "Add cash entry"}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (
            await save(
              entry ? `cash-entries/${entry.id}` : "cash-entries",
              {
                ...(!entry ? { requestId } : {}),
                name: String(f.get("name")),
                date: String(f.get("date")),
                amount: Math.round(Number(f.get("amount")) * 100),
                direction: String(f.get("direction")),
                category: String(f.get("category")),
                currency,
                marketplace:
                  entry?.marketplace ?? (currency === "INR" ? "IN" : "US"),
              },
              entry ? "PATCH" : "POST",
            )
          )
            onClose();
        }}
      >
        <label>
          Transaction name
          <input
            name="name"
            required
            maxLength={150}
            defaultValue={entry?.name}
          />
        </label>
        <div className="form-grid">
          <label>
            Cash date
            <input
              name="date"
              type="date"
              required
              defaultValue={entry?.date ?? filter.end}
            />
          </label>
          <label>
            Cash amount ({currency})
            <input
              name="amount"
              type="number"
              min="0.01"
              max="1000000000"
              step="0.01"
              required
              defaultValue={entry ? entry.amount / 100 : undefined}
            />
          </label>
          <label>
            Direction
            <select name="direction" defaultValue={entry?.direction ?? "Out"}>
              <option>In</option>
              <option>Out</option>
            </select>
          </label>
          <label>
            Cash category
            <select name="category" defaultValue={entry?.category ?? "Expense"}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="hint">
          Record actual money movements. Accounting expenses and cash payments
          are maintained separately.
        </p>
        <button className="button primary" disabled={busy}>
          Save cash entry
        </button>
      </form>
    </Modal>
  );
}
