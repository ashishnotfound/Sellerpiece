import { describe, it, expect, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { encryptToken, decryptToken, hashState } from "../server/crypto";
import {
  AmazonClient,
  decimalMinor,
  marketplaceBusinessDate,
  marketplaceDayWindow,
  normalizeTransaction,
} from "../server/amazon";
it("uses completed India calendar days and local effective dates at the UTC boundary", () => {
  expect(marketplaceBusinessDate("2026-10-01T19:00:00Z", "IN")).toBe("2026-10-02");
  expect(marketplaceBusinessDate("2026-10-01T19:00:00Z", "US")).toBe("2026-10-01");
  expect(marketplaceBusinessDate("2026-10-01", "IN")).toBe("2026-10-01");
  expect(marketplaceDayWindow("2026-10-01", "2026-10-07", "IN")).toEqual({
    after: "2026-09-30T18:30:00.000Z",
    before: "2026-10-07T18:29:59.999Z",
  });
  const event = normalizeTransaction({
    transactionId: "india-evening",
    transactionType: "Shipment",
    postedDate: "2026-10-01T19:00:00Z",
    totalAmount: { currencyCode: "INR", currencyAmount: 10 },
    breakdowns: [{ breakdownType: "Principal", breakdownAmount: { currencyCode: "INR", currencyAmount: 10 } }],
  }, "tenant", "IN").events[0];
  expect(event.date).toBe("2026-10-02");
});
describe("credential encryption", () => {
  it("encrypts refresh tokens with authenticated encryption", () => {
    const key = "ab".repeat(32);
    const encrypted = encryptToken("secret refresh token", key);
    expect(encrypted).not.toContain("secret");
    expect(decryptToken(encrypted, key)).toBe("secret refresh token");
  });
  it("rejects tampering and invalid keys", () => {
    const key = "ab".repeat(32),
      encrypted = encryptToken("secret", key);
    const parts = encrypted.split(".");
    parts[2] = "00".repeat(16);
    expect(() => decryptToken(parts.join("."), key)).toThrow();
    expect(() => encryptToken("token", "bad")).toThrow();
  });
  it("stores one-way OAuth state hashes", () => {
    expect(hashState("state")).toHaveLength(64);
    expect(hashState("state")).not.toBe(hashState("another"));
  });
});
describe("Amazon request recovery", () => {
  it("paces consecutive order pages from the observed operation rate", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      const waits: number[] = [];
      const client = new AmazonClient(
        "sp",
        "EU",
        "access",
        "client",
        undefined,
        async () =>
          new Response("{}", {
            status: 200,
            headers: { "x-amzn-RateLimit-Limit": "0.5" },
          }),
        async (ms) => {
          waits.push(ms);
        },
      );
      await client.request("/orders/2026-01-01/orders");
      await client.request("/orders/2026-01-01/orders", {
        paginationToken: "next",
      });
      expect(waits).toEqual([2000]);
    } finally {
      clock.mockRestore();
    }
  });
  it("does not add a fixed three-minute wait between order pages", async () => {
    const source = await readFile("server/sync.ts", "utf8");
    expect(source).not.toMatch(/await pause\(\s*180000\s*\)/);
  });
  it("retries throttles and retains request parameters", async () => {
    let calls = 0;
    const client = new AmazonClient(
      "sp",
      "EU",
      "access",
      "client",
      undefined,
      async () => {
        calls++;
        return calls === 1
          ? new Response("{}", { status: 429, headers: { "retry-after": "0" } })
          : new Response('{"ok":true}', { status: 200 });
      },
      async () => {},
    );
    expect(
      await client.request("/orders/2026-01-01/orders", {
        marketplaceIds: "test",
      }),
    ).toEqual({ ok: true });
    expect(calls).toBe(2);
  });
  it("honors Retry-After on a throttled order page", async () => {
    let calls = 0;
    const waits: number[] = [];
    const client = new AmazonClient(
      "sp",
      "EU",
      "access",
      "client",
      undefined,
      async () =>
        ++calls === 1
          ? new Response("{}", { status: 429, headers: { "retry-after": "2" } })
          : new Response("{}", { status: 200 }),
      async (ms) => {
        waits.push(ms);
      },
    );
    await client.request("/orders/2026-01-01/orders", {
      paginationToken: "next",
    });
    expect(calls).toBe(2);
    expect(waits[0]).toBeGreaterThanOrEqual(2000);
  });
  it("does not retry missing permissions", async () => {
    let calls = 0;
    const client = new AmazonClient(
      "sp",
      "EU",
      "access",
      "client",
      undefined,
      async () => {
        calls++;
        return new Response("{}", { status: 403 });
      },
      async () => {},
    );
    await expect(client.request("/orders/2026-01-01/orders")).rejects.toThrow(
      "403",
    );
    expect(calls).toBe(1);
  });
  it("bounds retries on unavailable APIs", async () => {
    let calls = 0;
    const client = new AmazonClient(
      "sp",
      "EU",
      "access",
      "client",
      undefined,
      async () => {
        calls++;
        return new Response("{}", { status: 503 });
      },
      async () => {},
    );
    await expect(client.request("/orders/2026-01-01/orders")).rejects.toThrow(
      "503",
    );
    expect(calls).toBe(5);
  });
  it("rejects non-API paths to prevent secret forwarding", async () => {
    const client = new AmazonClient("sp", "EU", "access", "client");
    await expect(client.request("https://evil.example")).rejects.toThrow(
      "path",
    );
  });
});
describe("financial normalization", () => {
  it("does not double count advertising invoice fees or assume tax recoverability", () => {
    const r = normalizeTransaction(
      {
        transactionId: "ads-billing",
        transactionType: "ServiceFee",
        postedDate: "2026-10-01",
        totalAmount: { currencyCode: "INR", currencyAmount: -118 },
        breakdowns: [
          {
            breakdownType: "AdvertisingFee",
            breakdownAmount: { currencyCode: "INR", currencyAmount: -100 },
          },
          {
            breakdownType: "TaxOnFees",
            breakdownAmount: { currencyCode: "INR", currencyAmount: -18 },
          },
        ],
      },
      "tenant",
      "IN",
    );
    expect(r.events).toHaveLength(0);
    expect(r.unknown).toHaveLength(2);
  });
  it("flags item/transaction discrepancies for review instead of adding an aggregate twice", () => {
    const r = normalizeTransaction(
      {
        transactionId: "discrepancy",
        transactionType: "Shipment",
        postedDate: "2026-10-01",
        totalAmount: { currencyCode: "USD", currencyAmount: 8 },
        items: [
          {
            breakdowns: [
              {
                breakdownType: "Principal",
                breakdownAmount: { currencyCode: "USD", currencyAmount: 10 },
              },
            ],
          },
        ],
      },
      "tenant",
      "US",
    );
    expect(r.events.map((e) => e.amount)).toEqual([1000]);
    expect(r.unknown.map((u) => u.path)).toContain(
      "transaction-total-unallocated",
    );
  });
  it("converts decimal strings without floating-point drift", () => {
    expect(decimalMinor("123.45")).toBe(12345);
    expect(decimalMinor("-0.01")).toBe(-1);
    expect(() => decimalMinor("1.234")).toThrow();
  });
  it("uses leaf charges without adding parent totals twice", () => {
    const result = normalizeTransaction(
      {
        transactionId: "t1",
        transactionType: "Shipment",
        postedDate: "2026-10-01T00:00:00Z",
        totalAmount: { currencyCode: "INR", currencyAmount: 850 },
        breakdowns: [
          {
            breakdownType: "Sales",
            breakdownAmount: { currencyCode: "INR", currencyAmount: 1000 },
            breakdowns: [
              {
                breakdownType: "Product Charges",
                breakdownAmount: { currencyCode: "INR", currencyAmount: 1000 },
                breakdowns: [],
              },
            ],
          },
          {
            breakdownType: "Expenses",
            breakdownAmount: { currencyCode: "INR", currencyAmount: -150 },
            breakdowns: [
              {
                breakdownType: "ReferralFee",
                breakdownAmount: { currencyCode: "INR", currencyAmount: -150 },
              },
            ],
          },
        ],
      },
      "tenant",
      "IN",
    );
    expect(result.events.map((e) => [e.kind, e.amount])).toEqual([
      ["sale", 100000],
      ["fees", 15000],
    ]);
    expect(result.unknown).toEqual([]);
  });
  it("keeps unmapped tax/transfer components out of profit pending review", () => {
    const r = normalizeTransaction(
      {
        transactionId: "t",
        transactionType: "Transfer",
        postedDate: "2026-10-01",
        totalAmount: { currencyCode: "INR", currencyAmount: 100 },
        breakdowns: [
          {
            breakdownType: "UnknownTransfer",
            breakdownAmount: { currencyCode: "INR", currencyAmount: 100 },
          },
        ],
      },
      "tenant",
      "IN",
    );
    expect(r.events).toHaveLength(0);
    expect(r.unknown).toHaveLength(1);
  });
  it("classifies principal refunds and fee credits with the correct sign", () => {
    const r = normalizeTransaction(
      {
        transactionId: "r",
        transactionType: "Refund",
        postedDate: "2026-10-01",
        totalAmount: { currencyCode: "USD", currencyAmount: -9 },
        breakdowns: [
          {
            breakdownType: "Principal",
            breakdownAmount: { currencyCode: "USD", currencyAmount: -10 },
          },
          {
            breakdownType: "ReferralFee",
            breakdownAmount: { currencyCode: "USD", currencyAmount: 1 },
          },
        ],
      },
      "tenant",
      "US",
    );
    expect(r.events.map((e) => [e.kind, e.amount])).toEqual([
      ["refund", 1000],
      ["fees", -100],
    ]);
  });
});
