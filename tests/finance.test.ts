import { describe, it, expect } from "vitest";
import {
  analytics,
  filteredProducts,
  productAnalytics,
  summarize,
  forecast,
  toCsv,
  previousPeriod,
  expenseEvents,
} from "../src/domain/finance";
import { createFixture } from "../src/domain/fixtures";
import type { FinancialEvent } from "../src/domain/types";
const make = (
  kind: FinancialEvent["kind"],
  amount: number,
  extra: Partial<FinancialEvent> = {},
): FinancialEvent => ({
  id: kind,
  tenantId: "a",
  marketplace: "IN",
  currency: "INR",
  date: "2026-10-01",
  kind,
  amount,
  status: "actual",
  componentKey: kind,
  source: "test",
  ...extra,
});
describe("financial ledger", () => {
  it("replaces product estimates with unallocated actual order totals without double counting", () => {
    expect(
      summarize(
        [
          make("sale", 100, {
            id: "estimate",
            status: "estimated",
            productId: "p1",
            orderId: "order",
            componentKey: "order:p1:sale",
          }),
          make("sale", 95, {
            id: "actual",
            orderId: "order",
            componentKey: "order:unallocated:sale",
          }),
        ],
        "a",
        "INR",
      ).sales,
    ).toBe(95);
  });
  it("subtracts discounts, refunds and each cost exactly once", () => {
    const s = summarize(
      [
        make("sale", 100000),
        make("discount", 5000),
        make("refund", 10000),
        make("fees", 15000),
        make("cogs", 25000),
        make("advertising", 6000),
        make("shipping", 3000),
        make("tax", 2000),
        make("expense", 4000),
        make("reimbursement", 1000),
      ],
      "a",
      "INR",
    );
    expect(s.netSales).toBe(85000);
    expect(s.netProfit).toBe(31000);
    expect(s.margin).toBeCloseTo(36.470588);
    expect(s.roi).toBe(124);
  });
  it("deduplicates replayed event identifiers", () => {
    const e = make("sale", 12345);
    expect(summarize([e, e], "a", "INR").netSales).toBe(12345);
  });
  it("rejects conflicting duplicate records", () =>
    expect(() =>
      summarize([make("sale", 10), make("sale", 20)], "a", "INR"),
    ).toThrow("Conflicting"));
  it("replaces estimated components with actual records", () =>
    expect(
      summarize(
        [
          make("fees", 1000, { id: "estimate", status: "estimated" }),
          make("fees", 900, { id: "actual" }),
        ],
        "a",
        "INR",
      ).fees,
    ).toBe(900));
  it("keeps multiple actual fees in the same component", () =>
    expect(
      summarize(
        [make("fees", 1000, { id: "fee1" }), make("fees", 900, { id: "fee2" })],
        "a",
        "INR",
      ).fees,
    ).toBe(1900));
  it("reverses COGS only when an explicit sellable-return credit exists", () =>
    expect(
      summarize(
        [make("cogs", 5000), make("cogs", -5000, { id: "restock" })],
        "a",
        "INR",
      ).cogs,
    ).toBe(0));
  it("isolates tenants and currencies", () =>
    expect(
      summarize(
        [
          make("sale", 50),
          make("sale", 90, { id: "other", tenantId: "b" }),
          make("sale", 20, { id: "usd", currency: "USD" }),
        ],
        "a",
        "INR",
      ).sales,
    ).toBe(50));
  it("returns null ratios without denominators", () => {
    const s = summarize([], "a", "INR");
    expect(s.margin).toBeNull();
    expect(s.roi).toBeNull();
    expect(s.tacos).toBeNull();
  });
  it("rejects fractional minor units and unsafe integers", () => {
    expect(() => summarize([make("sale", 1.5)], "a", "INR")).toThrow();
    expect(() =>
      summarize([make("sale", Number.MAX_SAFE_INTEGER + 1)], "a", "INR"),
    ).toThrow();
  });
});
describe("operating calculations", () => {
  it("keeps product rows identical to independent analytics across filters and ledger precedence", () => {
    const workspace = createFixture();
    const product = workspace.products[0];
    const order = workspace.orders.find((o) => o.productId === product.id)!;
    workspace.costPeriods = [
      {
        productId: product.id,
        date: "2026-07-01",
        cost: product.cost + 25,
        currency: product.currency,
      },
    ];
    workspace.events.push({
      id: "actual-order-total",
      tenantId: workspace.tenantId,
      marketplace: order.marketplace,
      currency: order.currency,
      date: "2026-10-02",
      kind: "sale",
      amount: order.sales,
      orderId: order.id,
      status: "actual",
      componentKey: "actual-order-total",
      source: "test",
    });
    const filters = [
      {
        start: "2026-10-01",
        end: "2026-10-13",
        currency: "INR" as const,
        marketplace: "IN",
        search: "",
      },
      {
        start: "2026-09-01",
        end: "2026-09-30",
        currency: "INR" as const,
        marketplace: "all",
        search: product.sku,
      },
      {
        start: "2026-10-01",
        end: "2026-10-13",
        currency: "USD" as const,
        marketplace: "all",
        search: "",
      },
      {
        start: "2026-10-01",
        end: "2026-10-13",
        currency: "INR" as const,
        marketplace: "IN",
        search: "no matching product",
      },
    ];
    for (const filter of filters) {
      expect(productAnalytics(workspace, filter)).toEqual(
        filteredProducts(workspace, filter).map((p) => ({
          product: p,
          ...analytics(workspace, filter, p.id),
        })),
      );
    }
  });
  it("replaces estimates before period filtering so actuals cannot be counted again in another period", () => {
    const w = createFixture();
    w.expenses = [];
    w.events = [
      make("sale", 100, {
        id: "estimated",
        tenantId: w.tenantId,
        status: "estimated",
        productId: "p1",
        date: "2026-09-30",
      }),
      make("sale", 95, {
        id: "actual",
        tenantId: w.tenantId,
        status: "actual",
        productId: "p1",
        date: "2026-10-02",
      }),
    ];
    expect(
      analytics(w, {
        start: "2026-09-01",
        end: "2026-09-30",
        currency: "INR",
        marketplace: "all",
        search: "",
      }).sales,
    ).toBe(0);
    expect(
      analytics(w, {
        start: "2026-10-01",
        end: "2026-10-31",
        currency: "INR",
        marketplace: "all",
        search: "",
      }).sales,
    ).toBe(95);
  });
  it("forecasts a reorder from available and inbound stock", () => {
    expect(forecast(20, 10, 5, 10, 5)).toEqual({
      daysLeft: 4,
      reorder: 45,
      status: "Reorder now",
    });
  });
  it("does not invent velocity for products without sales", () =>
    expect(forecast(20, 0, 0, 10, 5).daysLeft).toBeNull());
  it("compares equal inclusive calendar periods across month boundaries", () =>
    expect(previousPeriod("2026-10-01", "2026-10-13")).toEqual({
      start: "2026-09-18",
      end: "2026-09-30",
    }));
  it("escapes CSV and prevents spreadsheet formula injection", () =>
    expect(toCsv(["Name", "Amount"], [["=SUM(A1)", 'hello,"world"']])).toBe(
      'Name,Amount\r\n\'=SUM(A1),"hello,""world"""',
    ));
  it("expands monthly expenses without drifting at month end", () => {
    const e = expenseEvents(
      [
        {
          id: "rent",
          name: "Rent",
          amount: 100,
          currency: "INR",
          marketplace: "IN",
          date: "2026-01-31",
          recurrence: "Monthly",
          category: "Office",
        },
      ],
      "a",
      "2026-03-31",
    );
    expect(e.map((x) => x.date)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);
  });
});
