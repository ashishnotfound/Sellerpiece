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
const response = await page.goto("http://127.0.0.1:3001/demo");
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
await page.goto("http://127.0.0.1:3001/demo/#Cashflow");
await page
  .getByRole("button", { name: "Add cash entry", exact: true })
  .waitFor();
await page
  .getByRole("heading", { name: "Cashflow", exact: true })
  .scrollIntoViewIfNeeded();
await page.screenshot({
  path: "artifacts/screenshots/production-cashflow.png",
  fullPage: true,
});
await page.goto("http://127.0.0.1:3001/demo/#Reports");
await page.getByLabel("Report format").selectOption("XLSX");
const excelDownload = page.waitForEvent("download");
await page.getByRole("button", { name: "Download custom report" }).click();
const excel = await excelDownload;
if (!excel.suggestedFilename().endsWith(".xlsx"))
  throw new Error("Built Excel export failed");
await page.getByLabel("Report format").selectOption("PDF");
await page.getByLabel("Report type").selectOption("profit");
const pdfDownload = page.waitForEvent("download");
await page.getByRole("button", { name: "Download custom report" }).click();
if (!(await pdfDownload).suggestedFilename().endsWith(".pdf"))
  throw new Error("Built PDF export failed");
const api = await context.request.get("http://127.0.0.1:3001/api/health");
for (const route of ["Repricer", "PPC Manager", "PPC Automation"]) {
  await page.goto("http://127.0.0.1:3001/demo/#" + route);
  await page.getByRole("heading", { name: route, exact: true }).waitFor();
  await page.getByRole("button", { name: "Safety controls" }).waitFor();
  await page.screenshot({
    path:
      "artifacts/screenshots/production-" +
      route.toLowerCase().replaceAll(" ", "-") +
      ".png",
    fullPage: true,
  });
}
for (const route of [
  "Listing Manager",
  "Create Listing",
  "Bulk Jobs",
  "Research",
]) {
  await page.goto("http://127.0.0.1:3001/demo/#" + encodeURIComponent(route));
  await page
    .getByText("The public demo is read-only.", { exact: false })
    .waitFor();
}
const denied = await context.request.get(
  "http://127.0.0.1:3001/api/listings/config",
);
if (denied.status() !== 401)
  throw new Error("Anonymous listing API access was not rejected");
const bulkDenied = await context.request.get(
  "http://127.0.0.1:3001/api/bulk-listings",
);
if (bulkDenied.status() !== 401)
  throw new Error("Anonymous bulk job access was not rejected");
for (const path of [
  "/api/admin/session",
  "/api/admin/overview",
  "/api/admin/ai/usage",
  "/api/research/config",
  "/api/bulk-listings/local-context",
  "/api/bulk-listings/mass/11111111-1111-4111-8111-111111111111",
  "/api/listings/media/" + "a".repeat(64),
]) {
  if (
    (await context.request.get("http://127.0.0.1:3001" + path)).status() !== 401
  )
    throw new Error("Anonymous protected API access was not rejected");
}
const assistDenied = await context.request.post(
  "http://127.0.0.1:3001/api/listings/draft-assist",
  { data: { consent: true } },
);
if (assistDenied.status() !== 401)
  throw Error("Anonymous draft assistance was not rejected");
const analyticsConfig = await context.request.get(
  "http://127.0.0.1:3001/api/visitors/config",
);
if ((await analyticsConfig.json()).enabled !== false)
  throw new Error("Optional visitor tracking was unexpectedly enabled");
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
