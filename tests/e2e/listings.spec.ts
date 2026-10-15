import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("seller saves a listing, reviews missing Amazon requirements, reloads, duplicates and restores history", async ({
  page,
}, testInfo) => {
  const suffix = Date.now().toString(36);
  await page.goto("/#Listing Manager");
  await expect(
    page.getByRole("heading", { name: "Listing Manager", exact: true }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create listing", exact: true })
    .click();
  await page
    .getByLabel("Draft name", { exact: true })
    .fill("Research-backed poster " + suffix);
  await page.getByLabel(/^Seller SKU/).fill("POSTER-" + suffix);
  await page.getByLabel(/^Amazon product type/).fill("WALL_ART");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByLabel(/^Product title/).fill("Matte paper poster");
  await page
    .getByLabel("Bullet points — one per line")
    .fill("Seller-supplied matte paper\nA4 format");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page
    .getByRole("button", { name: "Validate listing", exact: true })
    .click();
  await expect(
    page.getByText(/Amazon requirements are unavailable/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Publish to Amazon", exact: true }),
  ).toBeDisabled();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export draft", exact: true }).click();
  expect((await download).suggestedFilename()).toContain("POSTER-");
  await page.reload();
  await page.getByLabel("Search drafts").fill(suffix);
  await expect(
    page.getByRole("button", { name: "Open draft", exact: true }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Open draft", exact: true }).click();
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByLabel(/^Product title/)).toHaveValue(
    "Matte paper poster",
  );
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByText(/Revision 2 ·/)).toBeVisible();
  await page
    .getByRole("button", { name: "Load revision", exact: true })
    .last()
    .click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page
    .getByRole("button", { name: "Duplicate draft", exact: true })
    .click();
  await page.getByRole("button", { name: "Details", exact: true }).click();
  await expect(page.getByLabel(/^Seller SKU/)).toHaveValue("");
  await page.screenshot({
    path: testInfo.outputPath("listing-editor-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("listing-editor-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
  await page
    .getByRole("button", { name: "Archive draft", exact: true })
    .click();
});
test("new-listing route and raw attribute errors are accessible without a provider", async ({
  page,
}) => {
  await page.goto("/#Create Listing");
  await expect(
    page.getByRole("heading", { name: "Create Listing", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Draft name", { exact: true })
    .fill("Unsaved factual draft");
  await page.getByRole("button", { name: "Attributes", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Retrieve Amazon requirements",
      exact: true,
    }),
  ).toBeDisabled();
  const input = page.getByLabel("Product attributes JSON");
  await input.fill("");
  await input.blur();
  expect(
    await input.evaluate((el) => (el as HTMLTextAreaElement).checkValidity()),
  ).toBe(false);
  await input.fill("{invalid");
  await input.blur();
  expect(
    await input.evaluate((el) => (el as HTMLTextAreaElement).checkValidity()),
  ).toBe(false);
  await input.fill('{"material":[{"value":"matte paper"}]}');
  await input.blur();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
});
