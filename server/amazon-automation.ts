import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AmazonClient, decimalMinor, marketplaces } from "./amazon";
import { isProtected, reprice } from "../src/domain/repricer";
import type { Observation, Proposal } from "../src/domain/automation-types";
import type { Product, Workspace } from "../src/domain/types";
import type { ListingBinding } from "../src/domain/repricer-financial";
const amount = z.object({
  Amount: z.union([z.string(), z.number()]),
  CurrencyCode: z.enum(["INR", "USD"]),
});
const offersSchema = z.object({
  payload: z.object({
    ASIN: z.string(),
    SKU: z.string().optional(),
    MarketplaceID: z.string().optional(),
    marketplaceId: z.string().optional(),
    Identifier: z
      .object({
        MarketplaceId: z.string(),
        ASIN: z.string().optional(),
        SellerSKU: z.string().optional(),
      })
      .optional(),
    status: z.literal("Success"),
    Offers: z
      .array(
        z.object({
          SellerId: z.string(),
          SubCondition: z.string(),
          ListingPrice: amount,
          Shipping: amount,
          IsFulfilledByAmazon: z.boolean(),
          IsBuyBoxWinner: z.boolean().optional(),
          MyOffer: z.boolean().optional(),
          ShippingTime: z
            .object({
              minimumHours: z.number().int().min(0).optional(),
              maximumHours: z.number().int().min(0).optional(),
            })
            .optional(),
          IsFeaturedMerchant: z.boolean().optional(),
          SellerFeedbackRating: z
            .object({
              SellerPositiveFeedbackRating: z
                .number()
                .min(0)
                .max(100)
                .optional(),
            })
            .optional(),
        }),
      )
      .max(1000),
  }),
});
export async function readCompetitorOffers(
  client: AmazonClient,
  product: Product,
  sellerId: string,
  now = new Date().toISOString(),
  binding?: Omit<ListingBinding, "fulfillment">,
): Promise<Observation> {
  const market = marketplaces[product.marketplace as "IN" | "US"];
  if (!market || market.currency !== product.currency)
    throw new Error("Unsupported marketplace/currency");
  const page = offersSchema.parse(
    await client.request(
      `/products/pricing/v0/listings/${encodeURIComponent(product.sku)}/offers`,
      {
        MarketplaceId: market.id,
        ItemCondition: "New",
        CustomerType: "Consumer",
      },
    ),
  );
  if (page.payload.ASIN !== product.asin)
    throw new Error("Offer ASIN mismatch");
  const skuEcho = page.payload.SKU ?? page.payload.Identifier?.SellerSKU;
  if (
    skuEcho !== product.sku ||
    (page.payload.SKU &&
      page.payload.Identifier?.SellerSKU &&
      page.payload.SKU !== page.payload.Identifier.SellerSKU)
  )
    throw new Error("Offer seller SKU identity mismatch or missing echo");
  const echoes = [
    page.payload.MarketplaceID,
    page.payload.marketplaceId,
    page.payload.Identifier?.MarketplaceId,
  ].filter(Boolean);
  if (
    !echoes.length ||
    echoes.some((id) => id !== market.id) ||
    (page.payload.Identifier?.ASIN &&
      page.payload.Identifier.ASIN !== product.asin)
  )
    throw new Error("Offer marketplace/ASIN identity mismatch or missing echo");
  if (!Number.isFinite(Date.parse(now)) || Date.parse(now) > Date.now())
    throw new Error("Invalid offer timestamp");
  const offers = page.payload.Offers.map((o) => {
    if (
      o.ListingPrice.CurrencyCode !== product.currency ||
      o.Shipping.CurrencyCode !== product.currency
    )
      throw new Error("Offer currency mismatch");
    const price = decimalMinor(o.ListingPrice.Amount),
      shipping = decimalMinor(o.Shipping.Amount);
    if (price <= 0 || shipping < 0) throw new Error("Invalid offer price");
    return {
      sellerId: o.SellerId,
      price,
      shipping,
      fulfillment: o.IsFulfilledByAmazon ? ("FBA" as const) : ("FBM" as const),
      featured: o.IsBuyBoxWinner ?? false,
      condition:
        o.SubCondition.toLowerCase() === "new"
          ? ("New" as const)
          : ("Used" as const),
      sellerRating: o.SellerFeedbackRating?.SellerPositiveFeedbackRating,
      eligible: o.IsFeaturedMerchant,
      delivery:
        o.ShippingTime?.minimumHours !== undefined &&
        o.ShippingTime?.maximumHours !== undefined
          ? `Ships in ${o.ShippingTime.minimumHours}–${o.ShippingTime.maximumHours} hours (provider estimate)`
          : undefined,
      myOffer: o.MyOffer,
    };
  });
  if (offers.some((o) => o.myOffer && o.sellerId !== sellerId))
    throw new Error("Own-offer seller identity mismatch");
  const ownOffers = offers.filter(
    (o) => o.sellerId === sellerId && o.myOffer === true,
  );
  if (ownOffers.length > 1)
    throw new Error(
      "Ambiguous own offers; verify exact SKU and fulfillment before repricing",
    );
  const own = ownOffers[0];
  if (!own)
    throw new Error(
      "Own offer not returned; cannot verify current listing price",
    );
  return {
    binding: binding ? { ...binding, fulfillment: own.fulfillment } : undefined,
    quality: {
      coverage: "Lowest offers",
      eligibility:
        own.eligible === undefined
          ? "Unknown"
          : own.eligible
            ? "Eligible"
            : "Ineligible",
      confidence: "Provider",
    },
    id: randomUUID(),
    productId: product.id,
    observedAt: now,
    source: "Amazon",
    ownPrice: own.price,
    ownFulfillment: own.fulfillment,
    ownLanded: own.price + own.shipping,
    ownFeatured:
      page.payload.Offers.find(
        (o) => o.SellerId === sellerId && o.MyOffer === true,
      )?.IsBuyBoxWinner ?? null,
    offers: offers.filter((o) => o.sellerId !== sellerId),
  };
}
const purchasable = z
  .object({
    marketplace_id: z.string(),
    currency: z.string(),
    audience: z.string().optional(),
    our_price: z.array(
      z
        .object({
          schedule: z.array(
            z
              .object({
                value_with_tax: z.number(),
                start_at: z.string().optional(),
                end_at: z.string().optional(),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
  })
  .passthrough();
const listingSchema = z.object({
  sku: z.string(),
  summaries: z.array(
    z.object({
      marketplaceId: z.string(),
      productType: z.string(),
      asin: z.string(),
    }),
  ),
  attributes: z
    .object({ purchasable_offer: z.array(purchasable) })
    .passthrough(),
});
// A provider validation preview cannot persist listing changes. Actual writes
// require a durable authorized executor, which is deliberately not exposed here.
export async function validatePricePreview(
  client: AmazonClient,
  workspace: Workspace,
  proposal: Proposal,
  sellerId: string,
  now = new Date().toISOString(),
) {
  const product = workspace.products.find((p) => p.id === proposal.entityId);
  if (
    !product ||
    !workspace.automation ||
    isProtected(product, workspace.automation)
  )
    throw new Error("Protected or unavailable listing");
  const decision = reprice(workspace, product, now);
  if (workspace.repricerAccount?.sellerId !== sellerId)
    throw new Error("Preview seller identity mismatch");
  if (
    decision.rejection ||
    decision.before !== proposal.before ||
    decision.after !== proposal.after
  )
    throw new Error("Repricing decision is stale or outside safety guards");
  const market = marketplaces[product.marketplace as "IN" | "US"];
  const path = `/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(product.sku)}`;
  const listing = listingSchema.parse(
    await client.request(path, {
      marketplaceIds: market.id,
      includedData: "summaries,attributes",
    }),
  );
  const summary = listing.summaries.find((s) => s.marketplaceId === market.id);
  if (listing.sku !== product.sku || summary?.asin !== product.asin)
    throw new Error("Listing SKU/ASIN identity mismatch");
  const attributes = structuredClone(listing.attributes.purchasable_offer);
  const offer = attributes.find(
    (o) =>
      o.marketplace_id === market.id &&
      o.currency === product.currency &&
      (!o.audience || o.audience === "ALL"),
  );
  if (
    !summary ||
    !offer ||
    offer.our_price.length !== 1 ||
    offer.our_price[0].schedule.length !== 1 ||
    offer.our_price[0].schedule[0].start_at ||
    offer.our_price[0].schedule[0].end_at
  )
    throw new Error("Unsupported listing schedule; manual review required");
  if (
    decimalMinor(offer.our_price[0].schedule[0].value_with_tax) !==
    proposal.before
  )
    throw new Error("Listing price changed after observation");
  offer.our_price[0].schedule[0].value_with_tax = proposal.after / 100;
  // Preview is non-persistent; accepted validation is never treated as an
  // applied price. A durable executor must subsequently verify the live offer.
  return z
    .object({
      status: z.enum(["VALID", "INVALID", "ACCEPTED"]),
      submissionId: z.string(),
      issues: z
        .array(
          z
            .object({
              code: z.string(),
              message: z.string(),
              severity: z.string(),
            })
            .passthrough(),
        )
        .optional(),
    })
    .parse(
      await client.request(
        path,
        {
          marketplaceIds: market.id,
          mode: "VALIDATION_PREVIEW",
          includedData: "issues",
        },
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productType: summary.productType,
            patches: [
              {
                op: "replace",
                path: "/attributes/purchasable_offer",
                value: attributes,
              },
            ],
          }),
        },
      ),
    );
}
