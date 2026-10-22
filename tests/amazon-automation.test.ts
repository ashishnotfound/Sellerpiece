import { expect, it, vi } from "vitest";
import { AmazonClient } from "../server/amazon";
import {
  readCompetitorOffers,
  validatePricePreview,
} from "../server/amazon-automation";
import { executeAutomation } from "../server/automation-engine";
import { defaultAutomation } from "../src/domain/automation";
import type { RepricingRule } from "../src/domain/automation-types";
import { createFixture } from "../src/domain/fixtures";
const product = createFixture().products[0];
it("submits only a non-persistent listing preview and rejects protected listings before network access", async () => {
  const w = createFixture();
  w.automation = defaultAutomation();
  const now = "2026-10-13T10:00:00Z";
  executeAutomation(w, { type: "seedSimulation" }, "owner", now);
  const rule: RepricingRule & { currency: "INR" } = {
    id: "r",
    currency: "INR",
    name: "Preview",
    enabled: true,
    priority: 10,
    scope: { kind: "All", value: "" },
    strategy: "Undercut lowest",
    minPrice: 40000,
    maxPrice: 150000,
    minProfit: 5000,
    marginBps: 1000,
    adjustment: 100,
    maxMoveBps: 2000,
    cooldownMinutes: 60,
    dailyLimit: 5,
    staleMinutes: 60,
    lookbackDays: 14,
    lowVelocity: 1,
    highVelocity: 10,
    fulfillment: "Any",
    increaseWithoutCompetition: false,
    startHour: 0,
    endHour: 24,
  };
  executeAutomation(w, { type: "rule", rule }, "owner", now);
  executeAutomation(
    w,
    { type: "assignment", productIds: ["p1"], ruleIds: ["r"], enabled: true },
    "owner",
    now,
  );
  executeAutomation(
    w,
    {
      type: "controls",
      module: "repricer",
      control: {
        ...w.automation.repricer,
        enabled: true,
        mode: "Manual approval",
      },
      confirm: true,
    },
    "owner",
    now,
  );
  executeAutomation(
    w,
    { type: "run", module: "repricer", productIds: ["p1"] },
    "owner",
    now,
  );
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          sku: product.sku,
          summaries: [
            {
              marketplaceId: "A21TJRUUN4KGV",
              productType: "BOTTLE",
              asin: product.asin,
            },
          ],
          attributes: {
            purchasable_offer: [
              {
                marketplace_id: "A21TJRUUN4KGV",
                currency: "INR",
                audience: "ALL",
                our_price: [
                  { schedule: [{ value_with_tax: product.price / 100 }] },
                ],
                custom_preserved: "keep",
              },
            ],
          },
        }),
        { status: 200 },
      ),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "VALID",
          submissionId: "preview-only",
          issues: [],
        }),
        { status: 200 },
      ),
    );
  const client = new AmazonClient(
    "sp",
    "EU",
    "token",
    "client",
    undefined,
    mock,
  );
  const proposal = w.automation.proposals.at(-1)!;
  const result = await validatePricePreview(
    client,
    w,
    proposal,
    "simulation-own",
    now,
  );
  expect(result.status).toBe("VALID");
  expect(String(mock.mock.calls[1][0])).toContain("mode=VALIDATION_PREVIEW");
  const body = JSON.parse(mock.mock.calls[1][1].body);
  expect(body.patches[0].value[0].custom_preserved).toBe("keep");
  expect(w.products[0].price).toBe(product.price);
  w.automation.protections.push({ kind: "SKU", value: product.sku });
  await expect(
    validatePricePreview(client, w, proposal, "seller", now),
  ).rejects.toThrow("Protected");
  expect(mock).toHaveBeenCalledTimes(2);
});
const offer = (sellerId: string, price: number) => ({
  MyOffer: sellerId === "own",
  SellerId: sellerId,
  SubCondition: "new",
  ListingPrice: { Amount: price, CurrencyCode: "INR" },
  Shipping: { Amount: 10, CurrencyCode: "INR" },
  IsFulfilledByAmazon: true,
});
it("uses the requested SKU's MyOffer ownership rather than a sibling seller offer", async () => {
  const mock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        payload: {
          ASIN: product.asin,
          SKU: product.sku,
          marketplaceId: "A21TJRUUN4KGV",
          status: "Success",
          Offers: [
            { ...offer("own", 800), MyOffer: false, IsBuyBoxWinner: true },
            { ...offer("own", 899), MyOffer: true, IsBuyBoxWinner: false },
            offer("other", 890),
          ],
        },
      }),
      { status: 200 },
    ),
  );
  const result = await readCompetitorOffers(
    new AmazonClient("sp", "EU", "test", "test", undefined, mock),
    product,
    "own",
    "2026-10-13T10:00:00Z",
  );
  expect(result.ownPrice).toBe(89900);
  expect(result.ownFeatured).toBe(false);
  expect(result.offers).toHaveLength(1);
  expect(String(mock.mock.calls[0][0])).toContain(
    "/listings/" + product.sku + "/offers",
  );
});
it("validates authorized offer data, excludes own offer, and preserves missing Featured Offer signals", async () => {
  const mock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        payload: {
          ASIN: product.asin,
          SKU: product.sku,
          Identifier: { MarketplaceId: "A21TJRUUN4KGV", ASIN: product.asin },
          status: "Success",
          Offers: [offer("own", 899), offer("other", 890)],
        },
      }),
      { status: 200 },
    ),
  );
  const client = new AmazonClient(
    "sp",
    "EU",
    "token",
    "client",
    undefined,
    mock,
  );
  const result = await readCompetitorOffers(
    client,
    product,
    "own",
    "2026-10-13T10:00:00Z",
  );
  expect(result.ownLanded).toBe(90900);
  expect(result.ownFeatured).toBeNull();
  expect(result.offers).toHaveLength(1);
  expect(result.source).toBe("Amazon");
  expect(String(mock.mock.calls[0][0])).toContain(
    "MarketplaceId=A21TJRUUN4KGV",
  );
});
it("rejects currency mismatch, missing own price and real HTTP failures", async () => {
  const data = {
    payload: {
      ASIN: product.asin,
      SKU: product.sku,
      Identifier: { MarketplaceId: "A21TJRUUN4KGV", ASIN: product.asin },
      status: "Success",
      Offers: [
        { ...offer("own", 899), Shipping: { Amount: 10, CurrencyCode: "USD" } },
      ],
    },
  };
  const client = new AmazonClient(
    "sp",
    "EU",
    "token",
    "client",
    undefined,
    vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(data), { status: 200 })),
  );
  await expect(readCompetitorOffers(client, product, "own")).rejects.toThrow(
    "currency",
  );
  const denied = new AmazonClient(
    "sp",
    "EU",
    "token",
    "client",
    undefined,
    vi.fn().mockResolvedValue(new Response("Forbidden", { status: 403 })),
  );
  await expect(readCompetitorOffers(denied, product, "own")).rejects.toThrow(
    "403",
  );
});
