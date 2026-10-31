import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("approved Precision overview renders recorded data, provenance and working actions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A clearer view of your business." })).toBeVisible();
  await expect(page.getByText("Representative fixture data. Not connected to Amazon.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recorded sales" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Revenue over time" })).toBeVisible();
  await expect(page.getByRole("img", { name: /revenue from/i })).toBeVisible();
  await page.getByText("View revenue data as a table").click();
  await expect(page.getByRole("region", { name: "Revenue by period" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Review inventory/ })).toHaveAttribute("href", "#Inventory");
  await expect(page.getByRole("heading", { name: "Product performance" })).toBeVisible();
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "artifacts/screenshots/precision-overview.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("legacy financial views remain reachable while visual baselines are reapproved", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Tiles", exact: true }).click();
  await expect(page.getByRole("button", { name: "More", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  await expect(page.getByLabel("Chart metric")).toBeVisible();
  await page.getByRole("button", { name: "P&L", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Profit & loss" })).toBeVisible();
});
