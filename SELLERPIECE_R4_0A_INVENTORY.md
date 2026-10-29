# R4.0A inventory acceptance correction

29 October 2026. Continuation of R4.0A on `codex/r4-0a-owner-amazon`, baseline `477623b0ed402e4ad84c3ae6eb717f863ccd0197`. No R4.0B or platform redesign. **Live seller and owner acceptance remain pending.** FBA Inventory is not complete inventory coverage for the owner's merchant-fulfilled/Easy Ship business.

## Corrected contract

The earlier importer already requested Listings Items `fulfillmentAvailability`, but wrote merchant `DEFAULT` availability and FBA fulfillable quantity into the same `stock` field. The later FBA page could replace the merchant value. The correction keeps independent observations:

| Observation | Authorized read source | Meaning |
| --- | --- | --- |
| FBM available | Listings Items `fulfillmentAvailability`, channel `DEFAULT` | Merchant listing availability for the requested marketplace; does not identify Easy Ship enrollment or physical warehouse stock |
| FBA fulfillable | FBA Inventory `inventoryDetails.fulfillableQuantity` | Amazon fulfillable units; excludes other FBA categories |
| FBA inbound | FBA Inventory working + shipped + receiving | Sum only when all three components are supplied; otherwise unavailable or earlier timestamped observation retained |

See [Amazon's Listings Items model](https://github.com/amzn/selling-partner-api-models/blob/main/models/listings-items-api-model/listingsItems_2021-08-01.json) and [Amazon's fulfillment-channel guide](https://developer-docs.amazon/sp-api/docs/manage-amazon-haul-advanced-multiple-offer-multiple-fulfillment-use-cases). The existing search request includes `summaries,offers,fulfillmentAvailability` and exactly the configured marketplace. Pagination and operation rate/backoff/lease limits are unchanged. No feeds, PUT/PATCH, inventory writes or new outbound endpoints.

Each observation stores quantity, source/channel, exact seller/SKU/marketplace and Amazon marketplace ID, available ASIN, endpoint, request ID and its own observation timestamp. Observation time is the import read time, not a source inventory-change event time. Explicit zero is valid. Missing DEFAULT, quantity omitted, ambiguous duplicate DEFAULT entries or incomplete inbound components never become inferred zeros. Listings AMAZON channels are not treated as FBA fulfillable inventory.

New import patches never write generic saved `stock` or `inbound`. Missing observations omit their source field, so the existing atomic tenant-scoped RPC preserves previous independent observations and timestamps. Raw import pages retain provenance. FBA updates still require an existing catalog SKU. Existing legacy/manual quantities and protection/COGS configuration remain intact. Earlier shared stock is unclassified; do not retrospectively label it FBM or FBA. A fresh authorized import is needed for new source observations.

Inventory and its CSV show saved quantities separately from FBM/FBA snapshots, source labels and timestamps. Inventory reports export separate quantities and provenance; unknown values remain unavailable. No combined warehouse total or Easy Ship enrollment claim is inferred. Display/export requires the authoritative connected seller, marketplace and marketplace ID plus matching SKU/ASIN; retained observations from a different connection are preserved but hidden. Unsupported forecasts/profitability remain unavailable.

Review found that explicit manual saves could leave stock/inbound missing flags behind. Additive Dev B migration `20261029132137_r40a_saved_inventory_availability.sql` atomically clears only missing flags for quantities explicitly saved, including zero, while retaining source observations, cost history, audit behavior and service-only grants. No existing rows are rewritten by the migration. Embedded rollback restores the prior routine without removing stored observations; managed rollback was not executed.

## Qualification and acceptance

Full **546 automated tests /80 files and73 browser tests pass**; TypeScript/build/lint pass and audit0. Focused red/green checks cover FBM-only, mixed channel responses, explicit zero, missing/ambiguous DEFAULT, wrong marketplace, independent FBA quantities, partial inbound and request/rate provenance. Real embedded PostgreSQL persistence checks import mapper output through the existing RPC and verify saved stock, source observations, zero handling, protection, independent populated tenants and manual-save flags. Managed Dev B synthetic SQL repeats persistence and authorization checks, with all synthetic users and records rolled back. Independent review found no remaining Required findings after the two fixes. Final full-suite and hosted delivery receipts are in `reports/r40a-inventory-verification.json`.

**No authorized live request or inventory synchronization is claimed.** The secure private-app configuration still has no credentials. Once configured, verify the connection, then run a fresh bounded import for the owner's seller and marketplace. Compare known Easy Ship/FBM SKUs (including a known zero if available) against Seller Central at recorded times. Record sanitized request IDs, source/channel and binding checks, page/cursor/rate behavior, explicit versus missing quantities and retained observations after partial reads/reload. Verify any actual FBA SKUs separately; absence of FBA records is unavailable coverage, not zero FBM stock. Do not publish real credentials, seller records or confirmation tokens in reports.

Owner inbox-to-onboarding acceptance, actual owner session persistence/expiry and populated hosted-tenant qualification remain pending. Core and prior experiments remain untouched. Workers, Amazon writes, PPC spending, paid AI and production promotion remain disabled. Leaked-password protection, hosted load/operations gaps, the measured performance regression and historical image-timeout uncertainty are unchanged.

## Delivery

Runtime `d508728119af5dab0952e4c4c9220b408a2aa73d` is pushed to the private repository and READY in existing Vercel staging deployment `dpl_GrPBX7G1eB2Ns1kTD6uasMi8QWQW`, actual URL https://sellerpiece-staging-ksirg12c5-reyostore9-9227s-projects.vercel.app. The stable entrypoint remains https://sellerpiece-r34-private-reyostore9.vercel.app. Both hosts pass exact asset/backend/admission checks; fresh signed-out Chromium passes signup/reload and protected-route denial. These checks do not qualify live inventory or an authenticated owner. The following evidence-only commit records delivery and does not change deployed runtime. Earlier R4.0A receipts remain unchanged.
