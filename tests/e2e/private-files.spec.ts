import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
test("development server denies private scratch files through both URL paths", async ({
  request,
}) => {
  for (const relative of [
    ".testdata/private-access-canary.json",
    "data/private-access-canary.json",
  ]) {
    const filename = path.resolve(relative);
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(
      filename,
      JSON.stringify({ value: "nonsecret-test-canary" }),
    );
    for (const url of [
      "/" + relative,
      "/@fs/" + filename.replaceAll("\\", "/"),
    ]) {
      const response = await request.get(url);
      expect(response.status()).toBe(403);
    }
  }
});
