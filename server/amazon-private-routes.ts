import express from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  requirePrivateOwner,
  privateAmazonConfig,
  AmazonReadClient,
  AmazonReadError,
  readRetryDelay,
} from "./amazon-private";
import { lwaToken, marketplaces } from "./amazon";
import { encryptToken, decryptToken } from "./crypto";
import { serviceClient, type Identity } from "./supabase";
import { normalizedActive } from "./automation-authority";
import { readAmazonPage, nextPhase, type ReadRun } from "./amazon-read-page";
export const privateAmazonRouter = express.Router();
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
async function readClient(config: ReturnType<typeof privateAmazonConfig>) {
  const token = await lwaToken("sp", { refreshToken: config.refreshToken });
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
    config = requirePrivateOwner(id);
  } catch {
    return res.json({
      eligible: false,
      configured: false,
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
privateAmazonRouter.post("/connect", async (req, res) => {
  z.object({}).strict().parse(req.body);
  const id = identity(res),
    config = requirePrivateOwner(id);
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
    config = requirePrivateOwner(id);
  const range = z
    .object({ start: z.iso.date(), end: z.iso.date() })
    .strict()
    .parse(req.body);
  if (
    range.start > range.end ||
    Date.parse(range.end) - Date.parse(range.start) > 31 * 86400000 ||
    range.start >= new Date().toISOString().slice(0, 10)
  )
    return res
      .status(400)
      .json({ error: "Select a completed range of at most 31 days" });
  if (await normalizedActive(id))
    return res.status(409).json({
      error: "Activated repricer imports require separate qualification",
    });
  const stored = await serviceClient().rpc("read_credential", {
    p_tenant: id.tenantId,
    p_provider: "sp",
  });
  if (stored.error) throw stored.error;
  if (!connectionMatches(stored.data?.[0], config))
    return res
      .status(409)
      .json({ error: "Verify your private connection before importing" });
  const through = new Date(
    Math.min(Date.parse(range.end + "T23:59:59Z"), Date.now() - 180000),
  ).toISOString();
  res.status(202).json(
    await rpc(id, "start", undefined, undefined, {
      ...range,
      through,
      sellerId: config.sellerId,
      marketplace: config.marketplace,
      revision: revision(config),
    }),
  );
});
privateAmazonRouter.get("/sync/:id", async (req, res) => {
  requirePrivateOwner(identity(res));
  res.json(await rpc(identity(res), "status", z.uuid().parse(req.params.id)));
});
privateAmazonRouter.post("/sync/:id/cancel", async (req, res) => {
  z.object({}).strict().parse(req.body);
  requirePrivateOwner(identity(res));
  res.json(await rpc(identity(res), "cancel", z.uuid().parse(req.params.id)));
});
privateAmazonRouter.post("/sync/:id/step", async (req, res) => {
  z.object({}).strict().parse(req.body);
  const id = identity(res),
    config = requirePrivateOwner(id),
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
    res.json(await rpc(id, "commit", job, run.lease, page));
  } catch (error) {
    if (error instanceof AmazonReadError && error.statusCode === 403) {
      res.json(
        await rpc(id, "commit", job, run.lease, {
          phase: nextPhase(run.phase),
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
      error instanceof TypeError ||
      (error instanceof Error &&
        ["AbortError", "TimeoutError"].includes(error.name))
    ) {
      res.json(
        await rpc(id, "retry", job, run.lease, {
          retryAfterMs: readRetryDelay(
            run.phase,
            run.failures ?? 0,
            error instanceof AmazonReadError ? error.retryAfterMs : 0,
          ),
        }),
      );
      return;
    }
    res.json(await rpc(id, "fail", job, run.lease));
  }
});
