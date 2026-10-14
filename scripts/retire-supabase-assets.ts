import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const project = "owrztiubkhgfnsyiczzi";
if (process.env.SUPABASE_URL !== `https://${project}.supabase.co`)
  throw new Error("Project identity differs; retirement stopped.");
const root = path.resolve("backups/reyo-image-host-pre-reset");
const manifest = JSON.parse(
  await readFile(path.join(root, "verified-manifest.private.json"), "utf8"),
);
const rehearsal = JSON.parse(
  await readFile(path.join(root, "retirement-rehearsal.private.json"), "utf8"),
);
if (
  !manifest.verified ||
  manifest.project !== project ||
  !rehearsal.verified ||
  rehearsal.project !== project
)
  throw new Error("Verified backup/rehearsal required.");
for (const entry of manifest.files) {
  const bytes = await readFile(path.join(root, entry.file));
  if (
    bytes.length !== entry.bytes ||
    createHash("sha256").update(bytes).digest("hex") !== entry.sha256
  )
    throw new Error("Backup checksum differs; retirement stopped.");
}
const files = await readdir(root);
const assets = JSON.parse(
  await readFile(
    path.join(
      root,
      files
        .filter((f) => f.endsWith("-asset-manifest.private.json"))
        .sort()
        .at(-1)!,
    ),
    "utf8",
  ),
);
const users = JSON.parse(
  await readFile(
    path.join(
      root,
      files
        .filter((f) => f.endsWith("-auth-users.private.json"))
        .sort()
        .at(-1)!,
    ),
    "utf8",
  ),
) as { id: string }[];
const client = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const current = await client.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (
  current.error ||
  current.data.users.length !== users.length ||
  current.data.users.some((u) => !users.some((old) => old.id === u.id))
)
  throw new Error("Auth inventory changed; retirement stopped.");
const remaining = await client.from("profiles").select("id").limit(1);
if (!remaining.error || !remaining.error.message.includes("profiles"))
  throw new Error(
    "Old application schema was not retired; Auth deletion stopped.",
  );
const log: { operation: string; count: number; at: string }[] = [];
for (const bucket of new Set<string>(
  assets.assets.map((a: { bucket: string }) => a.bucket),
)) {
  const objects = assets.assets.filter(
    (a: { bucket: string }) => a.bucket === bucket,
  );
  const result = await client.storage
    .from(bucket)
    .remove(objects.map((a: { key: string }) => a.key));
  if (result.error)
    throw new Error("Storage removal failed; inspect provider privately.");
  const deleted = await client.storage.deleteBucket(bucket);
  if (deleted.error) throw new Error("Bucket retirement failed.");
  log.push({
    operation: "Storage object and bucket retired",
    count: objects.length,
    at: new Date().toISOString(),
  });
  await writeFile(
    path.join(root, "asset-retirement.private.json"),
    JSON.stringify(log, null, 2),
  );
}
for (const user of users) {
  const result = await client.auth.admin.deleteUser(user.id);
  if (result.error) throw new Error("Auth user retirement failed.");
  log.push({
    operation: "Auth user retired through Admin API",
    count: 1,
    at: new Date().toISOString(),
  });
  await writeFile(
    path.join(root, "asset-retirement.private.json"),
    JSON.stringify(log, null, 2),
  );
}
const final = await client.auth.admin.listUsers();
const buckets = await client.storage.listBuckets();
if (
  final.error ||
  buckets.error ||
  final.data.users.length ||
  buckets.data.length
)
  throw new Error("Final managed-resource retirement verification failed.");
console.log(
  JSON.stringify({
    project,
    removedUsers: users.length,
    removedFiles: assets.assets.length,
    remainingUsers: 0,
    remainingBuckets: 0,
    verified: true,
  }),
);
