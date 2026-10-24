import express from "express";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { r3Application } from "../tests/fixtures/r3-application";
import { saveListingEdit } from "../server/automation-v3-repository";
import { saveNormalizedAction } from "../server/automation-v3-actions";
import { AUDIT_NOW } from "../tests/fixtures/repricer-audit";
import type { AutomationReceipt } from "../src/domain/automation-v3";
const results: unknown[] = [];
await mkdir("reports", { recursive: true });
for (const count of [100, 500, 1000, 5000]) {
  const f = await r3Application(count);
  const app = express();
  app.use(express.json());
  let calls = 0,
    rpcBytes = 0;
  const rpc: typeof f.rpc = async <T>(
    name: string,
    args: Record<string, unknown>,
  ) => {
    calls++;
    const result = await f.rpc<T>(name, args);
    rpcBytes += Buffer.byteLength(JSON.stringify(result));
    return result;
  };
  app.post("/actions", async (req, res, next) => {
    try {
      res.json(
        await (
          Object.hasOwn(req.body, "generation")
            ? saveNormalizedAction
            : saveListingEdit
        )(rpc, f.tenant, f.user, req.body, AUDIT_NOW),
      );
    } catch (e) {
      next(e);
    }
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    // Retain five immutable historical decisions per SKU, with no same-day
    // success. The selected context must still preserve all global successes.
    for (const retained of [false, true]) {
      if (retained)
        await f.db.query(
          `insert into automation_v3_records(tenant_id,kind,id,entity_id,data)
        select $1,'executions','history-'||p.id||'-'||n,p.id,jsonb_build_object('id','history-'||p.id||'-'||n,'module','repricer','entityId',p.id,'action','price','status','Recommended','createdAt','2026-10-12T10:00:00Z','actor','synthetic','before',10000,'after',9000,'reason','Synthetic retained history')
        from products p cross join generate_series(1,5) n where p.tenant_id=$1`,
          [f.tenant],
        );
      const hydrationStart = performance.now(),
        w = await f.workspace(),
        hydrationMs = performance.now() - hydrationStart;
      const samples = [];
      for (const type of ["listingBounds", "run"] as const) {
        const v = (await f.workspace()).automationV3;
        const input = {
          eventId: randomUUID(),
          ...(type === "run" ? { generation: v.generation } : {}),
          configVersion: v.configVersion,
          listingVersions: [
            { productId: "audit-0", version: v.listingVersions["audit-0"] },
          ],
          action:
            type === "run"
              ? { type, module: "repricer", productIds: ["audit-0"] }
              : {
                  type,
                  productId: "audit-0",
                  minPrice: retained ? 9000 : 8000,
                  maxPrice: 15000,
                },
        };
        calls = 0;
        rpcBytes = 0;
        const cpu = process.cpuUsage(),
          start = performance.now();
        const response = await fetch(base + "/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Connection: "close" },
          body: JSON.stringify(input),
        });
        const body = await response.text(),
          ms = performance.now() - start;
        if (!response.ok)
          throw new Error(`Synthetic ${count} ${type} failed: ${body}`);
        const receipt = JSON.parse(body) as AutomationReceipt;
        samples.push({
          type,
          ms,
          requestBytes: Buffer.byteLength(JSON.stringify(input)),
          responseBytes: Buffer.byteLength(body),
          rpcCalls: calls,
          rpcResponseBytes: rpcBytes,
          changedRows: receipt.changedRows,
          cpuMicros: process.cpuUsage(cpu),
          sampledRss: process.memoryUsage().rss,
        });
      }
      results.push({
        count,
        retained,
        retainedRows: retained ? count * 5 : 0,
        hydrationMs,
        hydrationBytes: Buffer.byteLength(JSON.stringify(w)),
        samples,
      });
      await writeFile(
        "reports/r31-application-benchmark.json",
        JSON.stringify(
          { at: new Date().toISOString(), partial: true, results },
          null,
          2,
        ) + "\n",
      );
    }
    console.log(JSON.stringify({ count, completed: true }));
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    await f.db.close();
  }
}
await mkdir("reports", { recursive: true });
await writeFile(
  "reports/r31-application-benchmark.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      scope:
        "Isolated Express action HTTP + real normalized repositories + embedded PostgreSQL (PGlite); synthetic identity. Excludes managed Auth, PostgREST, cloud network and full createApp middleware. One sequential sample per operation/size; exploratory observations, not capacity or comparative speedup. RSS is sampled, not peak. RPC calls are external repository calls, not internal SQL query counts.",
      results,
    },
    null,
    2,
  ) + "\n",
);
