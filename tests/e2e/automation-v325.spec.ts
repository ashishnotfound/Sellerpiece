import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { r3Application } from "../fixtures/r3-application";
let f: Awaited<ReturnType<typeof r3Application>>;
test.beforeAll(async () => {
  f = await r3Application(105);
});
test.afterAll(async () => {
  await f?.db.close();
});
test("lazy details follow full-catalog pagination, sorting and search; financial review loads current evidence", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
  let workspaceReads = 0;
  const selections: string[][] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/config", (r) =>
    r.fulfill({
      json: { mode: "fixture", supabaseUrl: null, publishableKey: null },
    }),
  );
  await page.route("**/api/fixture/workspace*", async (r) => {
    workspaceReads++;
    const w = await f.workspace({ compact: true });
    w.loadedPeriod = { start: "2026-04-01", end: "2026-10-13" };
    await r.fulfill({ json: w });
  });
  await page.route("**/api/live/automation/v3/details?*", async (r) => {
    const ids = JSON.parse(new URL(r.request().url()).searchParams.get("ids")!);
    selections.push(ids);
    await r.fulfill({
      json: await f.rpc("automation_v3_details", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_products: ids,
      }),
    });
  });
  await page.route("**/api/live/automation/v3/operations", (r) =>
    r.fulfill({ json: [] }),
  );
  await page.route("**/api/live/automation/v3/history?*", async (r) => {
    const q = new URL(r.request().url()).searchParams;
    await r.fulfill({
      json: await f.rpc("automation_v3_page", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_kind: q.get("kind"),
        p_entity: q.get("entity"),
        p_before: q.get("before"),
        p_limit: 50,
      }),
    });
  });
  await page.goto("/#Repricer");
  await page.getByRole("button", { name: "Products", exact: true }).click();
  const table = page.locator(".repricer-product-table");
  await expect(table.getByText("1–10 of 105", { exact: true })).toBeVisible();
  await expect.poll(() => selections.at(-1)?.length).toBe(10);
  await expect(
    page.getByText("Loading listing details…", { exact: true }),
  ).toHaveCount(0);
  await table.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(table.getByText("11–20 of 105", { exact: true })).toBeVisible();
  await expect.poll(() => selections.at(-1)?.[0]).toBe("audit-10");
  await table.getByRole("button", { name: "Product", exact: true }).click();
  await expect.poll(() => selections.at(-1)?.[0]).toBe("audit-99");
  await page
    .getByLabel("Search by product, SKU, ASIN or tag", { exact: true })
    .fill("AUDIT-104");
  await page
    .getByLabel("Search by product, SKU, ASIN or tag", { exact: true })
    .press("Enter");
  await expect(table.getByText("1–1 of 1", { exact: true })).toBeVisible();
  const row = table.getByRole("row").filter({ hasText: "AUDIT-104" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Cost model", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Current revision: 1/)).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
  ).toEqual([]);
  expect(selections.every((ids) => ids.length <= 10)).toBe(true);
  expect(errors).toEqual([]);
  expect(workspaceReads).toBe(1);
});
