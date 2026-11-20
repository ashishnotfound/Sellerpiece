import { expect, it } from "vitest";
import { groupedAnalytics, periodKey } from "../src/domain/periods";
import { analytics } from "../src/domain/finance";
import { createFixture } from "../src/domain/fixtures";
it("uses Monday weeks including year boundaries", () => {
  expect(periodKey("2027-01-01", "Weekly")).toBe("2026-12-28");
  expect(periodKey("2026-10-04", "Weekly")).toBe("2026-09-28");
  expect(periodKey("2026-10-05", "Weekly")).toBe("2026-10-05");
});
it("preserves financial totals across daily, weekly, monthly and yearly buckets", () => {
  const w = createFixture(),
    f = {
      start: "2026-07-01",
      end: "2026-10-13",
      currency: "INR" as const,
      marketplace: "IN",
      search: "",
    };
  const expected = analytics(w, f);
  for (const period of ["Daily", "Weekly", "Monthly", "Yearly"] as const) {
    const rows = groupedAnalytics(w, f, period);
    expect(Math.round(rows.reduce((n, r) => n + r.sales * 100, 0))).toBe(
      expected.sales,
    );
    expect(Math.round(rows.reduce((n, r) => n + (r.profit ?? 0) * 100, 0))).toBe(
      expected.netProfit,
    );
    expect(rows.reduce((n, r) => n + r.units, 0)).toBe(expected.units);
    expect(rows.at(-1)?.end).toBe(f.end);
  }
  expect(groupedAnalytics(w, f, "Monthly")).toHaveLength(4);
});
