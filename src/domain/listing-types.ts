export type ListingData = {
  imageAssets?: string[];
  name: string;
  sku: string;
  marketplace: "IN" | "US";
  productType: string;
  creationType: "new" | "offer" | "parent" | "child" | "import";
  asin: string;
  parentSku: string;
  attributes: Record<string, unknown>;
  keywords: string[];
  notes: string;
  images: string[];
  archived: boolean;
};
export type ListingDraft = {
  id: string;
  revision: number;
  updatedAt: string;
  data: ListingData;
  definitionId?: string | null;
};
export type ProductDefinition = {
  id: string;
  marketplace: "IN" | "US";
  productType: string;
  sellerId: string;
  requirements: "LISTING" | "LISTING_OFFER";
  fetchedAt: string;
  version: string;
  checksum: string;
  schema: Record<string, unknown>;
  groups: Record<string, { title?: string; propertyNames?: string[] }>;
};
export type ListingIssue = { path: string; message: string; code: string };
export type ListingValidation = {
  ready: boolean;
  issues: ListingIssue[];
  definitionId: string | null;
  checkedAt: string;
};
export type ListingSubmission = {
  id: string;
  draftId: string;
  revision: number;
  status: "intent" | "accepted" | "rejected" | "uncertain" | "observed";
  createdAt: string;
  result: Record<string, unknown>;
};
