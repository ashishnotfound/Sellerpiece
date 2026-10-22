/** Non-publishing deterministic audit: synthetic memory + isolated temporary fixture HTTP only. */
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
import { executeAutomation } from "../server/automation-engine";
import { reprice } from "../src/domain/repricer";
import {
  AUDIT_NOW,
  repricerAuditFixture,
} from "../tests/fixtures/repricer-audit";
const r1 = process.argv.includes("--r1");
function catalog(count = 1) {
  const fixture = repricerAuditFixture(count);
  if (r1)
    for (const model of fixture.s.models)
      model.financial!.fees[0].bands = [
        { from: 0, to: 10000, rateBps: 1000, fixed: 0, rounding: "Ceil" },
        { from: 10000, rateBps: 1200, fixed: 50, rounding: "Ceil" },
      ];
  return fixture;
}
const results: unknown[] = [];
const previous = process.env.APP_MODE;
process.env.APP_MODE = "fixture";
const dir = await mkdtemp(path.join(tmpdir(), "sellerpiece-repricer-audit-"));
try {
  // Warm imports and the Intl/validator/JIT paths without affecting measured catalogs.
  const warm = catalog();
  for (let n = 0; n < 20; n++) reprice(warm.w, warm.p, AUDIT_NOW);
  for (const count of [10, 100, 500, 1000, 5000]) {
    const { w } = catalog(count);
    for (const strategy of [
      "Match lowest",
      "Maximize profit",
      "Liquidation",
    ] as const) {
      w.automation!.rules[0].strategy = strategy;
      if (strategy === "Maximize profit")
        w.automation!.observations.forEach((o) => (o.ownFeatured = true));
      const samples = [];
      for (let iteration = 0; iteration < 3; iteration++) {
        const memoryBefore = process.memoryUsage(),
          cpuBefore = process.cpuUsage(),
          start = performance.now();
        let accepted = 0;
        for (const product of w.products)
          if (!reprice(w, product, AUDIT_NOW).rejection) accepted++;
        const elapsedMs = performance.now() - start,
          cpu = process.cpuUsage(cpuBefore),
          memoryAfter = process.memoryUsage();
        assert.equal(accepted, count);
        samples.push({
          elapsedMs,
          recommendationsPerSecond: (count * 1000) / elapsedMs,
          cpuUserMs: cpu.user / 1000,
          cpuSystemMs: cpu.system / 1000,
          heapBefore: memoryBefore.heapUsed,
          heapAfter: memoryAfter.heapUsed,
          rssBefore: memoryBefore.rss,
          rssAfter: memoryAfter.rss,
        });
      }
      results.push({
        count,
        path: "pure decision",
        strategy,
        samples,
        databaseQueries: 0,
        amazonRequests: 0,
      });
    }
    const executor = catalog(count).w;
    const cpu = process.cpuUsage(),
      before = process.memoryUsage(),
      start = performance.now();
    executeAutomation(
      executor,
      { type: "run", module: "repricer" },
      "isolated-audit",
      AUDIT_NOW,
    );
    const elapsedMs = performance.now() - start,
      cpuAfter = process.cpuUsage(cpu),
      after = process.memoryUsage();
    assert.equal(executor.automation!.proposals.length, count);
    assert(executor.products.every((p) => p.price === 10000));
    results.push({
      count,
      path: "actual executor recommendations",
      elapsedMs,
      cpuUserMs: cpuAfter.user / 1000,
      cpuSystemMs: cpuAfter.system / 1000,
      heapBefore: before.heapUsed,
      heapAfter: after.heapUsed,
      rssBefore: before.rss,
      rssAfter: after.rss,
      canonicalAutomationBytes: Buffer.byteLength(
        JSON.stringify(executor.automation),
      ),
      databaseQueries: 0,
      amazonRequests: 0,
    });
    const file = path.join(dir, count + ".json");
    await writeFile(file, JSON.stringify(catalog(count).w));
    const server = createApp(new FixtureStore(file), {
      automationNow: AUDIT_NOW,
    }).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const base =
      "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const oldUrl = process.env.APP_URL;
    process.env.APP_URL = base;
    try {
      const httpStart = performance.now();
      const response = await fetch(base + "/api/fixture/automation/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "run", module: "repricer" }),
      });
      assert.equal(response.status, 200);
      const body = await response.text();
      const stored = JSON.parse(body);
      assert.equal(stored.automation.proposals.length, count);
      results.push({
        count,
        path: "actual loopback fixture HTTP and JSON-file persistence",
        elapsedMs: performance.now() - httpStart,
        responseBytes: Buffer.byteLength(body),
        databaseQueries: 0,
        amazonRequests: 0,
      });
    } finally {
      if (oldUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = oldUrl;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
  // Backpressure/duplicate event probe against the actual serialized fixture store.
  const file = path.join(dir, "concurrent.json");
  await writeFile(file, JSON.stringify(catalog(100).w));
  const store = new FixtureStore(file),
    start = performance.now();
  await Promise.all(
    Array.from({ length: 5 }, () =>
      store.update((w) => {
        executeAutomation(
          w,
          { type: "run", module: "repricer" },
          "isolated-audit",
          AUDIT_NOW,
        );
      }),
    ),
  );
  const final = await store.read();
  assert.equal(final.automation!.revision, 5);
  assert.equal(final.automation!.proposals.length, 500);
  results.push({
    path: "five concurrent duplicate 100-SKU runs on one FixtureStore",
    elapsedMs: performance.now() - start,
    finalRevision: 5,
    retainedProposals: 500,
    eventDeduplication: false,
    storeSerialization: true,
    boundedQueue: false,
  });
  await mkdir("reports", { recursive: true });
  await writeFile(
    r1
      ? "reports/repricer-r1-performance.json"
      : "reports/repricer-audit-performance.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        clock: AUDIT_NOW,
        runtime: process.version,
        platform: process.platform,
        architecture: process.arch,
        synthetic: true,
        productionMutations: 0,
        amazonRequests: 0,
        databaseQueries: 0,
        memory:
          "process before/after snapshots, not measured peak or isolated per-request allocation; no forced GC",
        results,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      completedCases: results.length,
      maxSkus: 5000,
      amazonRequests: 0,
      productionMutations: 0,
    }),
  );
} finally {
  if (previous === undefined) delete process.env.APP_MODE;
  else process.env.APP_MODE = previous;
  assert(
    path.resolve(dir).startsWith(path.resolve(tmpdir()) + path.sep) &&
      path.basename(dir).startsWith("sellerpiece-repricer-audit-"),
  );
  await rm(dir, { recursive: true, force: true });
}
