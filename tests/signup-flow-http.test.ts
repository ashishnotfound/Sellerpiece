import express from "express";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/app";
import { parseSession } from "../server/sessions";
import { decryptToken, encryptToken } from "../server/crypto";
let provider: Server,
  api: Server,
  base: string,
  challenge: string,
  redirect: string;
let failStore = false,
  dispatches = 0,
  identity = "owner@example.test";
const entries = new Map<string, string>();
const previous = { ...process.env };
const nativeFetch = fetch;
beforeAll(async () => {
  const mock = express();
  mock.use(express.json());
  mock.post("/rest/v1/rpc/r40_signup_confirmation", (req, res) => {
    const body = req.body;
    if (body.p_action === "store") {
      if (failStore) return res.status(503).json({ message: "unavailable" });
      entries.set(body.p_hash, body.p_capsule);
      return res.json(null);
    }
    const value = entries.get(body.p_hash) ?? null;
    entries.delete(body.p_hash);
    res.json(value);
  });
  for (const endpoint of ["signup", "resend"])
    mock.post(`/auth/v1/${endpoint}`, (req, res) => {
      dispatches++;
      challenge = req.body.code_challenge;
      redirect = String(req.query.redirect_to);
      expect(entries.size).toBeGreaterThan(0); // persistence must precede sending mail
      res.json({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        email: req.body.email,
      });
    });
  mock.post("/auth/v1/token", (req, res) => {
    if (
      req.body.auth_code !== "valid-test-code-123456" ||
      createHash("sha256")
        .update(req.body.code_verifier ?? "")
        .digest("base64url") !== challenge
    )
      return res.status(400).json({ msg: "Invalid verifier" });
    res.json({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_in: 3600,
      token_type: "bearer",
      user: {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        email: identity,
        email_confirmed_at: "2026-10-29T00:00:00Z",
      },
    });
  });
  mock.get("/rest/v1/account_profiles", (_req, res) =>
    res.json({ onboarding_completed: false }),
  );
  provider = mock.listen(0, "127.0.0.1");
  await new Promise<void>((r) => provider.once("listening", r));
  const providerBase = `http://127.0.0.1:${(provider.address() as { port: number }).port}`;
  process.env.SUPABASE_URL = "https://cmveqcqjfhwlpcgwqhks.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "test-publishable";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
  process.env.SELLERPIECE_STAGING = "true";
  process.env.STAGING_ALLOWED_EMAILS = "owner@example.test,other@example.test";
  process.env.TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  process.env.APP_MODE = "live";
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) =>
    nativeFetch(
      String(input).replace(process.env.SUPABASE_URL!, providerBase),
      init,
    ),
  );
  api = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  base = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
  process.env.APP_URL = base;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  process.env = previous;
  await Promise.all([
    new Promise<void>((r) => api.close(() => r())),
    new Promise<void>((r) => provider.close(() => r())),
  ]);
});
const post = (path: string, body: unknown) =>
  nativeFetch(base + "/api/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify(body),
  });
