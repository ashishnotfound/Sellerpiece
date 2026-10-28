import { it, expect, vi, afterEach } from "vitest";
import {
  assertStagingEmail,
  validateServerlessStaging,
  initializeServerlessStaging,
} from "../server/staging";
afterEach(() => vi.unstubAllEnvs());
it("keeps legacy behavior outside staging and rejects missing/foreign staging identities", () => {
  assertStagingEmail(undefined);
  vi.stubEnv("SELLERPIECE_STAGING", "true");
  vi.stubEnv("STAGING_ALLOWED_EMAILS", "owner@example.test");
  assertStagingEmail("OWNER@example.test");
  expect(() => assertStagingEmail(undefined)).toThrow(/Private staging/);
  expect(() => assertStagingEmail("foreign@example.test")).toThrow(
    /Private staging/,
  );
  vi.stubEnv("STAGING_ALLOWED_EMAILS", "");
  expect(() => assertStagingEmail("owner@example.test")).toThrow(
    /Private staging/,
  );
});
it("fails closed for Core, production targets, missing configuration or active workers/provider gates", () => {
  const safe = {
    SELLERPIECE_STAGING: "true",
    VERCEL_ENV: "preview",
    APP_MODE: "live",
    SUPABASE_URL: "https://cmveqcqjfhwlpcgwqhks.supabase.co",
    APP_URL: "https://staging-example.vercel.app",
    STAGING_ALLOWED_EMAILS: "owner@example.test",
    TOKEN_ENCRYPTION_KEY: "a".repeat(64),
    SUPABASE_SERVICE_ROLE_KEY: "configured",
    SUPABASE_PUBLISHABLE_KEY: "configured",
  };
  expect(() => validateServerlessStaging(safe)).not.toThrow();
  const generated = {
    ...safe,
    APP_URL: "",
    VERCEL_BRANCH_URL: "actual-branch.vercel.app",
  };
  initializeServerlessStaging(generated);
  expect(generated.APP_URL).toBe("https://actual-branch.vercel.app");
  for (const host of [
    "foreign.example",
    "actual.vercel.app/extra",
    "actual.vercel.app@evil.example",
    "actual.vercel.app:443",
    "https://actual.vercel.app",
  ])
    expect(() =>
      initializeServerlessStaging({
        ...safe,
        APP_URL: "",
        VERCEL_BRANCH_URL: host,
      }),
    ).toThrow();
  for (const patch of [
    { SUPABASE_URL: "https://owrztiubkhgfnsyiczzi.supabase.co" },
    { VERCEL_ENV: "production" },
    { APP_MODE: "fixture" },
    { APP_URL: "http://localhost" },
    { STAGING_ALLOWED_EMAILS: "" },
    { TOKEN_ENCRYPTION_KEY: "" },
    { SELLERPIECE_R335_RESIDENT: "true" },
    { SELLERPIECE_R33_WORKER: "true" },
    { AMAZON_LISTINGS_WRITE_ENABLED: "true" },
    { AMAZON_AUTHORIZATION_VERIFIED: "true" },
    { DISPATCH_SECRET: "placeholder-machine-credential-32-characters" },
  ])
    expect(() => validateServerlessStaging({ ...safe, ...patch })).toThrow();
});
