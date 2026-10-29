import express from "express";
import { createHash } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { createApp } from "../server/app";
import { parseSession } from "../server/sessions";
let provider: Server, api: Server, base: string, challenge: string;
let resent: { email: string; type: string } | undefined;
const usedTokens = new Set<string>();
const previous = { ...process.env };
beforeAll(async () => {
  const mock = express();
  mock.use(express.json());
  mock.use((_req, res, next) => {
    res.set("X-Supabase-Api-Version", "2024-01-01");
    next();
  });
  mock.post("/auth/v1/recover", (req, res) => {
    challenge = req.body.code_challenge;
    res.json({});
  });
  mock.post("/auth/v1/signup", (req, res) => {
    challenge = req.body.code_challenge;
    res.json({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      email: req.body.email,
    });
  });
  mock.post("/auth/v1/resend", (req, res) => {
    resent = req.body;
    challenge = req.body.code_challenge;
    res.json({});
  });
  mock.post("/auth/v1/verify", (req, res) => {
    const token = req.body.token_hash;
    if (token !== "valid-confirmation-hash-123456" || usedTokens.has(token))
      return res.status(403).json({
        code: "otp_expired",
        msg: "Email link is invalid or has expired",
      });
    usedTokens.add(token);
    res.json({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_in: 3600,
      token_type: "bearer",
      user: {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        email: "test@example.com",
        email_confirmed_at: "2026-10-14T00:00:00Z",
      },
    });
  });
  mock.post("/auth/v1/token", (req, res) => {
    if (req.query.grant_type === "password")
      return res
        .status(400)
        .json({ code: "email_not_confirmed", msg: "Email not confirmed" });
    if (
      createHash("sha256")
        .update(req.body.code_verifier ?? "")
        .digest("base64url") !== challenge ||
      req.body.auth_code !== "valid-test-code-123456"
    )
      return res.status(400).json({ msg: "Invalid verifier" });
    res.json({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_in: 3600,
      token_type: "bearer",
      user: {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        email: "test@example.com",
        email_confirmed_at: "2026-10-14T00:00:00Z",
      },
    });
  });
  mock.get("/rest/v1/account_profiles", (_req, res) =>
    res.json({ onboarding_completed: false }),
  );
  provider = mock.listen(0, "127.0.0.1");
  await new Promise<void>((r) => provider.once("listening", r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(provider.address() as { port: number }).port}`;
  process.env.SUPABASE_PUBLISHABLE_KEY = "local-protocol-test";
  process.env.TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  process.env.APP_MODE = "live";
  api = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  base = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
  process.env.APP_URL = base;
});
afterAll(async () => {
  await Promise.all([
    new Promise<void>((r) => api.close(() => r())),
    new Promise<void>((r) => provider.close(() => r())),
  ]);
  process.env = previous;
});
async function post(path: string, body: unknown, cookie = "") {
  return fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}
describe("default mail PKCE protocol", () => {
  it("rejects login for an unverified account without creating a session", async () => {
    const response = await post("/api/auth/login", {
      email: "test@example.com",
      password: "a-long-test-password",
    });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("EMAIL_UNVERIFIED");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
  it("requests signup verification and rate-limits normalized email addresses", async () => {
    const response = await post("/api/auth/resend-verification", {
      email: "resend@example.com",
    });
    expect(response.status).toBe(202);
    expect(resent).toMatchObject({
      email: "resend@example.com",
      type: "signup",
    });
    expect(challenge).toBeTruthy();
    expect(response.headers.get("set-cookie")).toContain(
      "ledgerboard_verifier=",
    );
    const exchanged = await post(
      "/api/auth/exchange",
      { code: "valid-test-code-123456" },
      response.headers.get("set-cookie")!.split(";")[0],
    );
    expect(exchanged.status).toBe(200);
    expect(await exchanged.json()).toEqual({ next: "/onboarding" });
    expect((await response.json()).message).toContain(
      "If this address needs verification",
    );
    const repeated = await post("/api/auth/resend-verification", {
      email: "RESEND@example.com",
    });
    expect(repeated.status).toBe(429);
    expect((await repeated.json()).retryAfter).toBeGreaterThan(0);
    expect(repeated.headers.get("retry-after")).not.toBeNull();
  });
  it("rejects malformed resend requests before calling the provider", async () => {
    const previousResend = resent;
    expect(
      (await post("/api/auth/resend-verification", { email: "invalid" }))
        .status,
    ).toBe(400);
    expect(resent).toBe(previousResend);
  });
  it("consumes confirmation once, redirects to onboarding, and rejects reused/expired links", async () => {
    const verified = await post("/api/auth/confirm", {
      tokenHash: "valid-confirmation-hash-123456",
      type: "email",
    });
    expect(verified.status).toBe(200);
    expect(await verified.json()).toEqual({ next: "/onboarding" });
    expect(
      parseSession(
        verified.headers.get("set-cookie")!,
        process.env.TOKEN_ENCRYPTION_KEY!,
      )?.purpose,
    ).toBe("account");
    for (const tokenHash of [
      "valid-confirmation-hash-123456",
      "expired-confirmation-hash-123456",
      "invalid-confirmation-hash-123456",
    ]) {
      const response = await post("/api/auth/confirm", {
        tokenHash,
        type: "email",
      });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain(
        "invalid, expired or already used",
      );
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });
  it("binds recovery to the initiating browser and uses a sealed recovery session", async () => {
    const started = await post("/api/auth/forgot-password", {
      email: "test@example.com",
    });
    expect(started.status).toBe(202);
    const verifier = started.headers.get("set-cookie")!.split(";")[0];
    expect(verifier).not.toContain("recovery");
    expect(
      (await post("/api/auth/exchange", { code: "valid-test-code-123456" }))
        .status,
    ).toBe(400);
    const exchanged = await post(
      "/api/auth/exchange",
      { code: "valid-test-code-123456" },
      verifier,
    );
    expect(exchanged.status).toBe(200);
    expect(await exchanged.json()).toEqual({ next: "/reset-password" });
    const cookies = exchanged.headers.getSetCookie();
    const session = parseSession(
      cookies.find((c) => c.startsWith("ledgerboard_session=")),
      process.env.TOKEN_ENCRYPTION_KEY!,
    );
    expect(session?.purpose).toBe("recovery");
    expect(session?.recovery_until).toBeGreaterThan(Date.now());
  });
  it("exchanges a signup code as an account session without recovery privileges", async () => {
    const started = await post("/api/auth/signup", {
      email: "test@example.com",
      password: "a-long-test-password",
      fullName: "Tester",
    });
    expect(started.status).toBe(202);
    const verifier = started.headers.get("set-cookie")!.split(";")[0];
    const exchanged = await post(
      "/api/auth/exchange",
      { code: "valid-test-code-123456" },
      verifier,
    );
    expect(exchanged.status).toBe(200);
    expect(await exchanged.json()).toEqual({ next: "/onboarding" });
    const session = parseSession(
      exchanged.headers
        .getSetCookie()
        .find((c) => c.startsWith("ledgerboard_session=")),
      process.env.TOKEN_ENCRYPTION_KEY!,
    );
    expect(session?.purpose).toBe("account");
    expect(session?.recovery_until).toBeUndefined();
  });
});
