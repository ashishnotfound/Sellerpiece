/** Read-only release checks. No signup, provider calls, DB mutation or daemon. */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { parse } from "dotenv";
import assert from "node:assert/strict";
const scope = "reyostore9-9227s-projects";
const base = "https://sellerpiece-r34-private-reyostore9.vercel.app";
const expected = process.argv[2];
assert.match(expected ?? "", /^[a-f0-9]{40}$/);
const output = process.argv[3] ?? "reports/r34-deployment-finalization.json";
const api = (route: string) =>
  JSON.parse(
    execFileSync(
      "cmd.exe",
      [
        "/d",
        "/s",
        "/c",
        `npx --yes vercel@65.5.0 api ${route} --scope ${scope}`,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    ),
  );
const project = api("/v9/projects/sellerpiece-staging");
assert.equal(project.id, "prj_hsOvmCBoFrjjlsCWCSpuWwrtQvGz");
assert.equal(project.accountId, "team_iNcQ5N0Y2shi0LXRT5QH9lB9");
assert.equal(
  project.ssoProtection?.deploymentType,
  "prod_deployment_urls_and_all_previews",
);
assert.equal(project.link?.org, "ashishnotfound");
assert.equal(project.link?.repo, "Sellerpiece");
const deployment = api("/v13/deployments/" + new URL(base).hostname);
assert.equal(deployment.readyState, "READY");
assert.notEqual(deployment.target, "production");
assert.equal(deployment.meta.githubCommitSha, expected);
assert.equal(deployment.meta.githubCommitRef, "staging/r3.4");
const development = parse(await readFile(".env.local", "utf8"));
assert.ok(
  development.VERCEL_OIDC_TOKEN,
  "Refresh this project's local OIDC credential",
);
const headers = {
  "x-vercel-trusted-oidc-idp-token": development.VERCEL_OIDC_TOKEN,
};
const checks: { path: string; status: number }[] = [];
for (const [route, status] of [
  ["/", 200],
  ["/api/health", 200],
  ["/api/config", 200],
  ["/api/account/session", 401],
  ["/api/live/workspace", 401],
  ["/api/admin/status", 403],
] as const) {
  const response = await fetch(base + route, { headers, redirect: "manual" });
  assert.equal(response.status, status, "Protected application route " + route);
  if (route === "/api/health")
    assert.deepEqual(await response.json(), { status: "ok", mode: "live" });
  if (route === "/api/config") {
    const config = await response.json();
    assert.equal(config.mode, "live");
    assert.equal(config.staging, true);
    assert.equal(
      config.supabaseUrl,
      "https://cmveqcqjfhwlpcgwqhks.supabase.co",
    );
  }
  if (route.startsWith("/api/"))
    assert.equal(response.headers.get("cache-control"), "no-store");
  checks.push({ path: route, status: response.status });
}
const foreign = await fetch(base + "/api/auth/login", {
  method: "POST",
  headers: { ...headers, Origin: base, "Content-Type": "application/json" },
  body: JSON.stringify({
    email: "foreign-finalization@example.invalid",
    password: "not-a-real-credential",
  }),
});
assert.equal(foreign.status, 403);
assert.match(await foreign.text(), /Private staging/);
assert.equal(foreign.headers.get("set-cookie"), null);
checks.push({
  path: "/api/auth/login foreign admission",
  status: foreign.status,
});
const unauthenticated = await fetch(base, { redirect: "manual" });
assert.ok([302, 307, 401, 403].includes(unauthenticated.status));
const location = unauthenticated.headers.get("location");
if (location) assert.equal(new URL(location, base).hostname, "vercel.com");
await writeFile(
  output,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      passed: true,
      scope:
        "Read-only protected Preview and Git metadata verification; no owner acceptance inferred",
      project: {
        id: project.id,
        name: project.name,
        teamId: project.accountId,
        team: scope,
        nodeVersion: project.nodeVersion,
        protection: project.ssoProtection.deploymentType,
        gitProductionBranch: project.link.productionBranch,
      },
      deployment: {
        id: deployment.id,
        url: "https://" + deployment.url,
        stableUrl: base,
        readyState: deployment.readyState,
        apiTarget: deployment.target,
        gitSha: deployment.meta.githubCommitSha,
        branch: deployment.meta.githubCommitRef,
        gitDirty: deployment.meta.gitDirty ?? null,
        environment: "preview",
        environmentEvidence:
          "Explicit Preview CLI target plus successful server startup guard requiring VERCEL_ENV=preview",
      },
      checks,
      unauthenticated: {
        status: unauthenticated.status,
        redirectOrigin: location ? new URL(location, base).origin : null,
      },
      ownerAcceptance: "pending",
    },
    null,
    2,
  ) + "\n",
);
console.log("Protected Preview and deployed SHA verified: " + expected);
