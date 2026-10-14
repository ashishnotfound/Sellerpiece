import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const root = path.resolve("backups/reyo-image-host-pre-reset");
const files = await readdir(root);
const schemaFile = files
  .filter((f) => f.endsWith("-application-schema.sql"))
  .sort()
  .at(-1)!;
const dataFile = files
  .filter((f) => f.endsWith("-application-data.sql"))
  .sort()
  .at(-1)!;
const authFile = files
  .filter((f) => f.endsWith("-auth-users.private.json"))
  .sort()
  .at(-1)!;
if (!schemaFile || !dataFile || !authFile)
  throw new Error("Required backup is missing.");
const users = JSON.parse(await readFile(path.join(root, authFile), "utf8")) as {
  id: string;
  email: string;
}[];
const db = new PGlite({ extensions: { pgcrypto, pg_trgm, uuid_ossp } });
const schema = (await readFile(path.join(root, schemaFile), "utf8")).replace(
  /^\\.*$/gm,
  "",
);
const data = (await readFile(path.join(root, dataFile), "utf8")).replace(
  /^\\.*$/gm,
  "",
);
try {
  const roles = new Set([
    "authenticated",
    "anon",
    "service_role",
    "supabase_auth_admin",
    "supabase_admin",
    "authenticator",
  ]);
  for (const match of schema.matchAll(/\bTO "?([a-z_]+)"?;/g))
    roles.add(match[1]);
  for (const role of roles)
    if (role !== "postgres" && role !== "public")
      await db.exec(`create role "${role}";`);
  await db.exec(
    `create schema auth;create schema storage;create schema extensions;create extension pgcrypto with schema extensions;create extension pg_trgm with schema extensions;create extension "uuid-ossp" with schema extensions;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select null::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;create function auth.role() returns text language sql as $$select 'authenticated'::text$$;`,
  );
  for (const user of users)
    await db.query("insert into auth.users(id,email) values($1,$2)", [
      user.id,
      user.email,
    ]);
  await db.exec("drop schema public cascade;");
  await db.exec(schema);
  await db.exec("set session_replication_role=replica;");
  await db.exec(data);
  await db.exec("set session_replication_role=origin;");
  await db.exec("set timezone='UTC';");
  if (process.env.LEDGERBOARD_COMPARE_BACKUP === "true") {
    const remote = JSON.parse(
      await readFile(path.join(root, "compare-ai.private.json"), "utf8"),
    ).rows[0].data;
    const local = (
      await db.query<{ data: Record<string, unknown> }>(
        "select to_jsonb(t) as data from public.ai_provider_connections t",
      )
    ).rows[0].data;
    console.log(
      JSON.stringify({
        comparison: "ai_provider_connections",
        differentColumns: Object.keys(remote).filter(
          (key) => JSON.stringify(remote[key]) !== JSON.stringify(local[key]),
        ),
        timestampDifferenceMs:
          +new Date(String(remote.updated_at)) -
          +new Date(String(local.updated_at)),
        remoteTimestampShape: String(remote.updated_at).replace(/[0-9]/g, "#"),
        localTimestampShape: String(local.updated_at).replace(/[0-9]/g, "#"),
      }),
    );
  }
  const tables = await db.query<{ name: string }>(
    "select tablename as name from pg_tables where schemaname='public' order by tablename",
  );
  const counts: Record<string, number> = {};
  const rowDigests: Record<string, string> = {};
  for (const table of tables.rows) {
    const result = await db.query<{ count: number; digest: string }>(
      `select count(*)::int as count,encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') as digest from public."${table.name}" t`,
    );
    counts[table.name] = result.rows[0].count;
    rowDigests[table.name] = result.rows[0].digest;
  }
  const hashes = [];
  const payloadFiles: string[] = [];
  async function walk(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (
        [
          "postgres-tools",
          "postgres-tools.zip",
          "native-restore",
          "maintenance",
          "maintenance-diff.private.json",
          "verified-manifest.private.json",
          "retirement-rehearsal.private.json",
          "execute-authorized-reset.private.sql",
          "compare-ai.private.json",
          "compare-query.sql",
          "ai-connections-original.private.bin",
        ].includes(entry.name) ||
        entry.name.endsWith(".log") ||
        entry.name === "dump-command.private.txt"
      )
        continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else payloadFiles.push(path.relative(root, full));
    }
  }
  await walk(root);
  for (const file of payloadFiles) {
    const bytes = await readFile(path.join(root, file));
    hashes.push({
      file,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  const assetsFile = files
    .filter((f) => f.endsWith("-asset-manifest.private.json"))
    .sort()
    .at(-1)!;
  const assets = JSON.parse(
    await readFile(path.join(root, assetsFile), "utf8"),
  );
  for (const asset of assets.assets) {
    const bytes = await readFile(path.join(root, asset.file));
    if (
      bytes.length !== asset.bytes ||
      createHash("sha256").update(bytes).digest("hex") !== asset.sha256
    )
      throw new Error("Stored file checksum differs.");
  }
  const report = {
    project: "owrztiubkhgfnsyiczzi",
    verifiedAt: new Date().toISOString(),
    database:
      "PGlite isolated PostgreSQL; application schema and all application records restored",
    applicationTables: tables.rows.length,
    rowCounts: counts,
    rowDigests,
    totalRows: Object.values(counts).reduce((a, b) => a + b, 0),
    authUsers: users.length,
    storageFiles: assets.assets.length,
    files: hashes,
    limitations: [
      "Managed Auth/Storage services and sessions are not emulated by this restore. Managed record export is retained for operator-assisted recovery. Existing encrypted provider values require the original encryption key.",
    ],
    verified: true,
  };
  await writeFile(
    path.join(root, "verified-manifest.private.json"),
    JSON.stringify(report, null, 2),
  );
  if (process.env.LEDGERBOARD_VERIFY_RETIREMENT === "true") {
    const configuration = JSON.parse(
      await readFile(path.join(root, "configuration.private.json"), "utf8"),
    );
    for (const hook of configuration.rows[0].configuration.auth_hooks)
      await db.exec(hook);
    await db.exec(
      "create table storage.objects(id uuid);insert into storage.objects values('00000000-0000-4000-8000-000000000001');",
    );
    await db.exec(
      await readFile(
        path.join(root, "execute-authorized-reset.private.sql"),
        "utf8",
      ),
    );
    const remaining = await db.query<{ count: number }>(
      "select count(*)::int as count from pg_tables where schemaname='public'",
    );
    if (remaining.rows[0].count !== 0)
      throw new Error(
        "Retirement did not remove all obsolete application tables.",
      );
    if (
      (
        await db.query(
          "select tgname from pg_trigger where tgname='sellerplus_new_user'",
        )
      ).rows.length
    )
      throw new Error("Old Auth trigger remains.");
    await writeFile(
      path.join(root, "retirement-rehearsal.private.json"),
      JSON.stringify(
        {
          project: report.project,
          verified: true,
          remainingOldTables: 0,
          cloudChanged: false,
          checkedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  }
  console.log(
    JSON.stringify({
      restoredTables: report.applicationTables,
      restoredRows: report.totalRows,
      authUsers: users.length,
      storageFiles: assets.assets.length,
      verified: true,
    }),
  );
} catch (error) {
  await writeFile(path.join(root, "restore-error.private.log"), String(error));
  throw new Error(
    "Backup restore verification failed; inspect private log. No reset permitted.",
    { cause: error },
  );
} finally {
  await db.close();
}
