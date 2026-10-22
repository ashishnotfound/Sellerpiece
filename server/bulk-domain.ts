import type { BulkJob } from "../src/domain/bulk-types";
import { listingError } from "./listing-repository";
import { assertFeedSchema } from "./bulk-feed-schema";
export * from "../src/domain/bulk-editor";
export function generateFeed(job: BulkJob, sellerId: string) {
  if (job.mass || job.rows.some((r) => r.data.imageAssets?.length))
    throw listingError(
      "Mass Submit drafts and private images need a separately reviewed publication workflow. No Amazon feed was generated.",
      423,
    );
  if (job.rows.some((r) => r.data.creationType === "import"))
    throw listingError(
      "Imported existing listings require a separately authorized update workflow. New-SKU feeds cannot replace them.",
      409,
    );
  if (
    !sellerId ||
    job.rows.some((r) => r.status !== "valid" || r.issues.length) ||
    !job.rows.length
  )
    throw listingError(
      "Every row must pass current schema and family validation before feed generation",
      409,
    );
  const feed = {
    header: {
      sellerId,
      version: "2.0",
      issueLocale: job.marketplace === "IN" ? "en_IN" : "en_US",
    },
    messages: job.rows.map((r, i) => ({
      messageId: i + 1,
      sku: r.data.sku,
      operationType: "UPDATE",
      productType: r.data.productType,
      requirements:
        r.data.creationType === "offer" ? "LISTING_OFFER_ONLY" : "LISTING",
      attributes: r.data.attributes,
    })),
  };
  assertFeedSchema(feed);
  return feed;
}
