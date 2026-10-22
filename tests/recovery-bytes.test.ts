import { it, expect } from "vitest";
import { createHash } from "node:crypto";
import { decodeRecoveryBytes } from "../src/domain/listing-images";
it("decodes a full-size portable image without changing its bytes", () => {
  const original = Buffer.alloc(4 * 1024 * 1024);
  for (let i = 0; i < original.length; i++)
    original[i] = (i * 17 + (i >> 8)) & 255;
  const decoded = decodeRecoveryBytes(original.toString("base64"));
  expect(decoded.byteLength).toBe(original.length);
  expect(createHash("sha256").update(decoded).digest("hex")).toBe(
    createHash("sha256").update(original).digest("hex"),
  );
});
it("rejects corrupt recovery encoding rather than storing different bytes", () => {
  expect(() => decodeRecoveryBytes("invalid@base64!")).toThrow();
});
