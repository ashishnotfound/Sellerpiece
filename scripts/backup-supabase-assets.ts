import { createClient } from "@supabase/supabase-js";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const project = "owrztiubkhgfnsyiczzi";
const root = path.resolve("backups/reyo-image-host-pre-reset");
const stamp = new Date()
  .toISOString()
  .replaceAll(":", "-")
  .replaceAll(".", "-");
const keys = JSON.parse(
  await readFile(path.join(root, "api-keys.private.json"), "utf8"),
) as { name: string; type: string; api_key: string }[];
const secret =
  keys.find((k) => k.type === "secret")?.api_key ??
  keys.find((k) => k.name === "service_role")?.api_key;
if (!secret) throw new Error("Privileged key unavailable; backup stopped.");
const client = createClient(`https://${project}.supabase.co`, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const checked = <T>(result: { data: T; error: unknown }): NonNullable<T> => {
  if (result.error || result.data == null)
    throw new Error(
      "Provider backup read failed; no destructive operations permitted.",
    );
  return result.data as NonNullable<T>;
};
const buckets = checked(await client.storage.listBuckets());
await writeFile(
  path.join(root, `${stamp}-storage-buckets.private.json`),
  JSON.stringify(buckets, null, 2),
);
const userResult = await client.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
});
if (userResult.error) throw new Error("Auth backup failed");
const users = userResult.data;
await writeFile(
  path.join(root, `${stamp}-auth-users.private.json`),
  JSON.stringify(users.users, null, 2),
);
const assets: {
  bucket: string;
  key: string;
  file: string;
  bytes: number;
  sha256: string;
}[] = [];
async function copy(bucket: string, prefix = "") {
  for (let offset = 0; ; offset += 100) {
    const list = checked(
      await client.storage
        .from(bucket)
        .list(prefix, {
          limit: 100,
          offset,
          sortBy: { column: "name", order: "asc" },
        }),
    );
    for (const item of list) {
      const key = prefix ? `${prefix}/${item.name}` : item.name;
      if (!item.id) {
        await copy(bucket, key);
        continue;
      }
      const storageRoot = path.join(root, "storage");
      const file = path.resolve(storageRoot, bucket, key);
      if (!file.startsWith(storageRoot + path.sep))
        throw new Error("Unsafe storage key; backup stopped.");
      const blob = checked(await client.storage.from(bucket).download(key));
      const bytes = Buffer.from(await blob.arrayBuffer());
      if (
        item.metadata?.size !== undefined &&
        bytes.length !== Number(item.metadata.size)
      )
        throw new Error("Stored object size verification failed.");
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (
        createHash("sha256")
          .update(await readFile(file))
          .digest("hex") !== sha256
      )
        throw new Error("Stored object checksum verification failed.");
      assets.push({
        bucket,
        key,
        file: path.relative(root, file),
        bytes: bytes.length,
        sha256,
      });
    }
    if (list.length < 100) break;
  }
}
for (const bucket of buckets) await copy(bucket.id);
await writeFile(
  path.join(root, `${stamp}-asset-manifest.private.json`),
  JSON.stringify(
    {
      project,
      createdAt: new Date().toISOString(),
      users: users.users.length,
      buckets: buckets.length,
      assets,
    },
    null,
    2,
  ),
);
// Configure only the new app, never alter the old source tree.
const publishable =
  keys.find((k) => k.type === "publishable")?.api_key ??
  keys.find((k) => k.name === "anon")?.api_key;
const envPath = path.resolve(".env");
await stat(envPath).then(
  () => {
    throw new Error(
      "Existing app configuration must be reviewed before replacement.",
    );
  },
  async (e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
    const { randomBytes } = await import("node:crypto");
    await writeFile(
      envPath,
      `APP_MODE=fixture\nHOST=127.0.0.1\nPORT=3001\nAPP_URL=http://127.0.0.1:5173\nSUPABASE_URL=https://${project}.supabase.co\nSUPABASE_PUBLISHABLE_KEY=${publishable}\nSUPABASE_SERVICE_ROLE_KEY=${secret}\nTOKEN_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}\nBRAND_NAME=Ledgerboard\nPRIVATE_RELEASE=true\n`,
      { mode: 0o600 },
    );
  },
);
console.log(
  JSON.stringify({
    project,
    authUsers: users.users.length,
    buckets: buckets.length,
    files: assets.length,
    totalBytes: assets.reduce((sum, a) => sum + a.bytes, 0),
    verified: true,
    configuration: "private; still fixture mode",
  }),
);
