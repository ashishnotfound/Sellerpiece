/** Isolated loopback HTTP + embedded Postgres. Never reads production configuration. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { writeFile } from "node:fs/promises";
import {
  r2Database,
  R2_TENANT as tenant,
  R2_USER as user,
} from "../tests/fixtures/r2-database";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
const results: unknown[] = [];
const reportPath = process.argv[2] ?? "reports/r2-local-http-benchmark.json";
const tables = [
  "automation_state",
  "audit_logs",
  "repricing_rules",
  "repricing_assignments",
  "competitor_observations",
  "repricing_events",
  "price_history",
  "ad_keywords",
  "managed_campaigns",
  "ad_groups",
  "ad_targets",
  "search_term_performance",
  "ppc_automation_rules",
  "automation_execution_logs",
  "seller_approvals",
];
function catalog(count: number) {
  const fixture = repricerAuditFixture(count);
  const s = JSON.parse(JSON.stringify(fixture.s));
  s.observations = s.observations.flatMap((o: Record<string, unknown>) =>
    Array.from({ length: 3 }, (_, i) => ({
      ...o,
      id: String(o.id) + "-retained-" + i,
    })),
  );
  s.executions = fixture.w.products.flatMap((p) =>
    Array.from({ length: 3 }, (_, i) => ({
      id: p.id + "-retained-execution-" + i,
      module: "repricer",
      entityId: p.id,
      action: "recommendation",
      status: "Recommended",
      before: p.price,
      after: p.price,
      synthetic: true,
      at: "2026-10-13T10:00:00.000Z",
    })),
  );
  s.revision = 1;
  return s;
}
for (const count of [100, 500, 1000, 5000]) {
  const state = catalog(count);
  for (const optimized of [false, true]) {
    const db = await r2Database(optimized);
    await db.exec("set role service_role");
    const server = createServer(async (req, res) => {
      const start = performance.now();
      try {
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 64 * 1024 * 1024)
            throw Error("Bounded benchmark request exceeded");
          chunks.push(chunk);
        }
        const { expected, state } = JSON.parse(
          Buffer.concat(chunks).toString(),
        );
        const before = performance.now();
        await db.query("select save_automation_state($1,$2,$3::jsonb,$4)", [
          tenant,
          expected,
          JSON.stringify(state),
          user,
        ]);
        const saved = (
          await db.query<{ data: unknown }>(
            "select data from automation_state where tenant_id=$1",
            [tenant],
          )
        ).rows[0].data;
        const sqlMs = performance.now() - before,
          body = JSON.stringify(saved);
        res.writeHead(200, {
          "Content-Type": "application/json",
          "x-r2-sql-ms": String(sqlMs),
          "x-r2-server-ms": String(performance.now() - start),
        });
        res.end(body);
      } catch (error) {
        res.writeHead(500);
        res.end(String(error));
      }
    }).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const url =
      "http://127.0.0.1:" + (server.address() as { port: number }).port;
    try {
      for (let trial = 0; trial < 3; trial++) {
        await db.exec("truncate " + tables.map((t) => "public." + t).join(","));
        for (const phase of ["initial", "unchanged", "one edit"]) {
          const revision =
            phase === "initial" ? 1 : phase === "unchanged" ? 2 : 3;
          const s = {
            ...state,
            revision,
            assignments:
              phase === "one edit"
                ? state.assignments.map((a: unknown, i: number) =>
                    i === 0 ? { ...(a as object), enabled: false } : a,
                  )
                : state.assignments,
          };
          const payload = JSON.stringify({ expected: revision - 1, state: s });
          const before = process.memoryUsage(),
            cpu = process.cpuUsage(),
            start = performance.now();
          const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
          });
          const body = await response.text();
          assert.equal(response.status, 200, body.slice(0, 200));
          const saved = JSON.parse(body);
          assert.deepEqual(saved, s);
          const after = process.memoryUsage(),
            used = process.cpuUsage(cpu);
          results.push({
            count,
            mode: optimized ? "optimized" : "baseline",
            trial,
            phase,
            retainedObservations: s.observations.length,
            retainedExecutions: s.executions.length,
            elapsedMs: performance.now() - start,
            sqlAndReadMs: Number(response.headers.get("x-r2-sql-ms")),
            serverMs: Number(response.headers.get("x-r2-server-ms")),
            requestBytes: Buffer.byteLength(payload),
            responseBytes: Buffer.byteLength(body),
            clientDatabaseStatements: 2,
            cpuMs: (used.user + used.system) / 1000,
            heapBefore: before.heapUsed,
            heapAfter: after.heapUsed,
            rssBefore: before.rss,
            rssAfter: after.rss,
          });
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
      await db.close();
    }
    console.log(
      JSON.stringify({
        count,
        mode: optimized ? "optimized" : "baseline",
        completed: results.length,
      }),
    );
    await writeFile(
      reportPath,
      JSON.stringify(
        {
          at: new Date().toISOString(),
          runtime: process.version,
          scope:
            "Synthetic loopback HTTP with PGlite; not the application server, real Supabase REST, actual repricing calculations or cloud capacity",
          memory:
            "Process before/after snapshots, not peaks; includes embedded Postgres and client; no forced GC",
          order:
            "Sizes increasing; baseline then optimized; three trials each with reset state. Setup and reset excluded; no concurrent local suites.",
          results,
        },
        null,
        2,
      ) + "\n",
    );
  }
}
