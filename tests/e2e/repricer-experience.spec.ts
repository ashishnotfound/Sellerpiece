import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Workspace } from "../../src/domain/types";
import { FIXTURE_TODAY } from "../../src/domain/fixtures";
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(FIXTURE_TODAY + "T12:00:00.000Z"));
});

test("seller creates a profile, assigns and enrolls exactly three SKUs, edits safe prices and persists pause/removal", async ({
  page,
  request,
}) => {
  const catalog: Workspace = await (
    await request.get("/api/fixture/workspace")
  ).json();
  await request.post("/api/fixture/automation/actions", {
    data: {
      type: "assignment",
      productIds: catalog.products.map((p) => p.id),
      ruleIds: [],
      enabled: false,
      enrolled: false,
    },
  });
  const skus = ["ORG-GLASS-SET", "MAT-YOGA-TEAL", "LAMP-DESK-01"];
  const productIds = catalog.products
    .filter((p) => skus.includes(p.sku))
    .map((p) => p.id);
  await page.goto("/#Repricer");
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  await page
    .getByRole("button", { name: "Create profile", exact: true })
    .click();
  await page
    .getByLabel("Profile name", { exact: true })
    .fill("Everyday seller profile");
  await expect(
    page.getByLabel("Cooldown (minutes)", { exact: true }),
  ).toBeHidden();
  await expect(
    page.getByLabel("Liquidation target date", { exact: true }),
  ).toBeHidden();
  await page.getByLabel("Minimum price (INR)", { exact: true }).fill("100");
  await page.getByLabel("Maximum price (INR)", { exact: true }).fill("5000");
  await page
    .getByLabel("Minimum unit profit (INR)", { exact: true })
    .fill("10");
  for (const sku of skus)
    await page.getByLabel(`Choose ${sku}`, { exact: true }).check();
  await page.getByRole("dialog").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({
    path: "artifacts/screenshots/repricer-simple-profile-1440.png",
    fullPage: true,
  });
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth + 1,
      ),
    ).toBe(true);
  }
  await page.screenshot({
    path: "artifacts/screenshots/repricer-simple-profile-1024.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  await page
    .getByRole("button", { name: "Save configuration", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  let saved: Workspace = await (
    await request.get("/api/fixture/workspace")
  ).json();
  const rule = saved.automation!.rules.find(
    (r) => r.name === "Everyday seller profile",
  )!;
  await page.screenshot({
    path: "artifacts/screenshots/repricer-profile-list-1440.png",
    fullPage: true,
  });
  expect(
    saved
      .automation!.assignments.filter((a) => a.ruleIds.includes(rule.id))
      .map((a) => a.productId)
      .sort(),
  ).toEqual([...productIds].sort());
  expect(
    saved.automation!.assignments.every(
      (a) => a.enrolled === false && !a.enabled,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Add Products to Repricer", exact: true })
    .click();
  await page
    .getByLabel("Assigned pricing profile", { exact: true })
    .selectOption(rule.id);
  await page.getByLabel("Search listings", { exact: true }).fill("ORG-GLASS");
  await page
    .getByRole("button", { name: "Select filtered products", exact: true })
    .click();
  await page.getByLabel("Search listings", { exact: true }).fill("");
  for (const sku of skus.slice(1))
    await page.getByLabel(`Choose ${sku}`, { exact: true }).check();
  await page.screenshot({
    path: "artifacts/screenshots/repricer-add-products-1440.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Enroll selected · paused", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByLabel("Select BOT-SAGE-750", { exact: true }),
  ).toHaveCount(0);
  const jar = page
    .getByRole("row")
    .filter({ has: page.getByLabel("Select ORG-GLASS-SET", { exact: true }) });
  await expect(
    jar.getByText("Enrolled · paused", { exact: true }),
  ).toBeVisible();
  await jar.getByRole("button", { name: "Edit pricing", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Price preview", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page
    .getByRole("button", {
      name: "Refresh simulation observations & assumptions",
      exact: true,
    })
    .click();
  await jar.getByRole("button", { name: "Edit pricing", exact: true }).click();
  await page
    .getByLabel("Fixed product minimum (INR)", { exact: true })
    .fill("1000");
  await page
    .getByLabel("Fixed product maximum (INR)", { exact: true })
    .fill("2200");
  await expect(
    page.getByText("Estimated profit at minimum", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/screenshots/repricer-edit-pricing-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 320, height: 900 });
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/screenshots/repricer-edit-pricing-320.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  saved = await (await request.get("/api/fixture/workspace")).json();
  expect(
    saved
      .automation!.assignments.filter((a) => a.enrolled)
      .map((a) => a.productId)
      .sort(),
  ).toEqual([...productIds].sort());
  expect(
    saved.automation!.assignments.find((a) => a.productId === productIds[0]),
  ).toMatchObject({ minPrice: 100000, maxPrice: 220000, enabled: false });
  await jar.getByRole("button", { name: "Edit pricing", exact: true }).click();
  await page
    .getByLabel("Fixed product minimum (INR)", { exact: true })
    .fill("3000");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Minimum cannot exceed maximum",
  );
  await expect(
    page.getByLabel("Fixed product minimum (INR)", { exact: true }),
  ).toHaveValue("3000");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const invalid = await request.post("/api/fixture/automation/actions", {
    data: {
      type: "listingBounds",
      productId: productIds[0],
      minPrice: 300000,
      maxPrice: 220000,
    },
  });
  expect(invalid.status()).toBe(400);
  await page
    .getByRole("button", {
      name: "Refresh simulation observations & assumptions",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page.getByText("Live Amazon pricing writes are disabled.", {
      exact: false,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Configure automation and safety",
      exact: true,
    })
    .click();
  await page.getByLabel("Enable this automation engine").check();
  await page.getByLabel("Keep emergency stop active").uncheck();
  await page.getByLabel("Execution mode").selectOption("Dry run");
  await page
    .getByLabel(
      "I authorize these settings and any explicitly enabled automatic simulation",
    )
    .check();
  await page
    .getByRole("button", { name: "Save configuration", exact: true })
    .click();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await jar
    .getByRole("button", { name: "Resume product", exact: true })
    .click();
  await expect(
    jar.getByRole("button", { name: "Pause product", exact: true }),
  ).toBeVisible();
  await jar.getByRole("button", { name: "Edit pricing", exact: true }).click();
  await expect(
    page.getByText("Competitor data is missing or stale", { exact: false }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Simulation", { exact: false }).last(),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/screenshots/repricer-live-preview-1440.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByLabel("Select ORG-GLASS-SET", { exact: true }).check();
  await page.getByRole("button", { name: "Run repricer", exact: true }).click();
  await page.getByRole("button", { name: "Approvals", exact: true }).click();
  await expect(
    page.getByText("Simulated", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await jar.getByRole("button", { name: "Pause product", exact: true }).click();
  await expect(
    jar.getByText("Enrolled · paused", { exact: true }),
  ).toBeVisible();
  const mat = page
    .getByRole("row")
    .filter({ has: page.getByLabel("Select MAT-YOGA-TEAL", { exact: true }) });
  await mat.getByRole("button", { name: "Protection", exact: true }).click();
  await page
    .getByRole("button", { name: "Save configuration", exact: true })
    .click();
  await expect(mat.getByText("Protected", { exact: true })).toBeVisible();
  await mat
    .getByRole("button", { name: "Remove from repricer", exact: true })
    .click();
  await page
    .getByLabel("Remove enrollment and keep pricing configuration and history")
    .check();
  await page
    .getByRole("button", { name: "Save configuration", exact: true })
    .click();
  await expect(mat).toHaveCount(0);
  saved = await (await request.get("/api/fixture/workspace")).json();
  const prices = saved.products.map((p) => p.price);
  await request.post("/api/fixture/automation/actions", {
    data: { type: "run", module: "repricer", productIds },
  });
  const after: Workspace = await (
    await request.get("/api/fixture/workspace")
  ).json();
  expect(after.products.map((p) => p.price)).toEqual(prices);
  expect(
    after.automation!.assignments.find((a) => a.productId === productIds[1]),
  ).toMatchObject({ enrolled: false, enabled: false });
  for (const protection of catalog.automation?.protections ?? [])
    expect(after.automation!.protections).toContainEqual(protection);
  expect(after.automation!.protections).toContainEqual({
    kind: "SKU",
    value: "MAT-YOGA-TEAL",
  });
  await page.screenshot({
    path: "artifacts/screenshots/repricer-enrolled-products-1440.png",
    fullPage: true,
  });
});
