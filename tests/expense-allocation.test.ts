import { expect, it } from "vitest";
import { expenseEvents } from "../src/domain/finance";
it("amortizes integer costs without losing minor units and allocates to a product", () => {
  const result = expenseEvents(
    [
      {
        id: "a",
        name: "Launch photos",
        amount: 100,
        currency: "INR",
        marketplace: "IN",
        date: "2026-10-01",
        endDate: "2026-10-03",
        recurrence: "Once",
        category: "Marketing",
        productId: "p1",
      },
    ],
    "tenant",
    "2026-10-31",
  );
  expect(result.map((e) => e.amount)).toEqual([34, 33, 33]);
  expect(result.reduce((n, e) => n + e.amount, 0)).toBe(100);
  expect(result.every((e) => e.productId === "p1")).toBe(true);
});
