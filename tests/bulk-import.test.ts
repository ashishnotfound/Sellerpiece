import { it, expect } from "vitest";
import ExcelJS from "exceljs";
import { importListings, csvExport, parseCsv } from "../server/bulk-import";
it("retains original spreadsheet row numbers across blank rows", async () => {
  const r = await importListings(
    Buffer.from("SKU,Title\nA,First\n\nB,Second"),
    "gaps.csv",
    "IN",
  );
  expect(r.rows.map((r) => r.row)).toEqual([2, 4]);
});
it("imports quoted CSV and preserves untrusted formulas as inert strings", async () => {
  const r = await importListings(
    Buffer.from('SKU,Title\r\nA,"A, title"\r\nB,=HYPERLINK(1)'),
    "test.csv",
    "IN",
  );
  expect(r.rows).toHaveLength(2);
  expect(r.rows[0].source.Title).toBe("A, title");
  expect(csvExport([["=1", "+1", "@a", "-1"]])).toContain("'=1");
  expect(() => parseCsv('a\n"broken')).toThrow(/unterminated/);
});
it("imports 1000 XLSX rows and refuses spreadsheet formulas", async () => {
  const w = new ExcelJS.Workbook(),
    s = w.addWorksheet("Listings");
  s.addRow(["SKU", "Title"]);
  for (let i = 0; i < 1000; i++) s.addRow(["SKU-" + i, "Product " + i]);
  const r = await importListings(
    Buffer.from(await w.xlsx.writeBuffer()),
    "test.xlsx",
    "IN",
  );
  expect(r.rows).toHaveLength(1000);
  s.getCell("B2").value = { formula: "1+1", result: 2 };
  await expect(
    importListings(Buffer.from(await w.xlsx.writeBuffer()), "test.xlsx", "IN"),
  ).rejects.toThrow(/formulas/);
});
it("refuses empty, malformed and unsafe-header files", async () => {
  for (const [name, data] of [
    ["a.csv", "sku"],
    ["a.xlsx", "bad"],
    ["a.csv", "__proto__,x\na,b"],
    ["a.csv", "sku,sku\na,b"],
  ])
    await expect(
      importListings(Buffer.from(data), name, "IN"),
    ).rejects.toThrow();
});
