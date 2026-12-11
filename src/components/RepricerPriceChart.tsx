import { chartTooltipStyle } from "../ui/chart-appearance";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Currency, Workspace } from "../domain/types";
import { money } from "../domain/finance";
import { DataTable } from "./Shared";
export default function RepricerPriceChart({
  workspace,
  productId,
  currency,
}: {
  workspace: Workspace;
  productId: string;
  currency: Currency;
}) {
  const s = workspace.automation;
  const data = [
    ...(s?.observations
      .filter((o) => o.productId === productId)
      .map((o) => ({
        id: o.id,
        timestamp: o.observedAt,
        ours: (o.ownPrice ?? o.ownLanded) / 100,
        featured: o.offers.some((x) => x.featured)
          ? Math.min(
              ...o.offers
                .filter((x) => x.featured)
                .map((x) => x.price + x.shipping),
            ) / 100
          : o.ownFeatured
            ? o.ownLanded / 100
            : null,
        ownership: o.ownFeatured === null ? null : o.ownFeatured ? 1 : 0,
        result: `${o.source} observation`,
      })) ?? []),
    ...(s?.executions
      .filter(
        (e) =>
          e.entityId === productId &&
          e.module === "repricer" &&
          e.action === "price" &&
          e.status === "Applied (simulation)",
      )
      .map((e) => ({
        id: e.id,
        timestamp: e.createdAt,
        ours: e.after! / 100,
        featured: null,
        ownership: null,
        result: e.status,
      })) ?? []),
  ].sort(
    (a, b) =>
      a.timestamp.localeCompare(b.timestamp) || a.id.localeCompare(b.id),
  );
  if (!data.length)
    return (
      <p role="status">
        No price history observed yet. Refresh demo observations or read
        authorized offers.
      </p>
    );
  return (
    <>
      <div
        role="img"
        aria-label="Selling price, lowest Featured Offer and sampled ownership history"
      >
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart
            data={data}
            margin={{ left: 5, right: 10, bottom: 20 }}
          >
            <CartesianGrid vertical={false} stroke="var(--sp-rule, #e7ebf1)" />
            <XAxis
              dataKey="timestamp"
              tickFormatter={(v) =>
                new Date(v).toLocaleTimeString("en-IN", {
                  timeZone: workspace.preferences.timezone,
                  hour: "2-digit",
                  minute: "2-digit",
                })
              }
              minTickGap={35}
              tick={{ fontSize: 10, fill: "var(--sp-caption, #626d7b)" }}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "var(--sp-caption, #626d7b)" }}
              width={55}
            />
            <YAxis yAxisId="ownership" domain={[0, 1]} hide />
            <Tooltip
              contentStyle={chartTooltipStyle}
              labelFormatter={(v) =>
                new Date(String(v)).toLocaleString("en-IN", {
                  timeZone: workspace.preferences.timezone,
                })
              }
            />
            <Legend
              formatter={(value) => (
                <span style={{ color: "var(--sp-caption, #3e4b60)" }}>
                  {value}
                </span>
              )}
            />
            <Area
              name="Observed ownership (1 / 0)"
              yAxisId="ownership"
              type="stepAfter"
              dataKey="ownership"
              fill="var(--sp-positive-fill, #e1f1ea)"
              stroke="none"
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              name="Our price"
              type="stepAfter"
              dataKey="ours"
              stroke="var(--sp-visual-ink, #477bd4)"
              dot={{ r: 3 }}
              isAnimationActive={false}
            />
            <Line
              name="Lowest Buy Box (landed)"
              type="stepAfter"
              dataKey="featured"
              stroke="var(--sp-series-amber, #d89438)"
              dot={{ r: 3 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary>View price history as table</summary>
        <DataTable
          rows={data}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "time",
              label: "Time",
              render: (r) =>
                new Date(r.timestamp).toLocaleString("en-IN", {
                  timeZone: workspace.preferences.timezone,
                }),
            },
            {
              key: "ours",
              label: "Our price",
              render: (r) => money(Math.round(r.ours * 100), currency),
            },
            {
              key: "featured",
              label: "Lowest Buy Box (landed)",
              render: (r) =>
                r.featured === null
                  ? "Unavailable"
                  : money(Math.round(r.featured * 100), currency),
            },
            {
              key: "ownership",
              label: "Observed ownership",
              render: (r) =>
                r.ownership === null
                  ? "Unavailable"
                  : r.ownership
                    ? "Won"
                    : "Not winning",
            },
            {
              key: "result",
              label: "Source / outcome",
              render: (r) => r.result,
            },
          ]}
        />
      </details>
    </>
  );
}
