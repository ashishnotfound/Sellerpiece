import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXTURE_TODAY } from "../../src/domain/fixtures";
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(FIXTURE_TODAY + "T12:00:00.000Z"));
});
test("pricing profile formulas, duplication, overrides, competitor details, history, filters and safe deletion", async ({
  page,
}) => {
  await page.goto("/#Repricer");
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  await page.getByRole("button", { name: "Create profile" }).click();
  await page
    .getByLabel("Profile name", { exact: true })
    .fill("E2E formula profile");
  await page.getByLabel("Pricing strategy").selectOption("Maximize sales");
  await page
    .getByLabel("Minimum price formula", { exact: true })
    .selectOption("ROI");
  await page
    .getByLabel("Minimum formula target (%)", { exact: true })
    .fill("25");
  await page
    .getByLabel("Maximum price formula", { exact: true })
    .selectOption("COGS markup");
  await page
    .getByLabel("Maximum formula target (%)", { exact: true })
    .fill("300");
  await page.getByRole("dialog").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({
    path: "artifacts/screenshots/repricer-profile-1440.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save configuration" }).click();
  const row = page.getByRole("row").filter({
    has: page.getByRole("button", {
      name: "E2E formula profile",
      exact: true,
    }),
  });
  await row.getByRole("button", { name: "Duplicate", exact: true }).click();
  const copy = page.getByRole("row").filter({
    has: page.getByRole("button", {
      name: "E2E formula profile (copy)",
      exact: true,
    }),
  });
  await expect(copy.getByText("Paused profile", { exact: true })).toBeVisible();
  await copy.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByLabel("Delete this unused profile; keep its audit history")
    .check();
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(copy).toHaveCount(0);
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Refresh simulation observations & assumptions",
    })
    .click();
  await page.getByLabel("Select ORG-GLASS-SET", { exact: true }).check();
  await page.getByRole("button", { name: "Bulk enable", exact: true }).click();
  await page
    .getByLabel("Assigned pricing profile")
    .selectOption({ label: "E2E formula profile" });
  await page.getByRole("button", { name: "Save configuration" }).click();
  const search = page.getByPlaceholder("Search by product, SKU, ASIN or tag");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await search.fill("BOT-SAGE-750");
  await search.press("Enter");
  await expect(
    page.getByLabel("Select ORG-GLASS-SET", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Bulk disable", exact: true }),
  ).toBeDisabled();
  await search.fill("");
  await search.press("Enter");
  await page.getByRole("button", { name: "Safety controls" }).click();
  await page.getByLabel("Enable this automation engine").check();
  await page.getByLabel("Keep emergency stop active").uncheck();
  await page.getByLabel("Execution mode").selectOption("Dry run");
  await page
    .getByLabel(
      "I authorize these settings and any explicitly enabled automatic simulation",
    )
    .check();
  await page.getByRole("button", { name: "Save configuration" }).click();
  const product = page
    .getByRole("row")
    .filter({ has: page.getByLabel("Select ORG-GLASS-SET", { exact: true }) });
  await product
    .getByRole("button", { name: "Edit pricing", exact: true })
    .click();
  await page
    .getByLabel("Fixed product minimum (INR)", { exact: true })
    .fill("1000");
  await page
    .getByLabel("Fixed product maximum (INR)", { exact: true })
    .fill("2200");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await page
    .getByLabel("Pricing profile filter")
    .selectOption({ label: "E2E formula profile" });
  await expect(
    page.getByLabel("Select ORG-GLASS-SET", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Select BOT-SAGE-750", { exact: true }),
  ).toHaveCount(0);
  await product
    .getByRole("button", { name: "Glass Storage Jars · Set of 3", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Price calculation breakdown",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Product minimum override:", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: "Selling price, lowest Featured Offer and sampled ownership history",
    }),
  ).toBeVisible();
  await page.getByText("View price history as table", { exact: true }).click();
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(accessibility.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({
    path: "artifacts/screenshots/repricer-details-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Run repricer", exact: true }).click();
  await page.getByRole("button", { name: "Approvals", exact: true }).click();
  await expect(
    page.getByText("Simulated", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("columnheader", { name: "Old price", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Profile", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page.getByRole("button", { name: "Bulk disable", exact: true }).click();
  await page
    .getByLabel("Pricing profile filter")
    .selectOption({ label: "E2E formula profile" });
  await expect(
    product.getByRole("cell").getByText("Enrolled · paused", { exact: true }),
  ).toBeVisible();
  await expect(
    product.getByRole("cell").filter({ hasText: "E2E formula profile" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Unassign selected", exact: true })
    .click();
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  await row
    .getByRole("button", { name: "E2E formula profile", exact: true })
    .click();
  await page.getByLabel("Pricing strategy").selectOption("Liquidation");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(
    page
      .getByText("Set a target date for Liquidation", { exact: false })
      .first(),
  ).toBeVisible();
  await page.getByText("Advanced Settings", { exact: true }).click();
  await page
    .getByLabel("Liquidation target date", { exact: true })
    .fill(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(row.getByText("Liquidation", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByLabel("Delete this unused profile; keep its audit history")
    .check();
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(row).toHaveCount(0);
});
