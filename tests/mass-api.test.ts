import { beforeAll, afterAll, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import sharp from "sharp";
import { createHash, randomUUID } from "node:crypto";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
import {
  ListingFileStore,
  ListingRepository,
} from "../server/listing-repository";
import { bulkDefinition } from "./fixtures/bulk-definition";
import { emptyListing } from "../src/domain/mass-editor";
import { canonical, type MassRow } from "../src/domain/mass-contract";
import { BulkRepository, BulkLocal } from "../server/bulk-repository";
it("enforces the server image allowance before uploading storage bytes", async () => {
  const r = rows(1, "SERVER-LIMIT-"),
    id = await init(r);
  await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT");
  const repo = new BulkRepository(null, new BulkLocal(file + ".mass.json")),
    job = await repo.get(id);
  job.mass!.imageReservations = { ["e".repeat(64)]: 100 * 1024 * 1024 };
  await repo.save(job, job.revision);
  const response = await fetch(
    base + "/api/bulk-listings/mass/" + id + "/images/" + hash,
    {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(image),
    },
  );
  expect(response.status).toBe(413);
});
let server: Server,
  base: string,
  dir: string,
  file: string,
  defId: string,
  image: Buffer,
  hash: string;
const env = { ...process.env };
const send = (p: string, b?: unknown, method = "POST") =>
  fetch(base + "/api/bulk-listings/mass" + p, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(b === undefined ? {} : { body: JSON.stringify(b) }),
  });
beforeAll(async () => {
  process.env.APP_MODE = "fixture";
  dir = await mkdtemp(path.join(tmpdir(), "mass-"));
  const fixture = new FixtureStore(path.join(dir, "workspace.json"));
  file = fixture.listingFile;
  server = createApp(fixture).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  process.env.APP_URL = base;
  defId = randomUUID();
  await new ListingRepository(null, new ListingFileStore(file)).addDefinition(
    bulkDefinition(defId),
  );
  image = await sharp({
    create: { width: 1000, height: 1000, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  hash = createHash("sha256").update(image).digest("hex");
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(dir, { recursive: true, force: true });
  process.env = env;
});
function rows(count: number, prefix: string): MassRow[] {
  return Array.from({ length: count }, (_, i) => ({
    row: i + 1,
    data: {
      ...emptyListing("IN"),
      name: "Real manual product " + i,
      sku: prefix + i,
      productType: "PHASE2_TEST",
      attributes: { item_name: [{ value: "Seller title" }], size: "A4" },
    },
    definitionId: defId,
    localImages: [hash],
  }));
}
it("reports a blank item name per product and still accepts the valid product", async () => {
  const r = rows(2, "NAME-PARTIAL-");
  r[0].data.name = "";
  const id = await init(r);
  expect(
    (await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT")).status,
  ).toBe(200);
  await fetch(base + "/api/bulk-listings/mass/" + id + "/images/" + hash, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: new Uint8Array(image),
  });
  await send("/" + id + "/seal", { confirm: "VALIDATE AND SAVE DRAFTS" });
  const result = await (await send("/" + id + "/process", {})).json();
  expect(Object.keys(result.mass.accepted)).toHaveLength(1);
  expect(
    result.rows[0].issues.some(
      (i: { code: string }) => i.code === "ROW_FORMAT",
    ),
  ).toBe(true);
});
async function init(r: MassRow[], id = randomUUID()) {
  const res = await send("/", {
    requestId: id,
    marketplace: "IN",
    total: r.length,
    manifest: createHash("sha256").update(canonical(r)).digest("hex"),
    confirm: "MASS SUBMIT DRAFTS",
  });
  expect([200, 201]).toContain(res.status);
  return id;
}
it("accepts chunked image-backed drafts, survives restart/replay and does not duplicate rows", async () => {
  const r = rows(10, "MASS-A-"),
    id = await init(r);
  expect(
    (await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT")).status,
  ).toBe(200);
  expect(
    (await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT")).status,
  ).toBe(200);
  const up = await fetch(
    base + "/api/bulk-listings/mass/" + id + "/images/" + hash,
    {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(image),
    },
  );
  expect(up.status).toBe(200);
  expect(
    (await send("/" + id + "/seal", { confirm: "VALIDATE AND SAVE DRAFTS" }))
      .status,
  ).toBe(200);
  const first = await (await send("/" + id + "/process", {})).json();
  expect(first.status).toBe("completed");
  expect(Object.keys(first.mass.accepted)).toHaveLength(10);
  await send("/" + id + "/process", {});
  await init(r, id);
  const disk = await new ListingFileStore(file).read();
  expect(
    disk.drafts.filter((d) => d.data.sku.startsWith("MASS-A-")),
  ).toHaveLength(10);
  expect(disk.drafts[0].data.imageAssets).toEqual([hash]);
  const img = await fetch(base + "/api/listings/media/" + hash);
  expect(img.status).toBe(200);
  expect(Buffer.from(await img.arrayBuffer())).toEqual(image);
  await new Promise<void>((r) => server.close(() => r()));
  server = createApp(new FixtureStore(path.join(dir, "workspace.json"))).listen(
    0,
    "127.0.0.1",
  );
  await new Promise<void>((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  process.env.APP_URL = base;
  expect(
    (await (await send("/" + id, undefined, "GET")).json()).mass.accepted,
  ).toEqual(first.mass.accepted);
});
it("retains successful drafts and useful errors for invalid and duplicate products", async () => {
  const r = rows(3, "MASS-B-");
  r[1].data.attributes.size = "";
  r[2].data.sku = "MASS-A-0";
  const id = await init(r);
  await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT");
  await send("/" + id + "/seal", { confirm: "VALIDATE AND SAVE DRAFTS" });
  const j = await (await send("/" + id + "/process", {})).json();
  expect(j.status).toBe("partially_completed");
  expect(Object.keys(j.mass.accepted)).toHaveLength(1);
  expect(j.rows[1].issues.length).toBeGreaterThan(0);
  expect(j.rows[2].issues[0].message).toMatch(/active draft|exists/);
});
it("rejects changed idempotency snapshots, invalid images, premature processing and anonymous live access", async () => {
  const r = rows(1, "MASS-C-"),
    id = await init(r);
  expect((await send("/" + id + "/process", {})).status).toBe(409);
  await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT");
  r[0].data.name = "changed";
  expect(
    (await send("/" + id + "/rows", { offset: 0, rows: r }, "PUT")).status,
  ).toBe(409);
  expect(
    (
      await fetch(base + "/api/bulk-listings/mass/" + id + "/images/" + hash, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: "not an image",
      })
    ).status,
  ).toBe(400);
  process.env.APP_MODE = "live";
  expect((await send("/" + id, undefined, "GET")).status).toBe(401);
  process.env.APP_MODE = "fixture";
});
