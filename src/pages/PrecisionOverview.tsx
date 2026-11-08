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
import { analytics, money, percent } from "../domain/finance";
import { overviewGrouping } from "../domain/dashboard-presentation";
import { groupedAnalytics } from "../domain/periods";
import { ProductsTable } from "../components/ProductsTable";
import "./precision-overview.css";

const focusActions = [
  {
    href: "#Inventory",
    title: "Review inventory",
    detail: "Inspect merchant-fulfilled stock and FBA quantities separately.",
    Icon: Boxes,
  },
  {
    href: "#Products",
    title: "Inspect product performance",
    detail: "See product-level sales, costs and available margins.",
    Icon: PackageSearch,
  },
  {
    href: "#Orders",
    title: "Review recent orders",
    detail: "Open the existing orders workspace to inspect activity.",
    Icon: ShoppingBag,
  },
] as const;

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
  const metrics = [
    {
      name: "Recorded sales",
      value: formatMoney(summary.sales),
      detail: "Sales events in the selected period",
    },
    {
      name: summary.estimated ? "Estimated net profit" : "Net profit",
      value: formatMoney(summary.netProfit),
      detail: summary.estimated
        ? "Includes estimates; not settled cash"
        : "Based on recorded financial components",
      negative: summary.netProfit < 0,
    },
    {
      name: "Orders / units",
      value: summary.orderCount.toLocaleString() + " / " + summary.units.toLocaleString(),
      detail: "Orders and product units in range",
    },
    {
      name: "Net margin",
      value: hasFinancialRecords ? percent(summary.margin) : "—",
      detail: "Based on the current recorded net sales",
      negative: (summary.margin ?? 0) < 0,
    },
  ];
  const hasRevenueTrend = hasFinancialRecords && trend.some((d) => d.sales !== 0);

  return (
    <div className="precision-overview">
      <header className="precision-intro">
        <div>
          <span className="precision-kicker">YOUR BUSINESS, IN FOCUS</span>
          <h2>A clearer view of your business.</h2>
          <p>See what is growing, what needs attention, and where to act next.</p>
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

      <section className="precision-metrics" aria-label="Business metrics">
        {metrics.map((item) => (
          <article className="precision-metric" key={item.name}>
            <h3>{item.name}</h3>
            <strong className={item.negative ? "precision-negative" : ""}>
              {item.value}
            </strong>
            <p>{item.detail}</p>
          </article>
        ))}
      </section>

      <div className="precision-main-grid">
        <section className="precision-panel precision-revenue">
          <div className="precision-panel-heading">
            <div>
              <h3>Revenue over time</h3>
              <p>Actual recorded sales grouped {grouping.toLowerCase()}.</p>
            </div>
            <span className="precision-chip">{grouping}</span>
          </div>
          <div className="precision-revenue-total">
            <strong>{formatMoney(summary.sales)}</strong>
            <span>Selected period</span>
          </div>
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
                        <stop offset="0%" stopColor="#17815f" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#17815f" stopOpacity={0.025} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#e9efeb" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "#76857f" }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={34}
                    />
                    <YAxis
                      width={54}
                      tick={{ fontSize: 11, fill: "#76857f" }}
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
                      stroke="#17815f"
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

        <aside className="precision-panel precision-focus">
          <div className="precision-panel-heading">
            <div>
              <h3>What deserves attention</h3>
              <p>Useful next steps, without the noise.</p>
            </div>
          </div>
          <div className="precision-actions">
            {focusActions.map(({ href, title, detail, Icon }) => (
              <a className="precision-action" href={href} key={href}>
                <span className="precision-action-icon"><Icon size={19} aria-hidden="true" /></span>
                <span className="precision-action-text">
                  <strong>{title}</strong>
                  <small>{detail}</small>
                </span>
                <ArrowUpRight size={17} className="precision-action-arrow" aria-hidden="true" />
              </a>
            ))}
          </div>
          <div className="precision-source-footer">
            <span>Data source</span>
            <strong>{isFixture ? "Demo · illustrative only" : "Workspace · recorded events"}</strong>
          </div>
        </aside>
      </div>
      <div className="precision-products">
        <ProductsTable title="Product performance" />
      </div>
    </div>
  );
}
