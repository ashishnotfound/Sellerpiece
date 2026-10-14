import { chromium } from "@playwright/test";
import { createFixture } from "../src/domain/fixtures";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.route("**/api/fixture/workspace", async (route) =>
  route.fulfill({ json: createFixture() }),
);
for (const route of ["Repricer", "PPC Manager", "PPC Automation"]) {
  await page.goto("http://127.0.0.1:5173/#" + route);
  await page.getByRole("heading", { name: route, exact: true }).waitFor();
  await page.setViewportSize({ width: 320, height: 900 });
  const details = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
    elements: [
      ...document.querySelectorAll(
        ".automation-toolbar, .automation-toolbar .button, .subtabs, .panel-heading, .actions, .metric-cards, .panel, .data-caption",
      ),
    ]
      .map((e) => ({
        class: e.className,
        width: Math.round(e.getBoundingClientRect().width),
        right: Math.round(e.getBoundingClientRect().right),
        text: e.textContent?.slice(0, 65),
      }))
      .filter((e) => e.right > document.documentElement.clientWidth + 1),
  }));
  console.log(JSON.stringify({ route, ...details }));
  await page.screenshot({
    path:
      "artifacts/screenshots/layout-" + route.replaceAll(" ", "-") + "-320.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
}
await browser.close();
