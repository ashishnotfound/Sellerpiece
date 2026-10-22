import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  ListingFileStore,
  ListingRepository,
} from "../../server/listing-repository";
import type { ProductDefinition } from "../../src/domain/listing-types";
import { emptyListing } from "../../src/domain/mass-editor";
const id = randomUUID();
const schema = {
  type: "object",
  required: ["brand", "bullet_point", "item_dimensions"],
  $defs: { text: { type: "string", minLength: 2 } },
  properties: {
    brand: { $ref: "#/$defs/text", title: "Brand" },
    bullet_point: {
      title: "Bullet points",
      type: "array",
      minItems: 5,
      maxItems: 10,
      items: {
        type: "object",
        required: ["value"],
        properties: { value: { type: "string", minLength: 2, title: "Text" } },
      },
    },
    item_dimensions: {
      title: "Package dimensions",
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: {
        type: "object",
        required: ["length"],
        properties: {
          length: {
            type: "object",
            title: "Length",
            required: ["value", "unit"],
            properties: {
              value: { type: "number", minimum: 0.1, title: "Value" },
              unit: {
                type: "string",
                enum: ["centimeters", "inches"],
                title: "Unit",
              },
            },
          },
        },
      },
    },
    hazardous: { type: "boolean", title: "Hazardous" },
    safety_note: { type: "string", title: "Safety note", minLength: 3 },
  },
  allOf: [
    {
      if: {
        required: ["hazardous"],
        properties: { hazardous: { const: true } },
      },
      then: { required: ["safety_note"] },
    },
  ],
};
test.beforeAll(async () => {
  const definition: ProductDefinition = {
    id,
    sellerId: "SYNTHETIC_FORM_TEST",
    marketplace: "IN",
    productType: "PHASE3C_FORM",
    requirements: "LISTING",
    fetchedAt: new Date().toISOString(),
    version: "synthetic-form-v1",
    checksum: "not-amazon-data",
    schema,
    groups: {
      identity: { title: "Identity", propertyNames: ["brand"] },
      copy: { title: "Description", propertyNames: ["bullet_point"] },
      shipping: { title: "Dimensions", propertyNames: ["item_dimensions"] },
    },
  };
  await new ListingRepository(
    null,
    new ListingFileStore(
      path.resolve(".testdata/e2e-workspace.json.listings.json"),
    ),
  ).addDefinition(definition);
});
test("single category form edits references, five bullets, units and conditions, persists across tabs and reload", async ({
  page,
}, info) => {
  const sku = "FORM-" + randomUUID();
  const response = await page.request.post("/api/listings", {
    data: {
      data: {
        ...emptyListing("IN"),
        name: "Schema form test",
        sku,
        productType: "PHASE3C_FORM",
      },
      revision: 0,
      definitionId: id,
    },
  });
  expect(response.status()).toBe(201);
  const draft = await response.json();
  await page.goto("/#Listing Manager");
  await page.getByLabel("Search drafts").fill(sku);
  await page
    .getByRole("row")
    .filter({ hasText: sku })
    .getByRole("button", { name: "Open draft", exact: true })
    .click();
  await page.getByRole("button", { name: "Attributes", exact: true }).click();
  await page
    .getByLabel("Category: Brand", { exact: true })
    .fill("Manual brand");
  for (let i = 1; i <= 5; i++)
    await page
      .getByLabel(`Category: Bullet points ${i} / Text`, { exact: true })
      .fill("Supplied fact " + i);
  await page
    .getByLabel("Category: Package dimensions 1 / Length / Value", {
      exact: true,
    })
    .fill("23.5");
  await page
    .getByLabel("Category: Package dimensions 1 / Length / Unit", {
      exact: true,
    })
    .selectOption({ label: "centimeters" });
  await page
    .getByLabel("Category: Hazardous", { exact: true })
    .selectOption("true");
  await expect(
    page.getByLabel("Category: Safety note", { exact: true }),
  ).toHaveAttribute("aria-required", "true");
  await page
    .getByLabel("Category: Safety note", { exact: true })
    .fill("Seller supplied safety instructions");
  await page
    .getByLabel("Category: Hazardous", { exact: true })
    .selectOption("false");
  await expect(
    page.getByLabel("Category: Safety note", { exact: true }),
  ).toHaveValue("Seller supplied safety instructions");
  await expect(
    page.getByLabel("Category: Safety note", { exact: true }),
  ).toHaveAttribute("aria-required", "false");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByRole("button", { name: "Attributes", exact: true }).click();
  await expect(page.getByLabel("Category: Brand", { exact: true })).toHaveValue(
    "Manual brand",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Draft saved" }),
  ).toBeVisible();
  const stored = await (
    await page.request.get("/api/listings/" + draft.id)
  ).json();
  expect(stored.draft.data.attributes.bullet_point).toHaveLength(5);
  expect(stored.draft.data.attributes.item_dimensions).toEqual([
    { length: { value: 23.5, unit: "centimeters" } },
  ]);
  await page.reload();
  await page.getByLabel("Search drafts").fill(sku);
  await page
    .getByRole("row")
    .filter({ hasText: sku })
    .getByRole("button", { name: "Open draft", exact: true })
    .click();
  await page.getByRole("button", { name: "Attributes", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: info.outputPath("category-mobile.png"),
    fullPage: true,
  });
});
test("shared category attributes inherit while per-product overrides survive refresh", async ({
  page,
}) => {
  await page.goto("/#Local Bulk Builder");
  await page
    .getByRole("button", { name: "Create product batch", exact: true })
    .click();
  await page
    .getByLabel("Product-type definition", { exact: true })
    .selectOption(id);
  await page
    .getByLabel("Shared category: Brand", { exact: true })
    .fill("Shared category brand");
  await page
    .getByRole("button", { name: "Confirm shared information", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit product 1", exact: true })
    .click();
  await expect(page.getByLabel("Category: Brand", { exact: true })).toHaveValue(
    "Shared category brand",
  );
  await page
    .getByLabel("Category: Brand", { exact: true })
    .fill("Individual category brand");
  await page
    .locator("summary")
    .filter({ hasText: "1. Shared information" })
    .click();
  await page
    .getByLabel("Shared category: Brand", { exact: true })
    .fill("Changed category brand");
  await expect(page.getByLabel("Category: Brand", { exact: true })).toHaveValue(
    "Individual category brand",
  );
  await expect(page.getByText(/^Saved locally —/)).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Restore local draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit product 1", exact: true })
    .click();
  await expect(page.getByLabel("Category: Brand", { exact: true })).toHaveValue(
    "Individual category brand",
  );
});
