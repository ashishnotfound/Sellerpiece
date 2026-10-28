import { beforeAll, afterAll, it, expect, vi } from "vitest";
import type { Server } from "node:http";
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: "11111111-1111-4111-8111-111111111111",
            email: "foreign@example.test",
            email_confirmed_at: "2026-01-01",
          },
        },
        error: null,
      }),
      verifyOtp: async () => ({
        data: {
          user: {
            id: "11111111-1111-4111-8111-111111111111",
            email: "foreign@example.test",
            email_confirmed_at: "2026-01-01",
          },
          session: {
            access_token: "placeholder-access",
            refresh_token: "placeholder-refresh",
            expires_at: 9999999999,
          },
        },
        error: null,
      }),
    },
    rpc: async () => ({ data: null, error: null }),
    from: () => {
      throw Error("Unauthorized identity reached tenant data");
    },
  }),
}));
import { createApp } from "../server/app";
let server: Server, url: string;
beforeAll(async () => {
  for (const [key, value] of Object.entries({
    APP_MODE: "live",
    SUPABASE_URL: "http://127.0.0.1:1",
    SUPABASE_PUBLISHABLE_KEY: "placeholder-public",
    SUPABASE_SERVICE_ROLE_KEY: "placeholder-service",
    TOKEN_ENCRYPTION_KEY: "a".repeat(64),
    SELLERPIECE_STAGING: "true",
    STAGING_ALLOWED_EMAILS: "owner@example.test",
  }))
    vi.stubEnv(key, value);
  server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});
it("denies foreign verified tokens at workspace, account and platform APIs before any data read", async () => {
  for (const path of [
    "/api/live/workspace",
    "/api/account/session",
    "/api/admin/status",
    "/api/bulk-listings/11111111-1111-4111-8111-111111111111/run",
  ]) {
    const response = await fetch(url + path, {
      method: path.endsWith("/run") ? "POST" : "GET",
      headers: { Authorization: "Bearer placeholder-token" },
    });
    expect(response.status, path).toBe(403);
    expect(await response.text()).toContain("Private staging");
  }
});
it("denies non-allowlisted signup and confirmation without issuing a session cookie", async () => {
  for (const [path, body] of [
    [
      "signup",
      {
        email: "foreign@example.test",
        password: "placeholder-password-only",
        fullName: "Foreign",
      },
    ],
    ["confirm", { tokenHash: "placeholder-token-hash-value", type: "email" }],
  ] as const) {
    const response = await fetch(url + "/api/auth/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
  }
});
it("reports staging worker unavailability and prevents sensitive API response caching", async () => {
  const response = await fetch(url + "/api/config");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect((await response.json()).staging).toBe(true);
});
it("rejects the internal dispatcher even with its configured valid machine credential", async () => {
  vi.stubEnv("DISPATCH_SECRET", "placeholder-machine-credential-32-characters");
  const response = await fetch(url + "/api/internal/dispatch", {
    method: "POST",
    headers: {
      Authorization: "Bearer placeholder-machine-credential-32-characters",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  expect(response.status).toBe(503);
  expect(await response.text()).toContain("unavailable in private staging");
});
