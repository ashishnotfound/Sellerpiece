import { it, expect, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
import {
  BulkLocal,
  BulkRepository,
  newBulkJob,
} from "../server/bulk-repository";
import { blankListing } from "../server/bulk-import";
import { validMachineSecret } from "../server/dispatch";
const original = { ...process.env };
let server: Server, dir: string, base: string, repo: BulkRepository;
beforeAll(async () => {
  process.env.APP_MODE = "fixture";
  process.env.DISPATCH_SECRET =
    "synthetic-dispatch-secret-of-at-least-32-characters";
  dir = await mkdtemp(path.join(tmpdir(), "dispatch-"));
  const store = new FixtureStore(path.join(dir, "data.json"));
  repo = new BulkRepository(
    null,
    new BulkLocal(store.listingFile + ".bulk.json"),
  );
  server = createApp(store).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(dir, { recursive: true, force: true });
  process.env = original;
});
const dispatch = (secret?: string) =>
  fetch(base + "/api/internal/dispatch", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { Authorization: "Bearer " + secret } : {}),
    },
    body: JSON.stringify({ maxJobs: 1, maxRows: 50 }),
  });
it("rejects anonymous, wrong and browser-origin dispatches", async () => {
  expect(validMachineSecret("short", "short")).toBe(false);
  expect((await dispatch()).status).toBe(403);
  expect((await dispatch("wrong")).status).toBe(403);
  expect(
    (
      await fetch(base + "/api/internal/dispatch", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.DISPATCH_SECRET,
          Origin: "https://evil.invalid",
          "Content-Type": "application/json",
        },
        body: "{}",
      })
    ).status,
  ).toBe(403);
});
it("exits an empty queue and persists bounded checkpoints across dispatches", async () => {
  const secret = process.env.DISPATCH_SECRET!;
  expect((await (await dispatch(secret)).json()).empty).toBe(true);
  let j = newBulkJob(
    "test.csv",
    "IN",
    [],
    Array.from({ length: 120 }, (_, n) => ({
      row: n + 2,
      source: {},
      data: { ...blankListing("IN"), sku: "S" + n },
      definitionId: null,
      issues: [],
      provenance: {},
      status: "draft" as const,
    })),
  );
  j.status = "queued";
  j.task = "validate";
  j = await repo.save(j, 0);
  await dispatch(secret);
  j = await repo.get(j.id);
  expect(j.validationCursor).toBe(50);
  expect(j.status).toBe("queued");
  await dispatch(secret);
  expect((await repo.get(j.id)).validationCursor).toBe(100);
  await dispatch(secret);
  j = await repo.get(j.id);
  expect(j.validationCursor).toBe(120);
  expect(j.status).toBe("failed");
  expect(j.rows.every((r) => r.status === "invalid")).toBe(true);
});
