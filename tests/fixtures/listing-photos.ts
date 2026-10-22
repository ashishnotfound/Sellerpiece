import sharp from "sharp";
import { createHash } from "node:crypto";
// Procedural texture fixtures authored for testing; not photographs or Amazon-compliant product images.
export async function listingPhotos(count: number) {
  const images = [];
  for (let index = 0; index < count; index++) {
    const width = 800 + (index % 8) * 120,
      height = 700 + (index % 6) * 110;
    const pixels = Buffer.alloc(width * height * 3);
    for (let n = 0; n < pixels.length; n++)
      pixels[n] =
        ((n * (13 + index) + (n >> 4) * 11) ^ ((n >> 9) + index * 47)) & 255;
    const source = sharp(pixels, { raw: { width, height, channels: 3 } });
    const png = index % 7 === 0;
    const bytes = await (
      png ? source.png() : source.jpeg({ quality: 60 + (index % 30) })
    ).toBuffer();
    images.push({
      bytes,
      hash: createHash("sha256").update(bytes).digest("hex"),
      width,
      height,
      type: png ? "image/png" : "image/jpeg",
    });
  }
  return images;
}
