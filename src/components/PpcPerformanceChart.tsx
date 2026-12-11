import { chartTooltipStyle } from "../ui/chart-appearance";
import { useState } from "react";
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
import type { Campaign, Filter } from "../domain/types";
import { sumAdMetrics } from "../domain/ppc";
import { periodKey, type Period } from "../domain/periods";
import { money } from "../domain/finance";
import { DataTable } from "./Shared";
export function PpcPerformanceChart({
  campaigns,
  filter,
}: {
  campaigns: Campaign[];
  filter: Filter;
}) {
  const [period, setPeriod] = useState<Period>("Daily");
  const days = campaigns
    .flatMap((c) => c.daily)
    .filter((d) => d.date >= filter.start && d.date <= filter.end);
  const buckets = new Map<string, Campaign["daily"]>();
  for (const day of days) {
    const key = periodKey(day.date, period),
      bucket = buckets.get(key) ?? [];
    bucket.push(day);
    buckets.set(key, bucket);
  }
  const data = [...buckets]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rows]) => {
      const metrics = sumAdMetrics(rows);
      return {
        date,
        spend: metrics.spend / 100,
        sales: metrics.sales / 100,
        clicks: metrics.clicks,
        orders: metrics.orders,
      };
    });
  return (
    <div className="ppc-chart">
      <label>
        Performance grouping
        <select
          aria-label="PPC chart grouping"
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
        >
          {["Daily", "Weekly", "Monthly", "Yearly"].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <div
        role="img"
        aria-label={`${period} advertising spend and attributed sales`}
      >
        <ResponsiveContainer width="100%" height={270}>
          <ComposedChart
            data={data}
            margin={{ top: 15, right: 20, bottom: 10, left: 10 }}
          >
            <CartesianGrid stroke="var(--sp-rule, #e7ebf1)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "var(--sp-caption, #626d7b)" }}
              minTickGap={35}
            />
            <YAxis
              width={70}
              tick={{ fontSize: 11, fill: "var(--sp-caption, #626d7b)" }}
            />
            <Tooltip
              contentStyle={chartTooltipStyle}
              formatter={(v) => money(Number(v) * 100, filter.currency)}
            />
            <Legend
              formatter={(v) => (
                <span style={{ color: "var(--sp-caption, #3e4b60)" }}>{v}</span>
              )}
            />
            <Bar
              name="Advertising spend"
              dataKey="spend"
              fill="var(--sp-negative, #c75b66)"
              maxBarSize={28}
              isAnimationActive={false}
            />
            <Line
              name="Attributed sales"
              dataKey="sales"
              stroke="var(--sp-visual-ink, #477bd4)"
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary>View advertising chart data as table</summary>
        <DataTable
          rows={data}
          rowKey={(r) => r.date}
          columns={[
            { key: "date", label: "Period", render: (r) => r.date },
            {
              key: "spend",
              label: "Spend",
              render: (r) => money(r.spend * 100, filter.currency),
            },
            {
              key: "sales",
              label: "Attributed sales",
              render: (r) => money(r.sales * 100, filter.currency),
            },
            { key: "clicks", label: "Clicks", render: (r) => r.clicks },
            { key: "orders", label: "Orders", render: (r) => r.orders },
          ]}
        />
      </details>
    </div>
  );
}
