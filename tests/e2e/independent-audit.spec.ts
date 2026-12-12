import { expect, test } from "@playwright/test";
import { createFixture } from "../../src/domain/fixtures";
import type { CashEntry } from "../../src/domain/types";

test("cashflow separates confirmed zero, unavailable balances and zero recorded activity", async ({
  page,
}) => {
  const base = createFixture();
  let cashEntries: CashEntry[] = [];
  await page.route("**/api/fixture/workspace", (route) =>
    route.fulfill({ json: { ...base, cashEntries, settlements: [] } }),
  );
  await page.goto("/#Cashflow");
  const summary = page.locator(".cash-summary");
  await expect(
    summary.getByText("Balance unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    summary.getByText("Not recorded", { exact: true }),
  ).toBeVisible();
  await expect(summary.getByText("₹0.00", { exact: true })).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "Add cash entry" }),
  ).toBeVisible();

  cashEntries = [
    {
      id: "basis",
      name: "Recorded opening",
      date: "2026-09-30",
      direction: "In",
      category: "Opening balance",
      amount: 15000,
      currency: "INR",
      marketplace: "IN",
    },
    {
      id: "spend",
      name: "Recorded purchase",
      date: "2026-09-30",
      direction: "Out",
      category: "Goods purchase",
      amount: 15000,
      currency: "INR",
      marketplace: "IN",
    },
  ];
  await page.reload();
  await expect(
    summary.getByText("Balance unavailable", { exact: true }),
  ).toHaveCount(0);
  await expect(summary.getByText("₹0.00", { exact: true })).toHaveCount(5);
});
