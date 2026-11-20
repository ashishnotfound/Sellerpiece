import { analytics, applicableCost, summarize } from "./finance";
import type { Filter, FinancialEvent, Workspace } from "./types";
export type Period = "Daily" | "Weekly" | "Monthly" | "Yearly";
export function periodKey(date: string, period: Period) {
  if (period === "Yearly") return date.slice(0, 4) + "-01-01";
  if (period === "Monthly") return date.slice(0, 7) + "-01";
  if (period === "Weekly") {
    const day = new Date(date + "T00:00:00Z");
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  }
  return date;
}
export function groupedAnalytics(
  workspace: Workspace,
  filter: Filter,
  period: Period,
) {
  const count =
    (+new Date(filter.end + "T00:00:00Z") -
      +new Date(filter.start + "T00:00:00Z")) /
      86400000 +
    1;
  if (!Number.isInteger(count) || count < 1 || count > 3650)
    throw new Error("Chart date range must be between 1 day and 10 years");
  const all = analytics(workspace, filter);
  const buckets = new Map<
    string,
    { events: FinancialEvent[]; units: number; start: string; end: string }
  >();
  for (
    let d = new Date(filter.start + "T00:00:00Z");
    d.toISOString().slice(0, 10) <= filter.end;
    d = new Date(+d + 86400000)
  ) {
    const date = d.toISOString().slice(0, 10),
      key = periodKey(date, period);
    const existing = buckets.get(key);
    if (existing) existing.end = date;
    else buckets.set(key, { events: [], units: 0, start: date, end: date });
  }
  for (const e of all.events)
    buckets.get(periodKey(e.date, period))!.events.push(e);
  for (const o of all.orders)
    buckets.get(periodKey(o.date, period))!.units += o.units;
  return [...buckets].map(([date, b]) => {
    const summary = summarize(b.events, workspace.tenantId, filter.currency);
    const label =
      period === "Yearly"
        ? date.slice(0, 4)
        : period === "Monthly"
          ? date.slice(0, 7)
          : (period === "Weekly" ? "Week of " : "") +
            new Intl.DateTimeFormat("en", {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            }).format(new Date(date + "T00:00:00Z"));
    return {
      date,
      start: b.start,
      end: b.end,
      label,
      sales: summary.sales / 100,
      profit: workspace.mode === "live" && all.orders.some((o) => o.date >= b.start && o.date <= b.end &&
        !applicableCost(workspace, o.productId, o.currency, o.date)) ? null : summary.netProfit / 100,
      advertising: summary.advertising / 100,
      units: b.units,
    };
  });
}
