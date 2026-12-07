import "dotenv/config";
import { serviceClient } from "../server/supabase";
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--dev-b"))
  throw Error("Usage: setup-listing-media.ts [--dev-b]");
const expected = args[0] === "--dev-b"
  ? "https://cmveqcqjfhwlpcgwqhks.supabase.co"
  : "https://owrztiubkhgfnsyiczzi.supabase.co";
if (new URL(process.env.SUPABASE_URL ?? "http://invalid").origin !== expected)
  throw Error("Refusing to configure a different project");
const client = serviceClient(),
  name = "sellerpiece-listing-media";
const existing = await client.storage.getBucket(name);
if (existing.error) {
  const r = await client.storage.createBucket(name, {
    public: false,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/png", "image/jpeg"],
  });
  if (r.error) throw Error("Private listing bucket creation failed");
}
const checked = await client.storage.getBucket(name);
if (
  checked.error ||
  checked.data.public ||
  Number(checked.data.file_size_limit) !== 5 * 1024 * 1024 ||
  [...(checked.data.allowed_mime_types ?? [])].sort().join(",") !== "image/jpeg,image/png"
)
  throw Error("Private listing bucket restrictions do not match");
console.log(
  JSON.stringify({
    bucket: name,
    public: false,
    maxFileBytes: checked.data.file_size_limit,
    projectVerified: true,
  }),
);
