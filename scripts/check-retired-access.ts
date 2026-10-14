import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
const keys = JSON.parse(
  await readFile(
    "backups/reyo-image-host-pre-reset/keys-before-retirement.private.json",
    "utf8",
  ),
) as { name: string; type: string; api_key: string }[];
const url = process.env.SUPABASE_URL!;
if (url !== "https://owrztiubkhgfnsyiczzi.supabase.co")
  throw new Error("Retirement check project mismatch");
const outcomes = [];
for (const key of keys.filter(
  (k) => k.type === "secret" || k.name === "service_role",
)) {
  const response = await fetch(url + "/rest/v1/products?select=id&limit=1", {
    method: "HEAD",
    headers: { apikey: key.api_key },
  });
  outcomes.push({ kind: key.type, asApiKey: response.status });
  if (key.name === "service_role") {
    const bearer = await fetch(url + "/rest/v1/products?select=id&limit=1", {
      method: "HEAD",
      headers: {
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY!,
        Authorization: `Bearer ${key.api_key}`,
      },
    });
    outcomes.push({ kind: "retired_legacy_bearer", status: bearer.status });
  }
}
console.log(JSON.stringify(outcomes));
if (outcomes.some((o) => o.asApiKey === 200 || o.status === 200))
  throw new Error("Retired privileged access remains valid");
await writeFile(
  "reports/retired-access-verification.json",
  JSON.stringify(
    { project: "owrztiubkhgfnsyiczzi", at: new Date().toISOString(), outcomes },
    null,
    2,
  ),
);
