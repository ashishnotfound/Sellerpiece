import { expect, it } from "vitest";
import type { FrontendFinance } from "../src/domain/frontend-contract";
import { movingAverage, studioSeries } from "../src/ui/studio-series";

type Day = FrontendFinance["daily"][number];
function day(date: string, overrides: Partial<Day> = {}): Day {
  return {
    date,
    units: 2,
    sales: 10000,
    netSales: 10000,
    discounts: 0,
    refunds: 0,
    amazonFees: 0,
    reimbursement: 0,
    expenses: 0,
    advertising: 0,
    shipping: 0,
    taxes: 0,
    cogs: 5000,
    payout: 9000,
    netProfit: 5000,
    completeness: "complete",
    missingCostLines: 0,
    ...overrides,
  };
}
it("uses Monday-aligned weeks and recomputes margin from minor-unit amounts", () => {
  const days = [
    day("2026-12-06"),
    day("2026-12-07"),
    day("2026-12-08", { netSales: 30000, netProfit: 5000 }),
  ];
  expect(
    studioSeries(days, "margin", "Weekly").map((point) => point.value),
  ).toEqual([50, 25]);
  expect(
    studioSeries(days, "sales", "Monthly").map((point) => point.value),
  ).toEqual([30000]);
});
it("preserves unknown profit and cost and does not average across unknown values", () => {
  const days = [
    day("2026-12-07"),
    day("2026-12-08", {
      missingCostLines: 1,
      netProfit: null,
      completeness: "missing_cost",
      cogs: 0,
    }),
  ];
  expect(studioSeries(days, "netProfit", "Weekly")[0].value).toBeNull();
  expect(studioSeries(days, "cogs", "Weekly")[0].value).toBeNull();
  expect(
    movingAverage(studioSeries(days, "netProfit", "Daily"), 2).map(
      (p) => p.value,
    ),
  ).toEqual([null, null]);
});
