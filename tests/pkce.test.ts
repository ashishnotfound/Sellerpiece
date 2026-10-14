import express from "express";
import { createHash } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { createApp } from "../server/app";
import { parseSession } from "../server/sessions";
let provider: Server, api: Server, base: string, challenge: string;
const previous = { ...process.env };
beforeAll(async () => {
  const mock = express();
  mock.use(express.json());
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
  mock.post("/auth/v1/token", (req, res) => {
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
      },
    });
  });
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
    expect(await exchanged.json()).toEqual({ next: "/app" });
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
