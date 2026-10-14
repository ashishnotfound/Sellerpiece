import { describe, it, expect } from "vitest";
import { importSchema } from "../server/import-validation";
import { createFixture } from "../src/domain/fixtures";
describe("tenant safe record imports", () => {
  it("accepts existing product contracts and rejects tenant or source injection", () => {
    const p = createFixture().products[0];
    expect(importSchema.parse({ products: [p] }).products).toHaveLength(1);
    expect(() =>
      importSchema.parse({ products: [{ ...p, tenantId: "someone-else" }] }),
    ).toThrow();
    expect(() =>
      importSchema.parse({
        events: [
          {
            id: "e",
            currency: "INR",
            marketplace: "IN",
            date: "2026-10-14",
            kind: "sale",
            amount: 100,
            status: "actual",
            componentKey: "e",
            source: "Amazon",
          },
        ],
      }),
    ).toThrow();
  });
  it("rejects duplicate keys, nonintegral money and mismatched currency", () => {
    const p = createFixture().products[0];
    expect(() => importSchema.parse({ products: [p, p] })).toThrow();
    expect(() =>
      importSchema.parse({ products: [{ ...p, cost: 0.1 }] }),
    ).toThrow();
    expect(() =>
      importSchema.parse({
        products: [{ ...p, currency: "USD", marketplace: "IN" }],
      }),
    ).toThrow();
    expect(() => importSchema.parse({})).toThrow();
  });
});
