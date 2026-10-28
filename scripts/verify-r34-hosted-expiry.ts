/** Bounded actual elapsed JWT expiry on Dev B; restore Auth configuration before waiting. */
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { parse } from "dotenv";
import { parseSession } from "../server/sessions";
const project = "cmveqcqjfhwlpcgwqhks",
  base = "https://sellerpiece-r34-private-reyostore9.vercel.app";
const env = JSON.parse(
  await readFile(".testdata/r34-secrets/staging-env.json", "utf8"),
) as Record<string, string>;
assert.equal(env.SUPABASE_URL, `https://${project}.supabase.co`);
const users = JSON.parse(
  await readFile(".testdata/r34-secrets/managed-identities.json", "utf8"),
) as { email: string; password: string }[];
const development = parse(await readFile(".env.local", "utf8"));
assert.ok(development.VERCEL_OIDC_TOKEN);
const client = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const initial = await client.auth.signInWithPassword(users[0]);
assert.ok(initial.data.session);
const claims = (token: string) =>
  JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as {
    iat: number;
    exp: number;
  };
const original = claims(initial.data.session.access_token);
const originalLifetime = original.exp - original.iat;
assert.equal(
  originalLifetime,
  3600,
  "Investigate a non-default expiry before altering configuration",
);
await client.auth.signOut();
const configFile = ".testdata/r34-config/supabase/config.toml",
  before = await readFile(configFile, "utf8");
assert.ok(before.includes(base));
assert.ok(
  !/^jwt_expiry\s*=/m.test(before),
  "Expected the verified default configuration",
);
await writeFile(".testdata/r34-secrets/auth-config-before-expiry.toml", before);
function push() {
  execFileSync(
    "cmd.exe",
    [
      "/d",
      "/s",
      "/c",
      `npx supabase config push --project-ref ${project} --workdir .testdata/r34-config --yes`,
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
}
const headers = {
  "x-vercel-trusted-oidc-idp-token": development.VERCEL_OIDC_TOKEN,
  Origin: base,
  "Content-Type": "application/json",
};
let cookie: string,
  expires = 0,
  oldAccess: string,
  restored: boolean;
try {
  await writeFile(
    configFile,
    before.replace("[auth]", "[auth]\njwt_expiry = 60"),
  );
  push();
  // Managed Auth configuration propagation is asynchronous. Probe token claims
  // with a bounded real SDK loop before the single hosted login assertion.
  let observed = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    const probe = await client.auth.signInWithPassword(users[0]);
    assert.ok(probe.data.session);
    const probeClaims = claims(probe.data.session.access_token);
    observed = probeClaims.exp - probeClaims.iat;
    if (observed === 60) break;
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  assert.equal(
    observed,
    60,
    "Managed Auth must issue the temporary lifetime before hosted verification",
  );
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: users[0].email,
      password: users[0].password,
    }),
  });
  assert.equal(login.status, 200, await login.clone().text());
  cookie = login.headers.get("set-cookie")!.split(";")[0];
  const session = parseSession(cookie, env.TOKEN_ENCRYPTION_KEY);
  assert.ok(session);
  const short = claims(session.access_token);
  assert.equal(short.exp - short.iat, 60);
  expires = short.exp;
  oldAccess = session.access_token;
} finally {
  // Config push PATCHes supplied fields: omitting jwt_expiry does not reset it.
  await writeFile(
    configFile,
    before.replace("[auth]", "[auth]\njwt_expiry = " + originalLifetime),
  );
  push();
  await writeFile(configFile, before);
  restored = (await readFile(configFile, "utf8")) === before;
  assert.ok(restored);
}
// PostgREST documents a 30-second exp/iat clock-skew allowance:
// https://docs.postgrest.org/en/v12/references/auth.html
// Test past that allowance; this is a real wall-clock wait, not fake timers.
while (Date.now() / 1000 <= expires + 35)
  await new Promise((r) =>
    setTimeout(
      r,
      Math.min(30000, Math.max(10, (expires + 36 - Date.now() / 1000) * 1000)),
    ),
  );
const old = await fetch(env.SUPABASE_URL + "/rest/v1/products?select=id", {
  headers: {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    Authorization: "Bearer " + oldAccess,
  },
});
assert.equal(old.status, 401, await old.clone().text());
const response = await fetch(base + "/api/account/session", {
  headers: { ...headers, Cookie: cookie },
});
assert.equal(response.status, 200, await response.clone().text());
const renewedCookie = response.headers.get("set-cookie")!;
assert.match(renewedCookie, /HttpOnly/);
assert.match(renewedCookie, /; Secure/i);
const renewed = parseSession(renewedCookie, env.TOKEN_ENCRYPTION_KEY);
assert.ok(renewed);
const c = claims(renewed.access_token);
assert.equal(c.exp - c.iat, originalLifetime);
const logout = await fetch(base + "/api/auth/logout", {
  method: "POST",
  headers: { ...headers, Cookie: renewedCookie.split(";")[0] },
  body: "{}",
});
assert.equal(logout.status, 200);
await writeFile(
  "reports/r34-hosted-expiry.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      passed: true,
      project,
      base,
      scope:
        "Actual hosted encrypted cookie and managed Auth; real wall-clock expiry, no fake clocks or manually seeded Auth sessions",
      originalLifetimeSeconds: originalLifetime,
      temporaryLifetimeSeconds: 60,
      configurationRestoredBeforeWait: restored,
      expiredBearerStatus: old.status,
      hostedRecoveryStatus: response.status,
      refreshedLifetimeSeconds: c.exp - c.iat,
      secureHttpOnlyCookie: true,
      logoutStatus: logout.status,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Actual hosted elapsed expiry/refresh passed; original Auth configuration restored",
);
