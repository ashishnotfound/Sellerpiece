import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const root = path.resolve("backups/reyo-image-host-pre-reset");
const manifest = JSON.parse(
  await readFile(path.join(root, "verified-manifest.private.json"), "utf8"),
);
if (
  !manifest.verified ||
  manifest.project !== "owrztiubkhgfnsyiczzi" ||
  manifest.applicationTables !== 30 ||
  manifest.authUsers !== 2 ||
  manifest.storageFiles !== 1
)
  throw new Error("Backup identity/coverage differs; no reset permitted.");
for (const entry of manifest.files) {
  const file = path.resolve(root, entry.file);
  if (!file.startsWith(root + path.sep)) throw new Error("Invalid backup path");
  const bytes = await readFile(file);
  if (
    bytes.length !== entry.bytes ||
    createHash("sha256").update(bytes).digest("hex") !== entry.sha256
  )
    throw new Error("Backup checksum differs; no reset permitted.");
}
const checks = Object.entries(manifest.rowDigests as Record<string, string>)
  .map(([table, digest]) => {
    if (!/^[a-z_]+$/.test(table) || !/^[a-f0-9]{64}$/.test(digest))
      throw new Error("Unsafe inventory value");
    return ` select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.${table} t; if actual_digest <> '${digest}' then raise exception 'Backup no longer matches table ${table}'; end if;`;
  })
  .join("\n");
const names = Object.keys(manifest.rowCounts).sort();
const drops = names
  .map((name) => `drop table public.${name} cascade;`)
  .join("\n");
const sql = `-- Authorized retirement of reyo-image-host / owrztiubkhgfnsyiczzi only.\n-- Backups: 30 tables / 52 rows / 2 Auth users / 1 verified physical report.\n-- Safe on a fresh Ledgerboard database: no SellerPlus schema means no operation.\nbegin;\ndo $reset$\ndeclare actual_digest text; item record;\nbegin\n if not exists(select 1 from pg_namespace where nspname='sellerplus_private') then return; end if;\n if current_setting('app.ledgerboard_reset_project',true) is distinct from 'owrztiubkhgfnsyiczzi' then raise exception 'Explicit verified project context is required'; end if;\n if (select count(*) from auth.users)<>2 or (select count(*) from storage.objects)<>1 then raise exception 'Auth or Storage inventory changed; re-export before reset'; end if;\n${checks}\n drop trigger if exists sellerplus_new_user on auth.users;\n${drops}\n drop schema sellerplus_private cascade;\n drop schema seller_plus_private cascade;\n -- Only obsolete non-extension public functions/types remaining after table cascade.\n for item in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e') loop\n  execute format('drop function %s cascade',item.signature);\n end loop;\n for item in select t.oid::regtype as name from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype='e' and not exists(select 1 from pg_depend d where d.classid='pg_type'::regclass and d.objid=t.oid and d.deptype='e') loop\n  execute format('drop type %s cascade',item.name);\n end loop;\nend $reset$;\ncommit;\n`;
const canonicalSql = sql.replace(
  "begin;\ndo $reset$",
  "begin;\nset local timezone='UTC';\ndo $reset$",
);
await writeFile(
  "supabase/migrations/20261014130436_retire_sellerplus_backend.sql",
  canonicalSql,
);
await writeFile(
  path.join(root, "execute-authorized-reset.private.sql"),
  `set app.ledgerboard_reset_project='owrztiubkhgfnsyiczzi';\n${canonicalSql}`,
);
console.log(
  JSON.stringify({
    project: manifest.project,
    backupFiles: manifest.files.length,
    verified: true,
    resetPrepared: true,
    cloudChanged: false,
  }),
);
