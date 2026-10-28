/** Explicit Dev B public installation. Never runs SQL remotely. */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const files = (await readdir("supabase/migrations"))
  .filter((p) => p.endsWith(".sql") && !p.includes("retire_sellerplus"))
  .sort();
const parts: string[] = [];
for (const file of files) {
  const source = await readFile("supabase/migrations/" + file, "utf8");
  // Remove only the outer transaction, retaining all function bodies intact.
  const sql = source
    .replace(/^\s*begin\s*;/i, "")
    .replace(/commit\s*;\s*$/i, "");
  parts.push(`-- Source ${file}\n${sql}`);
}
const sql =
  `begin;\n${parts.join("\n")}\n` +
  `insert into private.staging_allowed_emails(email) values('sellerlayer@gmail.com');\n` +
  `update private.staging_access_policy set enabled=true;\ncommit;\n`;
await mkdir("benchmarks/r34", { recursive: true });
await writeFile("benchmarks/r34/stage.generated.sql", sql);
await writeFile(
  "benchmarks/r34/stage-manifest.json",
  JSON.stringify(
    {
      project: "cmveqcqjfhwlpcgwqhks",
      schema: "public",
      privateSchema: "private",
      sourceMigrations: files,
      sourceSha256: createHash("sha256")
        .update(sql.replace(/\r\n/g, "\n"))
        .digest("hex"),
      differences: [
        "Historical retire_sellerplus migration omitted",
        "Outer transactions combined atomically",
        "Private staging allowlist enabled for owner in same transaction",
      ],
      globalAuthSignupTrigger: true,
      production: false,
    },
    null,
    2,
  ) + "\n",
);
