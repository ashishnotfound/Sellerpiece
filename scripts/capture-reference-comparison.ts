import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
await mkdir("artifacts/reference-comparison", { recursive: true });
const full = PNG.sync.read(await readFile("docs/reference/tiles-original.png"));
const reference = new PNG({ width: 1668, height: 342 });
PNG.bitblt(full, reference, 17, 143, 1668, 342, 0, 0);
await writeFile(
  "artifacts/reference-comparison/reference-tiles.png",
  PNG.sync.write(reference),
);
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1922, height: 1080 },
});
const page = await context.newPage();
await page.goto("http://127.0.0.1:5173/");
await page.getByRole("heading", { name: "Dashboard", exact: true }).waitFor();
await page.evaluate(() => document.fonts.ready);
await page
  .locator(".period-tiles")
  .screenshot({ path: "artifacts/reference-comparison/local-tiles.png" });
await page.screenshot({
  path: "artifacts/screenshots/dashboard-wide.png",
  fullPage: true,
});
console.log(
  await page.locator(".period-tiles").evaluate((el) => ({
    width: el.getBoundingClientRect().width,
    height: el.getBoundingClientRect().height,
  })),
);
await browser.close();
