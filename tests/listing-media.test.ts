import { it, expect } from "vitest";
import sharp from "sharp";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { inspectImage, ListingMedia } from "../server/listing-media";
it("decodes real JPEG and PNG content and rejects unsupported, truncated and oversized images", async () => {
  const input = () =>
    sharp({
      create: { width: 1000, height: 1000, channels: 3, background: "blue" },
    });
  const png = await input().png().toBuffer(),
    jpeg = await input().jpeg().toBuffer();
  expect((await inspectImage(png)).type).toBe("image/png");
  expect((await inspectImage(jpeg)).type).toBe("image/jpeg");
  await expect(inspectImage(png.subarray(0, 40))).rejects.toThrow(/valid/);
  await expect(
    inspectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
  ).rejects.toThrow(/valid/);
  await expect(inspectImage(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toThrow(
    /5 MiB/,
  );
});
it("retains bytes idempotently under a verified content hash and rejects traversal/checksum substitutions", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "listing-media-"));
  try {
    const bytes = await sharp({
        create: { width: 100, height: 100, channels: 3, background: "red" },
      })
        .png()
        .toBuffer(),
      meta = await inspectImage(bytes),
      store = new ListingMedia(null, root);
    await store.put(bytes, meta.id);
    await store.put(bytes, meta.id);
    expect((await store.read(meta.id)).bytes).toEqual(bytes);
    expect(await readdir(root)).toHaveLength(2);
    await expect(store.put(bytes, "a".repeat(64))).rejects.toThrow(/checksum/);
    await expect(store.info("../secret")).rejects.toThrow(/identifier/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it("validates a bounded concurrent batch of distinct in-memory PNG and JPEG fixtures", async () => {
  const inputs = await Promise.all(
    Array.from({ length: 6 }, (_, i) => {
      const image = sharp({
        create: {
          width: 1000 + i,
          height: 1000,
          channels: 3,
          background: { r: 10 + i, g: 40, b: 90 },
        },
      });
      return i % 2 ? image.jpeg().toBuffer() : image.png().toBuffer();
    }),
  );
  const results = await Promise.all(inputs.map(inspectImage));
  expect(results.map((r) => r.width)).toEqual([
    1000, 1001, 1002, 1003, 1004, 1005,
  ]);
  expect(new Set(results.map((r) => r.id)).size).toBe(6);
  expect(results.map((r) => r.type)).toEqual([
    "image/png",
    "image/jpeg",
    "image/png",
    "image/jpeg",
    "image/png",
    "image/jpeg",
  ]);
});
