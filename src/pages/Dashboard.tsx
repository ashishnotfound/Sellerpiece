import { useState, lazy, Suspense } from "react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { useWorkspace } from "../context";
import {
  analytics,
  money,
  percent,
  previousPeriod,
  productAnalytics,
} from "../domain/finance";
import { FinancialRows, metricRows } from "../components/FinancialRows";
import { ProductsTable } from "../components/ProductsTable";
import { DataTable, exportCsv, ExportButton } from "../components/Shared";
import type { Filter } from "../domain/types";
const ChartView = lazy(() =>
  import("./ChartView").then((m) => ({ default: m.ChartView })),
);
export type DashboardView = "Tiles" | "Chart" | "P&L" | "Map" | "Trends";
function Tiles() {
  const { workspace, filter } = useWorkspace();
  const [expanded, setExpanded] = useState<string[]>([]);
  const today = workspace.mode === "fixture" ? "2026-10-13" : filter.end;
  const now = new Date(today + "T00:00:00Z");
  const yesterday = new Date(+now - 86400000).toISOString().slice(0, 10);
  const lastMonth = {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
      .toISOString()
      .slice(0, 10),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))
      .toISOString()
      .slice(0, 10),
  };
  const periods = [
    { name: "Today", start: today, end: today, color: "blue" },
    { name: "Yesterday", start: yesterday, end: yesterday, color: "sky" },
    {
      name: "Month to date",
      start: today.slice(0, 7) + "-01",
      end: today,
      color: "teal",
    },
    {
      name: "Selected period",
      start: filter.start,
      end: filter.end,
      color: "mint",
    },
    { name: "Last month", ...lastMonth, color: "green" },
  ];
  return (
    <div className="period-tiles">
      {periods.map((p) => {
        const s = analytics(workspace, {
          ...filter,
          start: p.start,
          end: p.end,
        });
        return (
          <section key={p.name} className={"period-tile " + p.color}>
            <header>
              <strong>{p.name}</strong>
              <span>
                {new Intl.DateTimeFormat("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  timeZone: "UTC",
                }).formatRange(
                  new Date(p.start + "T00:00:00Z"),
                  new Date(p.end + "T00:00:00Z"),
                )}
              </span>
            </header>
            <div className="tile-content">
              <div className="tile-sales">
                <span>Ordered sales</span>
                <strong>{money(s.sales, filter.currency)}</strong>
              </div>
              <div className="tile-grid">
                <div>
                  <span>Orders / Units</span>
                  <b>
                    {s.orderCount.toLocaleString()} / {s.units.toLocaleString()}
                  </b>
                </div>
                <div>
                  <span>Refunds</span>
                  <b className="link-color">{s.refundCount}</b>
                </div>
              </div>
              <div className="tile-grid separated">
                <div>
                  <span>Adv. cost</span>
                  <b>{money(-s.advertising, filter.currency)}</b>
                </div>
                <div>
                  <span>Est. payout</span>
                  <b>{money(s.payout, filter.currency)}</b>
                </div>
                <div>
                  <span>Gross profit</span>
                  <b>
                    {s.profitComplete
                      ? money(s.grossProfit, filter.currency)
                      : "Incomplete — missing cost"}
                  </b>
                </div>
                <div>
                  <span>Net profit</span>
                  <b
                    className={
                      s.profitComplete && s.netProfit < 0 ? "negative" : ""
                    }
                  >
                    {s.profitComplete
                      ? money(s.netProfit, filter.currency)
                      : "Incomplete — missing cost"}
                  </b>
                </div>
              </div>
              {expanded.includes(p.name) && (
                <div className="tile-expanded">
                  <FinancialRows summary={s} currency={filter.currency} />
                  <small>
                    {s.estimated
                      ? "Includes estimated events"
                      : "Recorded financial events"}{" "}
                    · Margin{" "}
                    {s.profitComplete
                      ? percent(s.margin)
                      : "Incomplete — missing cost"}
                  </small>
                </div>
              )}
              <button
                className="more-button"
                aria-expanded={expanded.includes(p.name)}
                onClick={() =>
                  setExpanded(
                    expanded.includes(p.name)
                      ? expanded.filter((n) => n !== p.name)
                      : [...expanded, p.name],
                  )
                }
              >
                {expanded.includes(p.name) ? (
                  <>
                    Less <ChevronUp size={12} />
                  </>
                ) : (
                  <>
                    More <ChevronDown size={12} />
                  </>
                )}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
function Pnl() {
  const { workspace, filter } = useWorkspace();
  const previous = previousPeriod(filter.start, filter.end);
  const current = analytics(workspace, filter);
  const prior = analytics(workspace, { ...filter, ...previous });
  const months: Filter[] = [];
  for (let i = 2; i >= 0; i--) {
    const d = new Date(filter.end + "T00:00:00Z");
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1))
      .toISOString()
      .slice(0, 10);
    const end = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 0),
    )
      .toISOString()
      .slice(0, 10);
    months.push({ ...filter, start, end });
  }
  const monthly = months.map((f) => analytics(workspace, f));
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Profit & loss</h2>
        <ExportButton
          onClick={() =>
            exportCsv(
              "profit-and-loss",
              [
                "Metric",
                filter.currency + " selected period",
                "Previous period",
                "Accuracy",
              ],
              metricRows.map((r) => [
                r.label,
                !current.profitComplete &&
                ["cogs", "grossProfit", "netProfit"].includes(r.key)
                  ? null
                  : Number(current[r.key]) / 100,
                !prior.profitComplete &&
                ["cogs", "grossProfit", "netProfit"].includes(r.key)
                  ? null
                  : Number(prior[r.key]) / 100,
                current.profitComplete && prior.profitComplete
                  ? "Cost complete"
                  : "Incomplete profit — missing cost",
              ]),
            )
          }
        />
      </div>
      <div className="table-scroll">
        <table className="pnl">
          <thead>
            <tr>
              <th>Metric</th>
              {months.map((m) => (
                <th className="numeric" key={m.start}>
                  {new Intl.DateTimeFormat("en", {
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(m.start))}
                </th>
              ))}
              <th className="numeric">Selected period</th>
              <th className="numeric">Previous period</th>
              <th className="numeric">Change</th>
            </tr>
          </thead>
          <tbody>
            {metricRows.map((r) => (
              <tr key={r.key} className={r.strong ? "subtotal" : ""}>
                <td>{r.label}</td>
                {[...monthly, current, prior].map((s, i) => (
                  <td key={i} className="numeric">
                    {!s.profitComplete &&
                    ["cogs", "grossProfit", "netProfit"].includes(r.key)
                      ? "Incomplete — missing cost"
                      : money(
                          Number(s[r.key]) * (r.cost ? -1 : 1),
                          filter.currency,
                        )}
                  </td>
                ))}
                <td className="numeric">
                  {(!current.profitComplete || !prior.profitComplete) &&
                  ["cogs", "grossProfit", "netProfit"].includes(r.key)
                    ? "Incomplete"
                    : percent(
                        prior[r.key] === 0
                          ? null
                          : ((Number(current[r.key]) - Number(prior[r.key])) /
                              Math.abs(Number(prior[r.key]))) *
                              100,
                      )}
                </td>
              </tr>
            ))}
            {(["margin", "roi", "tacos"] as const).map((key) => (
              <tr key={key}>
                <td>{key === "tacos" ? "TACOS" : key.toUpperCase()}</td>
                {[...monthly, current, prior].map((s, i) => (
                  <td className="numeric" key={i}>
                    {s.profitComplete || key === "tacos"
                      ? percent(s[key])
                      : "Incomplete — missing cost"}
                  </td>
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="panel-note">
        Monthly columns show complete calendar months; selected and previous
        columns follow your date range. Taxes include recorded non-recoverable
        expense only.
      </p>
    </section>
  );
}
function Trends() {
  const { workspace, filter } = useWorkspace();
  const rows = productAnalytics(workspace, filter).map((r) => {
    const prev = analytics(
      workspace,
      { ...filter, ...previousPeriod(filter.start, filter.end) },
      r.product.id,
    );
    return {
      ...r,
      change:
        !r.profitComplete || !prev.profitComplete || prev.netProfit === 0
          ? null
          : ((r.netProfit - prev.netProfit) / Math.abs(prev.netProfit)) * 100,
    };
  });
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Product trends</h2>
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.product.id}
        defaultSort="change"
        columns={[
          {
            key: "name",
            label: "Product",
            value: (r) => r.product.name,
            render: (r) => r.product.name,
          },
          {
            key: "sales",
            label: "Sales",
            numeric: true,
            value: (r) => r.sales,
            render: (r) => money(r.sales, filter.currency),
          },
          {
            key: "profit",
            label: "Net profit",
            numeric: true,
            value: (r) => r.netProfit,
            render: (r) =>
              r.profitComplete
                ? money(r.netProfit, filter.currency)
                : "Incomplete — missing cost",
          },
          {
            key: "change",
            label: "Profit vs previous period",
            numeric: true,
            value: (r) => r.change ?? 0,
            render: (r) => (
              <span className={(r.change ?? 0) >= 0 ? "positive" : "negative"}>
                {percent(r.change)}
              </span>
            ),
          },
        ]}
      />
    </section>
  );
}
function MapView() {
  const { workspace, filter } = useWorkspace();
  const markets = ["IN", "US"].filter(
    (m) =>
      m === (filter.currency === "INR" ? "IN" : "US") &&
      (filter.marketplace === "all" || filter.marketplace === m),
  );
  const rows = markets.map((m) => ({
    marketplace: m,
    ...analytics(workspace, { ...filter, marketplace: m }),
  }));
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Marketplace distribution</h2>
      </div>
      <p className="panel-note">
        Country-level totals. Geographic shape data and state-level order data
        are not available in this workspace.
      </p>
      <DataTable
        rows={rows}
        rowKey={(r) => r.marketplace}
        columns={[
          {
            key: "country",
            label: "Marketplace",
            render: (r) => (r.marketplace === "IN" ? "India" : "United States"),
          },
          {
            key: "sales",
            label: "Sales",
            numeric: true,
            render: (r) => money(r.sales, filter.currency),
          },
          {
            key: "units",
            label: "Units",
            numeric: true,
            render: (r) => r.units,
          },
          {
            key: "profit",
            label: "Net profit",
            numeric: true,
            render: (r) =>
              r.profitComplete
                ? money(r.netProfit, filter.currency)
                : "Incomplete — missing cost",
          },
        ]}
      />
    </section>
  );
}
export function Dashboard({ view }: { view: DashboardView }) {
  const { workspace, filter } = useWorkspace();
  if (
    workspace.quality?.amazonReadImports ||
    workspace.products.some((p) => p.amazonObservedAt)
  ) {
    const summary = analytics(workspace, filter);
    return (
      <>
        <section className="panel">
          <h2>Imported Amazon activity</h2>
          <p>
            Sales recorded in the selected import:{" "}
            {money(summary.sales, filter.currency)}. These are imported
            components, not proof of complete account sales or settled cash.
          </p>
          <p>
            Profitability, advertising attribution and forecasts are unavailable
            until source completeness, effective COGS and financial
            reconciliation are qualified. Review dataset status in Settings →
            Connections and recorded financial components in Reports → Financial
            ledger.
          </p>
        </section>
        <ProductsTable />
      </>
    );
  }
  return (
    <>
      <div className="data-caption">
        <Info size={13} />
        <span>
          {workspace.mode === "fixture"
            ? "Representative fixture data · 13 Oct 2026"
            : `Unreconciled imports · ${workspace.quality?.unmappedComponents ?? 0} unmapped components · ${analytics(workspace, filter).missingCostLines} order lines with missing costs`}{" "}
          · {filter.currency} only ·{" "}
          {analytics(workspace, filter).estimated
            ? "Includes estimates"
            : "Recorded events"}
        </span>
      </div>
      {view === "Tiles" ? (
        <Tiles />
      ) : view === "Chart" ? (
        <Suspense
          fallback={<div className="skeleton" aria-label="Loading chart" />}
        >
          <ChartView />
        </Suspense>
      ) : view === "P&L" ? (
        <Pnl />
      ) : view === "Trends" ? (
        <Trends />
      ) : (
        <MapView />
      )}
      <ProductsTable />
    </>
  );
}
