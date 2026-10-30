/** Read-only hosted checks plus denied foreign admission requests. Never loads .env. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const [base, sha, metadataFile, output] = process.argv.slice(2);
assert(
  base && sha && metadataFile && output,
  "Provide base URL, pushed SHA, private deployment metadata JSON and output path",
);
const origin = new URL(base);
assert(
  origin.protocol === "https:" &&
    origin.origin === base &&
    /^sellerpiece-(?:r34-private-reyostore9|staging-[a-z0-9]+-reyostore9-9227s-projects)\.vercel\.app$/.test(
      origin.hostname,
    ),
  "Existing SellerPiece staging URL required",
);
const deployment = JSON.parse(
  (await readFile(metadataFile, "utf8")).replace(/^\uFEFF/, ""),
);
assert.equal(deployment.projectId, "prj_hsOvmCBoFrjjlsCWCSpuWwrtQvGz");
assert.equal(deployment.gitSource?.sha, sha);
assert.equal(deployment.readyState, "READY");
assert.equal(deployment.target, "staging");
const checks: { path: string; status: number }[] = [];
async function check(
  path: string,
  status: number,
  body?: unknown,
  extra: Record<string, string> = {},
) {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    redirect: "manual",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...extra,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(r.status, status, path);
  assert.equal(
    r.headers.get("location"),
    null,
    path + " must not redirect to Vercel login",
  );
  if (path.startsWith("/api/"))
    assert.match(r.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(
    r.headers.get("set-cookie"),
    null,
    path + " must not establish an unauthorized session",
  );
  checks.push({ path, status });
  return r;
}
const html = await (await check("/signup", 200)).text();
const local = await readFile("dist/index.html", "utf8");
const asset = local.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
assert(asset, "Built entry asset required");
assert(
  html.includes(asset),
  "Hosted HTML must match the locally built entry asset",
);
await check("/verify-email", 200);
await check("/connect-amazon", 200);
const health = await (await check("/api/health", 200)).json();
assert.equal(health.mode, "live");
const config = await (await check("/api/config", 200)).json();
assert.equal(config.staging, true);
assert.equal(config.supabaseUrl, "https://cmveqcqjfhwlpcgwqhks.supabase.co");
for (const path of [
  "/api/account/session",
  "/api/live/workspace",
  "/api/live/amazon/private/status",
])
  await check(path, 401);
await check("/api/live/amazon/private/connect", 401, {});
for (const action of ["credentials", "test", "disconnect"]) {
  const denied = await check(
    `/api/live/amazon/private/${action}`,
    401,
    {},
    { Origin: "https://sellerpiece-r34-private-reyostore9.vercel.app" },
  );
  const body = await denied.text();
  assert(
    !/clientSecret|refreshToken|encrypted_token/.test(body),
    "Unauthorized error must contain no credential material",
  );
}
await check(
  "/api/live/amazon/private/credentials",
  403,
  {},
  { Origin: "https://foreign.example.invalid", "Sec-Fetch-Site": "cross-site" },
);
// Missing signup capsule must fail before contacting the Auth token endpoint.
// This exercises the deployed service-only confirmation RPC without sending mail.
await check("/api/auth/exchange", 400, {
  code: "invalid-hosted-check-code-123456",
  emailFlow: "0".repeat(64),
});
await check("/api/admin/status", 403);
await check("/api/auth/signup", 403, {
  email: "r40a-denied@example.invalid",
  password: "synthetic-denied-only-password",
  fullName: "Denied admission",
});
await check("/api/auth/login", 403, {
  email: "r40a-denied@example.invalid",
  password: "synthetic-denied-only-password",
});
await check(
  "/api/account/onboarding",
  403,
  {},
  { Origin: "https://foreign.example.invalid", "Sec-Fetch-Site": "cross-site" },
);
await writeFile(
  output,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      passed: true,
      url: base,
      project: deployment.projectId,
      deploymentId: deployment.id,
      gitSha: sha,
      gitRef: deployment.gitSource.ref,
      target: deployment.target,
      frontendEntry: asset,
      checks,
      ownerAcceptanceVerified: false,
      liveAmazonVerified: false,
      scope:
        "Public entry and denied-access checks only. No real signup, owner session, Amazon request, import or worker.",
    },
    null,
    2,
  ) + "\n",
);
console.log("R4.0A hosted entry and access checks passed");
