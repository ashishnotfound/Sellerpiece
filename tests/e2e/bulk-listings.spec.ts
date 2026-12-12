import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import ExcelJS from "exceljs";
import { randomUUID } from "node:crypto";
import {
  ListingRepository,
  ListingFileStore,
} from "../../server/listing-repository";
import { bulkDefinition } from "../fixtures/bulk-definition";
import { writeFile } from "node:fs/promises";
test("seller imports 1000 rows, confirms mapping, edits, builds a family and exports a validated feed", async ({
  page,
}, testInfo) => {
  test.setTimeout(90000);
  const mutations: { method: string; bytes: number; path: string }[] = [];
  page.on("request", (r) => {
    if (
      r.url().includes("/api/bulk-listings") &&
      ["POST", "PATCH", "PUT", "DELETE"].includes(r.method())
    )
      mutations.push({
        method: r.method(),
        bytes: r.postDataBuffer()?.byteLength ?? 0,
        path: new URL(r.url()).pathname,
      });
  });
  const def = bulkDefinition(randomUUID());
  await new ListingRepository(
    null,
    new ListingFileStore(".testdata/e2e-workspace.json.listings.json"),
  ).addDefinition(def);
  const suffix = Date.now().toString(36),
    filename = "bulk-" + suffix + ".xlsx",
    w = new ExcelJS.Workbook(),
    s = w.addWorksheet("Listings");
  s.addRow(["SKU", "Title", "Product Type", "Size"]);
  for (let i = 0; i < 1000; i++)
    s.addRow([
      suffix + "-" + i,
      "Seller supplied poster " + i,
      "PHASE2_TEST",
      i === 1 ? "A4" : i === 2 ? "A3" : "A2",
    ]);
  await page.goto("/#Bulk Jobs");
  await page.getByLabel("Listing file").setInputFiles({
    name: filename,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await w.xlsx.writeBuffer()),
  });
  const start = Date.now();
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await expect(page.getByText(/1000 rows/).first()).toBeVisible();
  const uploadMs = Date.now() - start;
  await page.getByRole("button", { name: "Mapping", exact: true }).click();
  await page.getByLabel("Product-type definition").selectOption(def.id);
  for (const [column, destination] of [
    ["SKU", "data.sku"],
    ["Title", "attributes:/item_name/0/value"],
    ["Product Type", "data.productType"],
    ["Size", "attributes:/size"],
  ]) {
    await page
      .getByLabel("Destination for " + column, { exact: true })
      .selectOption(destination);
    await page
      .getByLabel("Confirm " + column + " mapping", { exact: true })
      .check();
  }
  await page
    .getByRole("button", { name: "Apply confirmed mapping", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Changes saved");
  await page.getByRole("button", { name: "Rows", exact: true }).click();
  await expect(page.getByLabel("SKU row 2", { exact: true })).toHaveValue(
    suffix + "-0",
  );
  await expect(page.locator(".bulk-grid tbody tr")).toHaveCount(50);
  await page
    .getByLabel("Product name row 2", { exact: true })
    .fill("Parent poster");
  await page.getByRole("button", { name: "Save grid edits" }).click();
  await expect(page.getByRole("status")).toContainText("Changes saved");
  for (const row of [2, 3, 4])
    await page.getByLabel("Select row " + row, { exact: true }).check();
  await page.getByRole("button", { name: "Autofill", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Field", exact: true })
    .selectOption("data.name");
  await page.getByLabel("Value", { exact: true }).fill("Reviewed seller facts");
  await page.getByLabel("Fill empty values only").uncheck();
  await page.getByLabel("I confirm overwriting existing values").check();
  await page.getByRole("button", { name: "Apply value", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Changes saved");
  await page.getByRole("button", { name: "Variations", exact: true }).click();
  await page.getByLabel("Parent SKU", { exact: true }).fill(suffix + "-0");
  await page.getByLabel("Variation theme", { exact: true }).fill("SIZE");
  await page.getByLabel("Dimension paths", { exact: true }).fill("/size");
  await page.getByRole("button", { name: "Create confirmed family" }).click();
  await expect(page.getByRole("status")).toContainText("Changes saved");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  const validateStart = Date.now();
  const editingRequests = mutations.length;
  const editingPayloadBytes = mutations.reduce((sum, r) => sum + r.bytes, 0);
  await page
    .getByRole("button", { name: "Validate all rows", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Validation finished");
  const counts = page.getByRole("region", { name: "Bulk job progress" });
  await expect(
    counts.getByText("Valid rows", { exact: true }).locator(".."),
  ).toHaveText("Valid rows1000");
  await expect(
    counts.getByText("Invalid rows", { exact: true }).locator(".."),
  ).toHaveText("Invalid rows0");
  const validationMs = Date.now() - validateStart;
  const feed = page.waitForEvent("download");
  await page.getByRole("button", { name: "Generate feed preview" }).click();
  expect((await feed).suggestedFilename()).toBe("bulk-feed.json");
  const report = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download error report" }).click();
  expect((await report).suggestedFilename()).toBe("bulk-errors.csv");
  await expect(
    page.getByRole("button", { name: "Submit new SKUs", exact: true }),
  ).toBeDisabled();
  await page.reload();
  await page
    .getByRole("row")
    .filter({ hasText: filename })
    .getByRole("button", { name: "Open job", exact: true })
    .click();
  await page.getByRole("button", { name: "Rows", exact: true }).click();
  await expect(
    page.getByLabel("Product name row 2", { exact: true }),
  ).toHaveValue("Reviewed seller facts");
  await expect(page.getByLabel("Role row 3", { exact: true })).toHaveValue(
    "child",
  );
  const nextStart = Date.now();
  await page.getByRole("button", { name: "Next rows" }).click();
  await expect(page.getByLabel("SKU row 52", { exact: true })).toBeVisible();
  const pageMs = Date.now() - nextStart;
  expect(pageMs).toBeLessThan(5000);
  await testInfo.attach("bulk-browser-performance", {
    body: JSON.stringify({
      rows: 1000,
      uploadMs,
      validationMs,
      pageMs,
      renderedRows: 50,
    }),
    contentType: "application/json",
  });
  await writeFile(
    testInfo.outputPath("bulk-browser-performance.json"),
    JSON.stringify(
      {
        rows: 1000,
        uploadMs,
        validationMs,
        pageMs,
        renderedRows: 50,
        editingRequests,
        editingPayloadBytes,
        observedMutationRequests: mutations,
      },
      null,
      2,
    ),
  );
  await page.screenshot({
    path: testInfo.outputPath("bulk-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 320, height: 780 });
  await expect(page.locator(".bulk-grid tbody tr")).toHaveCount(50);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("bulk-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
});
