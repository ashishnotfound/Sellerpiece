import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();
for (const name of ["Reports", "Alerts", "Settings"]) {
  await page.goto("http://127.0.0.1:5173/#" + name);
  await page.getByRole("heading", { name, exact: true }).first().waitFor();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  console.log(
    JSON.stringify({
      page: name,
      violations: results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({
          html: n.html,
          summary: n.failureSummary,
        })),
      })),
    }),
  );
}
await browser.close();
