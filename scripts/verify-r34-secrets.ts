/** Exact-value scan of publishable artifacts. Never reads the Core environment. */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { parse } from "dotenv";
import assert from "node:assert/strict";
const keys = JSON.parse(
  await readFile(".testdata/r34-secrets/dev-b-keys.json", "utf8"),
) as { name: string; api_key: string }[];
const env = JSON.parse(
  await readFile(".testdata/r34-secrets/staging-env.json", "utf8"),
);
const identities = JSON.parse(
  await readFile(".testdata/r34-secrets/managed-identities.json", "utf8"),
) as { password: string }[];
const development = parse(await readFile(".env.local", "utf8"));
const secrets = [
  ...keys
    .filter(
      (k) => k.name === "service_role" || k.api_key.startsWith("sb_secret_"),
    )
    .map((k) => k.api_key),
  env.TOKEN_ENCRYPTION_KEY,
  ...identities.map((u) => u.password),
  development.VERCEL_OIDC_TOKEN,
].filter(Boolean) as string[];
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const candidates = (await readdir("reports"))
  .filter((f) => f.startsWith("r34-"))
  .map((f) => "reports/" + f);
async function files(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = dir + "/" + entry.name;
    out.push(...(entry.isDirectory() ? await files(p) : [p]));
  }
  return out;
}
const frontend = await files("dist");
const serverBundle = await files("dist-server");
const paths = [...new Set([...tracked, ...candidates, ...frontend, ...serverBundle])];
const findings: string[] = [];
for (const file of paths) {
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch {
    continue;
  }
  const text = bytes.toString();
  if (secrets.some((s) => text.includes(s))) findings.push(file);
}
await writeFile(
  "reports/r34-artifact-secret-scan.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      passed: findings.length === 0,
      files: paths.length,
      frontendFiles: frontend.length,
      serverBundleFiles: serverBundle.length,
      findings,
      scope:
        "Tracked source/history evidence candidates and built frontend compared with actual Dev B service/secret keys, staging encryption key, synthetic test passwords and current short-lived Vercel OIDC token. Public anon key is deliberately not a secret. No Core environment read. Complements pinned Gitleaks history/staged scan.",
    },
    null,
    2,
  ) + "\n",
);
assert.deepEqual(
  findings,
  [],
  "A sensitive value was found in a publishable artifact; inspect only private files",
);
console.log("R34 artifact exact-value secret scan passed");
