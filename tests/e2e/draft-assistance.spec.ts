import { test, expect } from "@playwright/test";
import { createBatch, addRows } from "../../src/domain/mass-editor";
test("pending local edits are flushed before navigating to another workspace page", async ({
  page,
}) => {
  await page.goto("/#Local Bulk Builder");
  await page
    .getByRole("button", { name: "Create product batch", exact: true })
    .click();
  await page
    .getByLabel("Shared product type", { exact: true })
    .fill("WALL_ART");
  await page
    .getByRole("button", { name: "Confirm shared information", exact: true })
    .click();
  await page
    .getByLabel("Item name row 1", { exact: true })
    .fill("Preserve this immediate edit");
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Overview", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }).first(),
  ).toBeVisible();
  await page.goto("/#Local Bulk Builder");
  await page
    .getByRole("button", { name: "Restore local draft", exact: true })
    .click();
  await expect(page.getByLabel("Item name row 1", { exact: true })).toHaveValue(
    "Preserve this immediate edit",
  );
});
test("new bulk editor exposes local save failure and can export unsaved metadata", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", { value: undefined }),
  );
  await page.goto("/#Local Bulk Builder");
  await page
    .getByRole("button", { name: "Create product batch", exact: true })
    .click();
  await page
    .getByLabel("Shared Brand", { exact: true })
    .fill("Recoverable brand");
  await expect(page.getByRole("alert")).toContainText("Local save failed");
  const waiting = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export batch with images", exact: true })
    .click();
  expect((await waiting).suggestedFilename()).toBe(
    "sellerpiece-batch-recovery.json",
  );
});
test("AI failure preserves manual copy and explicit partial approval changes only chosen fields", async ({
  page,
}) => {
  const mutations: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/") && !["GET", "HEAD"].includes(r.method()))
      mutations.push(r.url());
  });
  await page.goto("/#Create Listing");
  await page
    .getByLabel("Draft name", { exact: true })
    .fill("Verified seller poster");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByLabel(/^Product title/).fill("Original manual title");
  await page.getByLabel(/^Description/).fill("Original description remains");
  await page.getByText("Optional AI assistance", { exact: true }).click();
  const generate = page.getByRole("button", {
    name: "Generate with AI",
    exact: true,
  });
  await expect(generate).toBeDisabled();
  await page.getByLabel(/I approve sending supplied facts/).check();
  await generate.click();
  await expect(page.getByRole("alert")).toContainText(
    "AI is disabled in fixture mode",
  );
  await expect(page.getByLabel(/^Product title/)).toHaveValue(
    "Original manual title",
  );
  await page.route("**/api/listings/draft-assist", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.consent).toBe(true);
    expect(body.task).toBe("listing_copy");
    await route.fulfill({
      json: {
        result: {
          title: "Reviewable suggested title",
          description: "Not approved description",
          bullets: ["Not approved bullet"],
          evidence: ["poster"],
          uncertainties: [],
        },
        provider: "explicit-test-mock",
        model: "synthetic-contract",
        reviewRequired: true,
        persistedDraft: false,
      },
    });
  });
  await generate.click();
  await expect(
    page.getByText("Reviewable suggested title", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel(/^Product title/)).toHaveValue(
    "Original manual title",
  );
  await page.getByLabel("Replace title", { exact: false }).check();
  await page
    .getByRole("button", {
      name: "Apply only approved suggestions",
      exact: true,
    })
    .click();
  await expect(page.getByLabel(/^Product title/)).toHaveValue(
    "Reviewable suggested title",
  );
  await expect(page.getByLabel(/^Description/)).toHaveValue(
    "Original description remains",
  );
  expect(
    mutations.every((url) => url.includes("/api/listings/draft-assist")),
  ).toBe(true);
});
test("version-one local drafts upgrade without losing metadata and can open the new editor", async ({
  page,
}) => {
  const job = createBatch("IN");
  addRows(job, 1);
  job.rows[0].data.name = "Recovered version one metadata";
  await page.addInitScript(async (job) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("sellerpiece-local-drafts", 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore("drafts", { keyPath: "id" });
        s.createIndex("scope", "scope");
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result,
          tx = db.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put({
          id: "fixture-owner:fixture:" + job.id,
          scope: "fixture-owner:fixture",
          updatedAt: new Date().toISOString(),
          job,
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
  }, job);
  await page.goto("/#Local Bulk Builder");
  await page
    .getByRole("button", { name: "Restore local draft", exact: true })
    .click();
  await expect(page.getByLabel("Item name row 1", { exact: true })).toHaveValue(
    "Recovered version one metadata",
  );
  expect(
    await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const req = indexedDB.open("sellerpiece-local-drafts");
          req.onsuccess = () => {
            const v = req.result.version;
            req.result.close();
            resolve(v);
          };
          req.onerror = () => reject(req.error);
        }),
    ),
  ).toBe(2);
});
