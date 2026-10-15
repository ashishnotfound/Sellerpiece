import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { serviceClient } from "./supabase";
import { sameOrigin, writeSession } from "./sessions";
import {
  platformSession,
  platformMfaClient,
  requireStrongOwner,
  type PlatformIdentity,
} from "./platform-auth";
import { encryptToken, decryptToken } from "./crypto";
import { platformEvent } from "./platform-observability";
import { csvExport, safeCell } from "../src/domain/bulk-file-text";
import { createAiAdminRouter } from "./ai-admin";
import { safeDatabaseError } from "./ai-engine";
const windowSchema = z
  .object({
    start: z.iso.date(),
    end: z.iso.date(),
    timezone: z
      .enum(["UTC", "Asia/Calcutta", "America/New_York"])
      .default("UTC"),
    grain: z.enum(["day", "week", "month"]).default("day"),
  })
  .refine(
    (v) =>
      Date.parse(v.end) >= Date.parse(v.start) &&
      Date.parse(v.end) - Date.parse(v.start) <= 366 * 86400000,
    "Choose a range of at most 366 days",
  );
const dataset = z.enum([
  "users",
  "organizations",
  "jobs",
  "events",
  "logins",
  "audit",
  "providers",
  "exports",
  "amazon",
  "pages",
  "referrals",
]);
export const providerSettings = z
  .object({
    enabled: z.boolean(),
    model: z
      .string()
      .max(180)
      .regex(/^[a-zA-Z0-9_./:-]*$/),
    tasks: z
      .array(
        z.enum(["listing_copy", "keywords", "analysis", "assistant", "vision"]),
      )
      .max(5),
    priority: z.number().int().min(0).max(20),
    dailyTokenLimit: z.number().int().min(1).max(100000000),
    maxRequestTokens: z.number().int().min(1).max(1000000),
    contextTokens: z.number().int().min(2048).max(131072).optional(),
    estimatedInputPricePerMillion: z.number().nonnegative().nullable(),
    estimatedOutputPricePerMillion: z.number().nonnegative().nullable(),
    currency: z.enum(["USD", "INR"]).nullable(),
    pricingSource: z.string().max(200).default(""),
  })
  .strict();
