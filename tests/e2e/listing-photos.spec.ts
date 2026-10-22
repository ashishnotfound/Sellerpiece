import { test, expect } from "@playwright/test";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { listingPhotos } from "../fixtures/listing-photos";
import { bulkDefinition } from "../fixtures/bulk-definition";
import {
  ListingRepository,
  ListingFileStore,
} from "../../server/listing-repository";
import { createBatch, addRows } from "../../src/domain/mass-editor";
let photos: Awaited<ReturnType<typeof listingPhotos>>, definition: string;
test.beforeAll(async () => {
  photos = await listingPhotos(50);
  definition = randomUUID();
  await new ListingRepository(
    null,
    new ListingFileStore(
      path.resolve(".testdata/e2e-workspace.json.listings.json"),
    ),
  ).addDefinition(bulkDefinition(definition));
});
for (const count of [10, 50, 100, 500])
  test(`textured PNG/JPEG ${count}-listing workload preserves media through delayed upload and refresh`, async ({
    page,
  }, info) => {
    test.setTimeout(240000);
    const pictures = photos.slice(0, Math.min(50, count)),
      prefix = "PHOTO-" + randomUUID() + "-";
    const job = createBatch("IN");
    job.filename = "Textured batch " + prefix;
    job.creation!.shared = {
      ...job.creation!.shared,
      productType: "PHASE2_TEST",
      attributes: {
        item_name: [{ value: "Seller supplied test title" }],
        size: "A4",
      },
    };
    job.creation!.definitionId = definition;
    addRows(job, count);
    job.rows.forEach((row, i) => {
      row.data.name = "Textured workload " + i;
      row.data.sku = prefix + i;
      row.localImages = [pictures[i % pictures.length].hash];
    });
    const serialized = Buffer.from(
      JSON.stringify({
        format: "sellerpiece-local-batch",
        version: 1,
        job,
        assets: Object.fromEntries(
          pictures.map((p) => [
            p.hash,
            { type: p.type, base64: p.bytes.toString("base64") },
          ]),
        ),
      }),
    );
    const inputMode =
      process.env.SELLERPIECE_PHOTO_BUFFER_INPUT === "1"
        ? "automation-buffer"
        : "local-file";
    const recoveryPath = info.outputPath("textured-batch.json");
    await writeFile(recoveryPath, serialized);
    const imageBytes = pictures.reduce((sum, p) => sum + p.bytes.length, 0);
    expect(imageBytes).toBeLessThan(100 * 1024 * 1024);
    await page.goto("/#Local Bulk Builder");
    await page
      .getByRole("button", { name: "Create product batch", exact: true })
      .click();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    let sampledHeapMax = 0;
    const sample = setInterval(() => {
      void cdp
        .send("Performance.getMetrics")
        .then((result) => {
          sampledHeapMax = Math.max(
            sampledHeapMax,
            result.metrics.find(
              (m: { name: string }) => m.name === "JSHeapUsedSize",
            )?.value ?? 0,
          );
        })
        .catch(() => {});
    }, 250);
    try {
      const importStart = performance.now();
      await page
        .getByLabel("Import batch recovery", { exact: true })
        .setInputFiles(
          inputMode === "automation-buffer"
            ? {
                name: "textured-batch.json",
                mimeType: "application/json",
                buffer: serialized,
              }
            : recoveryPath,
        );
      await expect(page.getByText(/Recovered a new local copy/)).toBeVisible({
        timeout: 60000,
      });
      const importMs = Math.round(performance.now() - importStart);
      await page
        .getByRole("button", {
          name: "Confirm shared information",
          exact: true,
        })
        .click();
      await expect(page.getByText(/^Saved locally —/)).toBeVisible();
      const responsivenessStart = performance.now();
      await page
        .getByLabel("Item name row 1", { exact: true })
        .fill("Edited with textured images stored");
      await expect(
        page.getByLabel("Item name row 1", { exact: true }),
      ).toHaveValue("Edited with textured images stored");
      const editMs = Math.round(performance.now() - responsivenessStart);
      await expect(page.getByText(/^Saved locally —/)).toBeVisible();
      const storage = await page.evaluate(async () => {
        const estimate = await navigator.storage.estimate();
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open("sellerpiece-local-drafts");
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const records = await new Promise<{ blob: Blob }[]>(
          (resolve, reject) => {
            const r = db.transaction("images").objectStore("images").getAll();
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          },
        );
        db.close();
        const begin = performance.now();
        for (const record of records) {
          const bitmap = await createImageBitmap(record.blob);
          bitmap.close();
        }
        return {
          usage: estimate.usage,
          quota: estimate.quota,
          decodedImages: records.length,
          sequentialDecodeMs: Math.round(performance.now() - begin),
        };
      });
      let failed = false;
      await page.route(
        "**/api/bulk-listings/mass/*/images/*",
        async (route) => {
          // Fixed request latency is a controlled approximation, not a bandwidth simulation.
          await new Promise((r) => setTimeout(r, 120));
          if (count === 50 && !failed) {
            failed = true;
            await route.abort("failed");
          } else await route.continue();
        },
      );
      const submitStart = performance.now();
      await page
        .getByRole("button", { name: "Review Mass Submit", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Confirm Mass Submit", exact: true })
        .click();
      let recoveryMs: number | null = null;
      if (count === 50) {
        await expect(page.getByRole("alert")).toContainText(/fetch|Failed/i);
        const recoveryStart = performance.now();
        await page.reload();
        await page
          .getByRole("listitem")
          .filter({ hasText: job.filename })
          .getByRole("button", { name: "Restore local draft", exact: true })
          .click();
        await page
          .getByRole("button", {
            name: "Resume acknowledged submission",
            exact: true,
          })
          .click();
        await expect(
          page.getByText("Server status: completed", { exact: true }),
        ).toBeVisible({ timeout: 120000 });
        recoveryMs = Math.round(performance.now() - recoveryStart);
      } else
        await expect(
          page.getByText("Server status: completed", { exact: true }),
        ).toBeVisible({ timeout: 120000 });
      const submissionMs = Math.round(performance.now() - submitStart);
      for (let p = 1; p <= Math.ceil(count / 25); p++) {
        const response = await page.request.get(
          `/api/listings/?page=${p}&limit=25&q=${prefix}&archived=false`,
        );
        expect(response.status()).toBe(200);
        const result = await response.json();
        expect(result.total).toBe(count);
        for (const draft of result.items)
          expect(draft.data.imageAssets).toEqual([
            pictures[
              Number(draft.data.sku.slice(prefix.length)) % pictures.length
            ].hash,
          ]);
      }
      await writeFile(
        info.outputPath("photo-performance.json"),
        JSON.stringify(
          {
            count,
            uniqueImages: pictures.length,
            imageBytes,
            recoveryFileBytes: serialized.length,
            inputMode,
            importMs,
            editMs,
            submissionMs,
            recoveryMs,
            storage,
            sampledRendererJsHeapMaxBytes: sampledHeapMax,
            imageRequestLatencyMs: 120,
            environment:
              "local fixture HTTP/file persistence; no cloud or Amazon acceptance",
            fixtures: pictures.map(({ hash, width, height, type, bytes }) => ({
              hash,
              width,
              height,
              type,
              bytes: bytes.length,
            })),
          },
          null,
          2,
        ),
      );
    } finally {
      clearInterval(sample);
      await cdp.detach();
    }
  });
