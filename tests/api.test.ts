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
