/** Restore only synthetic R2.5 exported rows into an isolated embedded database. */
import { PGlite } from "@electric-sql/pglite";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const file = process.argv[2] ?? ".testdata/r25-cloud-pre-migration.json";
const bytes = await readFile(file),
  backup = JSON.parse(bytes.toString()) as {
    tables: Record<string, unknown[]>;
  };
const db = new PGlite();
try {
  await db.exec(
    `create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`,
  );
  await db.exec(await readFile("benchmarks/r25/setup.generated.sql", "utf8"));
  await db.exec("set timezone='UTC'");
  const tables = Object.keys(backup.tables);
  const inventory = (
    await db.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname='sellerpiece_r25_v2' order by tablename",
    )
  ).rows.map((r) => r.tablename);
  if (JSON.stringify([...tables].sort()) !== JSON.stringify(inventory))
    throw Error(
      "Backup does not match independently restored schema inventory",
    );
  if (tables.some((t) => !/^\w+$/.test(t))) throw Error("Invalid backup table");
  await db.exec(
    "truncate " +
      tables.map((t) => 'sellerpiece_r25_v2."' + t + '"').join(",") +
      " cascade",
  );
  const ordered = [
    "users",
    "tenants",
    "memberships",
    "products",
    ...tables.filter(
      (t) => !["users", "tenants", "memberships", "products"].includes(t),
    ),
  ];
  for (const t of ordered)
    await db.query(
      `insert into sellerpiece_r25_v2."${t}" select * from jsonb_populate_recordset(null::sellerpiece_r25_v2."${t}",$1::jsonb)`,
      [JSON.stringify(backup.tables[t])],
    );
  const counts = [];
  for (const t of tables) {
    const result = (
      await db.query<{ rows: unknown[] }>(
        `select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]'::jsonb) rows from sellerpiece_r25_v2."${t}" x`,
      )
    ).rows[0].rows;
    const canonical = (v: unknown): string =>
      JSON.stringify(v, (_k, item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? Object.fromEntries(
              Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
            )
          : item,
      );
    if (canonical(result) !== canonical(backup.tables[t]))
      throw Error("Restore mismatch: " + t);
    counts.push({ table: t, rows: result.length });
  }
  await writeFile(
    "reports/r25-backup-restore.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: true,
        scope:
          "Synthetic isolated cloud pre-migration table rows restored into embedded PostgreSQL; not a production backup",
        backup: {
          localPath: file,
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        },
        schemaSource: "benchmarks/r25/setup.generated.sql",
        tableCounts: counts,
        totalRows: counts.reduce((s, r) => s + r.rows, 0),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Verified exact cloud backup restoration for " + tables.length + " tables.",
  );
} finally {
  await db.close();
}
