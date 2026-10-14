import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await mkdir("artifacts/repricer-reference", { recursive: true });
const evidence = [];
for (const [name, url] of [
  [
    "overview",
    "https://blog.sellerboard.com/2026/09/03/the-sellerboard-repricer-dynamic-amazon-repricing-that-runs-on-your-real-profit-numbers/",
  ],
  [
    "strategies",
    "https://blog.sellerboard.com/2026/09/28/maximize-profit-maximize-sales-or-liquidate-how-to-choose-a-repricing-strategy-for-each-sku/",
  ],
  ["demo", "https://app.sellerboard.com/en/auth/demolink/"],
]) {
  try {
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await page.screenshot({
      path: `artifacts/repricer-reference/${name}-1440.png`,
      fullPage: false,
    });
    evidence.push({
      name,
      requested: url,
      finalUrl: page.url(),
      status: response?.status(),
      text: (await page.locator("body").innerText()).slice(0, 22000),
      images: await page
        .locator("article img")
        .evaluateAll((nodes) =>
          nodes.map((n) => ({
            src: (n as HTMLImageElement).src,
            alt: (n as HTMLImageElement).alt,
          })),
        ),
    });
  } catch (error) {
    evidence.push({ name, requested: url, error: String(error) });
  }
}
await writeFile(
  "artifacts/repricer-reference/observations.json",
  JSON.stringify(
    {
      inspectedAt: "2026-10-14",
      viewport: { width: 1440, height: 900 },
      evidence,
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify(
    evidence.map(({ name, ...entry }) => ({
      name,
      url: "finalUrl" in entry ? entry.finalUrl : undefined,
      status: "status" in entry ? entry.status : undefined,
      images: "images" in entry ? entry.images : undefined,
      unavailable: "error" in entry ? entry.error : undefined,
    })),
  ),
);
await browser.close();
