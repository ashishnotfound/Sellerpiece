/** Deliberately exiting test worker. Never imported by the application. */
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  r2Database,
  R2_TENANT as tenant,
} from "../../tests/fixtures/r2-database";
const [stage, root] = process.argv.slice(2);
if (
  !["prepare", "delivered", "finish"].includes(stage) ||
  !root ||
  !path.isAbsolute(root)
)
  throw Error("Invalid test worker arguments");
async function create(directory: string) {
  const db = await r2Database(true, directory);
  await db.exec("create schema sellerpiece_r2_lab");
  for (const f of ["harness.sql", "recovery.sql"])
    await db.exec(await readFile("benchmarks/r2/" + f, "utf8"));
  return db;
}
const source =
  stage === "prepare"
    ? await create(path.join(root, "source"))
    : new PGlite(path.join(root, "source"));
const target =
  stage === "prepare"
    ? await create(path.join(root, "target"))
    : new PGlite(path.join(root, "target"));
if (stage === "prepare") {
  await source.query(
    "select sellerpiece_r2_lab.enqueue($1,'history-lab','process-event',$2)",
    [
      tenant,
      JSON.stringify({
        id: "process-event",
        entityId: "process-sku",
        revision: 5,
        data: { value: 500 },
      }),
    ],
  );
  await source.query("select * from sellerpiece_r2_lab.claim_delivery(1)");
  // Transactions are committed to durable local files before simulated worker loss.
  await source.close();
  await target.close();
  process.exit(42);
}
await source.exec(
  "update sellerpiece_r2_lab.outbox set lease_until=now()-interval '1 second'",
);
const lease = (
  await source.query<{ lease_token: string; payload: unknown }>(
    "select * from sellerpiece_r2_lab.claim_delivery(1)",
  )
).rows[0];
const accepted = (
  await target.query<{ n: number }>(
    "select sellerpiece_r2_lab.accept_batch($1,$2,$3) as n",
    ["sellerpiece-core-r2-test", tenant, JSON.stringify([lease.payload])],
  )
).rows[0].n;
if (stage === "delivered") {
  if (accepted !== 1) throw Error("First delivery must persist once");
  await source.close();
  await target.close();
  process.exit(43); // receiver committed, acknowledgement lost
}
if (accepted !== 0) throw Error("Restart must deduplicate committed delivery");
await source.query(
  "select sellerpiece_r2_lab.finish_delivery($1,'history-lab','process-event',$2,true)",
  [tenant, lease.lease_token],
);
await source.close();
await target.close();
