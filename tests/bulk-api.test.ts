import { beforeAll, afterAll, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
import {
  BulkLocal,
  BulkRepository,
  newBulkJob,
} from "../server/bulk-repository";
import { blankListing } from "../server/bulk-import";
import { runBulkJob } from "../server/bulk-worker";
let server: Server, base: string, dir: string, id: string, revision: number;
const previous = { ...process.env };
const send = (p: string, b?: unknown, method = "POST") =>
  fetch(base + "/api/bulk-listings" + p, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(b !== undefined ? { body: JSON.stringify(b) } : {}),
  });
beforeAll(async () => {
  process.env.APP_MODE = "fixture";
  dir = await mkdtemp(path.join(tmpdir(), "bulk-api-"));
  server = createApp(new FixtureStore(path.join(dir, "workspace.json"))).listen(
    0,
    "127.0.0.1",
  );
  await new Promise<void>((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.APP_URL = base;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(dir, { recursive: true, force: true });
  process.env = previous;
});
it("recovers authorization-waiting drafts while refusing uncertain submissions", async () => {
  const store = new FixtureStore(path.join(dir, "workspace.json")),
    repo = new BulkRepository(
      null,
      new BulkLocal(store.listingFile + ".bulk.json"),
    );
  let j = newBulkJob(
    "recovery.csv",
    "IN",
    [],
    [
      {
        row: 2,
        source: {},
        data: blankListing("IN"),
        definitionId: null,
        issues: [],
        provenance: {},
        status: "draft",
      },
    ],
  );
  j.requestId = randomUUID();
  j.status = "waiting_authorization";
  j.task = "submit";
  j = await repo.save(j, 0);
  const r = await send("/" + j.id + "/resume", { revision: j.revision });
  expect(r.status).toBe(200);
  expect((await r.json()).status).toBe("draft");
  j = await repo.get(j.id);
  expect(j.requestId).toBeNull();
  j.requestId = randomUUID();
  j.report = { stage: "submit_intent" };
  j.status = "requires_reconciliation";
  j = await repo.save(j, j.revision);
  expect(
    (await send("/" + j.id + "/resume", { revision: j.revision })).status,
  ).toBe(409);
});
it("persists an import with source checksum and paginates 1000 rows", async () => {
  const csv =
    "SKU,Product Name\n" +
    Array.from({ length: 1000 }, (_, i) => "SKU" + i + ",Fact " + i).join("\n");
  const r = await fetch(
    base + "/api/bulk-listings/import?filename=test.csv&marketplace=IN",
    {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: csv,
    },
  );
  expect(r.status).toBe(201);
  const j = await r.json();
  id = j.id;
  revision = j.revision;
  expect(j.total).toBe(1000);
  const d = await (await send("/" + id + "?page=2", undefined, "GET")).json();
  expect(d.rows).toHaveLength(50);
  expect(d.rows[0].row).toBe(52);
  const original = await send("/" + id + "/original", undefined, "GET");
  expect(await original.text()).toBe(csv);
});
it("maps, edits, restores, validates, reloads and exports without authorization", async () => {
  let r = await send("/" + id + "/mapping", {
    revision,
    definitionId: null,
    rows: [],
    mapping: [
      { column: "SKU", destination: "data.sku", mode: "text", confirmed: true },
      {
        column: "Product Name",
        destination: "data.name",
        mode: "text",
        confirmed: true,
      },
    ],
  });
  expect(r.status).toBe(200);
  revision = (await r.json()).revision;
  r = await send("/" + id + "/edit", {
    revision,
    rows: [2],
    path: "data.productType",
    value: "WALL_ART",
    emptyOnly: true,
    confirmOverwrite: false,
  });
  expect(r.status).toBe(200);
  revision = (await r.json()).revision;
  expect(
    (
      await send("/" + id + "/edit", {
        revision: revision - 1,
        rows: [],
        path: "data.name",
        value: "Stale",
        emptyOnly: false,
        confirmOverwrite: true,
      })
    ).status,
  ).toBe(409);
  r = await send("/" + id + "/history", { revision, direction: "undo" });
  revision = (await r.json()).revision;
  r = await send("/" + id + "/history", { revision, direction: "redo" });
  revision = (await r.json()).revision;
  r = await send("/" + id + "/validate", { revision });
  revision = (await r.json()).revision;
  r = await send("/" + id + "/run", { revision });
  expect(r.status).toBe(200);
  const done = await r.json();
  revision = done.revision;
  expect(done.invalid).toBe(1000);
  const errors = await (
    await send("/" + id + "/export?kind=errors", undefined, "GET")
  ).text();
  expect(errors).toContain("DEFINITION_REQUIRED");
  expect(
    (await send("/" + id + "/export?kind=feed", undefined, "GET")).status,
  ).toBe(409);
  expect(
    (
      await send("/" + id + "/submit", {
        revision,
        requestId: randomUUID(),
        confirm: "SUBMIT NEW SKUS",
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await send("/" + id + "/paste", {
        revision,
        changes: [{ row: 2, data: { ...blankListing("US"), sku: "A" } }],
      })
    ).status,
  ).toBe(400);
});
it("denies unsafe source origins, malformed uploads and oversized uploads", async () => {
  expect(
    (
      await fetch(
        base + "/api/bulk-listings/import?filename=x.csv&marketplace=IN",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            Origin: "https://evil.invalid",
          },
          body: "sku\nA",
        },
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await fetch(
        base + "/api/bulk-listings/import?filename=x.xlsx&marketplace=IN",
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: "bad",
        },
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await fetch(
        base + "/api/bulk-listings/import?filename=x.csv&marketplace=IN",
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: Buffer.alloc(8 * 1024 * 1024 + 1),
        },
      )
    ).status,
  ).toBe(413);
});
it("uses compare-and-swap leases, survives restarts and never resends expired external work", async () => {
  const file = path.join(dir, "durable.json"),
    local = new BulkLocal(file),
    repo = new BulkRepository(null, local);
  let j = newBulkJob(
    "test.csv",
    "IN",
    [],
    [
      {
        row: 2,
        source: {},
        data: blankListing("IN"),
        definitionId: null,
        issues: [],
        provenance: {},
        status: "draft",
      },
    ],
  );
  j.status = "queued";
  j.task = "validate";
  j = await repo.save(j, 0);
  const outcomes = await Promise.allSettled([
    runBulkJob(repo, j.id, "none"),
    runBulkJob(repo, j.id, "none"),
  ]);
  expect(outcomes.some((r) => r.status === "fulfilled")).toBe(true);
  expect(
    (await new BulkRepository(null, new BulkLocal(file)).get(j.id)).attempts,
  ).toBe(1);
  j = await repo.get(j.id);
  j.status = "processing";
  j.task = "submit";
  j.leaseUntil = new Date(0).toISOString();
  j = await repo.save(j, j.revision);
  const result = await runBulkJob(repo, j.id, "none");
  expect(result.status).toBe("requires_reconciliation");
  expect((await repo.get(j.id)).feedId).toBeNull();
});
it("persists failure after the last expired validation lease and cannot run cancelled work", async () => {
  const repo = new BulkRepository(
    null,
    new BulkLocal(path.join(dir, "expired-validation.json")),
  );
  let j = newBulkJob(
    "x.csv",
    "IN",
    [],
    [
      {
        row: 2,
        source: {},
        data: blankListing("IN"),
        definitionId: null,
        issues: [],
        provenance: {},
        status: "draft",
      },
    ],
  );
  j.status = "processing";
  j.task = "validate";
  j.attempts = 3;
  j.leaseUntil = new Date(0).toISOString();
  j = await repo.save(j, 0);
  await runBulkJob(repo, j.id, "none");
  expect((await repo.get(j.id)).status).toBe("failed");
  j = await repo.get(j.id);
  j.status = "cancelled";
  j = await repo.save(j, j.revision);
  expect((await runBulkJob(repo, j.id, "none")).status).toBe("cancelled");
});
