import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXTURE_TODAY } from "../../src/domain/fixtures";
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(FIXTURE_TODAY + "T12:00:00.000Z"));
});
test("repricer rules, bulk assignment, protected listings, approvals and emergency stop", async ({
  page,
}) => {
  await page.goto("/#Repricer");
  await expect(
    page.getByRole("heading", { name: "Repricer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Refresh simulation observations & assumptions",
    })
    .click();
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  await page.getByRole("button", { name: "Create profile" }).click();
  await page
    .getByLabel("Profile name", { exact: true })
    .fill("E2E safe repricer");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(
    page.getByRole("button", { name: "E2E safe repricer" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page.getByLabel("Select BOT-SAGE-750", { exact: true }).check();
  await page.getByRole("button", { name: "Bulk enable", exact: true }).click();
  await page.getByRole("button", { name: "Save configuration" }).click();
  await page.getByRole("button", { name: "Safety controls" }).click();
  await page.getByLabel("Enable this automation engine").check();
  await page.getByLabel("Execution mode").selectOption("Manual approval");
  await page
    .getByLabel(
      "I authorize these settings and any explicitly enabled automatic simulation",
    )
    .check();
  await page.getByRole("button", { name: "Save configuration" }).click();
  await page.getByRole("button", { name: "Run repricer", exact: true }).click();
  await page.getByRole("button", { name: "Approvals", exact: true }).click();
  await page
    .getByRole("button", { name: "Approve & apply simulation" })
    .first()
    .click();
  await expect(
    page.getByText("Applied (simulation)", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page.getByRole("button", { name: "Protect listings" }).click();
  await page
    .getByLabel("Exact SKU, ASIN, family or category")
    .fill("BOT-SAGE-750");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(
    page.getByRole("cell").getByText("Protected", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Emergency stop all" }).click();
  await expect(
    page.getByRole("button", { name: "Run repricer", exact: true }),
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByRole("cell").getByText("Protected", { exact: true }).first(),
  ).toBeVisible();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);
  await page
    .getByRole("heading", { name: "Repricer", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "artifacts/screenshots/repricer-1440.png",
    fullPage: true,
  });
});
test("PPC paused campaign, ad group, target, recommendations and safety controls", async ({
  page,
}) => {
  await page.goto("/#PPC Manager");
  await page.getByRole("button", { name: "Create paused campaign" }).click();
  await page
    .getByLabel("Campaign name", { exact: true })
    .fill("E2E paused campaign");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(
    page.getByRole("button", { name: "E2E paused campaign" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ad groups", exact: true }).click();
  await page.getByRole("button", { name: "Create ad group" }).click();
  await page.getByLabel("Ad group name").fill("E2E ad group");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(page.getByText("E2E ad group", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Targets", exact: true }).click();
  await page.getByRole("button", { name: "Create target" }).click();
  await page.getByLabel("Keyword or target ASIN").fill("E2E exact keyword");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await expect(
    page.getByText("E2E exact keyword", { exact: false }).first(),
  ).toBeVisible();
  await page.getByRole("navigation", { name: "Growth pages" }).getByRole("link", { name: "PPC Automation", exact: true }).click();
  await page.getByRole("button", { name: "Create PPC rule" }).click();
  await page.getByRole("button", { name: "Save configuration" }).click();
  await page.getByRole("button", { name: "Safety controls" }).click();
  await page.getByLabel("Enable this automation engine").check();
  await page.getByLabel("Keep emergency stop active").uncheck();
  await page.getByLabel("Execution mode").selectOption("Dry run");
  await page.getByLabel("Daily imported-spend stop threshold").fill("100000");
  await page
    .getByLabel(
      "I authorize these settings and any explicitly enabled automatic simulation",
    )
    .check();
  await page.getByRole("button", { name: "Save configuration" }).click();
  await page.getByRole("button", { name: "Run PPC recommendations" }).click();
  await page.getByRole("button", { name: "Approvals", exact: true }).click();
  await expect(
    page.getByText("Simulated", { exact: true }).first(),
  ).toBeVisible();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);
  await page
    .getByRole("heading", { name: "PPC Automation", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "artifacts/screenshots/ppc-automation-1440.png",
    fullPage: true,
  });
  await page.getByRole("navigation", { name: "Growth pages" }).getByRole("link", { name: "PPC Manager", exact: true }).click();
  await page.getByLabel("PPC chart grouping").selectOption("Monthly");
  await expect(
    page.getByRole("img", {
      name: "Monthly advertising spend and attributed sales",
    }),
  ).toBeVisible();
  await page
    .getByText("View advertising chart data as table", { exact: true })
    .click();
  await expect(
    page.getByRole("columnheader", { name: "Period", exact: true }),
  ).toBeVisible();
  const chartAccessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(chartAccessibility.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({
    path: "artifacts/screenshots/ppc-manager-populated-1440.png",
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
});
