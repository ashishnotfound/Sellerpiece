import ExcelJS from "exceljs";
import { performance } from "node:perf_hooks";
import { writeFile, mkdir } from "node:fs/promises";
import { importListings } from "../server/bulk-import";
import { applyMapping, validateBulk } from "../server/bulk-domain";
import { newBulkJob } from "../server/bulk-repository";
import { bulkDefinition } from "../tests/fixtures/bulk-definition";
const results = [];
for (const count of [100, 500, 1000]) {
  const w = new ExcelJS.Workbook(),
    sheet = w.addWorksheet("Listings");
  sheet.addRow(["SKU", "Title", "Size"]);
  for (let i = 0; i < count; i++)
    sheet.addRow(["S" + i, "Seller provided fact " + i, "A4"]);
  const file = Buffer.from(await w.xlsx.writeBuffer()),
    before = process.memoryUsage(),
    start = performance.now(),
    parsed = await importListings(file, "benchmark.xlsx", "IN"),
    importMs = performance.now() - start;
  const def = bulkDefinition("synthetic"),
    defs = new Map([[def.id, def]]),
    job = newBulkJob("benchmark.xlsx", "IN", parsed.columns, parsed.rows);
  job.rows.forEach((r) => {
    r.definitionId = def.id;
    r.data.productType = def.productType;
  });
  const mapStart = performance.now();
  applyMapping(
    job,
    [
      { column: "SKU", destination: "data.sku", mode: "text", confirmed: true },
      {
        column: "Title",
        destination: "attributes:/item_name/0/value",
        mode: "text",
        confirmed: true,
      },
      {
        column: "Size",
        destination: "attributes:/size",
        mode: "text",
        confirmed: true,
      },
    ],
    defs,
  );
  const mapMs = performance.now() - mapStart;
  const validationStart = performance.now();
  validateBulk(job, defs);
  const validationMs = performance.now() - validationStart,
    after = process.memoryUsage();
  if (job.rows.some((r) => r.status !== "valid"))
    throw Error("Benchmark validation failed");
  results.push({
    rows: count,
    fileBytes: file.length,
    importMs: +importMs.toFixed(2),
    mappingMs: +mapMs.toFixed(2),
    validationMs: +validationMs.toFixed(2),
    rssBytes: after.rss,
    heapUsedBytes: after.heapUsed,
    heapDeltaBytes: after.heapUsed - before.heapUsed,
    rssDeltaBytes: after.rss - before.rss,
  });
}
await mkdir("reports", { recursive: true });
await writeFile(
  "reports/listing-phase2-performance.json",
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      note: "Synthetic contract data, one process; memory samples include GC noise and are not peak allocation or production SLAs.",
      results,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify(results));