async function signup() {
  const response = await post("signup", {
    email: "owner@example.test",
    password: "a-long-test-password",
    fullName: "Owner",
  });
  expect(response.status, JSON.stringify(await response.clone().json())).toBe(
    202,
  );
  expect(response.headers.get("set-cookie")).toBeNull();
  return new URL(redirect).searchParams.get("email_flow")!;
}
describe("default-email signup exchange in a fresh browser", () => {
  it("explains invitation denial before provider dispatch or confirmation storage", async () => {
    const before = dispatches,
      capsules = entries.size;
    const result = await post("signup", {
      email: "not-invited@example.test",
      password: "a-long-test-password",
      fullName: "Tester",
    });
    expect(result.status).toBe(403);
    expect(await result.json()).toMatchObject({
      code: "STAGING_EMAIL_NOT_ADMITTED",
      error: expect.stringContaining("invitation-only"),
    });
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(dispatches).toBe(before);
    expect(entries.size).toBe(capsules);
  });
  it("distinguishes wrong-origin and cross-site rejection for an admitted email", async () => {
    const before = dispatches,
      capsules = entries.size;
    const origins: Record<string, string>[] = [
      { Origin: "https://foreign.example" },
      { Origin: base, "Sec-Fetch-Site": "cross-site" },
    ];
    for (const headers of origins) {
      const result = await nativeFetch(base + "/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          email: "owner@example.test",
          password: "a-long-test-password",
          fullName: "Owner",
        }),
      });
      expect(result.status).toBe(403);
      expect(await result.json()).toMatchObject({ code: "ORIGIN_NOT_ALLOWED" });
      expect(result.headers.get("set-cookie")).toBeNull();
    }
    expect(dispatches).toBe(before);
    expect(entries.size).toBe(capsules);
  });
  it("persists before sending and opens onboarding with no initiating cookie, once", async () => {
    const emailFlow = await signup();
    expect(emailFlow).toMatch(/^[a-f0-9]{64}$/);
    const stored = JSON.parse(
      decryptToken(
        entries.get(createHash("sha256").update(emailFlow).digest("hex"))!,
        process.env.TOKEN_ENCRYPTION_KEY!,
      ),
    );
    const flowId = Object.keys(stored.entries)
      .map((key) => key.match(/-flow-([a-f0-9]{32})-code-verifier$/)?.[1])
      .find(Boolean);
    expect(flowId).toMatch(/^[a-f0-9]{32}$/);
    const body = {
      code: "valid-test-code-123456",
      emailFlow,
      flowId,
    };
    const results = await Promise.all([
      post("exchange", body),
      post("exchange", body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const success = results.find((r) => r.status === 200)!;
    expect(await success.json()).toEqual({ next: "/onboarding" });
    expect(
      parseSession(
        success.headers.get("set-cookie")!,
        process.env.TOKEN_ENCRYPTION_KEY!,
      )?.purpose,
    ).toBe("account");
  });
  it("does not dispatch email when durable persistence fails", async () => {
    failStore = true;
    const before = dispatches;
    const result = await post("signup", {
      email: "owner@example.test",
      password: "a-long-test-password",
      fullName: "Owner",
    });
    expect(result.status).toBe(503);
    expect(dispatches).toBe(before);
    failStore = false;
  });
  it("rejects mismatched code/reference and burns the reference on failed exchange", async () => {
    const first = await signup();
    await signup();
    const result = await post("exchange", {
      code: "valid-test-code-123456",
      emailFlow: first,
    });
    expect(result.status).toBe(400);
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(
      (
        await post("exchange", {
          code: "valid-test-code-123456",
          emailFlow: first,
        })
      ).status,
    ).toBe(400);
  });
  it("rejects a confirmed identity different from the signup email", async () => {
    const emailFlow = await signup();
    identity = "other@example.test";
    const result = await post("exchange", {
      code: "valid-test-code-123456",
      emailFlow,
    });
    identity = "owner@example.test";
    expect(result.status).toBe(403);
    expect(result.headers.get("set-cookie")).toBeNull();
  });
  it("rejects recovery state even if the encrypted storage is corrupted by a privileged writer", async () => {
    const emailFlow = await signup();
    const hash = createHash("sha256").update(emailFlow).digest("hex");
    const capsule = JSON.parse(
      decryptToken(entries.get(hash)!, process.env.TOKEN_ENCRYPTION_KEY!),
    );
    const key = Object.keys(capsule.entries)[0];
    capsule.entries[key] += "/recovery";
    entries.set(
      hash,
      encryptToken(JSON.stringify(capsule), process.env.TOKEN_ENCRYPTION_KEY!),
    );
    const result = await post("exchange", {
      code: "valid-test-code-123456",
      emailFlow,
    });
    expect(result.status).toBe(400);
    expect(result.headers.get("set-cookie")).toBeNull();
  });
  it("also persists resend verifiers before email dispatch", async () => {
    const result = await post("resend-verification", {
      email: "owner@example.test",
    });
    expect(result.status).toBe(202);
    const emailFlow = new URL(redirect).searchParams.get("email_flow");
    expect(
      (await post("exchange", { code: "valid-test-code-123456", emailFlow }))
        .status,
    ).toBe(200);
  });
});
