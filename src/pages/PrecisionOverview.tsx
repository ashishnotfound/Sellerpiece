import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowUpRight,
  Boxes,
  ChartNoAxesCombined,
  PackageSearch,
  ShoppingBag,
} from "lucide-react";
import { useWorkspace } from "../context";
import { analytics, filteredProducts, money, percent } from "../domain/finance";
import { overviewGrouping } from "../domain/dashboard-presentation";
import { groupedAnalytics } from "../domain/periods";
import { ProductsTable } from "../components/ProductsTable";
import "./precision-overview.css";

function readableDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value + "T00:00:00Z"));
}

export function PrecisionOverview() {
  const { workspace, filter } = useWorkspace();
  const summary = useMemo(
    () => analytics(workspace, filter),
    [workspace, filter],
  );
  const grouping = overviewGrouping(filter.start, filter.end);
  const trend = useMemo(
    () => groupedAnalytics(workspace, filter, grouping),
    [workspace, filter, grouping],
  );
  const hasFinancialRecords = summary.events.length > 0;
  const isFixture = workspace.mode === "fixture";
  const formatMoney = (amount: number) =>
    hasFinancialRecords ? money(amount, filter.currency, 0) : "—";
  const sourceDescription = isFixture
    ? "Representative fixture data. Not connected to Amazon."
    : "Recorded workspace data only. Completeness and settlement are not guaranteed.";
  const lastSync = workspace.quality?.lastSync;
  const products = useMemo(() => filteredProducts(workspace, filter), [workspace, filter]);
  const productIds = useMemo(() => new Set(products.map((product) => product.id)), [products]);
  const orders = useMemo(() => workspace.orders.filter((order) =>
    productIds.has(order.productId) && order.date >= filter.start && order.date <= filter.end &&
    order.currency === filter.currency && (filter.marketplace === "all" || order.marketplace === filter.marketplace)
  ), [workspace.orders, productIds, filter]);
  const pendingOrders = orders.filter((order) => order.status === "Pending").length;
  const refundedOrders = orders.filter((order) => order.status === "Refunded").length;
  const missingStock = products.filter((product) => product.amazonMissing?.includes("stock")).length;
  const priorWindow = useMemo(() => {
    const days = Math.round((Date.parse(filter.end) - Date.parse(filter.start)) / 86400000) + 1;
    const end = new Date(Date.parse(filter.start) - 86400000).toISOString().slice(0, 10);
    const start = new Date(Date.parse(filter.start) - days * 86400000).toISOString().slice(0, 10);
    if (workspace.mode === "live" && (
      !workspace.loadedPeriod ||
      start < workspace.loadedPeriod.start ||
      end > workspace.loadedPeriod.end
    )) return null;
    return { start, end };
  }, [filter.start, filter.end, workspace.loadedPeriod, workspace.mode]);
  const prior = useMemo(() => priorWindow ? analytics(workspace, { ...filter, ...priorWindow }) : null,
    [workspace, filter, priorWindow]);
  const salesChange = prior?.events.length && prior.sales > 0 && hasFinancialRecords
    ? Math.round(((summary.sales - prior.sales) / prior.sales) * 100)
    : null;
  const hasRevenueTrend = hasFinancialRecords && trend.some((d) => d.sales !== 0);
  const reviewRows = [
    { href: "#Orders", title: "Review recent orders", fact: `${pendingOrders} pending · ${refundedOrders} refunded`, detail: "Inspect fulfillment and refund records", Icon: ShoppingBag },
    { href: "#Inventory", title: "Review inventory", fact: missingStock ? `${missingStock} missing stock values` : `${products.length} products in view`, detail: "Keep merchant and FBA quantities separate", Icon: Boxes },
    { href: "#Products", title: "Inspect product performance", fact: `${products.length} products in view`, detail: "Compare recorded sales and available costs", Icon: PackageSearch },
  ];

  return (
    <div className="precision-overview">
      <header className="precision-intro">
        <div>
          <span className="precision-kicker">Business overview</span>
          <h2>Know where the business stands.</h2>
          <p>Performance, open questions, and the next records to inspect.</p>
        </div>
        <span className="precision-period" aria-label="Selected date range">
          {readableDate(filter.start)} – {readableDate(filter.end)}
        </span>
      </header>

      <div className="precision-provenance" role="status">
        <span className="precision-source-dot" aria-hidden="true" />
        <span>{sourceDescription}</span>
        {!isFixture && lastSync && (
          <span className="precision-freshness">
            Last import: {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(lastSync))}
          </span>
        )}
        <span className="precision-source-currency">{filter.currency} · {filter.marketplace === "all" ? "All selected marketplaces" : "Amazon " + filter.marketplace}</span>
      </div>

      <div className="precision-main-grid">
        <section className="precision-revenue" aria-label="Sales performance">
          <div className="precision-panel-heading">
            <div>
              <h3>Recorded sales</h3>
              <p>Sales events in the selected period</p>
            </div>
            <span className="precision-chip">{grouping}</span>
          </div>
          <div className="precision-revenue-total">
            <strong>{formatMoney(summary.sales)}</strong>
            <span>{salesChange === null ? "Previous period unavailable" : `${salesChange > 0 ? "+" : ""}${salesChange}% versus previous period`}</span>
          </div>
          <h4 className="precision-chart-title">Revenue over time</h4>
          {hasRevenueTrend ? (
            <>
              <div
                className="precision-chart"
                role="img"
                aria-label={grouping + " revenue from " + filter.start + " to " + filter.end}
              >
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={trend} margin={{ top: 10, right: 8, left: 0, bottom: 6 }}>
                    <defs>
                      <linearGradient id="precisionRevenueFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#b9e9c2" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#b9e9c2" stopOpacity={0.015} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#507262" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: "#d0e2d3" }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={34}
                    />
                    <YAxis
                      width={54}
                      tick={{ fontSize: 12, fill: "#d0e2d3" }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: number) =>
                        new Intl.NumberFormat(filter.currency === "INR" ? "en-IN" : "en-US", {
                          notation: "compact",
                        }).format(v)
                      }
                    />
                    <Tooltip
                      formatter={(value) => money(Number(value) * 100, filter.currency)}
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #e0e7e2",
                        boxShadow: "0 12px 30px #182f2514",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="sales"
                      name="Sales"
                      stroke="#b9e9c2"
                      strokeWidth={2.5}
                      fill="url(#precisionRevenueFill)"
                      isAnimationActive={false}
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 2, fill: "#ffffff" }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <details className="precision-accessible-data">
                <summary>View revenue data as a table</summary>
                <div className="precision-trend-table" role="region" aria-label="Revenue by period" tabIndex={0}>
                  <table>
                    <thead><tr><th>Period</th><th>Recorded sales</th></tr></thead>
                    <tbody>
                      {trend.map((row) => (
                        <tr key={row.date}>
                          <td>{row.start} – {row.end}</td>
                          <td>{money(row.sales * 100, filter.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <div className="precision-no-chart" role="status">
              <ChartNoAxesCombined size={26} aria-hidden="true" />
              <strong>No recorded sales for this range</strong>
              <span>Try another date range or review data completeness in Connections.</span>
            </div>
          )}
        </section>

        <aside className="precision-outcomes" aria-label="Business outcomes">
          <div className="precision-outcome"><span>{summary.estimated ? "Estimated net profit" : "Net profit"}</span><strong className={summary.netProfit < 0 ? "precision-negative" : ""}>{formatMoney(summary.netProfit)}</strong><small>{summary.estimated ? "Includes estimates; not settled cash" : "Based on recorded financial components"}</small></div>
          <div className="precision-outcome"><span>Orders / units</span><strong>{summary.orderCount.toLocaleString()} / {summary.units.toLocaleString()}</strong><small>Recorded in this period</small></div>
          <div className="precision-outcome"><span>Net margin</span><strong>{hasFinancialRecords ? percent(summary.margin) : "—"}</strong><small>Based on current recorded net sales</small></div>
          <a href="#Reports" className="precision-ledger-link">Open financial reports <ArrowUpRight size={17} aria-hidden="true" /></a>
        </aside>
      </div>
      <section className="precision-review" aria-labelledby="precision-review-title">
        <div className="precision-review-heading"><div><span className="precision-kicker">Work to inspect</span><h3 id="precision-review-title">The next useful checks</h3></div><p>Counts reflect this filter. They are records to review, not automated risk claims.</p></div>
        <div className="precision-actions">
          {reviewRows.map(({ href, title, fact, detail, Icon }) => (
            <a className="precision-action" href={href} key={href}>
              <Icon size={20} aria-hidden="true" />
              <span className="precision-action-text"><strong>{title}</strong><small>{detail}</small></span>
              <span className="precision-action-fact">{fact}</span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>
      <div className="precision-products">
        <ProductsTable title="Product performance" />
      </div>
    </div>
  );
}
