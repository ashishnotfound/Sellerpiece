import { afterEach, expect, it, vi } from "vitest";
import {
  privateAmazonConfig,
  requirePrivateOwner,
  AmazonReadClient,
  readRetryDelay,
} from "../server/amazon-private";
afterEach(() => vi.unstubAllEnvs());
it("honors Orders operation limits and persisted bounded retry backoff", () => {
  expect(readRetryDelay("orders", 0)).toBe(180000);
  expect(readRetryDelay("listings", 4)).toBe(80000);
  expect(readRetryDelay("finances", 0, 360000)).toBe(360000);
});
function configured() {
  vi.stubEnv("SELLERPIECE_STAGING", "true");
  vi.stubEnv("SUPABASE_URL", "https://cmveqcqjfhwlpcgwqhks.supabase.co");
  for (const [k, v] of Object.entries({
    AMAZON_PRIVATE_READ_ENABLED: "true",
    AMAZON_PRIVATE_OWNER_USER_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    AMAZON_PRIVATE_TENANT_ID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    AMAZON_PRIVATE_SELLER_ID: "OWNERSELLER",
    AMAZON_PRIVATE_MARKETPLACE: "IN",
    AMAZON_LWA_CLIENT_ID: "client",
    AMAZON_LWA_CLIENT_SECRET: "test-only-secret",
    AMAZON_SP_REFRESH_TOKEN: "test-only-refresh",
  }))
    vi.stubEnv(k, v);
}
it("requires complete explicit private configuration and the exact authenticated owner workspace", () => {
  expect(() => privateAmazonConfig()).toThrow(/not configured/);
  configured();
  const c = privateAmazonConfig();
  expect(c.marketplace).toBe("IN");
  expect(() =>
    requirePrivateOwner({
      userId: c.userId,
      tenantId: c.tenantId,
      role: "owner",
    }),
  ).not.toThrow();
  for (const patch of [
    { userId: "foreign" },
    { tenantId: "foreign" },
    { role: "admin" },
    { role: "viewer" },
  ])
    expect(() =>
      requirePrivateOwner({
        userId: c.userId,
        tenantId: c.tenantId,
        role: "owner",
        ...patch,
      }),
    ).toThrow(/owner/);
  vi.stubEnv("AMAZON_PRIVATE_MARKETPLACE", "DE");
  expect(() => privateAmazonConfig()).toThrow();
});
it("only permits fixed SP-API GET endpoints, never caller URLs or marketplace writes", async () => {
  const fetched = vi.fn(async () => new Response("{}"));
  const client = new AmazonReadClient("EU", "test-only-access", fetched);
  for (const path of [
    "https://evil.test/",
    "//evil.test",
    "/feeds/2021-06-30/feeds",
    "/listings/2021-08-01/items/SELLER/sku",
    "/orders/../tokens",
  ])
    await expect(client.get(path, {})).rejects.toThrow(/read endpoint/);
  expect(fetched).not.toHaveBeenCalled();
  await client.get("/orders/2026-01-01/orders", { marketplaceIds: "test" });
  const [url, options] = fetched.mock.calls[0] as unknown as [URL, RequestInit];
  expect(url.origin).toBe("https://sellingpartnerapi-eu.amazon.com");
  expect(options.method).toBe("GET");
  expect(new Headers(options.headers).get("x-amz-date")).toMatch(
    /^\d{8}T\d{6}Z$/,
  );
});
it("returns retry eligibility without sleeping or leaking provider response bodies", async () => {
  const fetched = vi.fn(
    async () =>
      new Response("secret provider data", {
        status: 429,
        headers: { "retry-after": "180" },
      }),
  );
  const client = new AmazonReadClient("EU", "test-only-access", fetched);
  await expect(
    client.get("/orders/2026-01-01/orders", {}),
  ).rejects.toMatchObject({
    statusCode: 429,
    retryAfterMs: 180000,
    message: "Amazon read throttled",
  });
  expect(fetched).toHaveBeenCalledTimes(1);
});
