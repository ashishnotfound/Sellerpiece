import { it, expect } from "vitest";
import { createFixture } from "../src/domain/fixtures";
import { repriceCosts } from "../src/domain/finance";
it("applies cost periods to historical orders and preserves return credit signs", () => {
  const w = createFixture();
  w.costPeriods = [
    { productId: "p1", date: "2026-07-01", cost: 10000, currency: "INR" },
    { productId: "p1", date: "2026-10-01", cost: 20000, currency: "INR" },
  ];
  const repriced = repriceCosts(w);
  const before = repriced.find(
    (e) =>
      e.productId === "p1" &&
      e.kind === "cogs" &&
      e.date === "2026-09-01" &&
      e.amount > 0,
  )!;
  const after = repriced.find(
    (e) =>
      e.productId === "p1" &&
      e.kind === "cogs" &&
      e.date === "2026-10-01" &&
      e.amount > 0,
  )!;
  expect(before.amount).toBe(
    10000 * w.orders.find((o) => o.id === before.orderId)!.units,
  );
  expect(after.amount).toBe(
    20000 * w.orders.find((o) => o.id === after.orderId)!.units,
  );
  const credit = repriced.find(
    (e) => e.productId === "p1" && e.kind === "cogs" && e.amount < 0,
  )!;
  expect(credit.amount).toBe(
    -10000 * w.orders.find((o) => o.id === credit.orderId)!.units,
  );
});
