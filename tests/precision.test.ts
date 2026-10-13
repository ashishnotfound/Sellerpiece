import { it, expect } from "vitest";
import { summarize } from "../src/domain/finance";
import type { FinancialEvent } from "../src/domain/types";
it("does not lose a minor unit in a large intermediate expression", () => {
  const make = (
    kind: FinancialEvent["kind"],
    amount: number,
  ): FinancialEvent => ({
    id: kind,
    tenantId: "a",
    currency: "INR",
    marketplace: "IN",
    date: "2026-10-01",
    kind,
    amount,
    status: "actual",
    componentKey: kind,
    source: "test",
  });
  const max = Number.MAX_SAFE_INTEGER;
  const result = summarize(
    [
      make("sale", max),
      make("fees", -(max - 1)),
      make("cogs", max),
      make("shipping", max),
    ],
    "a",
    "INR",
  );
  expect(result.grossProfit).toBe(-1);
  expect(result.payout).toBe(max - 1);
});
