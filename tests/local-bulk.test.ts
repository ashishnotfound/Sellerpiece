import { it, expect } from "vitest";
import ExcelJS from "exceljs";
import { parseLocalImport } from "../src/workers/local-import";
import { localJob, scopeKey, LocalDrafts } from "../src/domain/local-drafts";
it("parses 1000 local workbook rows with the same safe scalar contracts", async () => {
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet("Listings");
  sheet.addRow(["SKU", "Title"]);
  for (let n = 0; n < 1000; n++) sheet.addRow(["S" + n, "Fact " + n]);
  const bytes = await book.xlsx.writeBuffer(),
    r = await parseLocalImport(
      Uint8Array.from(Buffer.from(bytes)).buffer,
      "local.xlsx",
      "IN",
    );
  expect(r.rows).toHaveLength(1000);
  expect(r.rows[999].row).toBe(1001);
  sheet.getCell("A2").value = { formula: "1+1", result: 2 };
  await expect(
    parseLocalImport(
      Uint8Array.from(Buffer.from(await book.xlsx.writeBuffer())).buffer,
      "bad.xlsx",
      "IN",
    ),
  ).rejects.toThrow(/formulas/);
});
it("keeps local identities separate and handles unavailable IndexedDB", async () => {
  expect(scopeKey({ userId: "A", tenantId: "T", canWrite: true })).not.toBe(
    scopeKey({ userId: "B", tenantId: "T", canWrite: true }),
  );
  const storage = new LocalDrafts(undefined);
  await expect(
    storage.list({ userId: "A", tenantId: "T", canWrite: true }),
  ).rejects.toThrow(/unavailable/);
  const j = localJob("a.csv", "IN", [], []);
  expect(j.requestId).toBeNull();
  expect(j.feedId).toBeNull();
});
