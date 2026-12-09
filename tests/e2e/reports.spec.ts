import { test, expect } from "@playwright/test";
import Excel from "exceljs";
import { readFile } from "node:fs/promises";
test("saved report persistence, filter loading and real Excel/PDF downloads", async ({
  page,
}) => {
  await page.goto("/#Reports");
  await page.getByRole("button", { name: "Save report", exact: true }).click();
  await page.getByLabel("Report name").fill("E2E monthly profit");
  await page.getByRole("button", { name: "Save configuration" }).click();
  await page.reload();
  const search = page.getByRole("searchbox", { name: "Search saved reports" });
  await search.fill("another workspace");
  await expect(
    page.getByText("No saved reports match your search."),
  ).toBeVisible();
  await search.fill("MONTHLY");
  await expect(
    page.getByRole("region", { name: "Saved reports table" }),
  ).toBeVisible();
  await page.getByLabel("Report type").selectOption("orders");
  await page
    .getByRole("button", { name: "E2E monthly profit", exact: true })
    .click();
  await expect(page.getByLabel("Report type")).toHaveValue("products");
  await page.getByLabel("Report format").selectOption("XLSX");
  const excelDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download custom report" }).click();
  const excel = await excelDownload;
  expect(excel.suggestedFilename()).toBe("custom-product-report.xlsx");
  const book = new Excel.Workbook();
  await book.xlsx.readFile((await excel.path())!);
  expect(book.getWorksheet("Report")?.rowCount).toBeGreaterThan(1);
  expect(book.getWorksheet("Context")?.getCell("B2").value).toBe("fixture");
  await page.getByLabel("Report format").selectOption("PDF");
  await page.getByLabel("Report type").selectOption("profit");
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download custom report" }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toBe("profit-report.pdf");
  const bytes = await readFile((await pdf.path())!);
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  await pdf.saveAs("artifacts/reports/profit-report.pdf");
  await excel.saveAs("artifacts/reports/product-report.xlsx");
  await page
    .getByRole("button", { name: "Remove report E2E monthly profit" })
    .click();
  await expect(
    page.getByRole("button", { name: "E2E monthly profit", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Report type").selectOption("products");
  await page.getByRole("checkbox", { name: "Sales", exact: true }).uncheck();
  await page
    .getByRole("checkbox", { name: "Net profit", exact: true })
    .uncheck();
  await page.getByRole("checkbox", { name: "Margin %", exact: true }).uncheck();
  await expect(
    page.getByRole("button", { name: "Download custom report" }),
  ).toBeDisabled();
  await page.getByLabel("Report type").selectOption("orders");
  await expect(
    page.getByRole("button", { name: "Download custom report" }),
  ).toBeEnabled();
});
