import { test, expect, type BrowserContext } from "@playwright/test";
import { r3Application } from "../fixtures/r3-application";
import {
  prepareOperation,
  resumeOperation,
  emergencyStopOperation,
} from "../../server/automation-v325-operations";
import { saveListingEdit } from "../../server/automation-v3-repository";
import { randomUUID } from "node:crypto";
type Fixture = Awaited<ReturnType<typeof r3Application>>;
async function install(
  context: BrowserContext,
  f: Fixture,
  hook?: (event: string, run: () => Promise<unknown>) => Promise<unknown>,
) {
  await context.route("**/api/config", (r) =>
    r.fulfill({
      json: { mode: "fixture", supabaseUrl: null, publishableKey: null },
    }),
  );
  await context.route("**/api/fixture/workspace*", async (r) => {
    const w = await f.workspace({ compact: true });
    w.loadedPeriod = { start: "2026-04-01", end: "2026-10-13" };
    await r.fulfill({ json: w });
  });
  await context.route("**/api/live/automation/v3/details?*", async (r) =>
    r.fulfill({
      json: await f.rpc("automation_v3_details", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_products: JSON.parse(
          new URL(r.request().url()).searchParams.get("ids")!,
        ),
      }),
    }),
  );
  await context.route("**/api/live/automation/v3/operations**", async (r) => {
    const path = new URL(r.request().url()).pathname.split("/operations")[1],
      base = { p_tenant: f.tenant, p_actor: f.user };
    try {
      let json: unknown;
      if (!path) json = await f.rpc("automation_v325_pending", base);
      else if (path === "/emergency-stop")
        json = await emergencyStopOperation(
          f.rpc,
          f.tenant,
          f.user,
          r.request().postDataJSON().eventId,
        );
      else if (path === "/prepare") {
        const body = r.request().postDataJSON();
        json = await prepareOperation(
          f.rpc,
          f.tenant,
          f.user,
          body.payload,
          body.offers,
        );
      } else {
        const [, event, action] = path.split("/");
        if (action === "resume") {
          const run = () =>
            resumeOperation(f.rpc, f.tenant, f.user, event, async () => {
              throw new Error("No provider calls in browser qualification");
            });
          json = hook ? await hook(event, run) : await run();
          if (json === undefined) {
            await r.abort("failed");
            return;
          }
        } else
          json = await f.rpc(
            action === "cancel"
              ? "automation_v325_cancel"
              : "automation_v325_operation",
            {
              ...base,
              p_event: event,
              ...(!action ? { p_resume: false } : {}),
            },
          );
      }
      await r.fulfill({ json });
    } catch (error) {
      await r.fulfill({
        status: 409,
        json: { error: (error as Error).message },
      });
    }
  });
}
for (const committed of [false, true])
  test(`reload recovers ${committed ? "a lost committed response" : "an interrupted uncommitted request"} exactly once`, async ({
    context,
    page,
  }) => {
    const f = await r3Application();
    try {
      let interrupt = true,
        resumes = 0;
      await install(context, f, async (_event, run) => {
        resumes++;
        if (interrupt) {
          interrupt = false;
          if (committed) await run();
          return undefined;
        }
        return run();
      });
      await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
      await page.goto("/#Repricer");
      await page.getByRole("button", { name: "Products", exact: true }).click();
      await page
        .getByRole("button", { name: "Pause product", exact: true })
        .first()
        .click();
      await expect(
        page.getByRole("button", { name: "Retry recovery", exact: true }),
      ).toBeVisible();
      const marker = await page.evaluate(() =>
        Object.entries(localStorage).filter(([key]) =>
          key.startsWith("sellerpiece:r325:"),
        ),
      );
      expect(marker).toHaveLength(1);
      expect(marker[0][1]).not.toContain("pauseListings");
      await page.reload();
      await expect
        .poll(
          async () =>
            (await f.db.query("select * from automation_v3_receipts")).rows
              .length,
        )
        .toBe(1);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              Object.keys(localStorage).filter((k) =>
                k.startsWith("sellerpiece:r325:"),
              ).length,
          ),
        )
        .toBe(0);
      expect(resumes).toBe(committed ? 1 : 2);
      expect((await f.workspace()).automation.assignments[0].enabled).toBe(
        false,
      );
    } finally {
      await f.db.close();
    }
  });
