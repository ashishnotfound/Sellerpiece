import { describe, expect, it } from "vitest";
import { overviewGrouping } from "../src/domain/dashboard-presentation";

describe("Precision dashboard trend grouping", () => {
  it("keeps a short window readable day by day", () => {
    expect(overviewGrouping("2026-10-01", "2026-10-01")).toBe("Daily");
    expect(overviewGrouping("2026-10-01", "2026-10-30")).toBe("Daily");
  });

  it("avoids plotting hundreds of daily points", () => {
    expect(overviewGrouping("2026-01-01", "2026-04-30")).toBe("Weekly");
    expect(overviewGrouping("2025-01-01", "2026-10-01")).toBe("Monthly");
    expect(overviewGrouping("2022-01-01", "2026-10-01")).toBe("Yearly");
  });

  it("rejects invalid or unsupported ranges like the existing analytics layer", () => {
    expect(() => overviewGrouping("2026-10-31", "2026-10-01")).toThrow();
    expect(() => overviewGrouping("garbage", "2026-10-01")).toThrow();
    expect(() => overviewGrouping("2010-01-01", "2026-10-01")).toThrow();
  });
});