export function createAdminRouter(
  dependencies: {
    authenticate?: (
      req: express.Request,
      res: express.Response,
    ) => Promise<PlatformIdentity>;
    rpc?: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: unknown }>;
  } = {},
) {
  const router = express.Router(),
    auth = dependencies.authenticate ?? platformSession;
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = dependencies.rpc
      ? await dependencies.rpc(name, args)
      : await serviceClient().rpc(name, args);
    if (r.error && name.startsWith("ai_"))
      throw Object.assign(
        Error(
          "AI request blocked: " +
            safeDatabaseError(
              typeof r.error === "object" && "message" in r.error
                ? String(r.error.message)
                : "",
            ),
        ),
        { status: 409 },
      );
    if (r.error)
      throw Object.assign(
        Error("Platform operation unavailable or unauthorized"),
        { status: 503 },
      );
    return r.data;
  };
  router.use(
    sameOrigin,
    rateLimit({
      windowMs: 60000,
      limit: 90,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  router.use(async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      res.locals.platform = await auth(req, res);
      next();
    } catch (e) {
      next(e);
    }
  });
  const actor = (res: express.Response) =>
    (res.locals.platform as PlatformIdentity).userId;
  router.get("/session", (req, res) => {
    const id = res.locals.platform as PlatformIdentity;
    res.json({
      userId: id.userId,
      platformOwner: true,
      aal: id.aal,
      mfaRequired: id.aal !== "aal2",
      deployment:
        process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ??
        process.env.DEPLOYMENT_VERSION ??
        "local-development",
    });
  });
  router.get("/mfa", async (req, res) => {
    const client = await platformMfaClient(req, res),
      r = await client.auth.mfa.listFactors();
    if (r.error)
      throw Object.assign(Error("Authenticator factors unavailable"), {
        status: 503,
      });
    res.json({
      factors: r.data.totp.map((f) => ({
        id: f.id,
        status: f.status,
        friendlyName: f.friendly_name,
      })),
    });
  });
  router.post("/mfa/enroll", async (req, res) => {
    z.object({ confirm: z.literal("ENROLL AUTHENTICATOR") })
      .strict()
      .parse(req.body);
    const client = await platformMfaClient(req, res),
      r = await client.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "SellerPiece platform owner",
      });
    if (r.error || !r.data)
      throw Object.assign(
        Error("Authenticator enrollment failed. Check existing factors."),
        { status: 400 },
      );
    res.json({ factorId: r.data.id, qr: r.data.totp.qr_code });
  });
  router.post("/mfa/verify", async (req, res) => {
    const b = z
        .object({ factorId: z.uuid(), code: z.string().regex(/^\d{6}$/) })
        .strict()
        .parse(req.body),
      client = await platformMfaClient(req, res),
      r = await client.auth.mfa.challengeAndVerify({
        factorId: b.factorId,
        code: b.code,
      });
    if (r.error || !r.data)
      throw Object.assign(Error("Authenticator code could not be verified"), {
        status: 400,
      });
    writeSession(res, {
      access_token: r.data.access_token,
      refresh_token: r.data.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + r.data.expires_in,
    });
    res.json({ verified: true });
  });
  router.use((req, res, next) => {
    try {
      requireStrongOwner(res.locals.platform, true);
      next();
    } catch (e) {
      next(e);
    }
  });
  router.get("/overview", async (req, res) => {
    const w = windowSchema.parse(req.query),
      start = Date.now(),
      data = await call("platform_snapshot", {
        p_actor: actor(res),
        p_start: w.start,
        p_end: w.end,
        p_timezone: w.timezone,
        p_grain: w.grain,
      });
    res.json({
      ...(data as object),
      requestLatencyMs: Date.now() - start,
      deployment:
        process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ??
        process.env.DEPLOYMENT_VERSION ??
        "local-development",
      amazonWritesEnabled: false,
      amazonAuthorizationVerified:
        process.env.AMAZON_AUTHORIZATION_VERIFIED === "true",
      scheduledReportsEnabled: false,
      visitorAnalyticsEnabled: process.env.VISITOR_ANALYTICS_ENABLED === "true",
      telemetry:
        "Operational request counters are best-effort; no exact online-user count is claimed.",
    });
  });
  router.use(
    "/ai",
    createAiAdminRouter(
      actor,
      async <T>(name: string, args: Record<string, unknown>) =>
        (await call(name, args)) as T,
    ),
  );
  router.get("/data/:dataset", async (req, res) => {
    const kind = dataset.parse(req.params.dataset),
      q = z.string().max(100).default("").parse(req.query.q),
      status = z.string().max(40).default("").parse(req.query.status),
      page = z.coerce
        .number()
        .int()
        .min(1)
        .max(2001)
        .default(1)
        .parse(req.query.page),
      w = windowSchema.parse({
        start:
          req.query.start ??
          new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
        end: req.query.end ?? new Date().toISOString().slice(0, 10),
        timezone: req.query.timezone,
        grain: "day",
      });
    res.json(
      await call("platform_page", {
        p_actor: actor(res),
        p_dataset: kind,
        p_offset: (page - 1) * 50,
        p_query: q,
        p_status: status,
        p_start: w.start,
        p_end: w.end,
        p_timezone: w.timezone,
      }),
    );
  });
  router.put("/providers/:id", async (req, res) => {
    const id = z.enum(["nvidia", "groq"]).parse(req.params.id),
      b = z
        .object({
          settings: providerSettings,
          apiKey: z.string().trim().min(8).max(2000).optional(),
          revoke: z.boolean().default(false),
          confirm: z.literal("SAVE PROVIDER CONFIGURATION"),
        })
        .strict()
        .parse(req.body);
    if (b.revoke && b.apiKey)
      throw Object.assign(
        Error("Choose revocation or a replacement credential"),
        { status: 400 },
      );
    const cipher = b.apiKey
        ? encryptToken(b.apiKey, process.env.TOKEN_ENCRYPTION_KEY ?? "")
        : null,
      keyId = b.apiKey
        ? createHash("sha256").update(b.apiKey).digest("hex").slice(0, 12)
        : null;
    await call("platform_provider_save", {
      p_actor: actor(res),
      p_id: id,
      p_settings: b.settings,
      p_ciphertext: cipher,
      p_key_id: keyId,
      p_revoke: b.revoke,
    });
    res.json({
      saved: true,
      credentialStored: !!b.apiKey,
      connectionStatus: "not_tested",
    });
  });
  router.post("/providers/:id/check", async (req, res) => {
    const id = z.enum(["nvidia", "groq"]).parse(req.params.id);
    z.object({ confirm: z.literal("CHECK PROVIDER CONNECTION") })
      .strict()
      .parse(req.body);
    const encrypted = await call("platform_provider_secret", {
      p_actor: actor(res),
      p_id: id,
    });
    if (typeof encrypted !== "string")
      throw Object.assign(Error("Store a provider credential first"), {
        status: 409,
      });
    const key = decryptToken(encrypted, process.env.TOKEN_ENCRYPTION_KEY ?? ""),
      url =
        id === "nvidia"
          ? "https://integrate.api.nvidia.com/v1/models"
          : "https://api.groq.com/openai/v1/models",
      started = Date.now();
    let status = 0;
    try {
      const response = await fetch(url, {
        headers: { Authorization: "Bearer " + key },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      status = response.status;
      await response.body?.cancel();
    } catch {
      /* Only status and latency are recorded; provider errors can contain credentials. */
    }
    const latency = Date.now() - started;
    await call("platform_provider_observation", {
      p_actor: actor(res),
      p_id: id,
      p_status: status,
      p_latency: latency,
    });
    await platformEvent({
      kind: "provider_check",
      surface: "admin",
      userId: actor(res),
      provider: id,
      category: "http_" + status,
      durationMs: latency,
    });
    res.json({
      connectionStatus:
        status >= 200 && status < 300
          ? "connection_verified"
          : status === 429
            ? "rate_limited"
            : status
              ? "unavailable"
              : "not_reachable",
      httpStatus: status,
      latencyMs: latency,
      inferenceAvailability: "not_tested",
      tokenUsage: null,
      cost: null,
    });
  });
  router.post("/users/:id/action", async (req, res) => {
    const id = z.uuid().parse(req.params.id),
      b = z
        .object({
          action: z.enum(["suspend", "restore"]),
          confirmation: z.string(),
        })
        .strict()
        .parse(req.body);
    if (b.confirmation !== b.action.toUpperCase() + " " + id)
      throw Object.assign(
        Error("Enter the exact account action confirmation"),
        { status: 400 },
      );
    await call("platform_account_action", {
      p_actor: actor(res),
      p_target: id,
      p_action: b.action,
    });
    res.json({ updated: true });
  });
  router.post("/events/:id/resolve", async (req, res) => {
    z.object({ confirm: z.literal(true) })
      .strict()
      .parse(req.body);
    await call("platform_resolve_event", {
      p_actor: actor(res),
      p_id: z.uuid().parse(req.params.id),
    });
    res.json({ resolved: true });
  });
  router.get("/retention", async (_req, res) =>
    res.json(await call("platform_retention_preview", { p_actor: actor(res) })),
  );
  router.post("/reports", async (req, res) => {
    const b = z
        .object({
          window: windowSchema,
          format: z.enum(["CSV", "XLSX", "PDF"]),
        })
        .strict()
        .parse(req.body),
      w = b.window,
      data = (await call("platform_snapshot", {
        p_actor: actor(res),
        p_start: w.start,
        p_end: w.end,
        p_timezone: w.timezone,
        p_grain: w.grain,
      })) as Record<string, unknown>;
    const rows: unknown[][] = [["Section", "Metric", "Value"]];
    for (const [section, values] of Object.entries(data))
      if (values && typeof values === "object" && !Array.isArray(values))
        for (const [metric, value] of Object.entries(values))
          if (
            value === null ||
            ["string", "number", "boolean"].includes(typeof value)
          )
            rows.push([section, metric, value ?? "Unavailable"]);
    let file: Buffer, type: string;
    if (b.format === "CSV") {
      file = Buffer.from(csvExport(rows));
      type = "text/csv";
    } else if (b.format === "XLSX") {
      const workbook = new ExcelJS.Workbook(),
        sheet = workbook.addWorksheet("Platform operations");
      rows.forEach((r) => sheet.addRow(r.map(safeCell)));
      file = Buffer.from(await workbook.xlsx.writeBuffer());
      type =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else {
      const pdf = new jsPDF();
      let y = 18;
      pdf.setFontSize(10);
      pdf.text("SellerPiece platform operations", 14, y);
      y += 10;
      for (const row of rows.slice(1)) {
        if (y > 280) {
          pdf.addPage();
          y = 18;
        }
        const lines = pdf.splitTextToSize(row.map(safeCell).join(" | "), 180);
        pdf.text(lines, 14, y);
        y += lines.length * 5 + 2;
      }
      file = Buffer.from(pdf.output("arraybuffer"));
      type = "application/pdf";
    }
    await call("platform_export_record", {
      p_actor: actor(res),
      p_format: b.format,
      p_start: w.start,
      p_end: w.end,
      p_timezone: w.timezone,
      p_rows: rows.length - 1,
    });
    res
      .set(
        "Content-Disposition",
        `attachment; filename="sellerpiece-operations.${b.format.toLowerCase()}"`,
      )
      .type(type)
      .send(file);
  });
  return router;
}
