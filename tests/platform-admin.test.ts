import { beforeAll, afterAll, it, expect } from "vitest";
import express from "express";
import type { Server } from "node:http";
import ExcelJS from "exceljs";
import { ZodError } from "zod";
import { createAdminRouter } from "../server/platform-admin";
import { requireStrongOwner } from "../server/platform-auth";
import { decryptToken } from "../server/crypto";
import { visitorRouter } from "../server/visitor-analytics";
const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const calls: { name: string; args: Record<string, unknown> }[] = [];
let server: Server, base: string;
const original = { ...process.env };
beforeAll(async () => {
  process.env.APP_MODE = "fixture";
  process.env.TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  process.env.VISITOR_ANALYTICS_ENABLED = "false";
  const app = express();
  app.use(express.json());
  app.use("/api/visitors", visitorRouter);
  app.use(
    "/api/admin",
    createAdminRouter({
      authenticate: async (req) => {
        const role = req.headers["x-test-role"];
        if (role !== "owner" && role !== "owner-aal1")
          throw Object.assign(Error("Platform owner access required"), {
            status: 403,
          });
        return { userId: actor, aal: role === "owner" ? "aal2" : "aal1" };
      },
      rpc: async (name, args) => {
        calls.push({ name, args });
        return {
          data:
            name === "platform_snapshot"
              ? {
                  users: { total: 2 },
                  traffic: { uniqueVisitors: 0 },
                  providerUsage: { cost: null },
                }
              : { items: [], total: 0, pageSize: 50 },
          error: null,
        };
      },
    }),
  );
  app.use(
    (
      e: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) =>
      res
        .status(
          e instanceof ZodError
            ? 400
            : ((e as Error & { status?: number }).status ?? 500),
        )
        .json({ error: e.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  process.env = original;
});
const request = (
  path: string,
  method = "GET",
  body?: unknown,
  role = "owner",
) =>
  fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", "x-test-role": role },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const window = {
  start: "2026-10-01",
  end: "2026-10-15",
  timezone: "Asia/Calcutta",
  grain: "day",
};
it("denies seller and anonymous identities and gates every privileged route behind MFA", async () => {
  expect(() =>
    requireStrongOwner({ userId: actor, aal: "aal2" }, false),
  ).toThrow(/owner/);
  for (const path of ["/overview", "/data/users", "/retention", "/ai/usage"]) {
    expect(
      (await request("/api/admin" + path, "GET", undefined, "seller")).status,
    ).toBe(403);
    expect(
      (await request("/api/admin" + path, "GET", undefined, "owner-aal1"))
        .status,
    ).toBe(403);
  }
  expect(
    (await request("/api/admin/providers/groq", "PUT", {}, "owner-aal1"))
      .status,
  ).toBe(403);
  expect(
    (await request("/api/admin/reports", "POST", {}, "owner-aal1")).status,
  ).toBe(403);
  const s = await (
    await request("/api/admin/session", "GET", undefined, "owner-aal1")
  ).json();
  expect(s.mfaRequired).toBe(true);
});
it("requires MFA and exact confirmation for AI budgets and inference tests", async () => {
  for (const path of [
    "/ai/policy",
    "/ai/workspaces/" + actor,
    "/ai/providers/groq/test",
    "/ai/providers/groq/model-check",
  ])
    expect(
      (
        await request(
          "/api/admin" + path,
          path.includes("policy") || path.includes("workspaces")
            ? "PUT"
            : "POST",
          {},
          "owner-aal1",
        )
      ).status,
    ).toBe(403);
  expect(
    (
      await request("/api/admin/ai/policy", "PUT", {
        enabled: true,
        dailyCostMicro: 10000,
        testCostMicro: 10000,
        testRequests: 3,
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await request("/api/admin/ai/policy", "PUT", {
        enabled: true,
        dailyCostMicro: 10000,
        testCostMicro: 10000,
        testRequests: 3,
        confirmation: "APPROVE AI BUDGETS",
      })
    ).status,
  ).toBe(200);
  expect(calls.at(-1)).toMatchObject({
    name: "ai_set_limits",
    args: { p_actor: actor, p_tenant: null },
  });
});
it("validates report windows and passes bounded pagination and timezone to the database", async () => {
  expect(
    (await request("/api/admin/overview?start=2020-01-01&end=2026-10-15"))
      .status,
  ).toBe(400);
  expect((await request("/api/admin/data/users?page=3000")).status).toBe(400);
  const r = await request(
    "/api/admin/data/users?page=2&" + new URLSearchParams(window),
  );
  expect(r.status).toBe(200);
  expect(calls.at(-1)?.args).toMatchObject({
    p_actor: actor,
    p_offset: 50,
    p_timezone: "Asia/Calcutta",
  });
});
it("encrypts provider credentials and excludes their plaintext from responses", async () => {
  const secret = "synthetic-test-provider-key";
  const r = await request("/api/admin/providers/groq", "PUT", {
    confirm: "SAVE PROVIDER CONFIGURATION",
    apiKey: secret,
    settings: {
      enabled: false,
      model: "",
      tasks: [],
      priority: 0,
      dailyTokenLimit: 100,
      maxRequestTokens: 10,
      estimatedInputPricePerMillion: null,
      estimatedOutputPricePerMillion: null,
      currency: null,
      pricingSource: "",
    },
  });
  expect(r.status).toBe(200);
  expect(await r.text()).not.toContain(secret);
  const call = [...calls]
    .reverse()
    .find((c) => c.name === "platform_provider_save")!;
  expect(call.args.p_ciphertext).not.toContain(secret);
  expect(
    decryptToken(
      String(call.args.p_ciphertext),
      process.env.TOKEN_ENCRYPTION_KEY!,
    ),
  ).toBe(secret);
});
it("produces valid CSV, XLSX and PDF operational exports and records audit metadata", async () => {
  for (const format of ["CSV", "XLSX", "PDF"]) {
    const r = await request("/api/admin/reports", "POST", { format, window });
    expect(r.status).toBe(200);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (format === "CSV")
      expect(bytes.toString()).toContain('"users","total","2"');
    if (format === "PDF") expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
    if (format === "XLSX") {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(bytes as never);
      expect(book.worksheets[0].getRow(2).getCell(3).text).toBe("2");
    }
    expect(calls.at(-1)?.name).toBe("platform_export_record");
  }
});
it("keeps visitor collection disabled and rejects cross-site writes", async () => {
  expect(await (await request("/api/visitors/config")).json()).toEqual({
    enabled: false,
  });
  expect(
    await (await request("/api/visitors", "POST", {})).json(),
  ).toMatchObject({ recorded: false });
  const r = await fetch(base + "/api/admin/providers/groq", {
    method: "PUT",
    headers: {
      Origin: "https://unrelated.invalid",
      "x-test-role": "owner",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  expect(r.status).toBe(403);
});
