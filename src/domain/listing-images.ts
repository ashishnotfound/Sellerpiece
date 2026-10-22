export const IMAGE_LIMIT = 5 * 1024 * 1024;
export const MAX_IMAGES = 9;
export function decodeRecoveryBytes(base64: string) {
  // TypedArray.from(string, mapper) materializes a large character collection.
  // Fill one byte buffer instead; actual image validation still follows decoding.
  const binary = atob(base64),
    bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
export async function imageHash(blob: Blob) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function validateLocalImage(file: Blob) {
  if (
    !["image/png", "image/jpeg"].includes(file.type) ||
    !file.size ||
    file.size > IMAGE_LIMIT
  )
    throw Error("Choose PNG or JPEG files up to 5 MiB each");
  const h = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (
    file.type === "image/png"
      ? ![137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => h[i] === b)
      : !(h[0] === 255 && h[1] === 216 && h[2] === 255)
  )
    throw Error("Image content does not match its type");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw Error("Image cannot be decoded");
  }
  const { width, height } = bitmap;
  bitmap.close();
  if (
    width < 100 ||
    height < 100 ||
    width > 10000 ||
    height > 10000 ||
    width * height > 40000000
  )
    throw Error(
      "Images must be 100–10000 pixels per side, at most 40 megapixels",
    );
  return {
    id: await imageHash(file),
    width,
    height,
    size: file.size,
    type: file.type,
  };
}
