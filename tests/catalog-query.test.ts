import { it, expect } from "vitest";
import { catalogQuery } from "../server/catalog-query";
it("uses documented pageToken and a 24-hour overlapping incremental listing window", () => {
  const q = catalogQuery(
    "IN",
    "NEXT",
    "2026-10-15T08:00:00Z",
    "2026-10-15T09:00:00Z",
  );
  expect(q.pageToken).toBe("NEXT");
  expect(q).not.toHaveProperty("paginationToken");
  expect(q.lastUpdatedAfter).toBe("2026-10-14T08:00:00.000Z");
  expect(catalogQuery("US")).not.toHaveProperty("lastUpdatedAfter");
});
