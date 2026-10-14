import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
let server: Server, base: string, folder: string;
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "ledgerboard-test-"));
  server = createApp(
    new FixtureStore(path.join(folder, "fixture.json")),
  ).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(folder, { recursive: true, force: true });
});
const send = (
  url: string,
  body: unknown,
  method = "POST",
  headers: Record<string, string> = {},
) =>
  fetch(base + url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
describe("fixture API boundaries", () => {
  it("persists paused enrollment independently and rejects contradictory enrollment flags", async () => {
    const response = await send("/api/fixture/automation/actions", {
      type: "assignment",
      productIds: ["p3"],
      ruleIds: [],
      enrolled: true,
      enabled: false,
    });
    expect(response.status).toBe(200);
    const reloaded = await (
      await fetch(base + "/api/fixture/workspace")
    ).json();
    expect(
      reloaded.automation.assignments.find(
        (a: { productId: string }) => a.productId === "p3",
      ),
    ).toMatchObject({ enrolled: true, enabled: false });
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "assignment",
          productIds: ["p3"],
          ruleIds: [],
          enrolled: false,
          enabled: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "assignment",
          productIds: ["p3"],
          ruleIds: [],
          enrolled: true,
          enabled: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "assignment",
          productIds: ["foreign"],
          ruleIds: [],
          enrolled: true,
          enabled: false,
        })
      ).status,
    ).toBe(409);
    await send("/api/fixture/automation/actions", {
      type: "assignment",
      productIds: ["p3"],
      ruleIds: [],
      enrolled: false,
      enabled: false,
    });
  });
  it("persists and clears validated product overrides without changing financial records", async () => {
    const before = await (await fetch(base + "/api/fixture/workspace")).json();
    const response = await send("/api/fixture/automation/actions", {
      type: "listingBounds",
      productId: "p2",
      minPrice: 100000,
      maxPrice: 220000,
    });
    expect(response.status).toBe(200);
    const after = await response.json();
    expect(
      after.automation.assignments.find(
        (a: { productId: string }) => a.productId === "p2",
      ),
    ).toMatchObject({ minPrice: 100000, maxPrice: 220000, enabled: false });
    expect(after.events).toEqual(before.events);
    expect(after.products).toEqual(before.products);
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "listingBounds",
          productId: "foreign-product",
          minPrice: 100,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "listingBounds",
          productId: "p2",
        })
      ).status,
    ).toBe(200);
    const persisted = await new FixtureStore(
      path.join(folder, "fixture.json"),
    ).read();
    expect(
      persisted.automation?.assignments.find((a) => a.productId === "p2")
        ?.minPrice,
    ).toBeUndefined();
  });
  it("enforces automation configuration boundaries and persists explicit listing protection", async () => {
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "protection",
          scope: { kind: "SKU", value: "BOT-SAGE-750" },
          protected: true,
        })
      ).status,
    ).toBe(200);
    const w = await (await fetch(base + "/api/fixture/workspace")).json();
    expect(w.automation.protections).toContainEqual({
      kind: "SKU",
      value: "BOT-SAGE-750",
    });
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "assignment",
          productIds: ["foreign-product"],
          ruleIds: [],
          enabled: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await send("/api/fixture/automation/actions", {
          type: "stop",
          actor: "forged-admin",
        })
      ).status,
    ).toBe(400);
    expect(
      (await send("/api/fixture/automation/actions", { type: "stop" })).status,
    ).toBe(200);
    const persisted = await new FixtureStore(
      path.join(folder, "fixture.json"),
    ).read();
    expect(persisted.automation?.repricer.emergencyStop).toBe(true);
    expect(persisted.automation?.ppc.enabled).toBe(false);
  });
  it("saves exact report filters and rejects invalid metric and date definitions", async () => {
    const report = {
      name: "Saved test",
      kind: "products",
      metrics: ["sales", "netProfit"],
      filter: {
        start: "2026-10-01",
        end: "2026-10-13",
        currency: "INR",
        marketplace: "IN",
        search: "BOT",
      },
    };
    expect(
      (
        await send("/api/fixture/saved-reports", {
          ...report,
          metrics: ["bogus"],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await send("/api/fixture/saved-reports", {
          ...report,
          filter: { ...report.filter, end: "2026-09-01" },
        })
      ).status,
    ).toBe(400);
    const response = await send("/api/fixture/saved-reports", report);
    expect(response.status).toBe(201);
    const w = await response.json();
    expect(w.savedReports.at(-1).filter).toEqual(report.filter);
    const persisted = await new FixtureStore(
      path.join(folder, "fixture.json"),
    ).read();
    expect(persisted.savedReports?.at(-1)?.name).toBe(report.name);
    expect(
      (
        await send(
          "/api/fixture/saved-reports/" + w.savedReports.at(-1).id,
          undefined,
          "DELETE",
        )
      ).status,
    ).toBe(200);
  });
  it("reconciles a settlement once and prevents editing linked receipts", async () => {
    const created = await send("/api/fixture/settlements", {
      reference: "test-settlement",
      currency: "INR",
      marketplace: "IN",
      periodStart: "2026-09-01",
      periodEnd: "2026-09-30",
      expectedDate: "2026-10-02",
      expectedAmount: 10000,
    });
    expect(created.status).toBe(201);
    const w = await created.json(),
      id = w.settlements.at(-1).id;
    expect(
      (
        await send("/api/fixture/settlements", {
          ...w.settlements.at(-1),
          id: undefined,
          status: undefined,
        })
      ).status,
    ).toBe(409);
    const received = await send(`/api/fixture/settlements/${id}/receipt`, {
      date: "2026-10-03",
      amount: 9900,
    });
    expect(received.status).toBe(200);
    await send(`/api/fixture/settlements/${id}/receipt`, {
      date: "2026-10-03",
      amount: 9900,
    });
    const replay = await (await fetch(base + "/api/fixture/workspace")).json();
    expect(replay.cashEntries).toHaveLength(1);
    expect(
      (
        await send(`/api/fixture/settlements/${id}/receipt`, {
          date: "2026-10-03",
          amount: 10000,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await send(
          `/api/fixture/cash-entries/settlement:${id}`,
          undefined,
          "DELETE",
        )
      ).status,
    ).toBe(409);
  });
  it("validates cash inputs and persists edits without touching financial events", async () => {
    const entry = {
      requestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      name: "Cash test",
      amount: 500,
      date: "2026-10-01",
      currency: "INR",
      marketplace: "IN",
      direction: "Out",
      category: "Goods purchase",
    };
    expect(
      (await send("/api/fixture/cash-entries", { ...entry, currency: "USD" }))
        .status,
    ).toBe(400);
    expect(
      (await send("/api/fixture/cash-entries", { ...entry, amount: 1.2 }))
        .status,
    ).toBe(400);
    const created = await (
        await send("/api/fixture/cash-entries", entry)
      ).json(),
      id = created.cashEntries.at(-1).id;
    expect((await send("/api/fixture/cash-entries", entry)).status).toBe(201);
    expect(
      (await send("/api/fixture/cash-entries", { ...entry, amount: 501 }))
        .status,
    ).toBe(409);
    const edited = await (
      await send(
        `/api/fixture/cash-entries/${id}`,
        { ...entry, amount: 600 },
        "PATCH",
      )
    ).json();
    expect(edited.cashEntries.at(-1).amount).toBe(600);
    expect(edited.events).toEqual(created.events);
    expect(
      (await send(`/api/fixture/cash-entries/${id}`, undefined, "DELETE"))
        .status,
    ).toBe(200);
    expect((await send("/api/fixture/cash-entries", entry)).status).toBe(409);
  });
  it("rejects unauthenticated live data access and cross-site login", async () => {
    process.env.APP_MODE = "live";
    try {
      expect((await fetch(base + "/api/live/workspace")).status).toBe(401);
      expect(
        (
          await send("/api/auth/login", {}, "POST", {
            origin: "https://evil.example",
          })
        ).status,
      ).toBe(403);
      expect(
        (await send("/api/auth/login", { email: "invalid", password: "" }))
          .status,
      ).toBe(400);
    } finally {
      delete process.env.APP_MODE;
    }
  });
  it("loads only clearly labeled fixture data", async () => {
    const s = await (await fetch(base + "/api/fixture/workspace")).json();
    expect(s.mode).toBe("fixture");
    expect(s.orders.length).toBeGreaterThan(1000);
  });
  it("rejects foreign origins before data access", async () =>
    expect(
      (
        await fetch(base + "/api/fixture/workspace", {
          headers: { origin: "https://evil.example" },
        })
      ).status,
    ).toBe(403));
  it("rejects invalid amounts and unknown edit fields", async () => {
    expect(
      (await send("/api/fixture/products/p1", { cost: -1 }, "PATCH")).status,
    ).toBe(400);
    expect(
      (await send("/api/fixture/products/p1", { tenantId: "b" }, "PATCH"))
        .status,
    ).toBe(400);
  });
  it("persists valid product edits across store instances", async () => {
    expect(
      (await send("/api/fixture/products/p1", { cost: 39000 }, "PATCH")).status,
    ).toBe(200);
    const s = await new FixtureStore(path.join(folder, "fixture.json")).read();
    expect(s.products[0].cost).toBe(39000);
  });
  it("rejects mismatched marketplace currencies", async () =>
    expect(
      (
        await send("/api/fixture/expenses", {
          name: "Wrong",
          amount: 100,
          currency: "USD",
          marketplace: "IN",
          date: "2026-10-01",
          recurrence: "Once",
          category: "Other",
        })
      ).status,
    ).toBe(400));
  it("creates and removes a custom expense", async () => {
    const response = await send("/api/fixture/expenses", {
      name: "Software test",
      amount: 50000,
      currency: "INR",
      marketplace: "IN",
      date: "2026-10-01",
      recurrence: "Once",
      category: "Software",
    });
    expect(response.status).toBe(201);
    const s = await response.json();
    const id = s.expenses.find(
      (e: { name: string }) => e.name === "Software test",
    ).id;
    const updated = await (
      await send("/api/fixture/expenses/" + id, undefined, "DELETE")
    ).json();
    expect(updated.expenses.some((e: { id: string }) => e.id === id)).toBe(
      false,
    );
  });
  it("receives purchase orders idempotently", async () => {
    const s = await (
      await send("/api/fixture/purchase-orders", {
        productId: "p1",
        quantity: 10,
        expected: "2026-11-01",
      })
    ).json();
    const order = s.purchaseOrders.at(-1);
    const before = s.products[0].stock;
    await send(
      "/api/fixture/purchase-orders/" + order.id,
      { status: "Ordered" },
      "PATCH",
    );
    const received = await (
      await send(
        "/api/fixture/purchase-orders/" + order.id,
        { status: "Received" },
        "PATCH",
      )
    ).json();
    const replay = await (
      await send(
        "/api/fixture/purchase-orders/" + order.id,
        { status: "Received" },
        "PATCH",
      )
    ).json();
    expect(received.products[0].stock).toBe(before + 10);
    expect(replay.products[0].stock).toBe(before + 10);
  });
  it("does not expose fixture routes in live mode", async () => {
    process.env.APP_MODE = "live";
    try {
      expect((await fetch(base + "/api/fixture/workspace")).status).toBe(404);
    } finally {
      delete process.env.APP_MODE;
    }
  });
});
