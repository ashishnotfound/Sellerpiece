import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import {
  ListingRepository,
  ListingFileStore,
} from "../../server/listing-repository";
import { bulkDefinition } from "../fixtures/bulk-definition";
import { createBatch, addRows } from "../../src/domain/mass-editor";
let definition: string, picture: Buffer, hash: string;
const pictures: { bytes: Buffer; hash: string }[] = [];
test.beforeAll(async () => {
  definition = randomUUID();
  await new ListingRepository(
    null,
    new ListingFileStore(
      path.resolve(".testdata/e2e-workspace.json.listings.json"),
    ),
  ).addDefinition(bulkDefinition(definition));
  picture = await sharp({
    create: { width: 1000, height: 1000, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  hash = createHash("sha256").update(picture).digest("hex");
  pictures.length = 0;
  for (const color of ["red", "blue", "green", "purple", "black"]) {
    const bytes = await sharp({
      create: { width: 1000, height: 1000, channels: 3, background: color },
    })
      .png()
      .toBuffer();
    pictures.push({
      bytes,
      hash: createHash("sha256").update(bytes).digest("hex"),
    });
  }
});
test("manual shared overrides, images, local refresh and portable recovery work with AI disabled", async ({
  page,
}, info) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (
      r.url().includes("/api/") &&
      !["GET", "HEAD"].includes(r.method()) &&
      !r.url().includes("/visitors")
    )
      writes.push(r.url());
  });
  await page.goto("/#Local Bulk Builder");
  await page
    .getByRole("button", { name: "Create product batch", exact: true })
    .click();
  await page
    .getByLabel("Shared product type", { exact: true })
    .fill("PHASE2_TEST");
  await page.getByLabel("Shared Brand", { exact: true }).fill("Shared brand");
  await page
    .getByRole("button", { name: "Confirm shared information", exact: true })
    .click();
  await page
    .getByLabel("SKU row 1", { exact: true })
    .fill("MANUAL-" + Date.now());
  await page
    .getByLabel("Item name row 1", { exact: true })
    .fill("Seller supplied product");
  await page
    .getByRole("button", { name: "Edit product 1", exact: true })
    .click();
  await page.getByLabel("Brand", { exact: true }).fill("Custom brand");
  await page
    .getByLabel("Listing title", { exact: true })
    .fill("Red handmade poster");
  await page
    .getByLabel("Product description", { exact: true })
    .fill("Seller supplied product facts");
  await page
    .getByLabel("Upload product images", { exact: true })
    .setInputFiles(
      pictures
        .slice(0, 2)
        .map((p, i) => ({
          name: "product-" + i + ".png",
          mimeType: "image/png",
          buffer: p.bytes,
        })),
    );
  await expect(
    page.getByRole("button", { name: "Primary image", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Image 2", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Make primary", exact: true })
    .nth(1)
    .click();
  await page
    .locator("summary")
    .filter({ hasText: "1. Shared information" })
    .click();
  await page
    .getByLabel("Shared Brand", { exact: true })
    .fill("Changed shared brand");
  await expect(page.getByLabel("Brand", { exact: true })).toHaveValue(
    "Custom brand",
  );
  await page
    .getByRole("button", { name: "Confirm shared information", exact: true })
    .click();
  await expect(page.getByText(/^Saved locally —/)).toBeVisible();
  const dl = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export batch with images", exact: true })
    .click();
  const downloaded = await dl;
  const recovery = await readFile((await downloaded.path())!);
  expect(JSON.parse(recovery.toString()).assets[hash]).toBeTruthy();
  expect(JSON.parse(recovery.toString()).job.rows[0].localImages).toEqual([
    pictures[1].hash,
    pictures[0].hash,
  ]);
  await page.reload();
  await page
    .getByRole("button", { name: "Restore local draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit product 1", exact: true })
    .click();
  await expect(page.getByLabel("Brand", { exact: true })).toHaveValue(
    "Custom brand",
  );
  await expect(
    page.getByRole("button", { name: "Primary image", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Import batch recovery", { exact: true })
    .setInputFiles({
      name: "recovery.json",
      mimeType: "application/json",
      buffer: recovery,
    });
  await expect(page.getByText(/Recovered a new local copy/)).toBeVisible();
  await page
    .getByRole("button", { name: "Edit product 1", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Primary image", exact: true }),
  ).toBeVisible();
  expect(writes).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
  await page.screenshot({
    path: info.outputPath("mass-mobile.png"),
    fullPage: true,
  });
});
for (const count of [10, 50, 100, 500])
  test(`real ${count}-listing local-to-server workflow retains images and accepted drafts`, async ({
    page,
  }, info) => {
    test.setTimeout(180000);
    const job = createBatch("IN"),
      prefix = "B" + count + "-" + Date.now() + "-";
    job.creation!.shared.productType = "PHASE2_TEST";
    job.creation!.shared.attributes = {
      item_name: [{ value: "Red poster" }],
      size: "A4",
    };
    job.creation!.confirmed = true;
    addRows(job, count);
    job.rows.forEach((r, i) => {
      r.data.name = "Seller supplied poster " + i;
      r.data.sku = prefix + i;
      r.definitionId = definition;
      r.localImages = [pictures[i % pictures.length].hash];
    });
    const file = {
      format: "sellerpiece-local-batch",
      version: 1,
      job,
      assets: Object.fromEntries(
        pictures.map((p) => [
          p.hash,
          { type: "image/png", base64: p.bytes.toString("base64") },
        ]),
      ),
    };
    await page.goto("/#Local Bulk Builder");
    await page
      .getByRole("button", { name: "Create product batch", exact: true })
      .click();
    await page
      .getByLabel("Import batch recovery", { exact: true })
      .setInputFiles({
        name: "batch.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(file)),
      });
    await expect(page.getByText(/Recovered a new local copy/)).toBeVisible();
    await page
      .getByRole("button", { name: "Confirm shared information", exact: true })
      .click();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const start = Date.now();
    await page
      .getByRole("button", { name: "Review Mass Submit", exact: true })
      .click();
    await expect(
      page.getByText(
        count +
          " products · " +
          count +
          " preliminarily valid · 0 need review.",
      ),
    ).toBeVisible();
    if (count === 50) {
      let failed = false;
      await page.route("**/api/bulk-listings/mass/*/process", async (route) => {
        if (!failed) {
          failed = true;
          await route.abort("failed");
        } else await route.continue();
      });
    }
    await page
      .getByRole("button", { name: "Confirm Mass Submit", exact: true })
      .click();
    if (count === 50) {
      await expect(page.getByRole("alert")).toContainText(/fetch|Failed/i);
      await page.reload();
      await page
        .getByRole("button", { name: "Restore local draft", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: "Resume acknowledged submission",
          exact: true,
        })
        .click();
    }
    await expect(
      page.getByText("Server status: completed", { exact: true }),
    ).toBeVisible({ timeout: 120000 });
    const elapsed = Date.now() - start;
    const listing = await page.request.get(
      "/api/listings/?page=1&limit=25&q=" + prefix + "&archived=false",
    );
    const records = await listing.json();
    expect(records.total).toBe(count);
    for (let p = 1; p <= Math.ceil(count / 25); p++) {
      const listingPage =
        p === 1
          ? records
          : await (
              await page.request.get(
                "/api/listings/?page=" +
                  p +
                  "&limit=25&q=" +
                  prefix +
                  "&archived=false",
              )
            ).json();
      for (const item of listingPage.items)
        expect(item.data.imageAssets).toEqual([
          pictures[Number(item.data.sku.slice(prefix.length)) % pictures.length]
            .hash,
        ]);
    }
    const image = await page.request.get("/api/listings/media/" + hash);
    expect(image.status()).toBe(200);
    expect(await image.body()).toEqual(picture);
    await page
      .getByRole("button", {
        name: "Resume acknowledged submission",
        exact: true,
      })
      .click();
    await expect(
      page.getByText("Server status: completed", { exact: true }),
    ).toBeVisible();
    expect(
      (
        await (
          await page.request.get(
            "/api/listings/?page=1&limit=25&q=" + prefix + "&archived=false",
          )
        ).json()
      ).total,
    ).toBe(count);
    const metrics = await cdp.send("Performance.getMetrics");
    await writeFile(
      info.outputPath("mass-performance.json"),
      JSON.stringify({
        count,
        elapsedMs: elapsed,
        uniqueImages: pictures.length,
        imageBytes: pictures.reduce((sum, p) => sum + p.bytes.length, 0),
        rendererMetrics: metrics.metrics.filter((m: { name: string }) =>
          ["JSHeapUsedSize", "TaskDuration"].includes(m.name),
        ),
        accepted: count,
        replayedWithoutDuplicates: true,
      }),
    );
    if (count === 10)
      await page.screenshot({
        path: info.outputPath("mass-desktop.png"),
        fullPage: true,
      });
  });
test("single listing uploads private images, saves revisions and remains editable without AI", async ({
  page,
}) => {
  await page.goto("/#Create Listing");
  await page
    .getByLabel("Draft name", { exact: true })
    .fill("Single image product " + Date.now());
  await page.getByLabel(/^Seller SKU/).fill("SINGLE-IMG-" + Date.now());
  await page
    .getByLabel("Shared Brand", { exact: true })
    .fill("Actual seller brand");
  await page.getByRole("button", { name: "Images", exact: true }).click();
  await page
    .getByLabel("Upload product images", { exact: true })
    .setInputFiles({
      name: "actual.png",
      mimeType: "image/png",
      buffer: picture,
    });
  await expect(
    page.getByRole("button", { name: "Primary image", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.getByRole("button", { name: "Images", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Primary image", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Product image 1", exact: true }),
  ).toBeVisible();
});
