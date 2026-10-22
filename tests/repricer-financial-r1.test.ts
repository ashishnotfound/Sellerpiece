import { expect, it } from "vitest";
import {
  contribution,
  financialFloor,
  validateFinancial,
  type FinancialModel,
} from "../src/domain/repricer-financial";

export const time = "2026-10-22T10:00:00.000Z";
export function reviewed(): FinancialModel {
  return {
    version: 1,
    revision: 1,
    feeVersion: "synthetic-reviewed-v1",
    source: "Seller reviewed",
    reference: "Independent synthetic test, not Amazon rates",
    identity: {
      tenantId: "t",
      sellerId: "s",
      accountRevision: "a1",
      productId: "p",
      sku: "SKU",
      asin: "B000000001",
      marketplaceId: "A21TJRUUN4KGV",
      currency: "INR",
      fulfillment: "FBA",
      inputRevision: 1,
    },
    effectiveDate: "2026-10-22",
    verifiedAt: time,
    validUntil: "2026-11-01T10:00:00Z",
    maxAgeDays: 30,
    required: [
      "cogs",
      "packaging",
      "referral",
      "fixed",
      "fulfillment",
      "shipping",
      "tax",
      "returns",
      "advertising",
      "discount",
      "customerShipping",
    ],
    components: [
      "cogs",
      "packaging",
      "referral",
      "fixed",
      "fulfillment",
      "shipping",
      "tax",
      "returns",
      "advertising",
      "discount",
      "customerShipping",
    ].map((kind) => ({
      id: kind,
      state: (kind === "fixed" || kind === "fulfillment"
        ? "Not applicable"
        : "Known") as "Known" | "Not applicable",
      amount: kind === "cogs" ? 3000 : 0,
      effectiveDate: "2026-10-22",
      verifiedAt: time,
      reference: "synthetic reviewed input",
    })),
    tax: { treatment: "None", rateBps: 0, inputCredit: 0 },
    fees: [
      {
        id: "referral",
        component: "referral",
        basis: "Item",
        bands: [{ from: 0, rateBps: 1000, fixed: 0, rounding: "Ceil" }],
      },
    ],
  };
}
it("distinguishes verified zero, unknown zero and legacy incompleteness", () => {
  const m = reviewed();
  expect(validateFinancial(m, time)).toEqual([]);
  m.components.find((c) => c.id === "shipping")!.state = "Unknown";
  expect(validateFinancial(m, time).join()).toContain("shipping");
  expect(validateFinancial(undefined, time).join()).toContain("Legacy");
});
it("holds old COGS despite freshly verified top-level settings, future dates and ambiguous tax", () => {
  const m = reviewed();
  m.components[0].effectiveDate = "2020-01-01";
  expect(validateFinancial(m, time).join()).toContain("cogs");
  m.components[0].effectiveDate = "2026-10-23";
  expect(validateFinancial(m, time).join()).toContain("cogs");
  m.tax.treatment = "Unsupported" as FinancialModel["tax"]["treatment"];
  expect(validateFinancial(m, time).length).toBeGreaterThan(0);
});
it("evaluates tier boundaries and never uses a preceding band beyond its range", () => {
  const m = reviewed();
  m.fees[0].bands = [
    { from: 0, to: 10000, rateBps: 1000, fixed: 0, rounding: "Ceil" },
    { from: 10000, rateBps: 2000, fixed: 500, rounding: "Ceil" },
  ];
  expect([9999, 10000, 10001].map((p) => contribution(p, m).fees)).toEqual([
    1000, 2500, 2501,
  ]);
  for (const margin of [0, 1700, 5000]) {
    const floor = financialFloor(m, 777, margin, 30000);
    const actual = contribution(floor, m);
    expect(actual.profit).toBeGreaterThanOrEqual(777);
    expect(BigInt(actual.profit) * 10000n).toBeGreaterThanOrEqual(
      BigInt(actual.revenue) * BigInt(margin),
    );
  }
});
it("handles minimum/maximum fees, fixed fees and all rounding modes exactly", () => {
  const m = reviewed();
  m.fees[0].bands = [
    { from: 0, rateBps: 1234, fixed: 7, min: 100, max: 200, rounding: "Ceil" },
  ];
  expect(contribution(1, m).fees).toBe(100);
  expect(contribution(10000, m).fees).toBe(200);
  for (const [rounding, expected] of [
    ["Ceil", 2],
    ["Floor", 1],
    ["Nearest", 1],
  ] as const) {
    m.fees[0].bands = [{ from: 0, rateBps: 1234, fixed: 0, rounding }];
    expect(contribution(10, m).fees).toBe(expected);
  }
});
it("accounts explicitly for discounts, shipping revenue/expense and inclusive tax", () => {
  const m = reviewed();
  m.components.find((c) => c.id === "customerShipping")!.amount = 1000;
  m.components.find((c) => c.id === "shipping")!.amount = 700;
  m.components.find((c) => c.id === "discount")!.amount = 200;
  m.tax = { treatment: "Inclusive", rateBps: 1800, inputCredit: 0 };
  m.fees = [];
  const v = contribution(11000, m);
  expect(v.revenue).toBe(11800);
  expect(v.tax).toBe(1800);
  expect(v.profit).toBe(6300);
});
it("treats exclusive collected tax as pass-through and holds unsupported input credits", () => {
  const m = reviewed();
  m.tax = {
    treatment: "Exclusive pass-through",
    rateBps: 1800,
    inputCredit: 0,
  };
  const value = contribution(10000, m);
  expect(value.revenue).toBe(11800);
  expect(value.tax).toBe(1800);
  expect(value.profit).toBe(6000);
  m.tax.inputCredit = 5000;
  expect(validateFinancial(m, time).join()).toContain("Unsupported");
});
it("searches only nonnegative revenue segments with discounts and mixed fee bases", () => {
  const m = reviewed();
  m.components.find((c) => c.id === "discount")!.amount = 1000;
  m.fees[0].bands = [
    { from: 0, to: 500, rateBps: 1000, fixed: 0, rounding: "Ceil" },
    { from: 500, rateBps: 1200, fixed: 7, rounding: "Ceil" },
  ];
  m.fees.push({
    id: "revenue-fee",
    component: "referral",
    basis: "Revenue",
    bands: [{ from: 0, rateBps: 500, fixed: 11, rounding: "Ceil" }],
  });
  const floor = financialFloor(m, 1000, 1500, 30000);
  expect(contribution(floor, m).profit).toBeGreaterThanOrEqual(1000);
});
it("independently checks returned floors and candidate profit over synthetic tiers, caps and rounding", () => {
  for (const rounding of ["Ceil", "Floor", "Nearest"] as const)
    for (const rate of [0, 1234, 1700]) {
      const m = reviewed();
      m.fees[0].bands = [
        {
          from: 0,
          to: 10000,
          rateBps: rate,
          fixed: 17,
          min: 31,
          max: 2500,
          rounding,
        },
        { from: 10000, rateBps: 2100, fixed: 333, rounding },
      ];
      const oracle = (p: number) => {
        const b = p < 10000 ? m.fees[0].bands[0] : m.fees[0].bands[1];
        const raw = (p * b.rateBps) / 10000;
        const rounded =
          rounding === "Ceil"
            ? Math.ceil(raw)
            : rounding === "Floor"
              ? Math.floor(raw)
              : Math.round(raw);
        return (
          p -
          3000 -
          Math.min(b.max ?? Infinity, Math.max(b.min ?? 0, rounded + b.fixed))
        );
      };
      for (const p of [9999, 10000, 10001, 7777, 12345])
        expect(contribution(p, m).profit).toBe(oracle(p));
      const floor = financialFloor(m, 777, 1700, 30000);
      expect(oracle(floor)).toBeGreaterThanOrEqual(777);
      expect(BigInt(oracle(floor)) * 10000n).toBeGreaterThanOrEqual(
        BigInt(floor) * 1700n,
      );
    }
});
it("rejects duplicate/overlapping/gapped fees, double-counted components and unsatisfiable constraints", () => {
  const m = reviewed();
  m.components.push({ ...m.components[0] });
  expect(validateFinancial(m, time).join()).toContain("Duplicate");
  m.components.pop();
  m.fees[0].bands = [
    { from: 0, to: 10000, rateBps: 1000, fixed: 0, rounding: "Ceil" },
    { from: 9999, rateBps: 1000, fixed: 0, rounding: "Ceil" },
  ];
  expect(validateFinancial(m, time).join()).toContain("bands");
  expect(() => financialFloor(reviewed(), 100000, 9000, 10000)).toThrow();
});
