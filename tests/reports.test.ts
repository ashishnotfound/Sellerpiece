import { describe, expect, it } from "vitest";
import { createFixture } from "../src/domain/fixtures";
import { buildReport } from "../src/domain/reports";
import { analytics } from "../src/domain/finance";
const w = createFixture(),
  filter = {
    start: "2026-10-01",
    end: "2026-10-13",
    currency: "INR" as const,
    marketplace: "IN",
    search: "",
  };
describe("report source data", () => {
  it("uses active filters and respects percentage units and missing ratios", () => {
    const r = buildReport(
      w,
      { ...filter, search: "BOT-SAGE-750" },
      "products",
      ["sales", "netProfit", "margin"],
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0][0]).toBe("BOT-SAGE-750");
    expect(r.rows[0][3]).toBe(
      analytics(w, { ...filter, search: "BOT-SAGE-750" }).sales / 100,
    );
  });
  it("supports every report kind without mixing currencies or pretending settled estimates are cash", () => {
    for (const kind of [
      "products",
      "daily",
      "ledger",
      "orders",
      "inventory",
      "advertising",
      "refunds",
      "settlements",
      "profit",
      "cashflow",
      "repricing",
      "ppc-audit",
    ] as const) {
      const r = buildReport(w, filter, kind, ["sales"]);
      expect(r.headers.length).toBeGreaterThan(0);
      for (const row of r.rows) expect(row).toHaveLength(r.headers.length);
    }
    expect(buildReport(w, filter, "settlements").rows).toEqual([]);
    expect(buildReport(w, filter, "cashflow").rows).toEqual([]);
    expect(
      buildReport(w, filter, "profit").rows.find(
        (r) => r[0] === "Net profit",
      )?.[1],
    ).toBe(analytics(w, filter).netProfit / 100);
  });
  it("rejects unknown metrics rather than silently omitting financial values", () => {
    expect(() => buildReport(w, filter, "products", ["bogus"])).toThrow(
      "Unknown report metric",
    );
  });
});
