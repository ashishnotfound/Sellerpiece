import type { FinancialEvent, Currency } from "../src/domain/types";
import { z } from "zod";
import { limitedResponseBody } from "./amazon-schemas";
export type Region = "NA" | "EU" | "FE";
export const marketplaces = {
  IN: {
    id: "A21TJRUUN4KGV",
    region: "EU" as Region,
    currency: "INR" as Currency,
    consent: "https://sellercentral.amazon.in",
  },
  US: {
    id: "ATVPDKIKX0DER",
    region: "NA" as Region,
    currency: "USD" as Currency,
    consent: "https://sellercentral.amazon.com",
  },
};
/** India has a fixed UTC+05:30 business day; date-only source values stay dates. */
export function marketplaceBusinessDate(value: string, marketplace: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const offset = marketplace === "IN" ? 330 * 60000 : 0;
  return new Date(Date.parse(value) + offset).toISOString().slice(0, 10);
}
export function marketplaceDayWindow(
  start: string,
  end: string,
  marketplace: "IN" | "US",
) {
  const offset = marketplace === "IN" ? "+05:30" : "Z";
  return {
    after: new Date(`${start}T00:00:00${offset}`).toISOString(),
    before: new Date(`${end}T23:59:59.999${offset}`).toISOString(),
  };
}
const spHosts = {
  NA: "https://sellingpartnerapi-na.amazon.com",
  EU: "https://sellingpartnerapi-eu.amazon.com",
  FE: "https://sellingpartnerapi-fe.amazon.com",
};
const adsHosts = {
  NA: "https://advertising-api.amazon.com",
  EU: "https://advertising-api-eu.amazon.com",
  FE: "https://advertising-api-fe.amazon.com",
};
const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
export class AmazonClient {
  private nextRequest = 0;
  constructor(
    private provider: "sp" | "ads",
    private region: Region,
    private accessToken: string,
    private clientId: string,
    private profileId?: string,
    private fetcher: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<void> = wait,
  ) {}
  async request<T = Record<string, unknown>>(
    path: string,
    query: Record<string, string> = {},
    options: RequestInit = {},
    retrySafe = true,
  ): Promise<T> {
    if (
      !path.startsWith("/") ||
      path.startsWith("//") ||
      path.includes("..") ||
      /[:\\]/.test(path)
    )
      throw new Error("Invalid API path");
    const url = new URL(
      path,
      (this.provider === "sp" ? spHosts : adsHosts)[this.region],
    );
    for (const [key, value] of Object.entries(query))
      url.searchParams.set(key, value);
    const headers = new Headers(options.headers);
    if (this.provider === "sp")
      headers.set("x-amz-access-token", this.accessToken);
    else {
      headers.set("Authorization", `Bearer ${this.accessToken}`);
      headers.set("Amazon-Advertising-API-ClientId", this.clientId);
      if (this.profileId)
        headers.set("Amazon-Advertising-API-Scope", this.profileId);
    }
    headers.set(
      "User-Agent",
      "Ledgerboard/0.1 (Language=TypeScript; Platform=Node)",
    );
    if (this.provider === "sp")
      headers.set(
        "x-amz-date",
        new Date().toISOString().replace(/[:-]|\.\d{3}/g, ""),
      );
    for (let attempt = 0; attempt < (retrySafe ? 5 : 1); attempt++) {
      const remaining = this.nextRequest - Date.now();
      if (remaining > 0) await this.sleep(remaining);
      const response = await this.fetcher(url, {
        ...options,
        headers,
        signal: AbortSignal.timeout(30000),
      });
      const rate = Number(response.headers.get("x-amzn-RateLimit-Limit"));
      if (rate > 0) this.nextRequest = Date.now() + Math.ceil(1000 / rate);
      if (response.ok) return (await response.json()) as T;
      if (
        !retrySafe ||
        ![429, 500, 502, 503, 504].includes(response.status) ||
        attempt === 4
      )
        throw Object.assign(new Error(`Amazon API ${response.status}`), {
          statusCode: response.status,
        });
      const retry = response.headers.get("retry-after");
      const retryMs =
        retry === null
          ? 0
          : /^\d+(\.\d+)?$/.test(retry)
            ? Number(retry) * 1000
            : Math.max(0, Date.parse(retry) - Date.now());
      await this.sleep(
        Math.max(
          retryMs,
          Math.min(30000, 1000 * 2 ** attempt) +
            Math.floor(Math.random() * 300),
        ),
      );
    }
    throw new Error("Amazon retry budget exhausted");
  }
}
export class LwaError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterMs = 1000,
  ) {
    super(message);
  }
}
export async function lwaToken(
  provider: "sp" | "ads",
  grant: { code: string; redirectUri: string } | { refreshToken: string },
  fetcher: typeof fetch = fetch,
  credentials?: { clientId: string; clientSecret: string },
) {
  const clientId =
    credentials?.clientId ??
    process.env[
      provider === "sp" ? "AMAZON_LWA_CLIENT_ID" : "AMAZON_ADS_CLIENT_ID"
    ];
  const secret =
    credentials?.clientSecret ??
    process.env[
      provider === "sp"
        ? "AMAZON_LWA_CLIENT_SECRET"
        : "AMAZON_ADS_CLIENT_SECRET"
    ];
  if (!clientId || !secret)
    throw new Error("Amazon application credentials are not configured");
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: secret,
    ...("code" in grant
      ? {
          grant_type: "authorization_code",
          code: grant.code,
          redirect_uri: grant.redirectUri,
        }
      : { grant_type: "refresh_token", refresh_token: grant.refreshToken }),
  });
  const response = await fetcher("https://api.amazon.com/auth/o2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  if (!response.ok) {
    // Inspect only the documented error discriminator. Never retain/echo descriptions.
    let code: unknown;
    try {
      const text = (await limitedResponseBody(response, 8192)).toString("utf8");
      code = JSON.parse(text).error;
    } catch {
      /* safe fallback */
    }
    if (code === "invalid_client" || code === "unauthorized_client")
      throw new LwaError(
        400,
        "AMAZON_INVALID_CLIENT",
        "Amazon rejected the LWA client ID or client secret.",
      );
    if (code === "invalid_grant")
      throw new LwaError(
        400,
        "AMAZON_TOKEN_REVOKED",
        "The refresh token is invalid, revoked or belongs to another application. Self-authorize the private application again.",
      );
    throw new LwaError(
      response.status === 429 ? 429 : 503,
      response.status === 429 ? "AMAZON_THROTTLED" : "AMAZON_TEMPORARY_FAILURE",
      "Amazon token exchange could not finish. Try again later.",
      Math.min(
        86400000,
        Math.max(
          1000,
          (Number(response.headers.get("retry-after")) || 1) * 1000,
        ),
      ),
    );
  }
  const data = z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().optional(),
      expires_in: z.number().positive(),
    })
    .parse(
      JSON.parse((await limitedResponseBody(response, 16384)).toString("utf8")),
    );
  if (!data.access_token) throw new Error("Amazon returned no access token");
  return data;
}
export function decimalMinor(value: string | number) {
  const text = String(value);
  if (!/^-?\d+(\.\d{1,2})?$/.test(text))
    throw new Error("Unsupported decimal money amount");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const amount =
    Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) *
    (text.startsWith("-") ? -1 : 1);
  if (!Number.isSafeInteger(amount)) throw new Error("Money amount overflow");
  return amount;
}
type AmazonMoney = { currencyAmount: number | string; currencyCode: string };
type Breakdown = {
  breakdownType: string;
  breakdownAmount?: AmazonMoney;
  breakdowns?: Breakdown[];
};
export type Transaction = {
  transactionId: string;
  transactionType: string;
  postedDate: string;
  totalAmount: AmazonMoney;
  relatedIdentifiers?: {
    relatedIdentifierName: string;
    relatedIdentifierValue: string;
  }[];
  breakdowns?: Breakdown[];
  items?: {
    breakdowns?: Breakdown[];
    contexts?: { contextType: string; sku?: string }[];
  }[];
};
const amazonMoneySchema = z.object({
  currencyAmount: z.union([z.string(), z.number()]),
  currencyCode: z.enum(["INR", "USD"]),
});
const breakdownSchema: z.ZodType<Breakdown> = z.lazy(() =>
  z
    .object({
      breakdownType: z.string().min(1),
      breakdownAmount: amazonMoneySchema.optional(),
      breakdowns: z.array(breakdownSchema).optional(),
    })
    .passthrough(),
);
const transactionSchema: z.ZodType<Transaction> = z
  .object({
    transactionId: z.string().min(1),
    transactionType: z.string().min(1),
    postedDate: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
    totalAmount: amazonMoneySchema,
    relatedIdentifiers: z
      .array(
        z.object({
          relatedIdentifierName: z.string(),
          relatedIdentifierValue: z.string(),
        }),
      )
      .optional(),
    breakdowns: z.array(breakdownSchema).optional(),
    items: z
      .array(
        z
          .object({
            breakdowns: z.array(breakdownSchema).optional(),
            contexts: z
              .array(
                z.object({
                  contextType: z.string(),
                  sku: z.string().optional(),
                }),
              )
              .optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();
export function normalizeTransaction(
  rawTransaction: Transaction,
  tenantId: string,
  marketplace: string,
) {
  const transaction = transactionSchema.parse(rawTransaction);
  const events: FinancialEvent[] = [];
  const unknown: { path: string; amount: AmazonMoney | undefined }[] = [];
  const orderId = transaction.relatedIdentifiers?.find(
    (i) => i.relatedIdentifierName === "ORDER_ID",
  )?.relatedIdentifierValue;
  const refund = /refund/i.test(transaction.transactionType);
  let leafTotal = 0n;
  function visit(
    nodes: Breakdown[],
    prefix: string,
    productId?: string,
    depth = 0,
  ) {
    if (depth > 20)
      throw new Error("Financial breakdown nesting exceeds review limit");
    nodes.forEach((node, index) => {
      const path = `${prefix}/${index}:${node.breakdownType}`;
      if (node.breakdowns?.length) {
        visit(node.breakdowns, path, productId, depth + 1);
        return;
      }
      const label = node.breakdownType.toLowerCase().replace(/[^a-z]/g, "");
      if (node.breakdownAmount) {
        if (
          node.breakdownAmount.currencyCode !==
          transaction.totalAmount.currencyCode
        )
          throw new Error("Mixed currencies in a financial transaction");
        leafTotal += BigInt(decimalMinor(node.breakdownAmount.currencyAmount));
      }
      let kind: FinancialEvent["kind"] | null = null;
      let cost = false;
      if (/tax|vat|gst|tcs|tds|advertis/.test(label)) {
        // Recoverability and ad billing attribution need review before profit recognition.
      } else if (
        ["principal", "principle", "productcharges", "itemprice"].includes(
          label,
        )
      )
        kind = refund ? "refund" : "sale";
      else if (
        [
          "promotion",
          "promotions",
          "promotionalrebate",
          "promotionaldiscount",
        ].includes(label)
      ) {
        kind = "discount";
        cost = true;
      } else if (
        label.endsWith("fee") ||
        label.endsWith("fees") ||
        label === "commission"
      ) {
        kind = "fees";
        cost = true;
      } else if (["shipping", "shippingcharge"].includes(label))
        kind = refund ? "refund" : "sale";
      else if (["reimbursement", "reimbursements"].includes(label))
        kind = "reimbursement";
      // Tax collection, withholding, transfers, and unknown charge semantics require reconciliation.
      if (!kind || !node.breakdownAmount) {
        unknown.push({ path, amount: node.breakdownAmount });
        return;
      }
      const currency = node.breakdownAmount.currencyCode;
      if (currency !== "INR" && currency !== "USD")
        throw new Error("Unsupported currency requires explicit FX policy");
      let amount = decimalMinor(node.breakdownAmount.currencyAmount);
      if (cost) amount = -amount;
      else if (refund) amount = -amount;
      const componentKey = orderId
        ? `${orderId}:${productId ?? "unallocated"}:${kind}`
        : `${transaction.transactionId}:${kind}`;
      events.push({
        id: transaction.transactionId + path,
        tenantId,
        marketplace,
        currency,
        date: marketplaceBusinessDate(transaction.postedDate, marketplace),
        kind,
        amount,
        status: "actual",
        componentKey,
        source: "amazon-finances",
        orderId,
        productId,
      });
    });
  }
  if (transaction.items?.length) {
    transaction.items.forEach((item, index) => {
      const sku = item.contexts?.find(
        (c) => c.contextType === "ProductContext",
      )?.sku;
      visit(
        item.breakdowns ?? [],
        `item:${index}`,
        sku ? `${marketplace}:${sku}` : undefined,
      );
    });
    // Do not also add aggregate transaction breakdowns; preserve the raw transaction for review.
  } else visit(transaction.breakdowns ?? [], "transaction");
  if (orderId && events.some((e) => !e.productId))
    unknown.push({ path: "unallocated-product-context", amount: undefined });
  const delta =
    BigInt(decimalMinor(transaction.totalAmount.currencyAmount)) - leafTotal;
  if (delta !== 0n)
    unknown.push({
      path: "transaction-total-unallocated",
      amount: {
        currencyAmount: String(Number(delta) / 100),
        currencyCode: transaction.totalAmount.currencyCode,
      },
    });
  return { events, unknown };
}
