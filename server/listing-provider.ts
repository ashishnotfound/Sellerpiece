import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { AmazonClient, marketplaces } from "./amazon";
import { limitedResponseBody } from "./amazon-schemas";
import type {
  ListingDraft,
  ProductDefinition,
} from "../src/domain/listing-types";
import { listingError } from "./listing-repository";
const definitionResponse = z.object({
  productType: z.string(),
  marketplaceIds: z.array(z.string()),
  requirements: z.enum(["LISTING", "LISTING_OFFER"]),
  productTypeVersion: z.object({ version: z.string() }),
  schema: z.object({
    checksum: z.string().min(1),
    link: z.object({ resource: z.url() }),
  }),
  propertyGroups: z
    .record(
      z.string(),
      z.object({
        title: z.string().optional(),
        propertyNames: z.array(z.string()).optional(),
      }),
    )
    .default({}),
});
const resultSchema = z.object({
  status: z.string(),
  submissionId: z.string().optional(),
  issues: z
    .array(
      z
        .object({
          code: z.string(),
          message: z.string(),
          severity: z.string(),
          attributeNames: z.array(z.string()).optional(),
        })
        .passthrough(),
    )
    .max(1000)
    .default([]),
});
export async function fetchProductDefinition(
  client: AmazonClient,
  sellerId: string,
  marketplace: "IN" | "US",
  productType: string,
  requirements: "LISTING" | "LISTING_OFFER",
  fetcher: typeof fetch = fetch,
): Promise<ProductDefinition> {
  const result = definitionResponse.parse(
    await client.request(
      `/definitions/2020-09-01/productTypes/${encodeURIComponent(productType)}`,
      {
        marketplaceIds: marketplaces[marketplace].id,
        sellerId,
        requirements,
        requirementsEnforced: "ENFORCED",
        productTypeVersion: "LATEST",
      },
    ),
  );
  if (
    result.productType !== productType ||
    !result.marketplaceIds.includes(marketplaces[marketplace].id) ||
    result.requirements !== requirements
  )
    throw listingError(
      "Amazon definition scope does not match this request.",
      502,
    );
  const url = new URL(result.schema.link.resource);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.endsWith(".amazonaws.com")
  )
    throw listingError(
      "Amazon schema download URL is not an approved AWS endpoint.",
      502,
    );
  const response = await fetcher(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw listingError("Amazon schema download failed.", 502);
  const bytes = await limitedResponseBody(response, 5 * 1024 * 1024);
  if (
    createHash("md5").update(bytes).digest("base64") !== result.schema.checksum
  )
    throw listingError("Amazon schema checksum verification failed.", 502);
  const schema = z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(bytes.toString("utf8")));
  return {
    id: randomUUID(),
    sellerId,
    marketplace,
    productType,
    requirements,
    fetchedAt: new Date().toISOString(),
    version: result.productTypeVersion.version,
    checksum: result.schema.checksum,
    schema,
    groups: result.propertyGroups,
  };
}
const itemPath = (seller: string, sku: string) =>
  `/listings/2021-08-01/items/${encodeURIComponent(seller)}/${encodeURIComponent(sku)}`;
const payload = (draft: ListingDraft) => ({
  productType: draft.data.productType,
  requirements:
    draft.data.creationType === "offer" ? "LISTING_OFFER" : "LISTING",
  attributes: draft.data.attributes,
});
export async function previewListing(
  client: AmazonClient,
  seller: string,
  draft: ListingDraft,
) {
  return resultSchema.parse(
    await client.request(
      itemPath(seller, draft.data.sku),
      {
        marketplaceIds: marketplaces[draft.data.marketplace].id,
        mode: "VALIDATION_PREVIEW",
      },
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload(draft)),
      },
    ),
  );
}
export async function readListing(
  client: AmazonClient,
  seller: string,
  draft: ListingDraft,
) {
  return z
    .object({
      sku: z.string(),
      summaries: z.array(z.record(z.string(), z.unknown())).default([]),
      issues: z.array(z.record(z.string(), z.unknown())).default([]),
      attributes: z.record(z.string(), z.unknown()).optional(),
    })
    .parse(
      await client.request(itemPath(seller, draft.data.sku), {
        marketplaceIds: marketplaces[draft.data.marketplace].id,
        includedData: "summaries,issues,attributes",
      }),
    );
}
export async function publishNewListing(
  client: AmazonClient,
  seller: string,
  draft: ListingDraft,
) {
  try {
    await readListing(client, seller, draft);
    throw listingError(
      "This SKU already exists on Amazon. Full replacements of existing listings are not enabled.",
      409,
    );
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;
  }
  return resultSchema.parse(
    await client.request(
      itemPath(seller, draft.data.sku),
      { marketplaceIds: marketplaces[draft.data.marketplace].id },
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload(draft)),
      },
      false,
    ),
  );
}
