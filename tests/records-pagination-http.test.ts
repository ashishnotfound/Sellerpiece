import { createClient } from "@supabase/supabase-js";
import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock("../server/supabase", async (original) => ({
  ...(await original<object>()),
  authenticate: async (request: express.Request) => ({
    tenantId: request.get("x-test-workspace") ?? "tenant-a",
    userId: "test-user",
    role: "viewer",
    client: auth.client,
  }),
}));
import { liveRouter } from "../server/live";

const source = String.raw`fee,manual("quoted")\amz`;
const records = [
  { marketplace: "IN", source, id: "shared" },
  { marketplace: "IN", source, id: "z-next" },
  { marketplace: "US", source: "amazon", id: "shared" },
];
const seen: Array<{ query: URLSearchParams; prefer: string | null }> = [];
const cursorFilter = String.raw`(marketplace.gt."IN",and(marketplace.eq."IN",source.gt."fee,manual(\"quoted\")\\amz"),and(marketplace.eq."IN",source.eq."fee,manual(\"quoted\")\\amz",id.gt."shared"))`;
let server: Server;
let root: string;

beforeAll(async () => {
  vi.stubEnv("APP_MODE", "live");
  auth.client = createClient("http://127.0.0.1:1", "local-test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const prefer = new Headers(init?.headers).get("prefer");
        const query = url.searchParams;
        seen.push({ query, prefer });
        const ordered = query.has("or")
          ? records.slice(1)
          : prefer === "count=exact"
            ? [records[0], records[2], records[1]]
            : records;
        const offset = Number(query.get("offset") ?? "0");
        const limit = Number(query.get("limit") ?? "50");
        return Response.json(ordered.slice(offset, offset + limit), {
          headers: { "content-range": "0-2/3" },
        });
      },
    },
  });
  const app = express();
  app.use("/api/live", liveRouter);
  app.use(
    (
      error: Error & { status?: number },
      _request: express.Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => response.status(error.status ?? 400).json({ error: error.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  root = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});

beforeEach(() => {
  seen.length = 0;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

function read(
  query: Record<string, string>,
  { kind = "financial_events", workspace = "tenant-a" } = {},
) {
  return fetch(
    root + "/api/live/records/" + kind + "?" + new URLSearchParams(query),
    {
      headers: { "x-test-workspace": workspace },
    },
  );
}

it("continues financial records with an escaped composite cursor and bounded lookahead", async () => {
  const first = await read({ cursor: "", limit: "1" });
  expect(first.status).toBe(200);
  const page = await first.json();
  expect(page).toEqual({
    rows: records.slice(0, 1),
    limit: 1,
    nextCursor: expect.any(String),
  });

  const second = await read({ cursor: page.nextCursor, limit: "2" });
  expect(second.status).toBe(200);
  expect(await second.json()).toEqual({
    rows: records.slice(1),
    limit: 2,
    nextCursor: null,
  });
  expect(seen.map(({ prefer }) => prefer)).toEqual([null, null]);
  expect(seen.map(({ query }) => query.get("limit"))).toEqual(["2", "3"]);
  expect(seen.map(({ query }) => query.get("offset"))).toEqual([null, null]);
  expect(seen.map(({ query }) => query.get("tenant_id"))).toEqual([
    "eq.tenant-a",
    "eq.tenant-a",
  ]);
  expect(seen.map(({ query }) => query.get("order"))).toEqual([
    "marketplace.asc,source.asc,id.asc",
    "marketplace.asc,source.asc,id.asc",
  ]);
  expect(seen[1].query.get("or")).toBe(cursorFilter);
});

it("rejects foreign, mismatched or malformed cursors before querying records", async () => {
  const first = await read({ cursor: "", limit: "1" });
  const { nextCursor: cursor } = await first.json();
  expect(cursor).toEqual(expect.any(String));
  for (const response of await Promise.all([
    read({ cursor }, { workspace: "tenant-b" }),
    read({ cursor }, { kind: "orders" }),
    read({ cursor, marketplace: "US" }),
    read({ cursor, start: "2026-01-01" }),
    read({ cursor, end: "2026-01-02" }),
    read({ cursor: "invalid!base64" }),
    read({ cursor, page: "1" }),
  ]))
    expect(response.status).toBe(400);
  expect(seen).toHaveLength(1);
});

it("preserves the default and explicit legacy page response contracts", async () => {
  const first = await read({});
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({
    rows: [records[0], records[2], records[1]],
    count: 3,
    page: 1,
    limit: 50,
  });
  const second = await read({ page: "2", limit: "1" });
  expect(second.status).toBe(200);
  expect(await second.json()).toEqual({
    rows: [records[2]],
    count: 3,
    page: 2,
    limit: 1,
  });
  expect(seen.map(({ prefer }) => prefer)).toEqual([
    "count=exact",
    "count=exact",
  ]);
  expect(seen.map(({ query }) => query.get("order"))).toEqual([
    "id.asc,marketplace.asc,source.asc",
    "id.asc,marketplace.asc,source.asc",
  ]);
  expect(seen.map(({ query }) => query.get("offset"))).toEqual(["0", "1"]);
});
