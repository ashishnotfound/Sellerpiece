/** Exact-value artifact checks. Never loads the Core environment or prints secrets. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { parse } from "dotenv";
const keys = JSON.parse(
  await readFile(".testdata/r34-secrets/dev-b-keys.json", "utf8"),
) as { name: string; api_key: string }[];
const staging = JSON.parse(
  await readFile(".testdata/r34-secrets/staging-env.json", "utf8"),
);
const identities = JSON.parse(
  await readFile(".testdata/r34-secrets/managed-identities.json", "utf8"),
) as { password: string }[];
const development = parse(await readFile(".env.local", "utf8"));
const amazon = parse(
  await readFile(".testdata/r40a-secrets/amazon-private.env", "utf8"),
);
const secrets = [
  ...keys
    .filter(
      (k) => k.name === "service_role" || k.api_key.startsWith("sb_secret_"),
    )
    .map((k) => k.api_key),
  staging.TOKEN_ENCRYPTION_KEY,
  ...identities.map((i) => i.password),
  development.VERCEL_OIDC_TOKEN,
  amazon.AMAZON_LWA_CLIENT_SECRET,
  amazon.AMAZON_SP_REFRESH_TOKEN,
].filter(Boolean) as string[];
const output = process.argv[2] ?? "reports/r40a-artifact-secret-scan.json";
async function files(dir: string): Promise<string[]> {
  return (
    await Promise.all(
      (await readdir(dir, { withFileTypes: true })).map((e) =>
        e.isDirectory()
          ? files(dir + "/" + e.name)
          : Promise.resolve([dir + "/" + e.name]),
      ),
    )
  ).flat();
}
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const reports = (await files("reports")).filter((p) =>
  p.startsWith("reports/r40a"),
);
const paths = [
  ...new Set([
    ...tracked,
    ...reports,
    ...(await files("dist")),
    ...(await files("dist-server")),
  ]),
];
const findings: string[] = [];
for (const path of paths) {
  const data = await readFile(path).catch(() => null);
  if (data && secrets.some((s) => data.includes(Buffer.from(s))))
    findings.push(path);
}
await writeFile(
  output,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      passed: findings.length === 0,
      files: paths.length,
      findings,
      amazonCredentialsPresent:
        !!amazon.AMAZON_LWA_CLIENT_SECRET && !!amazon.AMAZON_SP_REFRESH_TOKEN,
      scope:
        "Tracked/staged files, R4.0A evidence and frontend/server builds checked against actual Dev B service/secret keys, staging encryption key, retained synthetic passwords, local short-lived Vercel OIDC token and any locally configured private Amazon secret/refresh token. Public anon key is intentionally public. No Core environment read.",
    },
    null,
    2,
  ) + "\n",
);
assert.deepEqual(
  findings,
  [],
  "Sensitive value found in publishable artifacts; inspect only private output",
);
console.log("R4.0A artifact secret scan passed");
