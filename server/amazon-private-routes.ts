import express from "express";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  requirePrivateOwner,
  privateAmazonConfig,
  AmazonReadClient,
  AmazonReadError,
  readRetryDelay,
  requirePrivateBinding,
} from "./amazon-private";
import {
  credentialInput,
  storedConnection,
  resolveConnection,
  connectionRpc,
  sealConnection,
  verifyCredentials,
  connectionFailure,
} from "./amazon-connection";
import { publicClient } from "./sessions";
import { lwaToken, marketplaces, marketplaceBusinessDate, marketplaceDayWindow, LwaError } from "./amazon";
import { encryptToken, decryptToken } from "./crypto";
import { serviceClient, type Identity } from "./supabase";
import { normalizedActive } from "./automation-authority";
import { readAmazonPage, nextPhase, type ReadRun } from "./amazon-read-page";
export const privateAmazonRouter = express.Router();
privateAmazonRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
const identity = (res: express.Response) => res.locals.identity as Identity;
const revision = (c: ReturnType<typeof privateAmazonConfig>) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        c.sellerId,
        c.marketplace,
        c.refreshToken,
        process.env.AMAZON_LWA_CLIENT_ID,
      ]),
    )
    .digest("hex");
async function rpc(
  id: Identity,
  action: string,
  job?: string,
  lease?: string,
  data: unknown = {},
) {
  const r = await serviceClient().rpc("r40_amazon_read", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
    p_action: action,
    p_job: job ?? null,
    p_lease: lease ?? null,
    p_data: data,
  });
  if (r.error)
    throw Object.assign(
      new Error(
        "Amazon import state changed or is unavailable; refresh status",
      ),
      { status: 409 },
    );
  return r.data;
}
async function readClient(
  config: ReturnType<typeof privateAmazonConfig> & {
    clientId?: string;
    clientSecret?: string;
  },
) {
  const token = await lwaToken(
    "sp",
    { refreshToken: config.refreshToken },
    fetch,
    config.clientId && config.clientSecret
      ? { clientId: config.clientId, clientSecret: config.clientSecret }
      : undefined,
  );
  return new AmazonReadClient(config.region, token.access_token);
}
function connectionMatches(
  row: unknown,
  config: ReturnType<typeof privateAmazonConfig>,
) {
  const parsed = z
    .object({
      encrypted_token: z.string(),
      seller_id: z.string(),
      marketplace: z.string(),
      region: z.string(),
    })
    .safeParse(row);
  if (!parsed.success) return false;
  try {
    return (
      decryptToken(
        parsed.data.encrypted_token,
        process.env.TOKEN_ENCRYPTION_KEY ?? "",
      ) === config.refreshToken &&
      parsed.data.seller_id === config.sellerId &&
      parsed.data.marketplace === config.marketplace &&
      parsed.data.region === config.region
    );
  } catch {
    return false;
  }
}
privateAmazonRouter.get("/status", async (_req, res) => {
  const id = identity(res);
  let config;
  try {
    config = requirePrivateBinding(id);
  } catch {
    return res.json({
      eligible: false,
      configured: false,
      connected: false,
      publicApplication: "pending_approval",
    });
  }
  const saved = await storedConnection(id);
  if (saved?.connected || saved?.disconnected)
    return res.json({
      eligible: true,
      configured: true,
      connected: saved.connected,
      revision: saved.revision,
      marketplace: saved.marketplace,
      seller: saved.seller_id ? "••••" + saved.seller_id.slice(-4) : null,
      verifiedAt: saved.verified_at,
      lastCompletedSync: saved.last_completed_sync,
      publicApplication: "pending_approval",
    });
  try {
    config = privateAmazonConfig();
  } catch {
    return res.json({
      eligible: true,
      configured: true,
      connected: false,
      publicApplication: "pending_approval",
    });
  }
  const r = await serviceClient().rpc("read_credential", {
    p_tenant: id.tenantId,
    p_provider: "sp",
  });
  if (r.error) throw r.error;
  const row = r.data?.[0];
  // A stored token is evidence only for the exact current server-side configuration.
  const matches = connectionMatches(row, config);
  res.json({
    eligible: true,
    configured: true,
    connected: matches,
    marketplace: config.marketplace,
    verifiedAt: matches ? row.updated_at : null,
    publicApplication: "pending_approval",
    notice:
      "Read-only private owner connection. Dataset permissions are qualified individually during sync.",
  });
});
function secureSubmission(req: express.Request) {
  const expected = process.env.APP_URL;
  if (
    !expected?.startsWith("https://") ||
    req.get("origin") !== expected ||
    req.get("sec-fetch-site") === "cross-site"
  )
    throw Object.assign(
      new Error(
        "Use the official HTTPS SellerPiece page to manage credentials.",
      ),
      { status: 403 },
    );
  // Vercel terminates TLS and sets this header. Outside Vercel require real TLS.
  if (
    !req.secure &&
    !(process.env.VERCEL === "1" && req.get("x-forwarded-proto") === "https")
  )
    throw Object.assign(
      new Error("HTTPS is required for credential submission."),
      { status: 403 },
    );
  if (Buffer.byteLength(JSON.stringify(req.body ?? {})) > 24576)
    throw Object.assign(new Error("Credential request is too large."), {
      status: 413,
    });
}
async function attempt(id: Identity) {
  const result = await connectionRpc(id, "attempt");
  if (!result?.allowed)
    throw Object.assign(
      new Error(
        "Too many connection attempts. Wait 15 minutes before trying again.",
      ),
      { status: 429 },
    );
  return result;
}
async function stepUp(id: Identity, password: string | undefined) {
  if (!password || !id.email)
    throw Object.assign(
      new Error("Confirm your SellerPiece password to change this connection."),
      { status: 403 },
    );
  const client = publicClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: id.email,
    password,
  });
  const valid =
    !error && data.user?.id === id.userId && !!data.user.email_confirmed_at;
  if (data.session) await client.auth.signOut({ scope: "local" });
  if (!valid)
    throw Object.assign(
      new Error(
        "Password confirmation failed. Sign in again or check your SellerPiece password.",
      ),
      { status: 403 },
    );
}
function safeFailure(res: express.Response, error: unknown) {
  const failure = connectionFailure(error);
  if ("retryAfter" in failure && failure.retryAfter)
    res.set("Retry-After", String(failure.retryAfter));
  return res.status(failure.status).json(failure);
}
privateAmazonRouter.post("/credentials", async (req, res) => {
  const id = identity(res),
    owner = requirePrivateBinding(id);
  secureSubmission(req);
  const parsed = credentialInput
    .extend({
      confirm: z.boolean().optional(),
      password: z.string().max(512).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({
      error:
        "Check the LWA credentials, seller ID and supported marketplace. All five fields are required.",
    });
  if (await normalizedActive(id))
    return res.status(409).json({
      error: "Activated repricer connections require separate qualification.",
    });
  const prior = await attempt(id);
  if (prior.connected) {
    if (!parsed.data.confirm)
      return res
        .status(409)
        .json({ error: "Confirm replacement before updating credentials." });
    await stepUp(id, parsed.data.password);
  }
  const credentials = credentialInput.parse(
    Object.fromEntries(
      Object.entries(parsed.data).filter(
        ([key]) => key !== "confirm" && key !== "password",
      ),
    ),
  );
  // Do not let downstream middleware retain credential fields on request objects.
  req.body = {};
  try {
    await verifyCredentials(credentials);
    const nextRevision = randomUUID();
    const saved = await connectionRpc(id, "save", {
      expectedRevision: prior.revision,
      revision: nextRevision,
      encryptedToken: sealConnection(
        credentials,
        owner,
        nextRevision,
        process.env.TOKEN_ENCRYPTION_KEY ?? "",
      ),
      sellerId: credentials.sellerId,
      marketplace: credentials.marketplace,
    });
    return res.json({
      connected: true,
      readVerified: true,
      marketplace: credentials.marketplace,
      verifiedAt: saved?.verified_at,
      notice:
        "Listings read succeeded. Other dataset permissions are tested during import.",
    });
  } catch (error) {
    return safeFailure(res, error);
  }
});
privateAmazonRouter.post("/test", async (req, res) => {
  const id = identity(res);
  requirePrivateBinding(id);
  secureSubmission(req);
  z.object({}).strict().parse(req.body);
  await attempt(id);
  const config = await resolveConnection(id);
  try {
    await verifyCredentials(config);
    if (config.connectionRevision)
      await connectionRpc(id, "verified", {
        expectedRevision: config.connectionRevision,
      });
    res.json({ connected: true, readVerified: true });
  } catch (error) {
    safeFailure(res, error);
  }
});
privateAmazonRouter.post("/disconnect", async (req, res) => {
  const id = identity(res);
  requirePrivateBinding(id);
  secureSubmission(req);
  const input = z
    .object({ confirm: z.literal(true), password: z.string().min(1).max(512) })
    .strict()
    .parse(req.body);
  if (await normalizedActive(id))
    return res.status(409).json({
      error: "Activated repricer connections require separate qualification.",
    });
  const prior = await attempt(id);
  await stepUp(id, input.password);
  req.body = {};
  await connectionRpc(id, "disconnect", { expectedRevision: prior.revision });
  res.json({
    connected: false,
    notice:
      "Local credentials removed and imports stopped. Revoke the application separately in Amazon if required.",
  });
});
privateAmazonRouter.post("/connect", async (req, res) => {
  z.object({}).strict().parse(req.body);
  const id = identity(res),
    config = requirePrivateOwner(id);
  // Operator recovery cannot overwrite a stored wizard connection or tombstone.
  const existing = await storedConnection(id);
  if (existing?.connected || existing?.disconnected)
    return res.status(409).json({
      error: "Manage the saved connection through the secure wizard.",
    });
  if (await normalizedActive(id))
    return res.status(409).json({
      error:
        "Reconnect for an activated repricer workspace requires separate qualification",
    });
  const client = await readClient(config);
  // This exact seller path and marketplace must succeed; LWA token exchange alone proves no SP-API permission.
  await client.get(`/listings/2021-08-01/items/${config.sellerId}`, {
    marketplaceIds: marketplaces[config.marketplace].id,
    includedData: "summaries",
    pageSize: "1",
  });
  const saved = await serviceClient().rpc("store_credential", {
    p_tenant: id.tenantId,
    p_provider: "sp",
    p_token: encryptToken(
      config.refreshToken,
      process.env.TOKEN_ENCRYPTION_KEY ?? "",
    ),
    p_seller: config.sellerId,
    p_region: config.region,
    p_marketplace: config.marketplace,
  });
  if (saved.error) throw saved.error;
  res.json({
    connected: true,
    readVerified: true,
    marketplace: config.marketplace,
    notice:
      "Listings read succeeded. Inventory, order and finance permissions remain subject to their own requests.",
  });
});
privateAmazonRouter.post("/sync", async (req, res) => {
  const id = identity(res),
    config = await resolveConnection(id);
  const range = z
    .object({
      start: z.iso.date(),
      end: z.iso.date(),
      datasets: z
        .array(z.enum(["listings", "inventory", "orders", "finances"]))
        .min(1)
        .max(4)
        .optional(),
    })
    .strict()
    .parse(req.body);
  if (
    range.start > range.end ||
    Date.parse(range.end) - Date.parse(range.start) > 6 * 86400000 ||
    range.end >= marketplaceBusinessDate(new Date().toISOString(), config.marketplace)
  )
    return res
      .status(400)
      .json({ error: "Select at most seven completed days in the marketplace time zone" });
  if (await normalizedActive(id))
    return res.status(409).json({
      error: "Activated repricer imports require separate qualification",
    });
  const stored = !config.connectionRevision
    ? await serviceClient().rpc("read_credential", {
        p_tenant: id.tenantId,
        p_provider: "sp",
      })
    : null;
  if (stored?.error) throw stored.error;
  if (stored && !connectionMatches(stored.data?.[0], config))
    return res
      .status(409)
      .json({ error: "Verify your private connection before importing" });
  const through = new Date(
    Math.min(Date.parse(marketplaceDayWindow(range.start, range.end, config.marketplace).before), Date.now() - 180000),
  ).toISOString();
  res.status(202).json(
    await rpc(id, "start", undefined, undefined, {
      ...range,
      through,
      sellerId: config.sellerId,
      marketplace: config.marketplace,
      revision: revision(config),
      connectionRevision: config.connectionRevision,
      datasets: ["listings", "inventory", "orders", "finances"].filter(
        (p) =>
          !range.datasets ||
          range.datasets.includes(
            p as "listings" | "inventory" | "orders" | "finances",
          ),
      ),
    }),
  );
});
privateAmazonRouter.get("/sync/latest", async (_req, res) => {
  const id = identity(res);
  requirePrivateBinding(id);
  const latest = await serviceClient()
    .from("sync_jobs")
    .select("id")
    .eq("tenant_id", id.tenantId)
    .eq("provider", "sp")
    .contains("checkpoint", { version: "r40a" })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest.error) throw latest.error;
  res.json(latest.data ? await rpc(id, "status", latest.data.id) : null);
});
privateAmazonRouter.get("/sync/:id", async (req, res) => {
  requirePrivateBinding(identity(res));
  res.json(await rpc(identity(res), "status", z.uuid().parse(req.params.id)));
});
privateAmazonRouter.post("/sync/:id/cancel", async (req, res) => {
  z.object({}).strict().parse(req.body);
  requirePrivateBinding(identity(res));
  res.json(await rpc(identity(res), "cancel", z.uuid().parse(req.params.id)));
});
privateAmazonRouter.post("/sync/:id/step", async (req, res) => {
  z.object({}).strict().parse(req.body);
  const id = identity(res),
    config = await resolveConnection(id),
    job = z.uuid().parse(req.params.id);
  if (await normalizedActive(id))
    return res.status(409).json({
      error: "Activated repricer imports require separate qualification",
    });
  const run = (await rpc(id, "claim", job)) as ReadRun & {
    lease?: string;
    failures?: number;
    waiting?: boolean;
    binding: ReadRun["binding"] & { revision: string };
  };
  if (!run.lease) {
    res.json(run);
    return;
  }
  if (run.binding.revision !== revision(config)) {
    res.json(await rpc(id, "fail", job, run.lease));
    return;
  }
  try {
    const page = await readAmazonPage(await readClient(config), run);
    res.json(await rpc(id, "commit", job, run.lease, { ...page, apiCalls: 1 }));
  } catch (error) {
    if (error instanceof AmazonReadError && error.statusCode === 403) {
      res.json(
        await rpc(id, "commit", job, run.lease, {
          phase: nextPhase(run.phase, run.binding.datasets),
          apiCalls: 1,
          nextToken: null,
          warnings: [
            `${run.phase}: Amazon permission denied; dataset unavailable`,
          ],
        }),
      );
      return;
    }
    if (
      (error instanceof AmazonReadError &&
        [429, 500, 502, 503, 504].includes(error.statusCode)) ||
      (error instanceof LwaError && [429, 503].includes(error.status)) ||
      error instanceof TypeError ||
      (error instanceof Error &&
        ["AbortError", "TimeoutError"].includes(error.name))
    ) {
      res.json(
        await rpc(id, "retry", job, run.lease, {
          retryAfterMs:
            readRetryDelay(
              run.phase,
              run.failures ?? 0,
              error instanceof AmazonReadError || error instanceof LwaError
                ? error.retryAfterMs
                : 0,
            ) + Math.floor(Math.random() * 1000),
          apiCalls: error instanceof AmazonReadError ? 1 : 0,
          throttled:
            (error instanceof AmazonReadError && error.statusCode === 429) ||
            (error instanceof LwaError && error.status === 429),
        }),
      );
      return;
    }
    res.json(await rpc(id, "fail", job, run.lease));
  }
});
