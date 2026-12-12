import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("cashflow entry edit, settlement receipt, forecast and exports", async ({
  page,
}) => {
  await page.goto("/#Cashflow");
  await expect(
    page.getByText("No opening balance or cash activity recorded for this scope."),
  ).toBeVisible();
  await expect(page.getByLabel("Cashflow grouping")).toBeDisabled();
  await page
    .getByRole("button", { name: "Add cash entry", exact: true })
    .click();
  await page.getByLabel("Transaction name").fill("E2E cash purchase");
  await page.getByLabel("Cash amount (INR)").fill("1250");
  await page.getByRole("button", { name: "Save cash entry" }).click();
  await expect(
    page.getByText("E2E cash purchase", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Cashflow grouping")).toBeEnabled();
  await page.getByRole("button", { name: "Edit E2E cash purchase" }).click();
  await page.getByLabel("Cash amount (INR)").fill("1300");
  await page.getByRole("button", { name: "Save cash entry" }).click();
  await page.reload();
  await expect(
    page.getByText("E2E cash purchase", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove E2E cash purchase" }).click();
  await page.getByRole("button", { name: "Settlements", exact: true }).click();
  await page
    .getByRole("button", { name: "Add settlement", exact: true })
    .click();
  await page.getByLabel("Settlement reference").fill("E2E payout");
  await page.getByLabel("Expected amount (INR)").fill("10000");
  await page.getByRole("button", { name: "Save settlement" }).click();
  await page.getByRole("button", { name: "Forecast", exact: true }).click();
  await expect(page.getByText("E2E payout", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Overdue estimate", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Settlements", exact: true }).click();
  await page.getByRole("button", { name: "Record receipt" }).last().click();
  await page.getByLabel("Received amount (INR)").fill("9900");
  await page.getByRole("button", { name: "Confirm receipt" }).click();
  await expect(page.getByText("Review", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("settlements.csv");
  await page.getByRole("button", { name: "Cash entries", exact: true }).click();
  await expect(
    page.getByText("Settlement receipt", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Cashflow grouping").selectOption("Daily");
  await page
    .getByRole("heading", { name: "Cashflow", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "artifacts/screenshots/cashflow-1440.png",
    fullPage: true,
  });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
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
test("profit charts change grouping with real aggregate tables", async ({
  page,
}) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  for (const grouping of ["Weekly", "Monthly", "Yearly", "Daily"]) {
    await page.getByLabel("Chart grouping").selectOption(grouping);
    await expect(
      page.getByRole("img", {
        name: `${grouping} sales, profit and advertising performance`,
      }),
    ).toBeVisible();
  }
});