test("two browser tabs share an operation identifier and commit one original intent", async ({
  context,
  page,
}) => {
  const f = await r3Application();
  try {
    let release!: () => void;
    const both = new Promise<void>((r) => {
      release = r;
    });
    const events: string[] = [];
    await install(context, f, async (event, run) => {
      events.push(event);
      if (events.length === 2) release();
      await both;
      return run();
    });
    const second = await context.newPage();
    for (const tab of [page, second]) {
      await tab.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
      await tab.goto("/#Repricer");
      await tab.getByRole("button", { name: "Products", exact: true }).click();
    }
    await Promise.all([
      page
        .getByRole("button", { name: "Pause product", exact: true })
        .first()
        .click(),
      second
        .getByRole("button", { name: "Pause product", exact: true })
        .first()
        .click(),
    ]);
    await expect.poll(() => events.length).toBe(2);
    expect(new Set(events).size).toBe(1);
    await expect
      .poll(
        async () =>
          (await f.db.query("select * from automation_v3_receipts")).rows
            .length,
      )
      .toBe(1);
  } finally {
    await f.db.close();
  }
});
test("retry stays blocked until a failed generation-gap refresh actually succeeds", async ({
  context,
  page,
}) => {
  const f = await r3Application();
  try {
    const stale = await f.workspace({ compact: true });
    stale.loadedPeriod = { start: "2026-04-01", end: "2026-10-13" };
    let event = "";
    for (const id of ["audit-0", "audit-1"]) {
      event = randomUUID();
      const input = {
        eventId: event,
        configVersion: 1,
        listingVersions: [{ productId: id, version: 1 }],
        action: { type: "pauseListings", productIds: [id] },
      };
      await prepareOperation(f.rpc, f.tenant, f.user, input, false);
      await saveListingEdit(f.rpc, f.tenant, f.user, input);
    }
    await install(context, f);
    let reads = 0;
    await context.route("**/api/fixture/workspace*", async (r) => {
      reads++;
      await r.fulfill(
        reads === 2
          ? { status: 503, json: { error: "Synthetic refresh interruption" } }
          : {
              json: reads === 1 ? stale : await f.workspace({ compact: true }),
            },
      );
    });
    await context.addInitScript(
      ({ key, event }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            eventId: event,
            digest: "test-recovery",
            createdAt: new Date().toISOString(),
            offers: false,
          }),
        ),
      { key: `sellerpiece:r325:v1:${f.user}:${f.tenant}:${event}`, event },
    );
    await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
    await page.goto("/#Repricer");
    await expect(
      page.getByRole("button", { name: "Retry recovery", exact: true }),
    ).toBeVisible();
    expect(reads).toBe(2);
    await page
      .getByRole("button", { name: "Retry recovery", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Retry recovery", exact: true }),
    ).toHaveCount(0);
    expect(reads).toBe(3);
  } finally {
    await f.db.close();
  }
});
test("emergency stop remains available with unreadable local recovery metadata", async ({
  context,
  page,
}) => {
  const f = await r3Application();
  try {
    await install(context, f);
    await context.addInitScript(
      (key) => localStorage.setItem(key, "unreadable"),
      `sellerpiece:r325:v1:${f.user}:${f.tenant}:${randomUUID()}`,
    );
    await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
    await page.goto("/#Repricer");
    await expect(
      page.getByRole("button", { name: "Retry recovery", exact: true }),
    ).toBeVisible();
    const stop = page.getByRole("button", {
      name: "Emergency stop all",
      exact: true,
    });
    await expect(stop).toBeEnabled();
    await stop.click();
    await expect
      .poll(async () => (await f.workspace()).automation.repricer.emergencyStop)
      .toBe(true);
    await expect(
      page.getByText("Emergency stop saved.", { exact: true }),
    ).toBeVisible();
  } finally {
    await f.db.close();
  }
});
test("emergency stop remains visible while recovery checking is stalled", async ({
  context,
  page,
}) => {
  const f = await r3Application();
  let moduleRequested = false;
  page.on("request", (r) => {
    if (
      /\/AutomationWorkspace(?:\.tsx|-[^/]+\.js)/.test(
        new URL(r.url()).pathname,
      )
    )
      moduleRequested = true;
  });
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  try {
    await install(context, f);
    await context.route("**/api/live/automation/v3/operations", async (r) => {
      await wait;
      await r.fulfill({ json: [] });
    });
    await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
    await page.goto("/#Repricer");
    await expect.poll(() => moduleRequested, { timeout: 1500 }).toBe(true);
    await expect(
      page.getByRole("button", { name: "Safety controls", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Products", exact: true }),
    ).toHaveCount(0);
    const stop = page.getByRole("button", {
      name: "Emergency stop all",
      exact: true,
    });
    await expect(stop).toBeVisible({ timeout: 5000 });
    await stop.click();
    await expect
      .poll(async () => (await f.workspace()).automation.repricer.emergencyStop)
      .toBe(true);
  } finally {
    release();
    await page.close();
    await f.db.close();
  }
});
