import { z } from "zod";
import { encryptToken, decryptToken } from "./crypto";
import {
  AmazonReadError,
  privateAmazonConfig,
  requirePrivateBinding,
} from "./amazon-private";
import { serviceClient, type Identity } from "./supabase";
import { lwaToken, marketplaces, LwaError } from "./amazon";
import { AmazonReadClient } from "./amazon-private";

const secret = z.string().trim().min(12).max(8192).regex(/^\S+$/);
export const credentialInput = z
  .object({
    clientId: z
      .string()
      .trim()
      .min(12)
      .max(256)
      .regex(/^[a-zA-Z0-9._-]+$/),
    clientSecret: secret,
    refreshToken: secret,
    sellerId: z
      .string()
      .trim()
      .regex(/^[A-Z0-9]{5,32}$/),
    marketplace: z.enum(["IN", "US"]),
  })
  .strict();
export type Credentials = z.infer<typeof credentialInput>;
type Binding = { userId: string; tenantId: string };
export function sealConnection(
  credentials: Credentials,
  owner: Binding,
  revision: string,
  key: string,
) {
  return encryptToken(
    JSON.stringify({ version: 1, ...owner, revision, credentials }),
    key,
  );
}
export function openConnection(
  cipher: string,
  owner: Binding,
  revision: string,
  key: string,
): Credentials {
  const envelope = z
    .object({
      version: z.literal(1),
      userId: z.uuid(),
      tenantId: z.uuid(),
      revision: z.uuid(),
      credentials: credentialInput,
    })
    .strict()
    .parse(JSON.parse(decryptToken(cipher, key)));
  if (
    envelope.userId !== owner.userId ||
    envelope.tenantId !== owner.tenantId ||
    envelope.revision !== revision
  )
    throw new Error("Connection binding mismatch");
  return envelope.credentials;
}
export async function connectionRpc(
  id: Identity,
  action: string,
  data: unknown = {},
) {
  const r = await serviceClient().rpc("r40_amazon_connection", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
    p_action: action,
    p_data: data,
  });
  if (r.error)
    throw Object.assign(
      new Error("Connection changed or is unavailable. Refresh and try again."),
      { status: 409 },
    );
  return r.data as ConnectionRecord | null;
}
export type ConnectionRecord = {
  revision: string;
  connected: boolean;
  disconnected?: boolean;
  encrypted_token?: string;
  seller_id?: string;
  marketplace?: "IN" | "US";
  verified_at?: string;
  last_completed_sync?: string;
  allowed?: boolean;
};
export async function storedConnection(id: Identity) {
  requirePrivateBinding(id);
  return connectionRpc(id, "read");
}
export async function resolveConnection(id: Identity) {
  const owner = requirePrivateBinding(id),
    row = await storedConnection(id);
  if (row?.connected && row.encrypted_token) {
    const c = openConnection(
      row.encrypted_token,
      owner,
      row.revision,
      process.env.TOKEN_ENCRYPTION_KEY ?? "",
    );
    if (c.sellerId !== row.seller_id || c.marketplace !== row.marketplace)
      throw new Error("Connection metadata mismatch");
    return {
      ...owner,
      ...c,
      region: marketplaces[c.marketplace].region,
      revision: row.revision,
      connectionRevision: row.revision,
    };
  }
  // A disconnect tombstone prevents environment recovery from silently reconnecting.
  if (row?.disconnected)
    throw Object.assign(
      new Error("Connect your Amazon account before importing."),
      { status: 409 },
    );
  const c = privateAmazonConfig();
  return {
    ...c,
    clientId: process.env.AMAZON_LWA_CLIENT_ID!,
    clientSecret: process.env.AMAZON_LWA_CLIENT_SECRET!,
    revision: "",
    connectionRevision: undefined,
  };
}
export async function verifyCredentials(c: Credentials) {
  const token = await lwaToken(
    "sp",
    { refreshToken: c.refreshToken },
    fetch,
    c,
  );
  const client = new AmazonReadClient(
    marketplaces[c.marketplace].region,
    token.access_token,
  );
  // The seller-specific Listings request binds the submitted seller and marketplace.
  // Marketplace participation alone does not identify a seller.
  const result = await client.get(`/listings/2021-08-01/items/${c.sellerId}`, {
    marketplaceIds: marketplaces[c.marketplace].id,
    includedData: "summaries",
    pageSize: "1",
  });
  const body = z
    .object({
      items: z.array(
        z
          .object({
            sku: z.string(),
            summaries: z
              .array(z.object({ marketplaceId: z.string() }).passthrough())
              .optional(),
          })
          .passthrough(),
      ),
    })
    .parse(result.data);
  if (
    body.items.some((item) =>
      item.summaries?.some(
        (s) => s.marketplaceId !== marketplaces[c.marketplace].id,
      ),
    )
  )
    throw Object.assign(
      new Error("Seller/marketplace binding could not be verified."),
      { status: 409, code: "AMAZON_BINDING_MISMATCH" },
    );
  return { requestId: result.requestId };
}
export function connectionFailure(error: unknown) {
  if (error instanceof LwaError)
    return {
      status: error.status,
      code: error.code,
      error: error.message,
      ...(error.status === 429
        ? { retryAfter: Math.ceil(error.retryAfterMs / 1000) }
        : {}),
    };
  if (error instanceof AmazonReadError) {
    if (error.statusCode === 429)
      return {
        status: 429,
        code: "AMAZON_THROTTLED",
        error: "Amazon is throttling requests. Wait before trying again.",
        retryAfter: Math.ceil(error.retryAfterMs / 1000),
      };
    if ([401, 403].includes(error.statusCode))
      return {
        status: 403,
        code: "AMAZON_PERMISSION_REQUIRED",
        error:
          "Amazon denied this seller/marketplace read. Check the seller ID, private-app authorization and required Listings roles, then self-authorize again. Amazon does not distinguish missing roles from other access denials here.",
      };
    return {
      status: 503,
      code: "AMAZON_TEMPORARY_FAILURE",
      error: "Amazon could not complete verification. Try again later.",
    };
  }
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "AMAZON_BINDING_MISMATCH"
  )
    return {
      status: 409,
      code: "AMAZON_BINDING_MISMATCH",
      error: "The seller/marketplace response did not match this connection.",
    };
  return {
    status: 503,
    code: "CONNECTION_VERIFICATION_UNAVAILABLE",
    error:
      "Connection verification could not finish. Check server configuration or try again later.",
  };
}
