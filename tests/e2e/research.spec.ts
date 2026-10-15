import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
test("research products, folders and reviewed keywords persist and reach the single builder", async ({
  page,
}, info) => {
  const suffix = Date.now(),
    phrase = "red poster " + suffix,
    name = "Seller supplied red poster " + suffix;
  await page.goto("/#Research");
  await expect(
    page.getByRole("heading", { name: "Keyword Intelligence", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Product title", { exact: true }).fill(name);
  await page
    .getByLabel("Product description", { exact: true })
    .fill("Red geometric artwork supplied by seller");
  await page
    .getByRole("button", { name: "Save research product", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Product saved");
  await page
    .getByRole("button", { name: "Saved Products", exact: true })
    .click();
  await expect(page.getByRole("cell", { name, exact: true })).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Saved Products", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open research product", exact: true })
    .first()
    .click();
  await expect(page.getByLabel("Product title", { exact: true })).toHaveValue(
    name,
  );
  await page
    .getByRole("button", { name: "Keyword Groups", exact: true })
    .click();
  await page
    .getByLabel("Group name", { exact: true })
    .fill("Art " + Date.now());
  await page.getByLabel("Group tags", { exact: true }).fill("art, decor");
  await page
    .getByRole("button", { name: "Save keyword group", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("group saved");
  await page
    .getByRole("button", { name: "Saved Keywords", exact: true })
    .click();
  await page.getByLabel("Provided keyword", { exact: true }).fill(phrase);
  await page
    .getByRole("button", { name: "Save provided keyword", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("keyword saved");
  await page.getByLabel("Search research", { exact: true }).fill(phrase);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  const decision = page.locator("tbody tr").getByRole("combobox").first();
  await decision.selectOption("rejected");
  await page
    .getByRole("button", { name: "Save keyword review", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("review saved");
  await decision.selectOption("approved");
  await page
    .getByRole("button", { name: "Save keyword review", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("review saved");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export current research page", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe(
    "research-keywords-page.csv",
  );
  await page.screenshot({
    path: info.outputPath("research-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
  await page.screenshot({
    path: info.outputPath("research-mobile.png"),
    fullPage: true,
  });
  await page.goto("/#Create Listing");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Choose approved research keywords",
      exact: true,
    })
    .click();
  await page
    .getByLabel("Search approved keywords", { exact: true })
    .fill(phrase);
  await page
    .getByRole("button", { name: "Search library", exact: true })
    .click();
  await page.getByRole("checkbox", { name: phrase, exact: true }).check();
  await page
    .getByRole("button", {
      name: "Apply selected approved keywords",
      exact: true,
    })
    .click();
  await expect(
    page.getByLabel("Research keywords — one per line", { exact: true }),
  ).toHaveValue(phrase);
});

test("mocked AI keyword and vision responses require explicit review and never publish", async ({
  page,
}) => {
  const id = "c1111111-1111-4111-8111-111111111111";
  let task = "keywords";
  let keywords = [
    {
      id,
      session_id: id,
      phrase: "red poster",
      decision: "suggested",
      kind: "primary",
      intent: "Decor",
      explanation: "Matches supplied red poster",
      evidence: ["red"],
      tags: [],
      group_id: null,
      origin: "ai_suggestion",
    },
  ];
  await page.route("**/api/research/config", (r) =>
    r.fulfill({
      json: {
        aiEnabled: true,
        canWrite: true,
        limits: { enabled: true },
        providers: [
          {
            id: "nvidia",
            model: "synthetic-model",
            enabled: true,
            pricingConfigured: true,
            tasks: ["keywords"],
          },
          {
            id: "groq",
            model: "qwen/qwen3.8-27b",
            enabled: true,
            pricingConfigured: true,
            tasks: ["vision"],
          },
        ],
        reason: "",
      },
    }),
  );
  await page.route("**/api/research/generate", (r) => {
    task = r.request().postDataJSON().task;
    return r.fulfill({
      json: {
        sessionId: id,
        provider: task === "vision" ? "groq" : "nvidia",
        model: "synthetic-model",
        cached: false,
      },
    });
  });
  await page.route("**/api/research/records/sessions/*", (r) =>
    r.fulfill({
      json: {
        id,
        task,
        input_data: {
          title: "Red poster",
          description: "",
          bullets: [],
          attributes: {},
          category: "",
          marketplace: "IN",
          competitorInfo: "",
        },
        result_data:
          task === "vision"
            ? {
                observations: [
                  {
                    type: "color",
                    value: "Red",
                    confidence: "high",
                    uncertainty: "Material and dimensions cannot be determined",
                  },
                ],
                notes: [],
              }
            : { keywords: [], notes: [] },
        model: "synthetic-model",
        prompt_version: "test",
      },
    }),
  );
  await page.route("**/api/research/library/keywords?**", (r) =>
    r.fulfill({
      json: { items: keywords, total: keywords.length, pageSize: 50 },
    }),
  );
  await page.route("**/api/research/keywords/*", (r) => {
    keywords = keywords.map((k) => ({ ...k, ...r.request().postDataJSON() }));
    return r.fulfill({ json: { saved: true } });
  });
  await page.goto("/#Research");
  await page.getByLabel("Product title", { exact: true }).fill("Red poster");
  await expect(
    page.getByRole("button", {
      name: "Generate keyword suggestions",
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByLabel("I allow these product facts or images", { exact: false })
    .check();
  await page
    .getByRole("button", { name: "Generate keyword suggestions", exact: true })
    .click();
  await expect(
    page.locator("tbody tr").getByRole("combobox").first(),
  ).toHaveValue("suggested");
  await page
    .locator("tbody tr")
    .getByRole("combobox")
    .first()
    .selectOption("approved");
  await page
    .getByRole("button", { name: "Save keyword review", exact: true })
    .click();
  await expect(
    page.locator("tbody tr").getByRole("combobox").first(),
  ).toHaveValue("approved");
  await page
    .getByRole("button", { name: "Analyze product", exact: true })
    .click();
  await page
    .getByLabel("Product images for visible attributes", { exact: true })
    .setInputFiles({
      name: "diagnostic.png",
      mimeType: "image/png",
      buffer: await readFile("server/fixtures/ai-red-square.png"),
    });
  await expect(
    page.getByText("1 image(s) prepared.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Analyze visible attributes", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Visible-attribute review" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Apply reviewed visible notes to product",
      exact: true,
    }),
  ).toBeDisabled();
  await page.getByLabel("color: Red", { exact: false }).check();
  await page
    .getByRole("button", {
      name: "Apply reviewed visible notes to product",
      exact: true,
    })
    .click();
  await expect(
    page.getByLabel("Product description", { exact: true }),
  ).toHaveValue(/Seller-reviewed visual note: Red/);
});
