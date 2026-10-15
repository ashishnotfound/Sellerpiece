import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";
import { writeFile } from "node:fs/promises";
test("local workbook edits persist without cloud writes and restore through IndexedDB", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/bulk-listings") && r.method() === "POST")
      writes.push(r.url());
  });
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet("Listings");
  sheet.addRow(["SKU", "Title"]);
  for (let n = 0; n < 1000; n++)
    sheet.addRow(["LOCAL-" + n, "Supplied fact " + n]);
  await page.goto("/#Local Bulk Builder");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const before = (await cdp.send("Performance.getMetrics")).metrics;
  await page.getByLabel("Local spreadsheet").setInputFiles({
    name: "local-1000.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
  });
  const start = Date.now();
  await page
    .getByRole("button", { name: "Import locally", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1000 rows locally");
  const importMs = Date.now() - start;
  await page.getByText("Column mapping and schema", { exact: true }).click();
  for (const [column, destination] of [
    ["SKU", "data.sku"],
    ["Title", "data.name"],
  ]) {
    await page
      .getByLabel("Local mapping " + column, { exact: true })
      .selectOption(destination);
    await page.getByLabel("Confirm " + column, { exact: true }).check();
  }
  await page
    .getByRole("button", { name: "Apply local mapping", exact: true })
    .click();
  await expect(page.getByLabel("Local sku row 2", { exact: true })).toHaveValue(
    "LOCAL-0",
  );
  const editStart = Date.now();
  await page
    .getByLabel("Local name row 2", { exact: true })
    .fill("Locally reviewed facts");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  const editMs = Date.now() - editStart;
  expect(
    await page.locator("[data-testid=local-grid] tbody tr").count(),
  ).toBeLessThan(30);
  expect(writes).toEqual([]);
  await page
    .getByRole("button", { name: "Undo local edit", exact: true })
    .click();
  await expect(
    page.getByLabel("Local name row 2", { exact: true }),
  ).toHaveValue("Supplied fact 0");
  await page
    .getByRole("button", { name: "Redo local edit", exact: true })
    .click();
  await expect(
    page.getByLabel("Local name row 2", { exact: true }),
  ).toHaveValue("Locally reviewed facts");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  const after = (await cdp.send("Performance.getMetrics")).metrics;
  const storage = await page.evaluate(async () => {
    const estimate = await navigator.storage.estimate();
    const bytes = await new Promise<number>((resolve, reject) => {
      const request = indexedDB.open("sellerpiece-local-drafts", 1);
      request.onerror = () => reject(Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const r = db.transaction("drafts").objectStore("drafts").getAll();
        r.onsuccess = () => {
          resolve(new Blob([JSON.stringify(r.result)]).size);
          db.close();
        };
      };
    });
    return {
      originUsageBytes: estimate.usage,
      originQuotaBytes: estimate.quota,
      draftJsonBytes: bytes,
    };
  });
  const metric = (list: typeof before, key: string) =>
    list.find((m) => m.name === key)?.value ?? null;
  const resources = {
    ...storage,
    rendererHeapBefore: metric(before, "JSHeapUsedSize"),
    rendererHeapAfter: metric(after, "JSHeapUsedSize"),
    rendererTaskSecondsBefore: metric(before, "TaskDuration"),
    rendererTaskSecondsAfter: metric(after, "TaskDuration"),
    workerHeap: "Not measured by renderer CDP metrics",
  };
  await page.reload();
  await page
    .getByRole("button", { name: "Restore local draft", exact: true })
    .click();
  await expect(
    page.getByLabel("Local name row 2", { exact: true }),
  ).toHaveValue("Locally reviewed facts");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export local draft", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("local-listings.json");
  expect(writes).toEqual([]);
  await info.attach("local-performance", {
    body: JSON.stringify({
      rows: 1000,
      importMs,
      editMs,
      cloudMutationRequests: writes.length,
      renderedRows: await page
        .locator("[data-testid=local-grid] tbody tr")
        .count(),
      resources,
    }),
    contentType: "application/json",
  });
  await writeFile(
    info.outputPath("local-performance.json"),
    JSON.stringify(
      {
        rows: 1000,
        importMs,
        editMs,
        cloudMutationRequests: writes.length,
        resources,
      },
      null,
      2,
    ),
  );
});
test("local storage failure leaves an exportable RAM draft and never uploads it", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      value: undefined,
      configurable: true,
    }),
  );
  await page.goto("/#Local Bulk Builder");
  await page.getByLabel("Local spreadsheet").setInputFiles({
    name: "ram.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("SKU,Title\nA,Fact"),
  });
  await page
    .getByRole("button", { name: "Import locally", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(/storage/);
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export local draft", exact: true })
    .click();
  await download;
});

test("local draft lists stay isolated across verified workspace identities", async ({
  page,
}) => {
  let tenant = "workspace-A";
  await page.route("**/api/bulk-listings/local-context", (r) =>
    r.fulfill({ json: { userId: "user-A", tenantId: tenant, canWrite: true } }),
  );
  await page.goto("/#Local Bulk Builder");
  await page
    .getByLabel("Local spreadsheet")
    .setInputFiles({
      name: "scope.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("SKU,Title\nA,Scoped fact"),
    });
  await page
    .getByRole("button", { name: "Import locally", exact: true })
    .click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Restore local draft", exact: true }),
  ).toHaveCount(1);
  tenant = "workspace-B";
  await page.reload();
  await expect(page.getByLabel("Local spreadsheet")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Restore local draft", exact: true }),
  ).toHaveCount(0);
  tenant = "workspace-A";
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Restore local draft", exact: true }),
  ).toHaveCount(1);
});
