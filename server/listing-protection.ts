import type { Identity } from "./supabase";
import type { ListingDraft } from "../src/domain/listing-types";
import type { Product } from "../src/domain/types";
import type { AutomationState } from "../src/domain/automation-types";
import {
  listingAsins,
  protectedDraft,
  protectedListingSnapshot,
} from "./listing-domain";
import { listingError } from "./listing-repository";
import { loadAutomationAuthority } from "./automation-authority";
async function protectionState(id: Identity) {
  return {
    data: { data: (await loadAutomationAuthority(id)).state },
    error: null,
  };
}
export async function checkListingProtection(
  id: Identity | undefined,
  d: ListingDraft,
) {
  if (!id) return;
  const asins = listingAsins(d);
  const [rules, products, asinProducts] = await Promise.all([
    protectionState(id),
    id.client
      .from("products")
      .select("data")
      .eq("tenant_id", id.tenantId)
      .in("data->>sku", [d.data.sku, d.data.parentSku].filter(Boolean))
      .eq("marketplace", d.data.marketplace)
      .limit(101),
    asins.length
      ? id.client
          .from("products")
          .select("data")
          .eq("tenant_id", id.tenantId)
          .eq("marketplace", d.data.marketplace)
          .in("data->>asin", asins)
          .limit(101)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (rules.error || products.error || asinProducts.error)
    throw listingError("Protection state could not be verified.", 503);
  if (
    (products.data?.length ?? 0) > 100 ||
    (asinProducts.data?.length ?? 0) > 100
  )
    throw listingError(
      "Too many matching products to verify listing protection. Review duplicate SKUs.",
      409,
    );
  const state = rules.data?.data as AutomationState | undefined;
  const related = [...(products.data ?? []), ...(asinProducts.data ?? [])];
  enforceListingProtection(
    d,
    state,
    related.map((p) => p.data as Product),
  );
}
export function enforceListingProtection(
  d: ListingDraft,
  state: AutomationState | undefined,
  related: Product[],
) {
  const scopes = state?.protections ?? [];
  if (
    scopes.some((s: { kind: string }) =>
      ["Group", "Category"].includes(s.kind),
    ) &&
    !related.length
  )
    throw listingError(
      "Catalog group/category protections cannot be verified for this new item. Live actions are blocked.",
      403,
    );
  if (
    state &&
    (!Array.isArray(state.assignments) || !Array.isArray(state.protections))
  )
    throw listingError(
      "Protection state is incomplete; live actions are blocked.",
      503,
    );
  if (
    protectedDraft(d, scopes) ||
    protectedListingSnapshot(d, state, related) ||
    related.some((p) => protectedDraft(d, scopes, p))
  )
    throw listingError(
      "This listing or its parent family is protected. Live actions are blocked.",
      403,
    );
}
// Load protections once and matching products in bounded batches rather than three reads per row.
export async function bulkProtectionCheck(
  id: Identity | undefined,
  drafts: ListingDraft[],
) {
  if (!id) return (_d: ListingDraft) => {};
  const rules = await protectionState(id);
  if (rules.error)
    throw listingError("Protection state could not be verified", 503);
  const products: Product[] = [];
  for (const market of new Set(drafts.map((d) => d.data.marketplace))) {
    const local = drafts.filter((d) => d.data.marketplace === market);
    for (const [field, values] of [
      [
        "sku",
        [
          ...new Set(
            local
              .flatMap((d) => [d.data.sku, d.data.parentSku])
              .filter(Boolean),
          ),
        ],
      ],
      ["asin", [...new Set(local.flatMap(listingAsins))]],
    ] as const) {
      for (let i = 0; i < values.length; i += 100) {
        for (let offset = 0; offset <= 10000; offset += 500) {
          const result = await id.client
            .from("products")
            .select("data")
            .eq("tenant_id", id.tenantId)
            .eq("marketplace", market)
            .in("data->>" + field, values.slice(i, i + 100))
            .order("id")
            .range(offset, offset + 499);
          if (result.error)
            throw listingError("Catalog protection lookup failed", 503);
          products.push(...(result.data ?? []).map((p) => p.data as Product));
          if ((result.data?.length ?? 0) < 500) break;
          if (offset === 10000)
            throw listingError("Too many products to verify protections", 409);
        }
      }
    }
  }
  const state = rules.data?.data as AutomationState | undefined;
  return (d: ListingDraft) => {
    const asins = listingAsins(d),
      related = products.filter(
        (p) =>
          [d.data.sku, d.data.parentSku].includes(p.sku) ||
          asins.includes(p.asin),
      );
    enforceListingProtection(d, state, related);
  };
}
