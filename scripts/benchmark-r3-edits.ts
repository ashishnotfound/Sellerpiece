/** Synthetic repository HTTP benchmark. No production configuration or network DB. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { qualificationDatabase } from "../tests/fixtures/r25-database";
import {
  R2_MIGRATION,
  R2_TENANT as tenant,
  R2_USER as user,
} from "../tests/fixtures/r2-database";
import {
  repricerAuditFixture,
  AUDIT_NOW,
} from "../tests/fixtures/repricer-audit";
import { executeAutomation } from "../server/automation-engine";
import { saveListingEdit, type Rpc } from "../server/automation-v3-repository";
const results: unknown[] = [];
const reportPath = process.argv[2] ?? "reports/r3-edit-benchmark.json";
for (const count of [100, 500, 1000, 5000])
  for (const retained of [false, true])
    for (const mode of ["r2", "r3"] as const) {
      const { db } = await qualificationDatabase();
      const { w, s } = repricerAuditFixture(count);
      s.revision = 1;
      s.assignments[0].enabled = false;
      if (retained) {
        s.observations = s.observations.flatMap((o) =>
          Array.from({ length: 3 }, (_, i) => ({
            ...o,
            id: o.id + "-history-" + i,
            observedAt: new Date(
              Date.parse(AUDIT_NOW) - i * 86400000,
            ).toISOString(),
          })),
        );
        s.executions = w.products.flatMap((p) =>
          Array.from({ length: 3 }, (_, i) => ({
            id: p.id + "-history-" + i,
            module: "repricer" as const,
            entityId: p.id,
            action: "price",
            status: "Recommended" as const,
            before: p.price,
            after: p.price,
            reason: "Synthetic retained recommendation",
            createdAt: AUDIT_NOW,
            actor: "synthetic",
          })),
        );
        s.modelHistory = structuredClone(s.models);
      }
      await db.exec(
        await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"),
      );
      await db.query("insert into auth.users(id) values($1)", [user]);
      await db.query(
        "update account_profiles set approval='approved' where user_id=$1",
        [user],
      );
      await db.query(
        "insert into tenants(id,name) values($1,'Synthetic repository benchmark')",
        [tenant],
      );
      await db.query("insert into memberships values($1,$2,'owner')", [
        tenant,
        user,
      ]);
      await db.query(
        "insert into products(tenant_id,id,marketplace,currency,data) select $1,x->>'id',x->>'marketplace',x->>'currency',x from jsonb_array_elements($2::jsonb) x",
        [tenant, JSON.stringify(w.products)],
      );
      await db.query("select save_automation_state($1,0,$2::jsonb,$3)", [
        tenant,
        JSON.stringify(s),
        user,
      ]);
      if (mode === "r3") {
        for (const migration of [
          "20261023090829_automation_v3_incremental.sql",
          "20261023123534_automation_v3_repository.sql",
        ])
          await db.exec(
            await readFile("supabase/migrations/" + migration, "utf8"),
          );
        await db.query(
          "select activate_automation_v3($1,$2,1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id=$1))",
          [tenant, user],
        );
      }
      let statementCount = 0,
        serializationMs = 0,
        inputVersion = 1,
        configVersion = 1;
      const query = async <T>(sql: string, values: unknown[]) => {
        statementCount++;
        return db.query<T>(sql, values);
      };
      const rpc: Rpc = async <T>(
        name: string,
        args: Record<string, unknown>,
      ) => {
        const keys = Object.keys(args),
          t = performance.now();
        const values = Object.entries(args).map(([k, v]) =>
          ["p_intent", "p_versions", "p_changes", "p_config"].includes(k)
            ? JSON.stringify(v)
            : v,
        );
        serializationMs += performance.now() - t;
        return (
          await query<{ result: T }>(
            `select ${name}(${keys.map((k, i) => k + "=>$" + (i + 1)).join(",")}) result`,
            values,
          )
        ).rows[0].result;
      };
      const server = createServer(async (req, res) => {
        try {
          const chunks: Buffer[] = [];
          let length = 0;
          for await (const chunk of req) {
            length += chunk.length;
            if (length > 65536) throw Error("Request too large");
            chunks.push(chunk);
          }
          const body = JSON.parse(Buffer.concat(chunks).toString());
          let response: unknown;
          if (mode === "r3")
            response = await saveListingEdit(
              rpc,
              tenant,
              user,
              body,
              AUDIT_NOW,
            );
          else {
            const state = (
              await query<{ data: typeof s }>(
                "select data from automation_state where tenant_id=$1",
                [tenant],
              )
            ).rows[0].data;
            const workspace = { ...w, automation: state };
            executeAutomation(workspace, body.action, user, AUDIT_NOW);
            const t = performance.now(),
              serialized = JSON.stringify(workspace.automation);
            serializationMs += performance.now() - t;
            await query("select save_automation_state($1,$2,$3::jsonb,$4)", [
              tenant,
              state.revision - 1,
              serialized,
              user,
            ]);
            response = (
              await query<{ data: typeof s }>(
                "select data from automation_state where tenant_id=$1",
                [tenant],
              )
            ).rows[0].data;
          }
          const t = performance.now(),
            serialized = JSON.stringify(response);
          serializationMs += performance.now() - t;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(serialized);
        } catch (error) {
          res.writeHead(500);
          res.end(String(error));
        }
      }).listen(0, "127.0.0.1");
      await new Promise<void>((r) => server.once("listening", r));
      try {
        const url =
          "http://127.0.0.1:" + (server.address() as { port: number }).port;
        for (const phase of ["unchanged", "changed"] as const)
          for (let trial = -1; trial < 5; trial++) {
            const request = {
              eventId: randomUUID(),
              configVersion,
              listingVersions: [
                { productId: "audit-0", version: inputVersion },
              ],
              action:
                phase === "unchanged"
                  ? { type: "pauseListings", productIds: ["audit-0"] }
                  : {
                      type: "listingBounds",
                      productId: "audit-0",
                      minPrice: 5500 + trial * 100,
                      maxPrice: 15000,
                    },
            };
            const before = process.memoryUsage(),
              cpu = process.cpuUsage(),
              start = performance.now(),
              payload = JSON.stringify(request);
            statementCount = 0;
            serializationMs = 0;
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: payload,
              }),
              text = await response.text();
            assert.equal(response.status, 200, text.slice(0, 300));
            const result = JSON.parse(text),
              elapsedMs = performance.now() - start,
              used = process.cpuUsage(cpu),
              after = process.memoryUsage();
            if (mode === "r3") {
              inputVersion = result.listingVersions["audit-0"];
              configVersion = result.configVersion;
              assert.equal(result.changedRows, phase === "changed" ? 1 : 0);
            } else
              assert.ok(
                result.assignments.some(
                  (a: { productId: string }) => a.productId === "audit-0",
                ),
              );
            // Persisted invariants are inspected independently, outside timed/request query counts.
            const actual =
              mode === "r3"
                ? (
                    await db.query<{ data: (typeof s.assignments)[number] }>(
                      "select data from automation_v3_records where tenant_id=$1 and kind='assignments' and id='audit-0'",
                      [tenant],
                    )
                  ).rows[0].data
                : (
                    await db.query<{ data: typeof s }>(
                      "select data from automation_state where tenant_id=$1",
                      [tenant],
                    )
                  ).rows[0].data.assignments.find(
                    (a) => a.productId === "audit-0",
                  )!;
            if (phase === "changed")
              assert.equal(actual.minPrice, 5500 + trial * 100);
            else assert.equal(actual.enabled, false);
            if (trial >= 0)
              results.push({
                count,
                retained,
                mode,
                phase,
                trial,
                elapsedMs,
                requestBytes: Buffer.byteLength(payload),
                responseBytes: Buffer.byteLength(text),
                databaseRoundTrips: statementCount,
                serializationMs,
                cpuMs: (used.user + used.system) / 1000,
                heapBefore: before.heapUsed,
                heapAfter: after.heapUsed,
                rssBefore: before.rss,
                rssAfter: after.rss,
                retainedObservations: s.observations.length,
                retainedExecutions: s.executions.length,
              });
          }
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((e) => (e ? reject(e) : resolve())),
        );
        await db.close();
      }
      await writeFile(
        reportPath,
        JSON.stringify(
          {
            at: new Date().toISOString(),
            runtime: process.version,
            scope:
              "Synthetic loopback HTTP invoking repository and PGlite SQL, not complete application HTTP, cloud Supabase, repricing throughput or production capacity",
            order:
              "Increasing sizes; clean then retained; R2 then R3. One warmup and five measured sequential requests per phase. Setup and independent persisted assertions excluded.",
            memory:
              "Process before/after snapshots including embedded database and client, not peaks. No forced GC.",
            limitations: [
              "R2 measures automation-state load/save/read, omitting other workspace queries; R3 measures replay/context/commit.",
              "SQL round trips count client statements, not internal SQL or query-plan work.",
              "No concurrent requests, database synchronization or cloud measurements in this harness.",
              "No R3 recommendation-throughput or financial decision performance claims.",
            ],
            results,
          },
          null,
          2,
        ) + "\n",
      );
      console.log(
        JSON.stringify({ count, retained, mode, completed: results.length }),
      );
    }
