import type { Product, Workspace } from "./types";
const marketplaceIds: Record<string, string> = {
  IN: "A21TJRUUN4KGV",
  US: "ATVPDKIKX0DER",
};
export const inventorySources = [
  { key: "amazonFbm", label: "FBM quantity", title: "FBM available" },
  {
    key: "amazonFba",
    label: "FBA fulfillable quantity",
    title: "FBA fulfillable",
  },
  {
    key: "amazonFbaInbound",
    label: "FBA inbound quantity",
    title: "FBA inbound",
  },
] as const;
export type InventorySourceKey = (typeof inventorySources)[number]["key"];
/** Never assign old shared stock to a fulfillment channel or combine sources. */
export function inventoryObservation(
  product: Product,
  key: InventorySourceKey,
  account: Workspace["repricerAccount"],
) {
  const value = product[key];
  if (
    !value ||
    !account ||
    value.sellerId !== account.sellerId ||
    account.marketplace !== product.marketplace ||
    value.marketplaceId !== marketplaceIds[product.marketplace] ||
    !Number.isSafeInteger(value.quantity) ||
    value.quantity < 0 ||
    value.sku !== product.sku ||
    value.marketplace !== product.marketplace ||
    (value.asin !== undefined && value.asin !== product.asin) ||
    !Number.isFinite(Date.parse(value.observedAt)) ||
    value.source !==
      (key === "amazonFbm"
        ? "listings-fulfillmentAvailability"
        : "fba-inventory") ||
    value.channel !== (key === "amazonFbm" ? "DEFAULT" : "AMAZON")
  )
    return undefined;
  return value;
}
