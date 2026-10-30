import { z } from "zod";
import { marketplaces, type Region } from "./amazon";
import { limitedResponseBody } from "./amazon-schemas";

/** This configuration is server-only. It grants no public-app or write authority. */
export function privateAmazonConfig(env: NodeJS.ProcessEnv = process.env) {
  const input = z
    .object({
      SELLERPIECE_STAGING: z.literal("true"),
      SUPABASE_URL: z.literal("https://cmveqcqjfhwlpcgwqhks.supabase.co"),
      AMAZON_PRIVATE_READ_ENABLED: z.literal("true"),
      AMAZON_PRIVATE_OWNER_USER_ID: z.uuid(),
      AMAZON_PRIVATE_TENANT_ID: z.uuid(),
      AMAZON_PRIVATE_SELLER_ID: z.string().regex(/^[A-Z0-9]{5,32}$/),
      AMAZON_PRIVATE_MARKETPLACE: z.enum(["IN", "US"]),
      AMAZON_LWA_CLIENT_ID: z.string().min(1),
      AMAZON_LWA_CLIENT_SECRET: z.string().min(1),
      AMAZON_SP_REFRESH_TOKEN: z.string().min(1),
    })
    .safeParse(env);
  if (!input.success)
    throw Object.assign(
      new Error("Owner private Amazon read connection is not configured"),
      { status: 503 },
    );
  const v = input.data;
  return {
    userId: v.AMAZON_PRIVATE_OWNER_USER_ID,
    tenantId: v.AMAZON_PRIVATE_TENANT_ID,
    sellerId: v.AMAZON_PRIVATE_SELLER_ID,
    marketplace: v.AMAZON_PRIVATE_MARKETPLACE,
    refreshToken: v.AMAZON_SP_REFRESH_TOKEN,
    region: marketplaces[v.AMAZON_PRIVATE_MARKETPLACE].region,
  };
}
export function requirePrivateOwner(identity: {
  userId: string;
  tenantId: string;
  role: string;
}) {
  const config = privateAmazonConfig();
  if (
    identity.role !== "owner" ||
    identity.userId !== config.userId ||
    identity.tenantId !== config.tenantId
  )
    throw Object.assign(
      new Error(
        "This private connection is restricted to its configured owner workspace",
      ),
      { status: 403 },
    );
  return config;
}
/** Operator-selected exact owner/workspace; no Amazon credential is required to open setup. */
export function requirePrivateBinding(identity: {
  userId: string;
  tenantId: string;
  role: string;
}) {
  const env = z
    .object({
      SELLERPIECE_STAGING: z.literal("true"),
      SUPABASE_URL: z.literal("https://cmveqcqjfhwlpcgwqhks.supabase.co"),
      AMAZON_PRIVATE_READ_ENABLED: z.literal("true"),
      AMAZON_PRIVATE_OWNER_USER_ID: z.uuid(),
      AMAZON_PRIVATE_TENANT_ID: z.uuid(),
    })
    .safeParse(process.env);
  if (!env.success)
    throw Object.assign(
      new Error("Private connection setup is pending operator configuration."),
      { status: 503 },
    );
  if (
    identity.role !== "owner" ||
    identity.userId !== env.data.AMAZON_PRIVATE_OWNER_USER_ID ||
    identity.tenantId !== env.data.AMAZON_PRIVATE_TENANT_ID
  )
    throw Object.assign(
      new Error(
        "This private connection is restricted to its configured owner workspace",
      ),
      { status: 403 },
    );
  return { userId: identity.userId, tenantId: identity.tenantId };
}
export class AmazonReadError extends Error {
  constructor(
    public statusCode: number,
    public retryAfterMs: number,
  ) {
    super(
      statusCode === 429
        ? "Amazon read throttled"
        : `Amazon read failed (${statusCode})`,
    );
  }
}
export function readRetryDelay(
  phase: string,
  attempt: number,
  providerDelay = 0,
) {
  return Math.max(
    phase === "orders" ? 180000 : phase === "finances" ? 2000 : 1000,
    providerDelay,
    Math.min(300000, 5000 * 2 ** Math.min(6, Math.max(0, attempt))),
  );
}
const hosts: Record<Region, string> = {
  NA: "https://sellingpartnerapi-na.amazon.com",
  EU: "https://sellingpartnerapi-eu.amazon.com",
  FE: "https://sellingpartnerapi-fe.amazon.com",
};
/** One bounded request. Retries are persisted by the caller, never an unbounded serverless sleep. */
export class AmazonReadClient {
  constructor(
    private region: Region,
    private token: string,
    private fetcher: typeof fetch = fetch,
  ) {}
  async get(path: string, query: Record<string, string>) {
    if (
      !/^\/(?:sellers\/v1\/marketplaceParticipations|orders\/2026-01-01\/orders|finances\/2024-06-19\/transactions|fba\/inventory\/v1\/summaries|listings\/2021-08-01\/items\/[A-Z0-9]{5,32})$/.test(
        path,
      )
    )
      throw new Error("Invalid Amazon read endpoint");
    const url = new URL(path, hosts[this.region]);
    Object.entries(query).forEach(([k, v]) => url.searchParams.set(k, v));
    const response = await this.fetcher(url, {
      method: "GET",
      headers: {
        "x-amz-access-token": this.token,
        "x-amz-date": new Date().toISOString().replace(/[:-]|\.\d{3}/g, ""),
        "User-Agent": "SellerPiece/1.0 (Language=TypeScript)",
      },
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!response.ok) {
      const retry = response.headers.get("retry-after");
      const retryMs =
        retry && /^\d+(\.\d+)?$/.test(retry)
          ? Number(retry) * 1000
          : retry
            ? Date.parse(retry) - Date.now()
            : 0;
      throw new AmazonReadError(
        response.status,
        Math.min(
          86400000,
          Math.max(1000, Number.isFinite(retryMs) ? retryMs : 1000),
        ),
      );
    }
    const data: unknown = JSON.parse(
      (await limitedResponseBody(response, 2 * 1024 * 1024)).toString("utf8"),
    );
    const rate = Number(response.headers.get("x-amzn-RateLimit-Limit"));
    return {
      data,
      requestId: response.headers.get("x-amzn-requestid"),
      intervalMs: rate > 0 ? Math.min(86400000, Math.ceil(1000 / rate)) : 0,
    };
  }
}
