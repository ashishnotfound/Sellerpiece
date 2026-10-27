/** Read-only plans in the dedicated Dev B schema, never Core. */
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const lab = "cmveqcqjfhwlpcgwqhks",
  schema = "sellerpiece_r326_20261026";
const users = JSON.parse(
  await readFile(".testdata/r326-secrets/cloud-identities.json", "utf8"),
) as { id: string; tenant: string }[];
const { id, tenant } = users[0];
if (![id, tenant].every((x) => /^[a-f0-9-]{36}$/.test(x)))
  throw Error("Invalid synthetic identity");
const results = [];
for (const [kind, sql] of [
  [
    "bootstrap",
    `select ${schema}.automation_v3_bootstrap('${tenant}','${id}')`,
  ],
  [
    "details10",
    `select ${schema}.automation_v3_details('${tenant}','${id}',array[${Array.from({ length: 10 }, (_, i) => `'audit-${i}'`).join(",")}])`,
  ],
  [
    "history50",
    `select ${schema}.automation_v3_page('${tenant}','${id}','observations',null,50,'audit-0')`,
  ],
]) {
  const samples = [];
  for (let i = 0; i < 6; i++) {
    const file = ".testdata/r326-secrets/sql-profile.sql";
    await writeFile(file, `explain(analyze,buffers,format json) ${sql};`);
    const raw = execFileSync(
      "cmd.exe",
      [
        "/d",
        "/s",
        "/c",
        `npx supabase db query --linked --project-ref ${lab} --file ${file} --output json --agent no`,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    const rows = JSON.parse(raw) as { "QUERY PLAN": unknown }[];
    if (!Array.isArray(rows) || !rows[0]?.["QUERY PLAN"])
      throw Error("Unexpected plan result shape");
    if (i) samples.push(rows[0]["QUERY PLAN"]);
  }
  results.push({ kind, samples });
}
await writeFile(
  "reports/r326-cloud-sql-plans.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      project: lab,
      schema,
      scope:
        "Read-only administrator-role SQL EXPLAIN ANALYZE via Management API; actual managed database,100 modeled listings plus600 retained rows in one tenant. Not authenticated HTTP/RLS latency.",
      method:
        "One discarded warmup and five samples per function. SQL function work/JSON construction only; CLI/network/HTTP serialization excluded from server execution time. Connection reuse is managed by the API and not controlled. No p95 or internal-query-count claim.",
      results,
    },
    null,
    2,
  ) + "\n",
);
console.log("Read-only managed SQL plans saved");
