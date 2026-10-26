/** Synthetic UI/loading profiler. No application workers or external services. */
import express from "express";
import { chromium } from "@playwright/test";
import { performance } from "node:perf_hooks";
import { gzipSync } from "node:zlib";
import { mkdir, writeFile, cp } from "node:fs/promises";
import path from "node:path";
import { r3Application } from "../tests/fixtures/r3-application";
const label = process.argv[2] ?? "baseline";
const legacy = label === "baseline" || label === "matched-baseline";
const results: unknown[] = [];
const browser = await chromium.launch();
await mkdir(".testdata", { recursive: true });
if (label === "baseline")
  await cp("dist", ".testdata/r325-baseline-dist", {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
try {
  for (const count of [100, 500, 1000, 5000]) {
    const f = await r3Application(count);
    const serverSamples: unknown[] = [];
    const workspace = async () => {
      const start = performance.now(),
        cpu = process.cpuUsage();
      const w = await f.workspace({ compact: !legacy });
      if (label !== "baseline")
        w.loadedPeriod = { start: "2026-04-01", end: "2026-10-13" };
      const serializationStart = performance.now(),
        json = JSON.stringify(w);
      serverSamples.push({
        ms: performance.now() - start,
        serializationMs: performance.now() - serializationStart,
        cpuMicros: process.cpuUsage(cpu),
        bytes: Buffer.byteLength(json),
        sampledRss: process.memoryUsage().rss,
      });
      return json;
    };
    const app = express();
    app.get("/api/config", (_req, res) =>
      res.json({ mode: "live", supabaseUrl: null, publishableKey: null }),
    );
    app.get("/api/live/workspace", async (_req, res) =>
      res
        .type("json")
        .set("Cache-Control", "no-store")
        .send(await workspace()),
    );
    app.get("/api/live/automation/v3/details", async (req, res) => {
      const ids = JSON.parse(String(req.query.ids));
      res.json(
        await f.rpc("automation_v3_details", {
          p_tenant: f.tenant,
          p_actor: f.user,
          p_products: ids,
        }),
      );
    });
    app.use(
      express.static(
        path.resolve(legacy ? ".testdata/r325-baseline-dist" : "dist"),
      ),
    );
    app.get("/", (_req, res) =>
      res.sendFile(
        path.resolve(
          legacy
            ? ".testdata/r325-baseline-dist/index.html"
            : "dist/index.html",
        ),
      ),
    );
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const json = await workspace(),
        w = JSON.parse(json);
      const breakdown = Object.entries(w)
        .map(([field, value]) => ({
          field,
          bytes: Buffer.byteLength(JSON.stringify(value)),
        }))
        .sort((a, b) => b.bytes - a.bytes);
      const automationBreakdown = Object.entries(w.automation)
        .map(([field, value]) => ({
          field,
          bytes: Buffer.byteLength(JSON.stringify(value)),
        }))
        .sort((a, b) => b.bytes - a.bytes);
      const http = [];
      for (let sample = 0; sample < (label === "baseline" ? 4 : 6); sample++) {
        const start = performance.now(),
          response = await fetch(base + "/api/live/workspace"),
          body = await response.text();
        if (sample)
          http.push({
            ms: performance.now() - start,
            uncompressedBytes: Buffer.byteLength(body),
            transferredBodyBytes: Buffer.byteLength(body),
            contentEncoding:
              response.headers.get("content-encoding") ?? "identity",
          });
      }
      const ui = [];
      for (let sample = 0; sample < (label === "baseline" ? 3 : 5); sample++) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
        });
        await context.route("**/*", (route) =>
          new URL(route.request().url()).origin === base
            ? route.continue()
            : route.abort(),
        );
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
        const session = await context.newCDPSession(page);
        await session.send("Performance.enable");
        const start = performance.now();
        await page.goto(base + "/#Repricer");
        await page
          .getByRole("heading", { name: "Repricer", exact: true })
          .waitFor();
        const overviewMs = performance.now() - start;
        const productsStart = performance.now();
        const detailResponse = !legacy && !w.automationV3?.prefetchedProductIds?.length
          ? page.waitForResponse((r) =>
              r.url().includes("/automation/v3/details?"),
            )
          : undefined;
        await page
          .getByRole("button", { name: "Products", exact: true })
          .click();
        await page
          .getByRole("row")
          .filter({ hasText: "AUDIT-0" })
          .first()
          .waitFor();
        if (detailResponse) {
          await detailResponse;
          await page
            .getByText("Loading listing details…", { exact: true })
            .waitFor({ state: "hidden" });
        }
        const productsUsableMs = performance.now() - productsStart;
        const network = await page.evaluate(() =>
          performance
            .getEntriesByType("resource")
            .map((e) => ({
              name: e.name,
              encodedBodySize: (e as PerformanceResourceTiming).encodedBodySize,
              decodedBodySize: (e as PerformanceResourceTiming).decodedBodySize,
              duration: e.duration,
            }))
            .filter((e) => e.name.includes("/api/") || e.name.includes(".js")),
        );
        const { metrics } = await session.send("Performance.getMetrics");
        ui.push({
          overviewMs,
          productsUsableMs,
          network,
          metrics: metrics.filter((m: { name: string }) =>
            [
              "TaskDuration",
              "ScriptDuration",
              "LayoutDuration",
              "JSHeapUsedSize",
              "Nodes",
            ].includes(m.name),
          ),
        });
        await context.close();
      }
      results.push({
        count,
        retainedRows: 0,
        breakdown,
        automationBreakdown,
        offlineGzipBytes: gzipSync(json).byteLength,
        offlineGzipIsNotActualTransfer: true,
        http,
        ui,
        serverSamples,
      });
      await writeFile(
        `reports/r325-${label}-loading.json`,
        JSON.stringify(
          {
            label,
            scope:
              "Built real UI + synthetic Express workspace endpoint + migrated PGlite; no managed Auth/PostgREST/full createApp",
            method:
              "One HTTP warmup discarded; initial baseline three HTTP/browser samples, matched baseline/optimized five HTTP/browser samples per size; actual identity body transfer, offline gzip size explicitly separate; CDP task/script durations are cumulative seconds, heap/RSS sampled not peak",
            results,
          },
          null,
          2,
        ) + "\n",
      );
      console.log(
        JSON.stringify({
          count,
          bytes: Buffer.byteLength(json),
          top: automationBreakdown.slice(0, 3),
          httpMs: http.map((s) => Math.round(s.ms)),
          overviewMs: ui.map((s) => Math.round(s.overviewMs)),
          productsMs: ui.map((s) => Math.round(s.productsUsableMs)),
        }),
      );
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
      await f.db.close();
    }
  }
} finally {
  await browser.close();
}
