import { expect, it } from "vitest";
import Excel from "exceljs";
import { xlsxReport, pdfReport } from "../src/domain/report-files";
import type { ReportData } from "../src/domain/reports";
const data: ReportData = {
  title: "Test report",
  headers: ["Text", "Amount", "Missing"],
  rows: [["=1+1", 12.34, null]],
  filter: {
    start: "2026-10-01",
    end: "2026-10-13",
    currency: "INR",
    marketplace: "IN",
    search: "",
  },
  mode: "fixture",
  scope: "Selected records.",
};
it("writes a valid Excel workbook with literal text, numeric money and context", async () => {
  const bytes = await xlsxReport(data);
  const book = new Excel.Workbook();
  await book.xlsx.load(bytes as unknown as Excel.Buffer);
  expect(book.getWorksheet("Report")?.getCell("A2").value).toBe("=1+1");
  expect(book.getWorksheet("Report")?.getCell("B2").value).toBe(12.34);
  expect(book.getWorksheet("Context")?.getCell("B2").value).toBe("fixture");
});
it("generates a real PDF with context and rejects unsupported text or excessive rows", async () => {
  const bytes = await pdfReport(data);
  const text = new TextDecoder().decode(bytes);
  expect(text.startsWith("%PDF-")).toBe(true);
  expect(text).toContain("Test report");
  expect(text).toContain("FIXTURE");
  await expect(
    pdfReport({ ...data, rows: [["नमस्ते", 1, null]] }),
  ).rejects.toThrow("Latin");
  await expect(
    pdfReport({
      ...data,
      rows: Array.from({ length: 10001 }, () => ["row", 1, null]),
    }),
  ).rejects.toThrow("10,000");
});
it("repeats PDF column headers on later pages", async () => {
  const bytes = await pdfReport({
    ...data,
    rows: Array.from({ length: 140 }, (_, index) => [
      `row-${index}`,
      index,
      null,
    ]),
  });
  const text = new TextDecoder().decode(bytes);
  expect((text.match(/\(Text\)/g) ?? []).length).toBeGreaterThan(1);
});
