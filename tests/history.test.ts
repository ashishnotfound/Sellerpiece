import { it, expect } from "vitest";
import { createFixture } from "../src/domain/fixtures";
import { dailyAnalytics, analytics } from "../src/domain/finance";
it("does not silently truncate historical chart data after two years", () => {
  const w = createFixture();
  const f = {
    start: "2024-01-01",
    end: "2026-10-13",
    currency: "INR" as const,
    marketplace: "all",
    search: "",
  };
  const data = dailyAnalytics(w, f);
  expect(data.at(-1)?.date).toBe("2026-10-13");
  expect(data.length).toBeGreaterThan(730);
  expect(Math.round(data.reduce((n, d) => n + (d.profit ?? 0) * 100, 0))).toBe(
    analytics(w, f).netProfit,
  );
});
