import { useState } from "react";
import { BarChart3 } from "lucide-react";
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
import { analytics, money, previousPeriod } from "../domain/finance";
import { groupedAnalytics, type Period } from "../domain/periods";
import { FinancialRows } from "../components/FinancialRows";
import { DataTable } from "../components/Shared";
export function ChartView() {
  const { workspace, filter } = useWorkspace();
  const [metric, setMetric] = useState<"profit" | "sales" | "units">("profit");
  const [compare, setCompare] = useState(false);
  const [period, setPeriod] = useState<Period>("Daily");
  const data = groupedAnalytics(workspace, filter, period);
  const prev = groupedAnalytics(
    workspace,
    {
      ...filter,
      ...previousPeriod(filter.start, filter.end),
    },
    period,
  );
  const rows = data.map((d, i) => ({ ...d, previous: prev[i]?.[metric] ?? null }));
  const summary = analytics(workspace, filter);
  return (
    <section className="panel chart-panel">
      {!summary.profitComplete && <p className="panel-note">Incomplete profit: {summary.missingCostLines} order lines have missing cost.</p>}
      <div className="chart-config">
        <label>
          <BarChart3 size={16} />
          <select
            aria-label="Chart metric"
            value={metric}
            onChange={(e) => setMetric(e.target.value as typeof metric)}
          >
            <option value="profit">Net profit</option>
            <option value="sales">Sales</option>
            <option value="units">Units sold</option>
          </select>
        </label>
        <label>
          Group by{" "}
          <select
            aria-label="Chart grouping"
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
          >
            {["Daily", "Weekly", "Monthly", "Yearly"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) => setCompare(e.target.checked)}
          />{" "}
          Compare with previous period
        </label>
      </div>
      {compare && period !== "Daily" && (
        <p className="panel-note">
          Previous-period buckets are compared in sequence. Boundary buckets
          include only dates inside each selected range.
        </p>
      )}
      <div className="chart-layout">
        <div
          className="chart"
          role="img"
          aria-label={`${period} sales, profit and advertising performance`}
        >
          <ResponsiveContainer width="100%" height={340}>
            <ComposedChart
              data={rows}
              margin={{ top: 20, right: 20, left: 10, bottom: 10 }}
            >
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "#737b86" }}
                tickLine={false}
                axisLine={{ stroke: "#e8ebf0" }}
                minTickGap={35}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#737b86" }}
                tickLine={false}
                axisLine={false}
                width={70}
                tickFormatter={(v) =>
                  metric === "units"
                    ? String(v)
                    : new Intl.NumberFormat("en", {
                        notation: "compact",
                      }).format(v)
                }
              />
              <Tooltip
                formatter={(value, name) => [
                  value == null
                    ? "Incomplete — missing cost"
                    : metric === "units"
                    ? value
                    : money(Number(value) * 100, filter.currency),
                  name,
                ]}
              />
              <Legend
                iconSize={9}
                wrapperStyle={{ fontSize: 11, paddingTop: 12 }}
              />
              <Bar
                name={
                  metric === "profit"
                    ? "Net profit"
                    : metric === "sales"
                      ? "Sales"
                      : "Units sold"
                }
                dataKey={metric}
                fill="#99aaf5"
                maxBarSize={32}
              />
              {metric !== "units" && (
                <Bar
                  name="Advertising cost"
                  dataKey="advertising"
                  fill="#fa6869"
                  maxBarSize={16}
                />
              )}
              {metric !== "units" && (
                <Line
                  name={metric === "sales" ? "Net profit" : "Sales"}
                  type="monotone"
                  dataKey={metric === "sales" ? "profit" : "sales"}
                  stroke="#6499ff"
                  strokeWidth={2}
                  dot={false}
                />
              )}
              {compare && (
                <Line
                  name={`Previous ${metric === "profit" ? "net profit" : metric === "sales" ? "sales" : "units"}`}
                  type="monotone"
                  dataKey="previous"
                  stroke="#78b7ab"
                  strokeDasharray="4 4"
                  dot={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <aside className="chart-summary">
          <div className="summary-period">
            Selected period{" "}
            <span>
              {summary.estimated
                ? "Includes estimates"
                : "Actual fixture events"}
            </span>
          </div>
          <FinancialRows summary={summary} currency={filter.currency} />
        </aside>
      </div>
      <div className="chart-accessible">
        <details>
          <summary>View chart data as table</summary>
          <DataTable
            rows={rows}
            rowKey={(r) => r.date}
            columns={[
              {
                key: "date",
                label: "Period",
                render: (r) => `${r.start} – ${r.end}`,
              },
              {
                key: "sales",
                label: "Sales",
                render: (r) => money(r.sales * 100, filter.currency),
              },
              {
                key: "profit",
                label: "Net profit",
                render: (r) => r.profit === null ? "Incomplete — missing cost" : money(r.profit * 100, filter.currency),
              },
              { key: "units", label: "Units", render: (r) => r.units },
            ]}
          />
        </details>
      </div>
    </section>
  );
}
