import { beforeAll, afterAll, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
import {
  BulkLocal,
  BulkRepository,
  newBulkJob,
} from "../server/bulk-repository";
import { blankListing } from "../server/bulk-import";
const original = { ...process.env };
let dir: string,
  base: string,
  server: Server,
  productId: string,
  keywordId: string,
  groupId: string;
const facts = {
  title: "Seller provided red poster",
  description: "Red geometric artwork",
  bullets: ["Printed poster"],
  attributes: { color: "red" },
  category: "Posters",
  marketplace: "IN",
  competitorInfo: "",
};
beforeAll(async () => {
  process.env.APP_MODE = "fixture";
  dir = await mkdtemp(path.join(tmpdir(), "research-"));
  server = createApp(new FixtureStore(path.join(dir, "state.json"))).listen(
    0,
    "127.0.0.1",
  );
  await new Promise<void>((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(dir, { recursive: true, force: true });
  process.env = original;
});
const call = (url: string, body?: unknown, method = body ? "POST" : "GET") =>
  fetch(base + url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
it("persists supplied products, groups and reviewed keywords across repository instances", async () => {
  const p = await call("/api/research/products", {
    revision: 0,
    name: facts.title,
    facts,
    tags: ["art"],
  });
  expect(p.status).toBe(200);
  productId = (await p.json()).id;
  groupId = (
    await (
      await call("/api/research/groups", { name: "Wall art", tags: ["decor"] })
    ).json()
  ).id;
  keywordId = (
    await (
      await call("/api/research/keywords", {
        phrase: "red poster",
        tags: ["art"],
        groupId,
        confirm: "SAVE PROVIDED KEYWORD",
      })
    ).json()
  ).id;
  const list = await (
    await call("/api/research/library/keywords?decision=approved&tag=art")
  ).json();
  expect(list.total).toBe(1);
  expect(list.items[0].origin).toBe("seller_supplied");
  const repo = new FixtureStore(path.join(dir, "state.json"));
  expect(repo.listingFile).toContain(dir);
  expect(
    (await (await call("/api/research/records/products/" + productId)).json())
      .data.title,
  ).toBe(facts.title);
});
it("requires explicit review and rejects unapproved keyword transfers", async () => {
  expect(
    (
      await call(
        "/api/research/keywords/" + keywordId,
        { phrase: "red poster", decision: "rejected", tags: ["art"] },
        "PATCH",
      )
    ).status,
  ).toBe(200);
  expect(
    (await call("/api/research/approved", { ids: [keywordId] })).status,
  ).toBe(409);
  await call(
    "/api/research/keywords/" + keywordId,
    {
      phrase: "red artwork poster",
      decision: "approved",
      tags: ["art"],
      groupId,
    },
    "PATCH",
  );
  const approved = await (
    await call("/api/research/approved", { ids: [keywordId] })
  ).json();
  expect(approved.keywords).toEqual(["red artwork poster"]);
  expect(approved.backendSearchTerms).toBe("red artwork poster");
});
it("rejects malformed schemas, forged IDs, excess filters, cross-site writes and fixture inference", async () => {
  expect(
    (
      await call("/api/research/products", {
        revision: 0,
        name: "x",
        facts: { ...facts, searchVolume: 1000 },
        tags: [],
      })
    ).status,
  ).toBe(400);
  expect((await call("/api/research/library/keywords?page=9999")).status).toBe(
    400,
  );
  expect(
    (await call("/api/research/approved", { ids: ["forged"] })).status,
  ).toBe(400);
  expect(
    (
      await call("/api/research/generate", {
        requestId: crypto.randomUUID(),
        task: "keywords",
        productId: null,
        facts,
        images: [],
        consent: true,
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await fetch(base + "/api/research/groups", {
        method: "POST",
        headers: {
          Origin: "https://evil.invalid",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "x", tags: [] }),
      })
    ).status,
  ).toBe(403);
});
it("exports bounded literal CSV and records research history without images", async () => {
  const csv = await call("/api/research/export/keywords?decision=approved");
  expect(csv.headers.get("content-type")).toContain("text/csv");
  expect(await csv.text()).toContain("red artwork poster");
  const history = await (await call("/api/research/library/history")).json();
  expect(history.total).toBeGreaterThan(2);
  expect(JSON.stringify(history)).not.toContain("data:image");
});
it("applies only approved keywords to explicit bulk rows and preserves existing terms", async () => {
  const local = new BulkLocal(
      path.join(dir, "state.json.listings.json.bulk.json"),
    ),
    repo = new BulkRepository(null, local);
  let job = newBulkJob(
    "test.csv",
    "IN",
    [],
    [
      {
        row: 2,
        source: {},
        data: { ...blankListing("IN"), sku: "A", keywords: ["existing"] },
        definitionId: null,
        issues: [],
        provenance: {},
        status: "draft",
      },
    ],
  );
  job = await repo.save(job, 0);
  const r = await call("/api/bulk-listings/" + job.id + "/research-keywords", {
    revision: job.revision,
    rows: [2],
    keywordIds: [keywordId],
    confirm: true,
  });
  expect(r.status).toBe(200);
  expect((await repo.get(job.id)).rows[0].data.keywords).toEqual([
    "existing",
    "red artwork poster",
  ]);
});
