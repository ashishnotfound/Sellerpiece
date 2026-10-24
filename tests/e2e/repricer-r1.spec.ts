import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXTURE_TODAY } from "../../src/domain/fixtures";
import { repricerAuditFixture } from "../fixtures/repricer-audit";

test("seller reviews legacy costs, saves fee bands, reloads model history and sees decision provenance", async ({
  page,
  request,
}) => {
  await page.clock.setFixedTime(new Date(FIXTURE_TODAY + "T12:00:00.000Z"));
  const post = async (data: unknown) => {
    const r = await request.post("/api/fixture/automation/actions", { data });
    expect(r.ok()).toBe(true);
    return r.json();
  };
  const seeded = await post({ type: "seedSimulation" });
  const p = seeded.products.find(
    (p: { sku: string }) => p.sku === "MAT-YOGA-TEAL",
  );
  const m = seeded.automation.models.find(
    (m: { productId: string }) => m.productId === p.id,
  );
  const nextReviewedRevision = m.financial.revision + 1;
  await post({
    type: "protection",
    scope: { kind: "SKU", value: p.sku },
    protected: false,
  });
  const {
    financial: _financial,
    confirmedAt: _confirmedAt,
    source: _source,
    ...legacy
  } = m;
  void _financial;
  void _confirmedAt;
  void _source;
  await post({ type: "model", model: legacy });
  const rule = {
    ...repricerAuditFixture().r,
    id: "review-r1",
    name: "Reviewed contribution",
    currency: "INR",
    minPrice: 5000,
    maxPrice: 200000,
  };
  await post({ type: "rule", rule });
  await post({
    type: "assignment",
    productIds: [p.id],
    ruleIds: [rule.id],
    enabled: true,
    enrolled: true,
  });
  await post({
    type: "controls",
    module: "repricer",
    control: {
      ...seeded.automation.repricer,
      enabled: true,
      mode: "Recommendations",
      emergencyStop: false,
    },
    confirm: true,
  });
  await page.goto("/#Repricer");
  const row = page.getByRole("row").filter({
    has: page.getByRole("checkbox", {
      name: "Select MAT-YOGA-TEAL",
      exact: true,
    }),
  });
  await expect(
    row.getByText("Held: Missing Costs", { exact: true }),
  ).toBeVisible();
  await row.getByRole("button", { name: "Cost model", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByLabel("shipping evidence", { exact: true }),
  ).toHaveValue("Unknown");
  await dialog
    .getByLabel("Reviewed source / document reference")
    .fill("Seller reviewed synthetic fixture only");
  await dialog.getByLabel("Fee schedule version").fill("review-e2e-v1");
  await dialog
    .getByRole("button", {
      name: "Use this document date for missing non-product inputs",
    })
    .click();
  await dialog.getByLabel("Maximum underlying input age (days)").fill("365");
  for (const id of [
    "cogs",
    "packaging",
    "referral",
    "shipping",
    "returns",
    "advertising",
    "discount",
    "customerShipping",
  ])
    await dialog
      .getByLabel(id + " evidence", { exact: true })
      .selectOption("Known");
  for (const id of ["fixed", "fulfillment", "tax"])
    await dialog
      .getByLabel(id + " evidence", { exact: true })
      .selectOption("Not applicable");
  await dialog.getByRole("button", { name: "Add applicable fee" }).click();
  await dialog.getByLabel("Percentage fee (%)", { exact: true }).fill("17");
  await dialog.getByRole("button", { name: "Add price band" }).click();
  await dialog
    .getByLabel("To (excluded; blank means no limit)", { exact: true })
    .first()
    .fill("1000");
  await dialog
    .getByLabel("From (included)", { exact: true })
    .nth(1)
    .fill("1000");
  await dialog
    .getByLabel("Percentage fee (%)", { exact: true })
    .nth(1)
    .fill("17");
  await dialog.getByLabel("I reviewed every value", { exact: false }).check();
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
  }
  expect(
    (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
  ).toEqual([]);
  await page.screenshot({
    path: "artifacts/screenshots/repricer-r1-financial-review.png",
    fullPage: true,
  });
  await dialog.getByRole("button", { name: "Save reviewed model" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await row.getByRole("button", { name: "Cost model", exact: true }).click();
  await expect(dialog.getByLabel("Fee schedule version")).toHaveValue(
    "review-e2e-v1",
  );
  await expect(dialog.getByText(/Saved prior versions:/)).toContainText(
    `Current revision: ${nextReviewedRevision}`,
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  const stored = await (await request.get("/api/fixture/workspace")).json();
  expect(
    stored.automation.models.find(
      (model: { productId: string }) => model.productId === p.id,
    ).financial.revision,
  ).toBe(nextReviewedRevision);
  expect(
    stored.automation.modelHistory.some(
      (model: { productId: string; financial?: { revision: number } }) =>
        model.productId === p.id &&
        model.financial?.revision === m.financial.revision,
    ),
  ).toBe(true);
  expect(
    stored.automation.models.find(
      (m: { productId: string }) => m.productId === p.id,
    ).financial.fees[0].bands,
  ).toMatchObject([
    { from: 0, to: 100000, rateBps: 1700 },
    { from: 100000, rateBps: 1700 },
  ]);
  expect(
    stored.automation.modelHistory.some(
      (m: { productId: string }) => m.productId === p.id,
    ),
  ).toBe(true);
  expect(stored.products.find((x: { id: string }) => x.id === p.id).price).toBe(
    p.price,
  );
  await post({ type: "run", module: "repricer", productIds: [p.id] });
  await page.reload();
  await row.getByRole("button", { name: p.name, exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Decision explanation" }),
  ).toContainText("review-e2e-v1");
  await expect(
    page.getByRole("region", { name: "Decision explanation" }),
  ).toContainText("Amazon price application remains disabled");
});
