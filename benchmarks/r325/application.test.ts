/** Full createApp HTTP + built UI, synthetic session/SDK, actual SQL/RLS. No worker. */
import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import express from "express";
import { performance } from "node:perf_hooks";
import { AsyncLocalStorage } from "node:async_hooks";
import { chromium } from "@playwright/test";
import { r3Application } from "../../tests/fixtures/r3-application";
import { seedRetainedHistories } from "../../tests/fixtures/r325-history";
import { postgresClient } from "../../tests/fixtures/r325-postgrest";
import type { Workspace } from "../../src/domain/types";
import type { AutomationReceipt } from "../../src/domain/automation-v3";
const injected = vi.hoisted(() => ({
  make: undefined as undefined | ((key: string, actor?: string) => unknown),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (
    _url: string,
    key: string,
    options?: { global?: { headers?: { Authorization?: string } } },
  ) =>
    injected.make!(
      key,
      options?.global?.headers?.Authorization?.replace(/^Bearer /, ""),
    ),
}));
vi.mock("../../server/sessions", async () => {
  const real = await vi.importActual<typeof import("../../server/sessions")>(
    "../../server/sessions",
  );
  return {
    ...real,
    sessionAccessToken: async (req: express.Request) =>
      req.get("X-Test-Session") ?? "expired",
  };
});
import { createApp } from "../../server/app";
import { FixtureStore } from "../../server/store";
const legacy = process.env.R325_PROFILE === "baseline",
  label = legacy ? "baseline" : "optimized";
const results: unknown[] = [];
const reportLabel = process.env.R325_RUN ?? label;
const assetDirectory =
  process.env.R325_ASSETS ?? (legacy ? ".testdata/r325-baseline-dist" : "dist");
