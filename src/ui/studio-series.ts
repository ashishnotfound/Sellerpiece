import type { FrontendFinance } from "../domain/frontend-contract";
import { shiftDate } from "./frontend";

export const studioMetrics = {
  sales: "Ordered sales",
  netSales: "Net sales",
  netProfit: "Net profit",
  margin: "Profit margin",
  units: "Units sold",
  refunds: "Refunds",
  reimbursement: "Reimbursements",
  amazonFees: "Amazon fees",
  advertising: "Advertising spend",
  cogs: "Manufacturing costs",
  expenses: "Operating expenses",
} as const;
export type StudioMetric = keyof typeof studioMetrics;
export type Period = "Daily" | "Weekly" | "Monthly";
type Day = FrontendFinance["daily"][number];
export type StudioPoint = {
  date: string;
  through: string;
  value: number | null;
};
function add(values: number[]): number | null {
  const total = values.reduce((sum, value) => sum + BigInt(value), 0n);
  const number = Number(total);
  return Number.isSafeInteger(number) ? number : null;
}
function value(days: Day[], metric: StudioMetric): number | null {
  if (metric === "netProfit" || metric === "margin") {
    const active = days.filter((day) => day.completeness !== "no_activity");
    if (!active.length || active.some((day) => day.netProfit === null))
      return null;
    const profit = add(active.map((day) => day.netProfit!));
    if (metric === "netProfit") return profit;
    const sales = add(days.map((day) => day.netSales));
    return profit !== null && sales !== null && sales > 0
      ? (profit / sales) * 100
      : null;
  }
  if (metric === "cogs" && days.some((day) => day.missingCostLines > 0))
    return null;
  return add(days.map((day) => day[metric]));
}
export function studioSeries(
  daily: Day[],
  metric: StudioMetric,
  period: Period,
): StudioPoint[] {
  const groups = new Map<string, Day[]>();
  for (const day of daily) {
    const weekStart = shiftDate(
      day.date,
      -((new Date(day.date).getUTCDay() + 6) % 7),
    );
    const key =
      period === "Daily"
        ? day.date
        : period === "Weekly"
          ? weekStart
          : day.date.slice(0, 7);
    const group = groups.get(key);
    if (group) group.push(day);
    else groups.set(key, [day]);
  }
  return [...groups.values()].map((days) => ({
    date: days[0].date,
    through: days[days.length - 1].date,
    value: value(days, metric),
  }));
}
export function movingAverage(
  points: StudioPoint[],
  window: number,
): StudioPoint[] {
  return points.map((point, index) => {
    const samples = points.slice(Math.max(0, index - window + 1), index + 1);
    const value =
      samples.length === window &&
      samples.every((sample) => sample.value !== null)
        ? samples.reduce((sum, sample) => sum + sample.value! / window, 0)
        : null;
    return { ...point, value };
  });
}
