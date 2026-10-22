import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { serviceClient, type Identity } from "./supabase";
import { listingError } from "./listing-repository";
const bucket = "sellerpiece-listing-media";
export type Media = {
  id: string;
  size: number;
  width: number;
  height: number;
  type: string;
};
export async function inspectImage(data: Buffer) {
  if (!data.length || data.length > 5 * 1024 * 1024)
    throw listingError("Images must be at most 5 MiB", 400);
  try {
    const image = sharp(data, {
      limitInputPixels: 40000000,
      failOn: "warning",
    });
    const m = await image.metadata();
    if (
      !["jpeg", "png"].includes(m.format ?? "") ||
      (m.pages ?? 1) > 1 ||
      !m.width ||
      !m.height ||
      m.width < 100 ||
      m.height < 100 ||
      m.width > 10000 ||
      m.height > 10000
    )
      throw Error();
    await image.clone().stats();
    return {
      id: createHash("sha256").update(data).digest("hex"),
      size: data.length,
      width: m.width,
      height: m.height,
      type: m.format === "png" ? "image/png" : "image/jpeg",
    };
  } catch {
    throw listingError(
      "Use a valid, non-animated PNG or JPEG, 100–10000 pixels per side and at most 40 megapixels",
      400,
    );
  }
}
export class ListingMedia {
  constructor(
    private identity: Identity | null,
    private root: string,
  ) {}
  async info(id: string): Promise<Media | null> {
    if (!/^[a-f0-9]{64}$/.test(id))
      throw listingError("Invalid image identifier", 400);
    if (!this.identity) {
      try {
        return JSON.parse(
          await readFile(path.join(this.root, id + ".json"), "utf8"),
        );
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    }
    const r = await this.identity.client
      .from("listing_media")
      .select("id,size,width,height,type")
      .eq("tenant_id", this.identity.tenantId)
      .eq("id", id)
      .eq("ready", true)
      .eq("deleting", false)
      .maybeSingle();
    if (r.error) throw listingError("Image metadata unavailable", 503);
    return r.data;
  }
  async put(data: Buffer, expected: string) {
    if (!/^[a-f0-9]{64}$/.test(expected))
      throw listingError("Invalid image identifier", 400);
    const meta = await inspectImage(data);
    if (meta.id !== expected)
      throw listingError("Image checksum mismatch", 400);
    const previous = await this.info(expected);
    if (previous) return previous;
    if (!this.identity) {
      await mkdir(this.root, { recursive: true });
      await writeFile(path.join(this.root, expected + ".bin"), data);
      await writeFile(
        path.join(this.root, expected + ".json.tmp"),
        JSON.stringify(meta),
      );
      await rename(
        path.join(this.root, expected + ".json.tmp"),
        path.join(this.root, expected + ".json"),
      );
      return meta;
    }
    const client = serviceClient(),
      object = this.identity.tenantId + "/" + expected;
    const reserved = await client.rpc("register_listing_media", {
      p_actor: this.identity.userId,
      p_tenant: this.identity.tenantId,
      p_meta: { ...meta, ready: false },
    });
    if (reserved.error)
      throw listingError(
        "Image upload could not be reserved. Retry later.",
        409,
      );
    const uploaded = await client.storage
      .from(bucket)
      .upload(object, data, { contentType: meta.type, upsert: false });
    if (uploaded.error) {
      const existing = await client.storage.from(bucket).download(object);
      if (
        existing.error ||
        createHash("sha256")
          .update(Buffer.from(await existing.data.arrayBuffer()))
          .digest("hex") !== expected
      )
        throw listingError(
          "Image storage did not acknowledge upload. Retry safely.",
          503,
        );
    }
    const saved = await client.rpc("register_listing_media", {
      p_actor: this.identity.userId,
      p_tenant: this.identity.tenantId,
      p_meta: meta,
    });
    if (saved.error)
      throw listingError(
        "Image metadata was not acknowledged. Retry safely.",
        503,
      );
    return meta;
  }
  async cleanup() {
    if (!this.identity) return { removed: 0, fixture: true };
    const client = serviceClient(),
      args = {
        p_actor: this.identity.userId,
        p_tenant: this.identity.tenantId,
      };
    const r = await client.rpc("claim_listing_media_cleanup", args);
    if (r.error) throw listingError("Cleanup could not be claimed", 503);
    let removed = 0;
    for (const id of r.data as string[]) {
      const deletion = await client.storage
        .from(bucket)
        .remove([this.identity.tenantId + "/" + id]);
      if (deletion.error)
        throw listingError("Cleanup paused; retry to finish safely", 503);
      const finished = await client.rpc("claim_listing_media_cleanup", {
        ...args,
        p_finish: id,
      });
      if (finished.error)
        throw listingError("Cleanup checkpoint unavailable; retry safely", 503);
      removed++;
    }
    return { removed, limit: 25, minimumAgeHours: 48 };
  }
  async read(id: string) {
    const meta = await this.info(id);
    if (!meta) throw listingError("Image unavailable", 404);
    if (!this.identity)
      return { meta, bytes: await readFile(path.join(this.root, id + ".bin")) };
    const r = await serviceClient()
      .storage.from(bucket)
      .download(this.identity.tenantId + "/" + id);
    if (r.error) throw listingError("Image unavailable", 503);
    return { meta, bytes: Buffer.from(await r.data.arrayBuffer()) };
  }
}