const reportPrefix = process.env.R325_REPORT_PREFIX ?? "r325-application";
it("profiles complete application HTTP and built UI with retained histories and shared populated tenants", async () => {
  const runAt = new Date().toISOString();
  vi.stubEnv("APP_MODE", "live");
  vi.stubEnv("SELLERPIECE_R3_ENABLED", "true");
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-service");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-public");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-13T10:00:00Z"));
  const browser = await chromium.launch();
  await mkdir(".testdata", { recursive: true });
  try {
    for (const count of (process.env.R325_SIZES ?? "100,500,1000,5000")
      .split(",")
      .map(Number)) {
      const f = await r3Application(count),
        other = await r3Application(100, {
          database: f.db,
          tenant: randomUUID(),
          actor: randomUUID(),
          sellerId: "independent-synthetic-seller",
        });
      const retained = await seedRetainedHistories(f);
      if (process.env.R325_EXTRA_MIGRATION)
        await f.db.exec(
          await readFile(process.env.R325_EXTRA_MIGRATION, "utf8"),
        );
      await seedRetainedHistories(other);
      const sessions = new Map<string, string>([
        [f.user, randomUUID()],
        [other.user, randomUUID()],
      ]);
      for (const [user, session] of sessions)
        await f.db.query(
          "insert into auth.sessions(id,user_id) values($1,$2)",
          [session, user],
        );
      const counts = { query: 0, rpc: 0 },
        requests = new AsyncLocalStorage<{ query: number; rpc: number }>(),
        finished = new Map<string, { query: number; rpc: number }>();
      injected.make = (_key, actor) =>
        postgresClient(
          f,
          actor,
          sessions,
          (kind) => {
            counts[kind]++;
            const current = requests.getStore();
            if (current) current[kind]++;
          },
          legacy,
        );
      const directory = await mkdtemp(
        path.resolve(".testdata/r325-application-"),
      );
      const app = express();
      app.use((req, res, next) => {
        const current = { query: 0, rpc: 0 };
        res.once("finish", () => {
          const key = req.get("X-Profile-Request");
          if (key) finished.set(key, { ...current });
        });
        requests.run(current, next);
      });
      app.use(
        createApp(new FixtureStore(path.join(directory, "workspace.json"))),
      );
      app.use(express.static(path.resolve(assetDirectory)));
      app.get(/^(?!\/api\/).*/, (_req, res) =>
        res.sendFile(path.resolve(path.join(assetDirectory, "index.html"))),
      );
      const server = app.listen(0, "127.0.0.1");
      await new Promise<void>((r) => server.once("listening", r));
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      vi.stubEnv("APP_URL", base);
      const http = async <T>(
        url: string,
        body?: unknown,
        actor = f.user,
        tenant = f.tenant,
      ) => {
        const key = randomUUID(),
          cpu = process.cpuUsage(),
          started = performance.now();
        const response = await fetch(base + url, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Profile-Request": key,
            "X-Test-Session": actor,
            "X-Tenant-ID": tenant,
            "X-Expected-Actor": actor,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const text = await response.text();
        const calls = finished.get(key);
        expect(calls).toBeDefined();
        finished.delete(key);
        const metrics = {
          ms: performance.now() - started,
          bytes: Buffer.byteLength(text),
          contentEncoding:
            response.headers.get("content-encoding") ?? "identity",
          cpuMicros: process.cpuUsage(cpu),
          sampledRss: process.memoryUsage().rss,
          protocolQueries: calls!.query,
          protocolRpcs: calls!.rpc,
        };
        return {
          status: response.status,
          data: JSON.parse(text) as T,
          metrics,
        };
      };
      const workspacePath =
        "/api/live/workspace?start=2026-10-01&end=2026-10-13";
      try {
        const loads = [];
        for (let i = 0; i < 6; i++) {
          const r = await http<Workspace>(workspacePath);
          expect(r.status).toBe(200);
          expect(r.data.products).toHaveLength(count);
          expect(JSON.stringify(r.data)).not.toContain("synthetic-unusable");
          if (i) loads.push(r.metrics);
        }
        const soloOther = [];
        for (let i = 0; i < 6; i++) {
          const r = await http<Workspace>(
            workspacePath,
            undefined,
            other.user,
            other.tenant,
          );
          expect(r.data.tenantId).toBe(other.tenant);
          if (i) soloOther.push(r.metrics);
        }
        const concurrent = [];
        for (let i = 0; i < 6; i++) {
          const [a, b] = await Promise.all([
            http<Workspace>(workspacePath),
            http<Workspace>(workspacePath, undefined, other.user, other.tenant),
          ]);
          expect(a.data.tenantId).toBe(f.tenant);
          expect(b.data.tenantId).toBe(other.tenant);
          expect(b.data.products).toHaveLength(100);
          if (i) concurrent.push({ large: a.metrics, small: b.metrics });
        }
        const ui = [];
        for (let i = 0; i < 5; i++) {
          const context = await browser.newContext({
            viewport: { width: 1440, height: 900 },
            extraHTTPHeaders: {
              "X-Test-Session": f.user,
              "X-Tenant-ID": f.tenant,
            },
          });
          await context.route("**/*", (r) =>
            new URL(r.request().url()).origin === base
              ? r.continue()
              : r.abort(),
          );
          // Skip only the hosted Auth shell; actual server authenticate/load/RLS/middleware run.
          await context.route("**/api/config", (r) =>
            r.fulfill({
              json: { mode: "live", supabaseUrl: null, publishableKey: null },
            }),
          );
          const page = await context.newPage();
          await page.clock.setFixedTime(new Date("2026-10-13T10:00:00Z"));
          const errors: string[] = [];
          page.on("pageerror", (e) => errors.push(e.message));
          const cdp = await context.newCDPSession(page);
          await cdp.send("Performance.enable");
          await cdp.send("Network.enable");
          const networkTrace = new Map<
            string,
            {
              path: string;
              start: number;
              end?: number;
              status?: number;
              encodedBytes?: number;
            }
          >();
          cdp.on("Network.requestWillBeSent", (e) => {
            networkTrace.set(e.requestId, {
              path: new URL(e.request.url).pathname,
              start: e.timestamp,
            });
          });
          cdp.on("Network.responseReceived", (e) => {
            const item = networkTrace.get(e.requestId);
            if (item) item.status = e.response.status;
          });
          cdp.on("Network.loadingFinished", (e) => {
            const item = networkTrace.get(e.requestId);
            if (item) {
              item.end = e.timestamp;
              item.encodedBytes = e.encodedDataLength;
            }
          });
          const firstDetails = legacy
            ? undefined
            : page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname ===
                  "/api/live/automation/v3/details",
              );
          const started = performance.now();
          await page.goto(base + "/#Repricer");
          await page
            .getByRole("button", { name: "Products", exact: true })
            .waitFor();
          const overviewMs = performance.now() - started;
          const productsStart = performance.now();

          await page
            .getByRole("button", { name: "Products", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Pause product", exact: true })
            .first()
            .waitFor();
          if (firstDetails) expect((await firstDetails).status()).toBe(200);
          if (!legacy)
            await page
              .getByText("Loading listing details…", { exact: true })
              .waitFor({ state: "hidden" });
          await expect
            .poll(() =>
              page
                .getByRole("button", { name: "Pause product", exact: true })
                .first()
                .isEnabled(),
            )
            .toBe(true);
          const productsMs = performance.now() - productsStart;
          const nextStart = performance.now();
          const nextDetails = legacy
            ? undefined
            : page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname ===
                  "/api/live/automation/v3/details",
              );
          await page
            .getByRole("button", { name: "Next page", exact: true })
            .first()
            .click();
          await page.getByText(`11–20 of ${count}`, { exact: true }).waitFor();
          if (nextDetails) expect((await nextDetails).status()).toBe(200);
          if (!legacy)
            await page
              .getByText("Loading listing details…", { exact: true })
              .waitFor({ state: "hidden" });
          const nextPageMs = performance.now() - nextStart;
          const { metrics } = await cdp.send("Performance.getMetrics");
          const network = await page.evaluate(() =>
            window.performance
              .getEntriesByType("resource")
              .filter((e) => e.name.includes("/api/") || e.name.includes(".js"))
              .map((e) => ({
                name: new URL(e.name).pathname,
                encodedBodySize: (e as PerformanceResourceTiming)
                  .encodedBodySize,
                decodedBodySize: (e as PerformanceResourceTiming)
                  .decodedBodySize,
                duration: e.duration,
                startTime: e.startTime,
                responseEnd: (e as PerformanceResourceTiming).responseEnd,
              })),
          );
          expect(errors).toEqual([]);
          ui.push({
            overviewMs,
            networkTrace: [...networkTrace.values()],
            productsMs,
            nextPageMs,
            network,
            metrics: metrics.filter((m) =>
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
        const updates = [],
          recommendations = [],
          approvals = [],
          history = [];
        async function save(action: unknown) {
          const w = (await http<Workspace>(workspacePath)).data,
            v = w.automationV3!;
          const input = {
            eventId: randomUUID(),
            ...(["assignment", "pauseListings", "listingBounds"].includes(
              (action as { type: string }).type,
            )
              ? {}
              : { generation: v.generation }),
            configVersion: v.configVersion,
            listingVersions: ["controls", "stop", "protection"].includes(
              (action as { type: string }).type,
            )
              ? []
              : [
                  {
                    productId: "audit-0",
                    version: v.listingVersions["audit-0"],
                  },
                ],
            action,
          };
          if (legacy)
            return http<AutomationReceipt>(
              "/api/live/automation/v3/actions",
              input,
            );
          const started = performance.now(),
            cpu = process.cpuUsage();
          const prepared = await http<{ eventId: string }>(
            "/api/live/automation/v3/operations/prepare",
            { payload: input, offers: false },
          );
          expect(prepared.status).toBe(200);
          const resumed = await http<AutomationReceipt>(
            "/api/live/automation/v3/operations/" + input.eventId + "/resume",
            {},
          );
          return {
            ...resumed,
            metrics: {
              ...resumed.metrics,
              ms: performance.now() - started,
              bytes: prepared.metrics.bytes + resumed.metrics.bytes,
              cpuMicros: process.cpuUsage(cpu),
              protocolQueries:
                prepared.metrics.protocolQueries +
                resumed.metrics.protocolQueries,
              protocolRpcs:
                prepared.metrics.protocolRpcs + resumed.metrics.protocolRpcs,
            },
          };
        }
        // Five changing edits on a stable assigned listing, measuring transport after hydration.
        for (let i = 0; i < 6; i++) {
          const action =
            i % 2
              ? { type: "pauseListings", productIds: ["audit-0"] }
              : {
                  type: "assignment",
                  productIds: ["audit-0"],
                  ruleIds: ["audit-rule"],
                  enabled: true,
                };
          // Both assignment and pause use the original bounded edit contract.
          const w = (await http<Workspace>(workspacePath)).data,
            v = w.automationV3!,
            input = {
              eventId: randomUUID(),
              configVersion: v.configVersion,
              listingVersions: [
                { productId: "audit-0", version: v.listingVersions["audit-0"] },
              ],
              action,
            };
          const started = performance.now(),
            cpu = process.cpuUsage();
          let response, preparedMetrics;
          if (legacy)
            response = await http<AutomationReceipt>(
              "/api/live/automation/v3/actions",
              input,
            );
          else {
            const prepared = await http(
              "/api/live/automation/v3/operations/prepare",
              { payload: input, offers: false },
            );
            expect(prepared.status).toBe(200);
            preparedMetrics = prepared.metrics;
            response = await http<AutomationReceipt>(
              "/api/live/automation/v3/operations/" + input.eventId + "/resume",
              {},
            );
          }
          expect(response.status).toBe(200);
          if (i)
            updates.push({
              ...response.metrics,
              ms: performance.now() - started,
              bytes: response.metrics.bytes + (preparedMetrics?.bytes ?? 0),
              cpuMicros: process.cpuUsage(cpu),
              protocolQueries:
                response.metrics.protocolQueries +
                (preparedMetrics?.protocolQueries ?? 0),
              protocolRpcs:
                response.metrics.protocolRpcs +
                (preparedMetrics?.protocolRpcs ?? 0),
            });
        }
        // Re-enable, then generate fresh server decisions and approve under provider-off gates.
        expect(
          (
            await save({
              type: "assignment",
              productIds: ["audit-0"],
              ruleIds: ["audit-rule"],
              enabled: true,
            })
          ).status,
        ).toBe(200);
        const beforeManual = (await http<Workspace>(workspacePath)).data;
        expect(
          (
            await save({
              type: "controls",
              module: "repricer",
              control: {
                ...beforeManual.automation!.repricer,
                mode: "Manual approval",
              },
              confirm: true,
            })
          ).status,
        ).toBe(200);
        for (let i = 0; i < 6; i++) {
          const r = await save({
            type: "run",
            module: "repricer",
            productIds: ["audit-0"],
          });
          expect(r.status).toBe(200);
          const proposals = r.data.changes
            .filter((c) => c.kind === "proposals" && !c.deleted)
            .map((c) => c.data as { id: string; status: string });
          expect(proposals.some((p) => p.status === "Recommended")).toBe(true);
          if (i) recommendations.push(r.metrics);
          const approval = await save({
            type: "approve",
            confirm: true,
            proposalIds: [
              proposals.find((p) => p.status === "Recommended")!.id,
            ],
          });
          expect(approval.status).toBe(200);
          expect(JSON.stringify(approval.data)).not.toContain(
            "Applied (simulation)",
          );
          expect(
            approval.data.changes.some(
              (c) =>
                c.kind === "executions" &&
                !c.deleted &&
                (c.data as { status?: string }).status === "Rejected",
            ),
          ).toBe(true);
          if (i) approvals.push(approval.metrics);
          const h = await http<{ items: unknown[] }>(
            "/api/live/automation/v3/history?kind=executions&limit=50",
          );
          expect(h.status).toBe(200);
          expect(h.data.items.length).toBeLessThanOrEqual(50);
          if (i) history.push(h.metrics);
        }
        expect(
          (await http(workspacePath, undefined, f.user, other.tenant)).status,
        ).toBe(403);
        expect(
          (await http(workspacePath, undefined, "expired", f.tenant)).status,
        ).toBe(401);
        expect(
          (
            await http(
              "/api/live/automation/v3/details?ids=" +
                encodeURIComponent('["audit-0"]'),
              undefined,
              other.user,
              other.tenant,
            )
          ).status,
        ).toBe(200);
        results.push({
          count,
          otherTenantListings: 100,
          retained,
          loads,
          soloOther,
          concurrent,
          ui,
          updates,
          recommendations,
          approvals,
          history,
        });
        await writeFile(
          `reports/${reportPrefix}-${reportLabel}.json`,
          JSON.stringify(
            {
              at: runAt,
              fixtureClock: "2026-10-13T10:00:00Z",
              label,
              reportLabel,
              assetDirectory,
              extraMigration: process.env.R325_EXTRA_MIGRATION ?? null,
              loadContract: legacy
                ? "full snapshot/direct actions"
                : "bootstrap/durable prepare+resume",
              scope:
                "Complete createApp middleware/live router/load/authentication code with synthetic session and Supabase SDK transport; actual PGlite SQL/RLS, built real Chromium UI. No managed Auth/PostgREST/cloud/workers. PGlite serializes SQL and is not production pool throughput.",
              method:
                "Each size: one discarded HTTP/action warmup, five samples; five fresh browser contexts. Actual identity HTTP bytes, CDP network/cumulative durations and sampled heap/RSS; no peak-memory/p95 claims. assetDirectory and loadContract identify the selected UI and backend transport independently. Query/RPC counts are protocol calls, not internal SQL. Clock-controlled page ResourceTiming may be empty; use networkTrace for browser requests.",
              results,
            },
            null,
            2,
          ) + "\n",
        );
        console.log(
          JSON.stringify({
            label,
            count,
            workspaceBytes: loads[0].bytes,
            uiSamples: ui.length,
            actionSamples: updates.length,
          }),
        );
      } finally {
        await new Promise<void>((r) => server.close(() => r()));
        await f.db.close();
      }
    }
  } finally {
    await browser.close();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});
