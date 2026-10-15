import { marketplaces } from "./amazon";
export function catalogQuery(
  market: "IN" | "US",
  pageToken?: string,
  lastSuccess?: string,
  before?: string,
) {
  const query: Record<string, string> = {
    marketplaceIds: marketplaces[market].id,
    includedData: "summaries,fulfillmentAvailability",
    pageSize: "20",
  };
  if (pageToken) query.pageToken = pageToken;
  if (lastSuccess && Number.isFinite(Date.parse(lastSuccess)))
    query.lastUpdatedAfter = new Date(
      Date.parse(lastSuccess) - 86400000,
    ).toISOString();
  if (before) query.lastUpdatedBefore = before;
  return query;
}
