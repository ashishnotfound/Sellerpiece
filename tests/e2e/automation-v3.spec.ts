import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import express from "express";
import type { Server } from "node:http";
import { r3Application } from "../fixtures/r3-application";
import { saveListingEdit } from "../../server/automation-v3-repository";
import { saveNormalizedAction } from "../../server/automation-v3-actions";
import type { DecisionContext } from "../../server/automation-v3-actions";
import { reprice } from "../../src/domain/repricer";
let fixture: Awaited<ReturnType<typeof r3Application>>,
  server: Server,
  url: string;
test.beforeAll(async () => {
  fixture = await r3Application();
  const app = express();
  app.use(express.json());
  app.get("/workspace", async (_req, res) =>
    res.json(await fixture.workspace()),
  );
  app.get("/inspection/:id", async (req, res) => {
    const c = await fixture.rpc<DecisionContext>(
      "automation_v3_decision_context",
      {
        p_tenant: fixture.tenant,
        p_actor: fixture.user,
        p_products: [req.params.id],
        p_now: "2026-10-13T10:00:00Z",
      },
    );
    expect(c.workspace.products).toHaveLength(1);
    res.json({
      product: c.workspace.products[0],
      generation: c.generation,
      decision: reprice(
        c.workspace,
        c.workspace.products[0],
        "2026-10-13T10:00:00Z",
      ),
    });
  });
  app.post("/actions", async (req, res, next) => {
    try {
      res.json(
        await (
          Object.hasOwn(req.body, "generation")
            ? saveNormalizedAction
            : saveListingEdit
        )(
          fixture.rpc,
          fixture.tenant,
          fixture.user,
          req.body,
          "2026-10-13T10:00:00Z",
        ),
      );
    } catch (e) {
      next(e);
    }
  });
  app.get("/history", async (req, res, next) => {
    try {
      res.json(
        await fixture.rpc("automation_v3_page", {
          p_tenant: fixture.tenant,
          p_actor: fixture.user,
          p_kind: req.query.kind,
          p_before: req.query.before ?? null,
          p_limit: Number(req.query.limit ?? 50),
          p_entity: req.query.entity ?? null,
        }),
      );
    } catch (e) {
      next(e);
    }
  });
  app.use(
    (
      e: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(409).json({ error: e.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
test.afterAll(async () => {
  await new Promise<void>((r) => server?.close(() => r()));
  await fixture?.db.close();
});
test("real UI saves a compact normalized listing edit, reloads persisted state and inspects cursor history", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
  let workspaceReads = 0,
    actionBytes = 0,
    responseBytes = 0;
  let lostResponse = false;
  const intents: unknown[] = [];
  await page.route("**/api/fixture/workspace*", async (route) => {
    workspaceReads++;
    const response = await route.fetch({ url: url + "/workspace" });
    await route.fulfill({ response });
  });
  await page.route("**/api/live/automation/v3/actions", async (route) => {
    intents.push(route.request().postDataJSON());
    actionBytes = Buffer.byteLength(route.request().postData()!);
    const response = await route.fetch({ url: url + "/actions" });
    responseBytes = (await response.body()).length;
    if (!lostResponse) {
      lostResponse = true;
      await route.abort("failed");
      return;
    }
    await route.fulfill({ response });
  });
  await page.route("**/api/live/automation/v3/listings/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    const response = await route.fetch({ url: url + "/inspection/" + id });
    await route.fulfill({ response });
  });
  await page.route("**/api/live/automation/v3/history?*", async (route) => {
    const query = new URL(route.request().url()).search;
    const response = await route.fetch({ url: url + "/history" + query });
    await route.fulfill({ response });
  });
  await page.goto("/#Repricer");
  await page.getByRole("button", { name: "Products", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "AUDIT-0" });
  await expect(
    row.getByRole("button", { name: "Pause product", exact: true }),
  ).toBeVisible();
  const readsBefore = workspaceReads;
  await row.getByRole("button", { name: "Pause product", exact: true }).click();
  await expect(
    row.getByRole("button", { name: "Resume product", exact: true }),
  ).toBeVisible();
  expect(workspaceReads).toBe(readsBefore);
  expect(intents).toHaveLength(2);
  expect(intents[0]).toEqual(intents[1]);
  expect(
    (await fixture.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(1);
  expect(actionBytes).toBeLessThan(1500);
  expect(responseBytes).toBeLessThan(3000);
  expect((await fixture.workspace()).automation.assignments[0].enabled).toBe(
    false,
  );
  await page.reload();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "AUDIT-0" })
      .getByRole("button", { name: "Resume product", exact: true }),
  ).toBeVisible();
  const beforeConflict = await fixture.workspace();
  await saveListingEdit(
    fixture.rpc,
    fixture.tenant,
    fixture.user,
    {
      eventId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      configVersion: beforeConflict.automationV3.configVersion,
      listingVersions: [
        {
          productId: "audit-0",
          version: beforeConflict.automationV3.listingVersions["audit-0"],
        },
      ],
      action: {
        type: "listingBounds",
        productId: "audit-0",
        minPrice: 9000,
        maxPrice: 15000,
      },
    },
    "2026-10-13T10:00:00Z",
  );
  await row
    .getByRole("button", { name: "Resume product", exact: true })
    .click();
  await expect(
    page.getByText("Listing changed; reload", { exact: true }),
  ).toBeVisible();
  await expect(
    row.getByRole("button", { name: "Resume product", exact: true }),
  ).toBeEnabled();
  await row
    .getByRole("button", { name: "Resume product", exact: true })
    .click();
  await expect(
    row.getByRole("button", { name: "Pause product", exact: true }),
  ).toBeVisible();
  expect((await fixture.workspace()).automation.assignments[0].minPrice).toBe(
    9000,
  );
  await row
    .getByRole("button", { name: "Audit synthetic 0", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Current listing inspection" }),
  ).toContainText("Current listing");
  expect(
    (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
  ).toEqual([]);
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Decision history" }),
  ).toBeVisible();
  await expect(page.getByText("No recorded decisions.")).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-label="Decision history"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await fixture.db.query(
    `insert into automation_v3_records(tenant_id,kind,id,entity_id,data)
    select $1,'executions','page-'||n,'audit-0',jsonb_build_object('id','page-'||n,'entityId','audit-0','module','repricer','action','price','status','Recommended','createdAt','2026-10-13T09:00:00Z','actor','synthetic','reason','Paginated synthetic history') from generate_series(1,120) n`,
    [fixture.tenant],
  );
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await page.getByRole("button", { name: "History", exact: true }).click();
  const history = page.getByRole("region", { name: "Decision history" });
  await expect(history.getByText("1–10 of 50", { exact: true })).toBeVisible();
  await history
    .getByRole("button", { name: "Load older decisions", exact: true })
    .click();
  await expect(history.getByText("1–10 of 100", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test("a period requested during a save is reloaded after a late snapshot is invalidated", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: { mode: "live", supabaseUrl: null, publishableKey: null },
    }),
  );
  let releaseSave!: () => void,
    releasePeriod!: () => void,
    saveStarted!: () => void,
    periodStarted!: () => void;
  const saveGate = new Promise<void>((resolve) => (releaseSave = resolve)),
    periodGate = new Promise<void>((resolve) => (releasePeriod = resolve));
  const savingStarted = new Promise<void>((resolve) => (saveStarted = resolve)),
    periodRequested = new Promise<void>((resolve) => (periodStarted = resolve));
  let augustReads = 0;
  await page.route("**/api/live/workspace*", async (route) => {
    const start =
      new URL(route.request().url()).searchParams.get("start") ?? "initial";
    const w = await fixture.workspace();
    w.preferences.businessName = "Period " + start;
    w.loadedPeriod = { start: "2026-01-01", end: "2026-12-31" };
    if (start === "2026-08-01" && ++augustReads === 1) {
      periodStarted();
      await periodGate;
    }
    await route.fulfill({ json: w });
  });
  await page.route("**/api/live/automation/v3/actions", async (route) => {
    const response = await route.fetch({ url: url + "/actions" });
    saveStarted();
    await saveGate;
    await route.fulfill({ response });
  });
  await page.goto("/#Repricer");
  await expect(
    page.getByText("Period 2026-10-01", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "AUDIT-1" })
    .getByRole("button", { name: "Pause product", exact: true })
    .click();
  await savingStarted;
  await page
    .getByRole("button", { name: "10-01 – 10-13", exact: true })
    .click();
  await page.getByLabel("Start date", { exact: true }).fill("2026-08-01");
  await page.getByLabel("End date", { exact: true }).fill("2026-08-31");
  await page.getByRole("button", { name: "Apply range", exact: true }).click();
  await periodRequested;
  releaseSave();
  await expect(page.getByText("Changes saved.", { exact: true })).toBeVisible();
  releasePeriod();
  await expect(
    page.getByText("Period 2026-08-01", { exact: true }).first(),
  ).toBeVisible();
  expect(augustReads).toBeGreaterThan(1);
});

test("save conflict recovery keeps a newer period that finished loading first", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: { mode: "live", supabaseUrl: null, publishableKey: null },
    }),
  );
  let releaseSave!: () => void, saveStarted!: () => void;
  const saveGate = new Promise<void>((resolve) => (releaseSave = resolve));
  const savingStarted = new Promise<void>((resolve) => (saveStarted = resolve));
  const periods: string[] = [];
  await page.route("**/api/live/workspace*", async (route) => {
    const start =
      new URL(route.request().url()).searchParams.get("start") ?? "initial";
    periods.push(start);
    const w = await fixture.workspace();
    w.preferences.businessName = "Period " + start;
    w.loadedPeriod = { start: "2026-01-01", end: "2026-12-31" };
    await route.fulfill({ json: w });
  });
  await page.route("**/api/live/automation/v3/actions", async (route) => {
    saveStarted();
    await saveGate;
    await route.fulfill({
      status: 409,
      json: { error: "Synthetic concurrent edit" },
    });
  });
  await page.goto("/#Repricer");
  await expect(
    page.getByText("Period 2026-10-01", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "AUDIT-0" })
    .getByRole("button", { name: "Pause product", exact: true })
    .click();
  await savingStarted;
  await page
    .getByRole("button", { name: "10-01 – 10-13", exact: true })
    .click();
  await page.getByLabel("Start date", { exact: true }).fill("2026-08-01");
  await page.getByLabel("End date", { exact: true }).fill("2026-08-31");
  await page.getByRole("button", { name: "Apply range", exact: true }).click();
  await expect(
    page.getByText("Period 2026-08-01", { exact: true }).first(),
  ).toBeVisible();
  const before = periods.length;
  releaseSave();
  await expect(
    page.getByText("Synthetic concurrent edit", { exact: true }),
  ).toBeVisible();
  await expect.poll(() => periods.length).toBeGreaterThan(before);
  await expect(
    page.getByText("Period 2026-08-01", { exact: true }).first(),
  ).toBeVisible();
  expect(periods.slice(before)).toEqual(["2026-08-01"]);
});
