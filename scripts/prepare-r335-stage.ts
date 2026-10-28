/** Isolated real-Auth lab schema. No global Auth trigger or legacy retirement. */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
export const schema = "sellerpiece_r335_20261027";
const privateSchema = schema + "_private";
const files = (await readdir("supabase/migrations"))
  .filter((p) => p.endsWith(".sql") && !p.includes("retire_sellerplus"))
  .sort();
const parts = [
  `create schema ${schema};
grant usage on schema ${schema} to authenticated,service_role;
alter default privileges in schema ${schema} grant all on tables to service_role;
alter default privileges in schema ${schema} grant all on sequences to service_role;`,
];
for (const file of files) {
  let sql = await readFile("supabase/migrations/" + file, "utf8");
  // Real Auth users are created exclusively through the managed admin API.
  // Provision their dedicated application accounts explicitly after creation.
  sql = sql.replace(/create trigger ledgerboard_new_account[^;]+;/, "");
  sql = sql
    .replaceAll("public.", schema + ".")
    .replace(/\bprivate\b/g, privateSchema)
    .replace(/\bschema public\b/g, "schema " + schema)
    .replaceAll("'public'", "'" + schema + "'");
  if (
    /create trigger[^;]+on auth\./i.test(sql) ||
    /\b(?:insert into|update|delete from|alter table) auth\./i.test(sql)
  )
    throw new Error("Global Auth mutation in " + file);
  parts.push(`-- Source ${file}\n${sql}`);
}
await mkdir("benchmarks/r335", { recursive: true });
const sql = parts.join("\n");
await writeFile("benchmarks/r335/stage.generated.sql", sql);
await writeFile(
  "benchmarks/r335/manifest.json",
  JSON.stringify(
    {
      schema,
      privateSchema,
      sourceMigrations: files,
      sourceSha256: createHash("sha256")
        .update(sql.replace(/\r\n/g, "\n"))
        .digest("hex"),
      differences: [
        "Namespace remap only",
        "Retirement migration omitted",
        "Global signup trigger omitted; real synthetic users provisioned explicitly",
        "Actual auth.users/auth.sessions and production active_seller_session retained",
      ],
      production: false,
    },
    null,
    2,
  ) + "\n",
);
