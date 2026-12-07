import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { ZodError, z } from "zod";
import { FixtureStore } from "./store";
import { liveRouter } from "./live";
import { sendFrontendError } from "./frontend-read";
import { authRouter } from "./sessions";
import { accountRouter } from "./accounts";
import { createListingRouter } from "./listings";
import { createBulkRouter } from "./bulk";
import { createDispatchRouter } from "./dispatch";
import { createAdminRouter } from "./platform-admin";
import { observeRequests } from "./platform-observability";
import { visitorRouter } from "./visitor-analytics";
import { createResearchRouter } from "./research";
import { ProviderFailure } from "./ai-provider";
import { BulkLocal } from "./bulk-repository";
import { receiveSettlement } from "../src/domain/cashflow";
import { automationActionSchema } from "./automation-validation";
import { executeAutomation } from "./automation-engine";
import {
  expenseSchema,
  preferencesSchema,
  productPatch,
  purchaseSchema,
  cashSchema,
  settlementSchema,
  receiptSchema,
  reportSchema,
} from "./validation";

export function createApp(
  store = new FixtureStore(process.env.FIXTURE_FILE),
  options: { automationNow?: string } = {},
) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(observeRequests);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "connect-src": [
            "'self'",
            process.env.SUPABASE_URL ?? "http://127.0.0.1:54321",
          ],
        },
      },
    }),
  );
  app.use("/api/research/generate", express.json({ limit: "512kb" }));
  app.use("/api/listings/draft-assist", express.json({ limit: "512kb" }));
  app.use("/api/bulk-listings/mass", express.json({ limit: "3mb" }));
  app.use("/api/live/amazon/private/credentials", express.json({ limit: "24kb" }));
  app.use(express.json({ limit: "256kb" }));
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 300,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (req, res, _next, options) => {
        if (/^\/api\/live\/frontend\/v1(?:[/?]|$)/.test(req.originalUrl))
          return sendFrontendError(res, { status: 429 });
        return res.status(options.statusCode).send(options.message);
      },
    }),
  );
  app.get("/api/health", (_req, res) =>
    res.json({
      status: "ok",
      mode: process.env.APP_MODE === "live" ? "live" : "fixture",
    }),
  );
  app.get("/api/config", (_req, res) =>
    res.json({
      mode: process.env.APP_MODE === "live" ? "live" : "fixture",
      supabaseUrl: process.env.SUPABASE_URL ?? null,
      publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY ?? null,
      ...(process.env.SELLERPIECE_STAGING === "true" ? { staging: true } : {}),
    }),
  );
  app.use("/api/auth", authRouter);
  app.use("/api/admin", createAdminRouter());
  app.use("/api/visitors", visitorRouter);
  app.use("/api/internal/dispatch", createDispatchRouter(store.listingFile));
  app.use("/api/account", accountRouter);
  app.use("/api/live", liveRouter);
  app.use("/api/listings", createListingRouter(store.listingFile));
  app.use(
    "/api/research",
    createResearchRouter(store.listingFile + ".research.json"),
  );
  app.use(
    "/api/bulk-listings",
    createBulkRouter(
      new BulkLocal(store.listingFile + ".bulk.json"),
      store.listingFile,
    ),
  );
  app.use("/api/fixture", (req, res, next) => {
    if (process.env.APP_MODE === "live")
      return res.status(404).json({ error: "Fixture mode is disabled" });
    const ip = req.socket.remoteAddress;
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip ?? ""))
      return res.status(403).json({ error: "Fixture workspace is local only" });
    if (
      req.headers.origin &&
      ![
        process.env.APP_URL ?? "http://127.0.0.1:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:3001",
        "http://localhost:3001",
      ].includes(req.headers.origin)
    )
      return res.status(403).json({ error: "Origin not allowed" });
    next();
  });
  app.get("/api/fixture/workspace", async (_req, res) =>
    res.json(await store.read()),
  );
  app.post("/api/fixture/automation/actions", async (req, res) => {
    const action = automationActionSchema.parse(req.body);
    res.json(
      await store.update((w) => {
        executeAutomation(w, action, "local-owner", options.automationNow);
      }),
    );
  });
  app.post("/api/fixture/cash-entries", async (req, res) => {
    const { requestId, ...entry } = cashSchema.parse(req.body);
    const id = z.uuid().parse(requestId);
    res.status(201).json(
      await store.update((s) => {
        s.cashEntries ??= [];
        const existing = s.cashEntries.find((e) => e.id === id);
        if (existing) {
          if (existing.deleted)
            throw Object.assign(
              new Error("Cash request was removed; create a new entry"),
              { status: 409 },
            );
          if (
            Object.entries(entry).some(
              ([key, value]) => existing[key as keyof typeof entry] !== value,
            )
          )
            throw Object.assign(
              new Error("Cash request already recorded with different values"),
              { status: 409 },
            );
        } else s.cashEntries.push({ ...entry, id });
      }),
    );
  });
  app.post("/api/fixture/saved-reports", async (req, res) => {
    const report = reportSchema.parse(req.body);
    res.status(201).json(
      await store.update((s) => {
        s.savedReports ??= [];
        s.savedReports.push({ ...report, id: randomUUID() });
      }),
    );
  });
  app.delete("/api/fixture/saved-reports/:id", async (req, res) =>
    res.json(
      await store.update((s) => {
        s.savedReports =
          s.savedReports?.filter((r) => r.id !== req.params.id) ?? [];
      }),
    ),
  );
  app.patch("/api/fixture/cash-entries/:id", async (req, res) => {
    const entry = cashSchema.parse(req.body);
    res.json(
      await store.update((s) => {
        const current = s.cashEntries?.find((e) => e.id === req.params.id);
        if (!current || current.deleted)
          throw Object.assign(new Error("Cash entry not found"), {
            status: 404,
          });
        if (current.settlementId)
          throw Object.assign(
            new Error(
              "Settlement receipts are final; record a cash adjustment",
            ),
            { status: 409 },
          );
        Object.assign(current, entry);
      }),
    );
  });
  app.delete("/api/fixture/cash-entries/:id", async (req, res) => {
    res.json(
      await store.update((s) => {
        if (s.cashEntries?.find((e) => e.id === req.params.id)?.settlementId)
          throw Object.assign(
            new Error(
              "Settlement receipts are final; record a cash adjustment",
            ),
            { status: 409 },
          );
        const entry = s.cashEntries?.find((e) => e.id === req.params.id);
        if (entry) entry.deleted = true;
      }),
    );
  });
  app.post("/api/fixture/settlements", async (req, res) => {
    const settlement = settlementSchema.parse(req.body);
    res.status(201).json(
      await store.update((s) => {
        s.settlements ??= [];
        if (
          s.settlements.some(
            (e) =>
              e.reference === settlement.reference &&
              e.marketplace === settlement.marketplace,
          )
        )
          throw Object.assign(
            new Error("Settlement reference already exists"),
            { status: 409 },
          );
        s.settlements.push({
          ...settlement,
          id: randomUUID(),
          status: "Pending",
        });
      }),
    );
  });
  app.post("/api/fixture/settlements/:id/receipt", async (req, res) => {
    const receipt = receiptSchema.parse(req.body);
    res.json(
      await store.update((s) =>
        receiveSettlement(
          s,
          String(req.params.id),
          receipt.date,
          receipt.amount,
        ),
      ),
    );
  });
  app.patch("/api/fixture/products/:id", async (req, res) => {
    const patch = productPatch.parse(req.body);
    let found = false;
    const state = await store.update((s) => {
      const p = s.products.find((p) => p.id === req.params.id);
      if (!p) return;
      found = true;
      s.costPeriods ??= s.products.map((product) => ({
        productId: product.id,
        date: "2026-07-01",
        cost: product.cost,
        currency: product.currency,
      }));
      const { effectiveDate, zeroCostConfirmed, ...values } = patch;
      Object.assign(p, values);
      if (patch.cost !== undefined) {
        const date = effectiveDate ?? "2026-07-01";
        s.costPeriods = s.costPeriods.filter(
          (c) => !(c.productId === p.id && c.date === date),
        );
        s.costPeriods.push({
          productId: p.id,
          date,
          cost: patch.cost,
          currency: p.currency,
          reviewedZero: patch.cost === 0 && zeroCostConfirmed === true,
        });
      }
    });
    if (!found) return res.status(404).json({ error: "Product not found" });
    res.json(state);
  });
  app.post("/api/fixture/expenses", async (req, res) => {
    const expense = expenseSchema.parse(req.body);
    if (expense.productId) {
      const state = await store.read();
      if (
        !state.products.some(
          (p) =>
            p.id === expense.productId &&
            p.currency === expense.currency &&
            p.marketplace === expense.marketplace,
        )
      )
        return res.status(400).json({
          error: "Expense product must belong to the selected marketplace",
        });
    }
    if ((expense.currency === "INR") !== (expense.marketplace === "IN"))
      return res
        .status(400)
        .json({ error: "Currency does not match marketplace" });
    res
      .status(201)
      .json(
        await store.update((s) =>
          s.expenses.push({ ...expense, id: randomUUID() }),
        ),
      );
  });
  app.delete("/api/fixture/expenses/:id", async (req, res) =>
    res.json(
      await store.update((s) => {
        s.expenses = s.expenses.filter((e) => e.id !== req.params.id);
      }),
    ),
  );
  app.patch("/api/fixture/preferences", async (req, res) => {
    const preferences = preferencesSchema.parse(req.body);
    res.json(
      await store.update((s) => {
        s.preferences = preferences;
      }),
    );
  });
  app.post("/api/fixture/alerts/:id/dismiss", async (req, res) =>
    res.json(
      await store.update((s) => {
        if (!s.dismissedAlerts.includes(String(req.params.id)))
          s.dismissedAlerts.push(String(req.params.id));
      }),
    ),
  );
  app.post("/api/fixture/purchase-orders", async (req, res) => {
    const order = purchaseSchema.parse(req.body);
    const state = await store.read();
    if (!state.products.some((p) => p.id === order.productId))
      return res.status(404).json({ error: "Product not found" });
    res.status(201).json(
      await store.update((s) =>
        s.purchaseOrders.push({
          ...order,
          id: randomUUID(),
          created: new Date().toISOString().slice(0, 10),
          status: "Draft",
        }),
      ),
    );
  });
  app.patch("/api/fixture/purchase-orders/:id", async (req, res) => {
    const { status } = z
      .object({ status: z.enum(["Ordered", "Received"]) })
      .strict()
      .parse(req.body);
    let found = false;
    const state = await store.update((s) => {
      const order = s.purchaseOrders.find((o) => o.id === req.params.id);
      if (!order) return;
      found = true;
      if (order.status === status) return;
      if (order.status === "Received")
        throw new Error("Received purchase orders are final");
      const p = s.products.find((p) => p.id === order.productId)!;
      if (status === "Ordered") p.inbound += order.quantity;
      if (status === "Received") {
        if (order.status === "Ordered")
          p.inbound = Math.max(0, p.inbound - order.quantity);
        p.stock += order.quantity;
      }
      order.status = status;
    });
    if (!found)
      return res.status(404).json({ error: "Purchase order not found" });
    res.json(state);
  });
  app.use(
    (
      error: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (error instanceof ZodError)
        return res.status(400).json({
          error: "Invalid input",
          details: error.issues.map((i) => i.message),
        });
      const status = (error as Error & { status?: number }).status;
      if (
        status === 403 &&
        (error as Error & { code?: string }).code ===
          "STAGING_EMAIL_NOT_ADMITTED"
      ) {
        console.warn(
          JSON.stringify({
            event: "auth_request_denied",
            gate: "assertStagingEmail",
            code: "STAGING_EMAIL_NOT_ADMITTED",
          }),
        );
        return res
          .status(403)
          .json({ error: error.message, code: "STAGING_EMAIL_NOT_ADMITTED" });
      }
      if (error instanceof ProviderFailure) {
        if (error.retryAfter) res.set("Retry-After", String(error.retryAfter));
        return res.status(error.category === "rate_limited" ? 429 : 409).json({
          error: error.message,
          code: error.category,
          providerStatus: error.httpStatus,
          retryAfter: error.retryAfter || undefined,
        });
      }
      if (status && status >= 400 && status < 500)
        return res.status(status).json({ error: error.message });
      if (status === 503) return res.status(503).json({ error: error.message });
      console.error(
        JSON.stringify({
          level: "error",
          event: "request_failed",
          type: error.name,
        }),
      );
      res.status(500).json({ error: "The request could not be completed." });
    },
  );
  return app;
}
