import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), lwa: vi.fn(), from: vi.fn() }));
vi.mock("../server/supabase", () => ({
  serviceClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));
vi.mock("../server/automation-authority", () => ({
  normalizedActive: async () => false,
}));
vi.mock("../server/amazon", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lwaToken: mocks.lwa,
}));
import { privateAmazonRouter } from "../server/amazon-private-routes";
import { encryptToken } from "../server/crypto";
import { createHash } from "node:crypto";
import { LwaError } from "../server/amazon";
let server: Server, base: string;
const user = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
beforeAll(async () => {
  for (const [k, v] of Object.entries({
    SELLERPIECE_STAGING: "true",
    SUPABASE_URL: "https://cmveqcqjfhwlpcgwqhks.supabase.co",
    AMAZON_PRIVATE_READ_ENABLED: "true",
    AMAZON_PRIVATE_OWNER_USER_ID: user,
    AMAZON_PRIVATE_TENANT_ID: tenant,
    AMAZON_PRIVATE_SELLER_ID: "OWNERSELLER",
    AMAZON_PRIVATE_MARKETPLACE: "IN",
    AMAZON_LWA_CLIENT_ID: "test-client",
    AMAZON_LWA_CLIENT_SECRET: "test-secret",
    AMAZON_SP_REFRESH_TOKEN: "test-refresh",
    TOKEN_ENCRYPTION_KEY: "a".repeat(64),
  }))
    vi.stubEnv(k, v);
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    res.locals.identity = {
      userId: req.get("x-test-user") ?? user,
      tenantId: req.get("x-test-tenant") ?? tenant,
      role: req.get("x-test-role") ?? "owner",
    };
    next();
  });
  app.use(privateAmazonRouter);
  app.use(
    (
      e: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(e.status ?? 400).json({ error: e.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.lwa.mockReset();
  mocks.from.mockReset();
});
it("rediscovers an older paused private import without a mixed-job receipt limit", async () => {
  const job = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    contains: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: job }, error: null }),
  };
  for (const method of ["select", "eq", "contains", "order", "limit"] as const)
    query[method].mockReturnValue(query);
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockResolvedValue({
    data: { id: job, status: "running", phase: "orders", pages: 2 },
    error: null,
  });
  const response = await fetch(base + "/sync/latest");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: job, pages: 2 });
  expect(mocks.from).toHaveBeenCalledWith("sync_jobs");
  expect(query.eq).toHaveBeenCalledWith("tenant_id", tenant);
  expect(query.contains).toHaveBeenCalledWith("checkpoint", { version: "r40a" });
  expect(query.limit).toHaveBeenCalledWith(1);
  expect(mocks.rpc).toHaveBeenCalledWith("r40_amazon_read", expect.objectContaining({
    p_action: "status", p_job: job, p_tenant: tenant, p_actor: user,
  }));
  const priorCalls = mocks.from.mock.calls.length;
  expect((await fetch(base + "/sync/latest", { headers: { "x-test-tenant": "foreign" } })).status).toBe(403);
  expect(mocks.from).toHaveBeenCalledTimes(priorCalls);
});
async function post(
  path: string,
  body: unknown = {},
  headers: Record<string, string> = {},
) {
  return fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
it("denies foreign owners, tenant overrides and admins before any Amazon access", async () => {
  for (const h of [
    { "x-test-user": "foreign" },
    { "x-test-tenant": "foreign" },
    { "x-test-role": "admin" },
  ] as Record<string, string>[])
    expect((await post("/connect", {}, h)).status).toBe(403);
  expect((await post("/connect", { tenantId: tenant })).status).toBe(400);
  expect(mocks.lwa).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("persists only encrypted credentials after a real-shaped exact seller GET succeeds", async () => {
  mocks.lwa.mockResolvedValue({ access_token: "test-access" });
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  const nativeFetch = globalThis.fetch,
    seen: RequestInit[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: URL | RequestInfo, options?: RequestInit) => {
      if (
        String(input).startsWith("https://sellingpartnerapi-eu.amazon.com/")
      ) {
        seen.push(options ?? {});
        expect(String(input)).toContain("/items/OWNERSELLER");
        return new Response('{"items":[]}');
      }
      return nativeFetch(input, options);
    },
  );
  try {
    const response = await post("/connect");
    expect(response.status).toBe(200);
    expect((await response.json()).readVerified).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe("GET");
    const saved = mocks.rpc.mock.calls.find(
      (call) => call[0] === "store_credential",
    );
    expect(saved).toBeDefined();
    expect(saved![1].p_token).not.toContain("test-refresh");
  } finally {
    vi.stubGlobal("fetch", nativeFetch);
  }
});
it("persists a throttled LWA retry without counting an SP-API read that never happened", async () => {
  const job = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  mocks.lwa.mockRejectedValue(
    new LwaError(
      429,
      "AMAZON_THROTTLED",
      "Amazon token exchange throttled",
      12000,
    ),
  );
  mocks.rpc.mockImplementation(
    async (name: string, args: Record<string, unknown>) => {
      if (name === "r40_amazon_connection") return { error: null, data: null };
      if (args.p_action === "claim")
        return {
          error: null,
          data: {
            id: job,
            phase: "listings",
            lease: user,
            failures: 0,
            binding: {
              sellerId: "OWNERSELLER",
              marketplace: "IN",
              start: "2026-10-01",
              end: "2026-10-02",
              revision: createHash("sha256")
                .update(
                  JSON.stringify([
                    "OWNERSELLER",
                    "IN",
                    "test-refresh",
                    "test-client",
                  ]),
                )
                .digest("hex"),
            },
          },
        };
      return { error: null, data: { id: job, status: "running" } };
    },
  );
  expect((await post(`/sync/${job}/step`)).status).toBe(200);
  const retry = mocks.rpc.mock.calls.find(
    (call) => call[1].p_action === "retry",
  );
  expect(retry).toBeDefined();
  expect(retry![1].p_data).toMatchObject({ throttled: true, apiCalls: 0 });
  expect(retry![1].p_data.retryAfterMs).toBeGreaterThanOrEqual(12000);
});
it("rejects a stale stored connection after private configuration rotation", async () => {
  mocks.rpc
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValue({
      error: null,
      data: [
        {
          encrypted_token: encryptToken("old-refresh", "a".repeat(64)),
          seller_id: "OWNERSELLER",
          marketplace: "IN",
          region: "EU",
        },
      ],
    });
  const response = await post("/sync", {
    start: "2026-10-01",
    end: "2026-10-02",
  });
  expect(response.status).toBe(409);
  expect(mocks.lwa).not.toHaveBeenCalled();
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
});
it("rejects an eight-day first canary before creating an import", async () => {
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "r40_amazon_connection") return { data: null, error: null };
    if (name === "read_credential")
      return {
        data: [{ encrypted_token: encryptToken("test-refresh", "a".repeat(64)), seller_id: "OWNERSELLER", marketplace: "IN", region: "EU" }],
        error: null,
      };
    return { data: { id: "unexpected-import" }, error: null };
  });
  const response = await post("/sync", { start: "2026-10-01", end: "2026-10-08" });
  expect(response.status).toBe(400);
  expect((await response.json()).error).toMatch(/seven completed days/);
  expect(mocks.rpc.mock.calls.some((call) => call[0] === "r40_amazon_read")).toBe(false);
});
