import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
test("dashboard filters, views and product drilldown", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/demo");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tiles", exact: true }).click();
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await expect(page.getByText("Non-recoverable taxes").first()).toBeVisible();
  await page.getByRole("button", { name: "Less", exact: true }).click();
  await page
    .getByLabel("Search by product, SKU, ASIN or tag")
    .fill("BOT-SAGE-750");
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: /Insulated Water Bottle/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  await expect(page.getByLabel("Chart metric")).toBeVisible();
  await page.getByLabel("Compare with previous period").check();
  await page.getByLabel("Chart metric").selectOption("sales");
  await page.getByRole("button", { name: "P&L", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Profit & loss" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Trends", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Product trends" }),
  ).toBeVisible();
  await page.getByLabel("Marketplace", { exact: true }).selectOption("US");
  await expect(page.getByLabel("Currency")).toHaveValue("USD");
  expect(errors).toEqual([]);
});
test("custom periods and empty state", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "10-01 – 10-13" }).click();
  await page.getByLabel("Start date").fill("2025-01-01");
  await page.getByLabel("End date").fill("2025-01-31");
  await page.getByRole("button", { name: "Apply range" }).click();
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Operations" }).click();
  await expect(page.getByRole("heading", { name: "No results" })).toBeVisible();
});
test("expense create, persistence, export and remove", async ({ page }) => {
  await page.goto("/#Expenses");
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByLabel("Expense name").fill("E2E software subscription");
  await page.getByLabel("Amount (INR)").fill("1250");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(
    page.getByText("E2E software subscription", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("E2E software subscription", { exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("expenses.csv");
  await page
    .getByRole("button", { name: "Remove E2E software subscription" })
    .click();
  await expect(
    page.getByText("E2E software subscription", { exact: true }),
  ).toHaveCount(0);
});
test("inventory planner and purchase order lifecycle", async ({ page }) => {
  await page.goto("/#Inventory");
  await page
    .getByRole("button", { name: /Plan order/ })
    .first()
    .click();
  await page.getByLabel("Quantity").fill("12");
  await page.getByRole("button", { name: "Create draft order" }).click();
  await page
    .getByRole("button", { name: "Purchase orders", exact: true })
    .click();
  await expect(page.getByText("Draft", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Mark ordered" }).last().click();
  await page.getByRole("button", { name: "Receive stock" }).last().click();
  await expect(
    page.getByText("Received", { exact: true }).first(),
  ).toBeVisible();
});
test("order detail, pagination, campaign detail and report download", async ({
  page,
}) => {
  await page.goto("/#Orders");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 2 of")).toBeVisible();
  await page.locator("tbody .row-link").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Growth" }).click();
  await page.locator("tbody .row-link").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Finance" }).click();
  await page.getByRole("navigation", { name: "Finance pages" }).getByRole("link", { name: "Reports" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download custom report" }).click();
  expect((await download).suggestedFilename()).toContain(
    "custom-product-report",
  );
});
test("responsive layouts and accessibility", async ({ page }) => {
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.goto("/demo");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  for (const width of [1440, 1024, 768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({
      path: `artifacts/screenshots/dashboard-${width}.png`,
      fullPage: true,
    });
    const sizes = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.width + 1);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => ({ id: v.id, nodes: v.nodes.length })),
  ).toEqual([]);
});
test("invalid financial records produce a recoverable review screen", async ({
  page,
}) => {
  await page.route("**/api/fixture/workspace", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.events[0].amount = 1.5;
    await route.fulfill({ response, json: data });
  });
  await page.goto("/demo");
  await expect(
    page.getByRole("heading", { name: "Workspace needs review" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
});
test("every implemented module renders without errors and meets automated accessibility checks", async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mkdir("artifacts/screenshots", { recursive: true });
  for (const [route, title] of [
    ["Products", "Products"],
    ["Orders", "Orders"],
    ["Inventory", "Inventory"],
    ["Advertising", "Advertising"],
    ["Returns", "Returns & refunds"],
    ["Expenses", "Expenses"],
    ["Reports", "Reports"],
    ["Alerts", "Alerts"],
    ["Settings", "Settings"],
  ]) {
    await page.goto("/#" + route);
    await expect(
      page.getByRole("heading", { name: title, exact: true }).first(),
    ).toBeVisible();
    await page.screenshot({
      path: `artifacts/screenshots/${route.toLowerCase()}-1440.png`,
      fullPage: true,
    });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      results.violations.map((v) => ({ id: v.id, nodes: v.nodes.length })),
      route,
    ).toEqual([]);
  }
  expect(errors).toEqual([]);
});
