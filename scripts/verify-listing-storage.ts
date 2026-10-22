import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import { serviceClient } from "../server/supabase";
if (
  new URL(process.env.SUPABASE_URL ?? "http://invalid").hostname !==
  "owrztiubkhgfnsyiczzi.supabase.co"
)
  throw Error("Unexpected project");
const client = serviceClient(),
  bucket = "sellerpiece-listing-media",
  object = "verification/" + randomUUID() + ".png";
const bytes = await sharp({
  create: { width: 100, height: 100, channels: 3, background: "red" },
})
  .png()
  .toBuffer();
let created = false;
try {
  const uploaded = await client.storage
    .from(bucket)
    .upload(object, bytes, { contentType: "image/png", upsert: false });
  if (uploaded.error) throw Error("Controlled storage upload failed");
  created = true;
  const read = await client.storage.from(bucket).download(object);
  if (read.error || !Buffer.from(await read.data.arrayBuffer()).equals(bytes))
    throw Error("Storage round trip mismatch");
  const anon = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const denied = await anon.storage.from(bucket).download(object);
  if (!denied.error)
    throw Error("Anonymous storage read unexpectedly succeeded");
  const removed = await client.storage.from(bucket).remove([object]);
  if (removed.error) throw Error("Controlled probe cleanup failed");
  created = false;
  const report = {
    date: "2026-10-21",
    projectRef: "owrztiubkhgfnsyiczzi",
    bucket,
    privateRoundTrip: true,
    anonymousReadDenied: true,
    probeRemoved: true,
    bytes: bytes.length,
    scope:
      "Service-side storage probe only; not a signed-in seller API acceptance test",
  };
  await writeFile(
    "reports/listing-phase3b-storage.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
} finally {
  if (created) await client.storage.from(bucket).remove([object]);
}
