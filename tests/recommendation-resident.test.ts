import { it, expect } from "vitest";
import {
  residentPolicy,
  runResidentLoop,
} from "../server/recommendation-resident";
import type { JobProgress } from "../server/recommendation-worker";
const policy = { idleMinMs: 250, idleMaxMs: 2000, maxRuntimeMs: 10000 };
const job = {
  id: "job",
  state: "completed",
  processed: 1,
  failures: 0,
} as JobProgress;
it("requires separate activation and rejects unsafe polling/runtime limits", () => {
  expect(() => residentPolicy({})).toThrow(/activation/);
  expect(residentPolicy({ SELLERPIECE_R335_RESIDENT: "true" }).idleMinMs).toBe(
    500,
  );
  for (const patch of [
    { SELLERPIECE_R335_IDLE_MIN_MS: "0" },
    { SELLERPIECE_R335_IDLE_MAX_MS: "90000" },
    { SELLERPIECE_R335_MAX_RUNTIME_MS: "NaN" },
  ])
    expect(() =>
      residentPolicy({ SELLERPIECE_R335_RESIDENT: "true", ...patch }),
    ).toThrow();
});
it("stays resident while idle and discovers a future-due retry without reinvocation", async () => {
  const c = new AbortController(),
    waits: number[] = [];
  let now = 0,
    attempts = 0;
  const result = await runResidentLoop(
    async () => {
      attempts++;
      if (now < 1750) return null;
      c.abort();
      return job;
    },
    "owner",
    c.signal,
    policy,
    {
      now: () => now,
      wait: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    },
  );
  expect(waits).toEqual([250, 500, 1000]);
  expect(attempts).toBe(4);
  expect(result.completed).toBe(1);
});
it("backs off connection failures, recovers, then resets idle delay after work", async () => {
  const c = new AbortController(),
    waits: number[] = [];
  let now = 0,
    n = 0;
  const result = await runResidentLoop(
    async () => {
      n++;
      if (n <= 2)
        throw Object.assign(new Error("secret must not escape"), {
          code: "ECONNRESET",
        });
      if (n === 3) return job;
      if (n === 5) c.abort();
      return null;
    },
    "owner",
    c.signal,
    policy,
    {
      now: () => now,
      wait: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    },
  );
  expect(waits).toEqual([250, 500, 250]);
  expect(result.infrastructureErrors).toBe(2);
  expect(JSON.stringify(result)).not.toContain("secret");
});
it("does not claim after shutdown before start or during idle wait", async () => {
  const c = new AbortController();
  c.abort();
  let calls = 0;
  await runResidentLoop(
    async () => {
      calls++;
      return null;
    },
    "owner",
    c.signal,
    policy,
  );
  expect(calls).toBe(0);
  const d = new AbortController();
  await runResidentLoop(
    async () => {
      calls++;
      return null;
    },
    "owner",
    d.signal,
    policy,
    {
      wait: async () => {
        d.abort();
      },
    },
  );
  expect(calls).toBe(1);
});
it("terminates on unsafe authorization/configuration failures without retrying", async () => {
  await expect(
    runResidentLoop(
      async () => {
        throw new Error("Restricted worker login required");
      },
      "owner",
      new AbortController().signal,
      policy,
    ),
  ).rejects.toThrow(/Restricted/);
});
it("has a bounded lifetime even when productive and retains finite telemetry", async () => {
  let now = 0;
  const stats = await runResidentLoop(
    async () => {
      now += 1000;
      return job;
    },
    "owner",
    new AbortController().signal,
    { ...policy, maxRuntimeMs: 3000 },
    { now: () => now },
  );
  expect(stats.turns).toBe(3);
  expect(stats.completed).toBe(3);
  expect(Object.keys(stats).length).toBeLessThan(20);
});
