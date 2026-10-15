import express from "express";
import { z } from "zod";
import { AiEngine, type AiConfiguration } from "./ai-engine";
import { verifyModel, ProviderFailure } from "./ai-provider";
import { decryptToken } from "./crypto";
import type { ProductFacts } from "../src/domain/research";
import { readFile } from "node:fs/promises";
import path from "node:path";
export function createAiAdminRouter(
  actor: (res: express.Response) => string,
  call: <T>(name: string, args: Record<string, unknown>) => Promise<T>,
) {
  const router = express.Router(),
    engine = new AiEngine({ call });
  router.get("/usage", async (req, res) => {
    const b = z
      .object({
        start: z.iso.date(),
        end: z.iso.date(),
        page: z.coerce.number().int().min(1).max(2001).default(1),
      })
      .refine(
        (v) =>
          Date.parse(v.end) >= Date.parse(v.start) &&
          Date.parse(v.end) - Date.parse(v.start) <= 366 * 86400000,
      )
      .parse(req.query);
    res.json(
      await call("ai_admin_usage", {
        p_actor: actor(res),
        p_start: b.start,
        p_end: b.end,
        p_offset: (b.page - 1) * 50,
      }),
    );
  });
  router.put("/policy", async (req, res) => {
    const b = z
      .object({
        enabled: z.boolean(),
        dailyCostMicro: z.number().int().min(0).max(100000000),
        testCostMicro: z.number().int().min(0).max(1000000),
        testRequests: z.number().int().min(0).max(30),
        confirmation: z.literal("APPROVE AI BUDGETS"),
      })
      .strict()
      .parse(req.body);
    await call("ai_set_limits", {
      p_actor: actor(res),
      p_tenant: null,
      p_data: b,
    });
    res.json({ saved: true });
  });
  router.put("/workspaces/:id", async (req, res) => {
    const b = z
      .object({
        enabled: z.boolean(),
        dailyRequests: z.number().int().min(1).max(10000),
        dailyTokens: z.number().int().min(1).max(100000000),
        dailyCostMicro: z.number().int().min(1).max(100000000),
        concurrency: z.number().int().min(1).max(5),
        confirmation: z.literal("APPROVE WORKSPACE ALLOWANCE"),
      })
      .strict()
      .parse(req.body);
    await call("ai_set_limits", {
      p_actor: actor(res),
      p_tenant: z.uuid().parse(req.params.id),
      p_data: b,
    });
    res.json({ saved: true });
  });
  router.post("/providers/:id/model-check", async (req, res) => {
    z.object({ confirm: z.literal("CHECK SAVED MODEL") })
      .strict()
      .parse(req.body);
    const id = z.enum(["nvidia", "groq"]).parse(req.params.id),
      config = await call<AiConfiguration>("ai_configuration", {
        p_actor: actor(res),
        p_tenant: null,
      }),
      p = config.providers.find((p) => p.id === id);
    if (!p?.ciphertext)
      throw Object.assign(Error("Store this provider credential first"), {
        status: 409,
      });
    const start = Date.now();
    let category = "model_verified";
    let failure: Error | undefined;
    try {
      await verifyModel({
        id,
        model: p.settings.model,
        key: decryptToken(p.ciphertext, process.env.TOKEN_ENCRYPTION_KEY ?? ""),
        maxOutputTokens: 1,
      });
    } catch (e) {
      failure = e as Error;
      category =
        e instanceof ProviderFailure ? e.category : "model_check_failed";
    }
    await call("ai_model_observation", {
      p_actor: actor(res),
      p_provider: id,
      p_model: p.settings.model,
      p_category: category,
      p_latency: Date.now() - start,
    });
    if (failure) throw Object.assign(failure, { status: 409 });
    res.json({
      model: p.settings.model,
      modelVerified: true,
      inferenceTested: false,
      latencyMs: Date.now() - start,
    });
  });
  router.post("/providers/:id/test", async (req, res) => {
    const id = z.enum(["nvidia", "groq"]).parse(req.params.id),
      b = z
        .object({
          confirm: z.literal("RUN BUDGETED INFERENCE"),
          requestId: z.uuid(),
          mode: z.enum(["text", "vision"]),
        })
        .strict()
        .parse(req.body);
    const facts: ProductFacts = {
      title: "Connection test",
      description:
        "Inspect the synthetic diagnostic image. No seller data is included.",
      bullets: [],
      attributes: {},
      category: "Connection test",
      marketplace: "US",
      competitorInfo: "",
    };
    const image =
      b.mode === "vision"
        ? "data:image/png;base64," +
          (
            await readFile(path.resolve("server/fixtures/ai-red-square.png"))
          ).toString("base64")
        : null;
    const result = await engine.execute(
      actor(res),
      null,
      b.requestId,
      b.mode === "vision" ? "test_vision" : "test_text",
      facts,
      image ? [image] : [],
      id,
    );
    await call("platform_provider_observation", {
      p_actor: actor(res),
      p_id: id,
      p_status: 200,
      p_latency: result.usage?.latencyMs ?? 0,
    });
    res.json({
      ...result,
      connectionStatus: "inference_verified",
      actualBilledCost: null,
    });
  });
  return router;
}
