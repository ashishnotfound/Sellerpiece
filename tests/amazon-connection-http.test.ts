import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  lwa: vi.fn(),
  password: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("../server/supabase", () => ({
  serviceClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("../server/sessions", () => ({
  publicClient: () => ({
    auth: { signInWithPassword: mocks.password, signOut: mocks.signOut },
  }),
}));
vi.mock("../server/automation-authority", () => ({
  normalizedActive: async () => false,
}));
vi.mock("../server/amazon", async (original) => ({
  ...(await original<object>()),
  lwaToken: mocks.lwa,
}));
import { privateAmazonRouter } from "../server/amazon-private-routes";
import { LwaError } from "../server/amazon";
import { openConnection } from "../server/amazon-connection";
const user = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  revision = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const credentials = {
  clientId: "amzn1.application-oa2-client.synthetic",
  clientSecret: "synthetic-secret-only",
  refreshToken: "synthetic-refresh-only",
  sellerId: "OWNERSELLER",
  marketplace: "IN",
};
let server: Server, base: string;
let connected = false,
  amazonStatus = 200,
  wrongMarketplace = false;
let stored: Record<string, unknown> | undefined;
beforeAll(async () => {
  for (const [key, value] of Object.entries({
    SELLERPIECE_STAGING: "true",
    SUPABASE_URL: "https://cmveqcqjfhwlpcgwqhks.supabase.co",
    AMAZON_PRIVATE_READ_ENABLED: "true",
    AMAZON_PRIVATE_OWNER_USER_ID: user,
    AMAZON_PRIVATE_TENANT_ID: tenant,
    TOKEN_ENCRYPTION_KEY: "a".repeat(64),
    APP_URL: "https://sellerpiece.example.test",
  }))
    vi.stubEnv(key, value);
  const native = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      if (
        String(input).startsWith("https://sellingpartnerapi-eu.amazon.com/")
      ) {
        expect(init?.method).toBe("GET");
        expect(String(input)).toContain("/items/OWNERSELLER");
        return new Response(
          JSON.stringify(
            amazonStatus === 200
              ? {
                  items: [
                    {
                      sku: "SKU",
                      summaries: [
                        {
                          marketplaceId: wrongMarketplace
                            ? "WRONG"
                            : "A21TJRUUN4KGV",
                        },
                      ],
                    },
                  ],
                }
              : { error: credentials.clientSecret },
          ),
          { status: amazonStatus, headers: { "retry-after": "3" } },
        );
      }
      return native(input, init);
    },
  );
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    if (req.get("x-unauthenticated"))
      return res.status(401).json({ error: "Sign in" });
    Object.defineProperty(req, "secure", {
      value: req.get("x-insecure") !== "yes",
    });
    res.locals.identity = {
      userId: req.get("x-user") ?? user,
      tenantId: req.get("x-tenant") ?? tenant,
      role: req.get("x-role") ?? "owner",
      email: "owner@example.test",
    };
    next();
  });
  app.use(privateAmazonRouter);
  app.use(
    (
      error: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(error.status ?? 500).json({ error: error.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  connected = false;
  amazonStatus = 200;
  wrongMarketplace = false;
  stored = undefined;
  mocks.rpc.mockReset();
  mocks.lwa.mockReset();
  mocks.password.mockReset();
  mocks.signOut.mockReset();
  mocks.lwa.mockResolvedValue({ access_token: "synthetic-access-only" });
  mocks.password.mockResolvedValue({
    data: { user: { id: user, email_confirmed_at: "2026-10-30" }, session: {} },
    error: null,
  });
  mocks.rpc.mockImplementation(
    async (name: string, args: Record<string, unknown>) => {
      if (name !== "r40_amazon_connection") throw new Error("Unexpected RPC");
      if (args.p_action === "save") {
        stored = args.p_data as Record<string, unknown>;
        connected = true;
      }
      if (args.p_action === "disconnect") connected = false;
      return {
        error: null,
        data: {
          allowed: true,
          revision: stored?.revision ?? revision,
          connected,
          encrypted_token: stored?.encryptedToken,
          seller_id: credentials.sellerId,
          marketplace: "IN",
          verified_at: "2026-10-30",
        },
      };
    },
  );
});
const post = (
  path: string,
  body: unknown = credentials,
  headers: Record<string, string> = {},
) =>
  fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://sellerpiece.example.test",
      ...headers,
    },
    body: JSON.stringify(body),
  });
it("rejects anonymous, wrong owner, foreign tenant, admin, HTTP and foreign origin before Amazon", async () => {
  const cases: Record<string, string>[] = [
    { "x-unauthenticated": "yes" },
    { "x-user": "foreign" },
    { "x-tenant": "foreign" },
    { "x-role": "admin" },
    { "x-insecure": "yes" },
    { Origin: "https://foreign.test" },
  ];
  for (const headers of cases)
    expect([401, 403]).toContain(
      (await post("/credentials", credentials, headers)).status,
    );
  expect(mocks.lwa).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("validates malformed input and rejects a client-supplied workspace", async () => {
  for (const input of [
    { ...credentials, tenantId: tenant },
    { ...credentials, refreshToken: "" },
    { ...credentials, marketplace: "DE" },
  ])
    expect((await post("/credentials", input)).status).toBe(400);
  expect(mocks.lwa).not.toHaveBeenCalled();
});
it("verifies exact seller read, encrypts all credentials, and never returns them", async () => {
  const response = await post("/credentials");
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).toContain('"readVerified":true');
  for (const value of [credentials.clientSecret, credentials.refreshToken])
    expect(text).not.toContain(value);
  expect(stored).toBeDefined();
  expect(
    openConnection(
      stored!.encryptedToken as string,
      { userId: user, tenantId: tenant },
      stored!.revision as string,
      "a".repeat(64),
    ),
  ).toEqual(credentials);
  const status = await fetch(base + "/status");
  const body = await status.text();
  expect(status.headers.get("cache-control")).toBe("no-store");
  for (const key of [
    "encrypted_token",
    "clientSecret",
    "refreshToken",
    credentials.sellerId,
  ])
    expect(body).not.toContain(key);
});
it("does not save revoked tokens, mismatched marketplaces, permission errors or throttled checks", async () => {
  mocks.lwa.mockRejectedValueOnce(
    new LwaError(400, "AMAZON_TOKEN_REVOKED", "Refresh token revoked"),
  );
  expect((await (await post("/credentials")).json()).code).toBe(
    "AMAZON_TOKEN_REVOKED",
  );
  for (const status of [403, 429, 503]) {
    amazonStatus = status;
    const response = await post("/credentials");
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain(credentials.clientSecret);
  }
  amazonStatus = 200;
  wrongMarketplace = true;
  expect((await post("/credentials")).status).toBe(409);
  expect(stored).toBeUndefined();
});
it("requires explicit confirmation and password step-up for replacement and disconnect", async () => {
  connected = true;
  expect((await post("/credentials")).status).toBe(409);
  expect(
    (await post("/credentials", { ...credentials, confirm: true })).status,
  ).toBe(403);
  mocks.password.mockResolvedValueOnce({
    data: { user: null, session: null },
    error: {},
  });
  expect(
    (
      await post("/credentials", {
        ...credentials,
        confirm: true,
        password: "synthetic-password-only",
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await post("/credentials", {
        ...credentials,
        confirm: true,
        password: "synthetic-password-only",
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await post("/disconnect", {
        confirm: true,
        password: "synthetic-password-only",
      })
    ).status,
  ).toBe(200);
  expect(connected).toBe(false);
  expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
});
