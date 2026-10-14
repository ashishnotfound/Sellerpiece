import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.goto("http://127.0.0.1:3001/");
  await page.getByRole("heading", { name: /Know your numbers/ }).waitFor();
  await page.screenshot({
    path: "artifacts/screenshots/saas-home-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "artifacts/screenshots/saas-home-mobile.png",
    fullPage: true,
  });
  await page.goto("http://127.0.0.1:3001/signup");
  await page.getByLabel("Full name").waitFor();
  await page.screenshot({
    path: "artifacts/screenshots/saas-signup-mobile.png",
    fullPage: true,
  });
  console.log("Public desktop, mobile and signup captures saved.");
} finally {
  await browser.close();
}
