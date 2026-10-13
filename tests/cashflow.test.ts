import { describe, expect, it } from "vitest";
import {
  cashflow,
  reconcileSettlement,
  receiveSettlement,
} from "../src/domain/cashflow";
import { createFixture } from "../src/domain/fixtures";
import type { CashEntry, Filter, Settlement } from "../src/domain/types";
const filter: Filter = {
  start: "2026-10-01",
  end: "2026-10-31",
  currency: "INR",
  marketplace: "IN",
  search: "ignored product filter",
};
const entry = (extra: Partial<CashEntry> = {}): CashEntry => ({
  id: "cash",
  date: "2026-10-02",
  name: "Investment",
  amount: 500,
  direction: "In",
  category: "Investment",
  currency: "INR",
  marketplace: "IN",
  ...extra,
});
const settlement = (): Settlement => ({
  id: "s1",
  reference: "Amazon-1",
  currency: "INR",
  marketplace: "IN",
  periodStart: "2026-09-01",
  periodEnd: "2026-09-15",
  expectedDate: "2026-10-10",
  expectedAmount: 1000,
  status: "Pending",
});
describe("cash and settlement ledger", () => {
  it("uses pre-period opening cash, isolates currencies and separates pending cash", () => {
    const w = createFixture();
    w.cashEntries = [
      entry({ id: "opening", date: "2026-09-01", amount: 2000 }),
      entry(),
      entry({ id: "purchase", direction: "Out", amount: 100 }),
      entry({
        id: "foreign",
        currency: "USD",
        marketplace: "US",
        amount: 9999,
      }),
    ];
    w.settlements = [settlement()];
    const result = cashflow(w, filter);
    expect(result).toMatchObject({
      opening: 2000,
      inflows: 500,
      outflows: 100,
      net: 400,
      closing: 2400,
      pending: 1000,
    });
    expect(result.forecast.at(-1)?.balance).toBe(3400);
    expect(result.timeline.reduce((n, row) => n + row.net, 0)).toBe(400);
  });
  it("posts observed receipt once, records discrepancy and refuses changed replay", () => {
    const w = createFixture();
    w.settlements = [settlement()];
    receiveSettlement(w, "s1", "2026-10-12", 900);
    receiveSettlement(w, "s1", "2026-10-12", 900);
    expect(w.cashEntries).toHaveLength(1);
    expect(reconcileSettlement(w.settlements[0])).toEqual({
      difference: -100,
      status: "Review",
    });
    expect(() => receiveSettlement(w, "s1", "2026-10-12", 1000)).toThrow(
      "already recorded",
    );
    expect(cashflow(w, filter).pending).toBe(0);
    expect(cashflow(w, filter).inflows).toBe(900);
  });
  it("does not alter profit events or expenses when receiving cash", () => {
    const w = createFixture();
    w.settlements = [settlement()];
    const before = JSON.stringify([w.events, w.expenses]);
    receiveSettlement(w, "s1", "2026-10-12", 1000);
    expect(JSON.stringify([w.events, w.expenses])).toBe(before);
    expect(reconcileSettlement(w.settlements[0]).status).toBe("Matched");
  });
  it("supports negative Amazon disbursements without treating them as inflows", () => {
    const w = createFixture();
    w.settlements = [{ ...settlement(), expectedAmount: -50 }];
    receiveSettlement(w, "s1", "2026-10-12", -50);
    expect(cashflow(w, filter).outflows).toBe(50);
  });
  it("fails closed on fractional and unsafe cumulative money", () => {
    const w = createFixture();
    w.cashEntries = [entry({ amount: 1.2 })];
    expect(() => cashflow(w, filter)).toThrow();
    w.cashEntries = [
      entry({ amount: Number.MAX_SAFE_INTEGER }),
      entry({ id: "other", amount: 1 }),
    ];
    expect(() => cashflow(w, filter)).toThrow();
  });
});
