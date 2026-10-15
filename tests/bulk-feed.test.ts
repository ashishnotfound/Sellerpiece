import { it, expect, vi } from "vitest";
import { AmazonClient } from "../server/amazon";
import {
  submitFeed,
  applyProcessingReport,
  pollFeed,
} from "../server/bulk-feed";
import { blankListing } from "../server/bulk-import";
import { newBulkJob } from "../server/bulk-repository";
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
it("commits durable intent before createFeed and never retries uncertain POST", async () => {
  const calls: string[] = [];
  const api = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/documents"))
      return json({
        feedDocumentId: "DOC",
        url: "https://test.s3.amazonaws.com/feed",
      });
    expect(options?.method).toBe("POST");
    expect(calls).toContain("intent");
    throw Error("Ambiguous network outcome");
  });
  const client = new AmazonClient(
    "sp",
    "EU",
    "synthetic",
    "test",
    undefined,
    api,
    async () => {},
  );
  const upload = vi.fn(async () => {
    calls.push("upload");
    return new Response("", { status: 200 });
  });
  await expect(
    submitFeed(
      client,
      "IN",
      { header: {} },
      async () => {
        calls.push("intent");
      },
      upload,
    ),
  ).rejects.toThrow();
  expect(api).toHaveBeenCalledTimes(2);
  expect(calls.indexOf("intent")).toBeLessThan(
    calls.findIndex((s) => s.endsWith("/feeds")),
  );
});
it("rejects untrusted document download/upload hosts", async () => {
  const client = new AmazonClient(
    "sp",
    "EU",
    "synthetic",
    "test",
    undefined,
    async () =>
      json({ feedDocumentId: "DOC", url: "https://evil.invalid/feed" }),
    async () => {},
  );
  const upload = vi.fn();
  await expect(
    submitFeed(client, "IN", {}, async () => {}, upload),
  ).rejects.toThrow(/host/);
  expect(upload).not.toHaveBeenCalled();
});
it("maps partial processing failures to original rows and refuses incomplete reports", () => {
  const j = newBulkJob(
    "test.csv",
    "IN",
    [],
    [2, 3].map((n) => ({
      row: n,
      source: {},
      data: { ...blankListing("IN"), sku: "S" + n },
      definitionId: null,
      issues: [],
      provenance: {},
      status: "submitted" as const,
    })),
  );
  j.sellerId = "S";
  j.feedId = "F";
  const report = {
    header: { sellerId: "S", version: "2.0", feedId: "F" },
    summary: {
      errors: 1,
      warnings: 0,
      messagesProcessed: 2,
      messagesAccepted: 1,
      messagesInvalid: 1,
    },
    issues: [
      {
        messageId: 2,
        severity: "ERROR",
        code: "BAD",
        message: "Correct the brand",
      },
    ],
  };
  applyProcessingReport(j, report);
  expect(j.status).toBe("partially_completed");
  expect(j.rows[1].row).toBe(3);
  expect(j.rows[1].status).toBe("failed");
  expect(j.rows[0].status).toBe("processed");
  expect(() => applyProcessingReport(j, { ...report, issues: [] })).toThrow(
    /identify/,
  );
});
it("tracks pending feed status without claiming processed or live listings", async () => {
  const j = newBulkJob("x.csv", "IN", [], []);
  j.feedId = "F";
  const client = new AmazonClient(
    "sp",
    "EU",
    "synthetic",
    "test",
    undefined,
    async () => json({ feedId: "F", processingStatus: "IN_PROGRESS" }),
    async () => {},
  );
  await pollFeed(client, j);
  expect(j.status).toBe("queued");
  expect(j.task).toBe("poll");
});
