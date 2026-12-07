import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { readRows } from "../server/supabase";

const tenant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function fakePostgrest<T extends Record<string, string>>(records: T[]) {
  const requests: URL[] = [];
  const client = createClient("http://127.0.0.1:54321", "local-test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input);
        requests.push(url);
        const columns = (url.searchParams.get("order") ?? "")
          .split(",")
          .filter(Boolean)
          .map((field) => field.split(".")[0]);
        // PostgreSQL can return otherwise tied rows in a different order on each read.
        const rows =
          requests.length % 2 === 0 ? [...records].reverse() : [...records];
        rows.sort((a, b) => {
          for (const column of columns) {
            const order = a[column].localeCompare(b[column]);
            if (order !== 0) return order;
          }
          return 0;
        });
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const requestedSize = Number(url.searchParams.get("limit") ?? 1_000);
        return new Response(
          JSON.stringify(
            rows.slice(offset, offset + Math.min(requestedSize, 1_000)),
          ),
          {
            headers: { "content-type": "application/json" },
          },
        );
      },
    },
  });
  return { client, requests };
}

const products = (size: number) =>
  Array.from({ length: size }, (_, i) => ({ id: String(i).padStart(5, "0") }));

describe("interactive workspace pagination", () => {
  it.each([9_999, 10_000])(
    "returns all %i rows within the inclusive cap",
    async (size) => {
      const records = products(size);
      const { client, requests } = fakePostgrest(records);

      expect(await readRows(client, "products", tenant)).toEqual(records);
      expect(
        requests.every(
          (url) => url.searchParams.get("tenant_id") === `eq.${tenant}`,
        ),
      ).toBe(true);
      expect(requests.length).toBeLessThanOrEqual(11);
    },
  );

  it("reports HTTP 413 when a record beyond the cap actually exists", async () => {
    const { client, requests } = fakePostgrest(products(10_001));

    await expect(readRows(client, "products", tenant)).rejects.toMatchObject({
      status: 413,
    });
    expect(
      requests.some((url) => url.searchParams.get("offset") === "10000"),
    ).toBe(true);
  });

  it("does not skip or repeat financial rows with shared ids at a page boundary", async () => {
    const records = [
      ...products(999).map(({ id }) => ({
        id,
        marketplace: "IN",
        source: "amazon",
      })),
      { id: "shared", marketplace: "IN", source: "amazon" },
      { id: "shared", marketplace: "IN", source: "manual" },
      { id: "shared", marketplace: "US", source: "amazon" },
    ];
    const { client } = fakePostgrest(records);

    expect(
      await readRows(client, "financial_events", tenant, {
        start: "2026-11-01",
        end: "2026-11-30",
      }),
    ).toEqual(records);
  });
});
