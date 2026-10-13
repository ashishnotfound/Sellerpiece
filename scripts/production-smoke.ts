import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
const response = await page.goto("http://127.0.0.1:3001/");
if (response?.status() !== 200)
  throw new Error("Production assets unavailable");
await page.getByRole("heading", { name: "Dashboard", exact: true }).waitFor();
await page.getByRole("button", { name: "Chart", exact: true }).click();
await page.getByLabel("Chart metric").waitFor();
await mkdir("artifacts/screenshots", { recursive: true });
await page.screenshot({
  path: "artifacts/screenshots/production-chart.png",
  fullPage: true,
});
const api = await context.request.get("http://127.0.0.1:3001/api/health");
console.log(
  JSON.stringify({
    pageStatus: response.status(),
    api: await api.json(),
    csp: response.headers()["content-security-policy"],
    errors,
  }),
);
await browser.close();
if (errors.length) throw new Error("Production browser errors detected");
