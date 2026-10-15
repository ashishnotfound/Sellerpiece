import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
let server: Server, base: string, folder: string, id: string, revision: number;
const previous = { ...process.env };
const data = {
  name: "Actual seller fact",
  sku: "DRAFT-1",
  marketplace: "IN",
  productType: "WALL_ART",
  creationType: "new",
  asin: "",
  parentSku: "",
  attributes: { item_name: [{ value: "Seller supplied title" }] },
  keywords: ["wall art"],
  notes: "Source: user",
  images: [],
  archived: false,
};
async function send(
  url: string,
  body?: unknown,
  method = "POST",
  origin?: string,
) {
  return fetch(base + "/api/listings" + url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { Origin: origin } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
beforeAll(async () => {
  process.env.APP_MODE = "fixture";
  folder = await mkdtemp(path.join(tmpdir(), "listing-api-"));
  server = createApp(
    new FixtureStore(path.join(folder, "workspace.json")),
  ).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.APP_URL = base;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(folder, { recursive: true, force: true });
  process.env = previous;
});
describe("persistent listing API", () => {
  it("never advertises live fixture publishing even if runtime flags are set", async () => {
    const flags = [
      process.env.AMAZON_AUTHORIZATION_VERIFIED,
      process.env.AMAZON_LISTINGS_WRITE_ENABLED,
    ];
    process.env.AMAZON_AUTHORIZATION_VERIFIED = "true";
    process.env.AMAZON_LISTINGS_WRITE_ENABLED = "true";
    try {
      const result = await (await send("/config", undefined, "GET")).json();
      expect(result.publishingEnabled).toBe(false);
    } finally {
      if (flags[0] === undefined)
        delete process.env.AMAZON_AUTHORIZATION_VERIFIED;
      else process.env.AMAZON_AUTHORIZATION_VERIFIED = flags[0];
      if (flags[1] === undefined)
        delete process.env.AMAZON_LISTINGS_WRITE_ENABLED;
      else process.env.AMAZON_LISTINGS_WRITE_ENABLED = flags[1];
    }
  });
  it("creates an empty-statistics draft and retrieves it through paginated search", async () => {
    const created = await send("/", { revision: 0, data });
    expect(created.status).toBe(201);
    const d = await created.json();
    id = d.id;
    revision = d.revision;
    const listed = await send("/?page=1&limit=1&q=actual", undefined, "GET");
    expect((await listed.json()).items[0].data).toEqual(data);
  });
  it("rejects duplicate SKUs and stale writes while preserving revisions", async () => {
    expect((await send("/", { revision: 0, data })).status).toBe(409);
    const r = await send(
      "/" + id,
      { revision, data: { ...data, name: "Updated seller fact" } },
      "PATCH",
    );
    expect(r.status).toBe(200);
    revision = (await r.json()).revision;
    expect((await send("/" + id, { revision: 1, data }, "PATCH")).status).toBe(
      409,
    );
    const detail = await (await send("/" + id, undefined, "GET")).json();
    expect(detail.revisions).toHaveLength(2);
    expect(detail.draft.data.name).toBe("Updated seller fact");
  });
  it("duplicates into a new SKU choice and never claims disconnected validation is ready", async () => {
    const copy = await (
      await send("/" + id + "/duplicate", { revision })
    ).json();
    expect(copy.data.sku).toBe("");
    expect(copy.id).not.toBe(id);
    const checked = await send("/" + id + "/validate", { revision });
    expect((await checked.json()).ready).toBe(false);
    expect((await send("/" + id + "/definition", { revision })).status).toBe(
      423,
    );
    expect(
      (
        await send("/" + id + "/publish", {
          revision,
          requestId: "11111111-1111-4111-8111-111111111111",
          confirmSku: data.sku,
        })
      ).status,
    ).toBe(423);
  });
  it("rejects unsafe attributes, secret-like image URLs and cross-site mutation", async () => {
    expect(
      (
        await send("/", {
          revision: 0,
          data: {
            ...data,
            sku: "BAD",
            attributes: { constructor: { prototype: { polluted: true } } },
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await send("/", {
          revision: 0,
          data: {
            ...data,
            sku: "BAD",
            images: ["https://user:password@example.com/image.jpg"],
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await send(
          "/",
          { revision: 0, data },
          "POST",
          "https://attacker.example",
        )
      ).status,
    ).toBe(403);
  });
});
