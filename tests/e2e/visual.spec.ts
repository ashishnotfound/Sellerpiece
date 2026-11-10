import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("approved Precision overview renders recorded data, provenance and working actions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Know where the business stands." })).toBeVisible();
  await expect(page.getByText("Representative fixture data. Not connected to Amazon.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recorded sales" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Revenue over time" })).toBeVisible();
  await expect(page.getByRole("img", { name: /revenue from/i })).toBeVisible();
  await page.getByText("View revenue data as a table").click();
  await expect(page.getByRole("region", { name: "Revenue by period" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Review inventory/ })).toHaveAttribute("href", "#Inventory");
  await expect(page.getByRole("heading", { name: "Product performance" })).toBeVisible();
  await expect(page.getByText("The next useful checks")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Workspaces" })).toBeVisible();
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "artifacts/screenshots/precision-overview.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("workbench navigation exposes contextual pages and all existing tools", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Growth" }).click();
  await expect(page).toHaveURL(/#Advertising$/);
  await page.getByRole("navigation", { name: "Growth pages" }).getByRole("link", { name: "Repricer" }).click();
  await expect(page).toHaveURL(/#Repricer$/);
  await page.getByRole("button", { name: "Open navigation" }).first().click();
  await expect(page.getByRole("complementary", { name: "All workspaces" }).getByRole("link", { name: "Local Bulk Builder" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open navigation" }).first()).toHaveAttribute("aria-expanded", "false");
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

test("command navigation finds and opens an existing workspace", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Navigate SellerPiece" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Find a workspace" }).fill("research");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#Research$/);
  await expect(page.getByRole("heading", { name: "Research", exact: true }).first()).toBeVisible();
});
