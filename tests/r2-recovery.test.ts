import { beforeAll, afterAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { r2Database, R2_TENANT as tenant } from "./fixtures/r2-database";
let db: PGlite;
beforeAll(async () => {
  db = await r2Database();
  await db.exec("create schema sellerpiece_r2_lab");
  await db.exec(await readFile("benchmarks/r2/harness.sql", "utf8"));
  await db.exec(await readFile("benchmarks/r2/recovery.sql", "utf8"));
}, 30000);
afterAll(async () => {
  await db?.close();
});
it("rejects a source event that would exceed the singleton receiver envelope", async () => {
  await expect(
    db.query(
      "with base as (select jsonb_build_object('id','boundary','data','') j), payload as (select j||jsonb_build_object('data',repeat('x',1048576-octet_length(j::text))) value from base) select sellerpiece_r2_lab.enqueue($1,'history-lab','boundary',value) from payload",
      [tenant],
    ),
  ).rejects.toThrow("Invalid synthetic event");
});
it("limits expired-lease cleanup as well as newly claimed work", async () => {
  await db.query(
    "insert into sellerpiece_r2_lab.outbox(tenant_id,destination,event_key,payload,status,attempts,lease_until) select $1,'history-lab','expired-'||i,'{}','leased',5,now()-interval '1 second' from generate_series(1,3) i",
    [tenant],
  );
  await db.query(
    "select sellerpiece_r2_lab.enqueue($1,'history-lab','cleanup-pending','{}')",
    [tenant],
  );
  expect(
    (
      await db.query(
        "select event_key from sellerpiece_r2_lab.claim_delivery(1)",
      )
    ).rows,
  ).toEqual([{ event_key: "cleanup-pending" }]);
  expect(
    (
      await db.query(
        "select count(*)::int as n from sellerpiece_r2_lab.outbox where event_key like 'expired-%' and status='dead'",
      )
    ).rows,
  ).toEqual([{ n: 1 }]);
  await db.exec(
    "delete from sellerpiece_r2_lab.outbox where event_key like 'expired-%' or event_key='cleanup-pending'",
  );
});
it("rejects a null claim limit rather than making the queue unbounded", async () => {
  await expect(
    db.query("select * from sellerpiece_r2_lab.claim_delivery(null)"),
  ).rejects.toThrow("1..100");
});
it("deduplicates acknowledged-lost delivery and rejects conflicting payload or foreign tenant", async () => {
  const args = [
    "sellerpiece-core-r2-test",
    tenant,
    JSON.stringify([{ id: "e1", value: 1 }]),
  ];
  expect(
    (
      await db.query(
        "select sellerpiece_r2_lab.accept_batch($1,$2,$3) as n",
        args,
      )
    ).rows,
  ).toEqual([{ n: 1 }]);
  expect(
    (
      await db.query(
        "select sellerpiece_r2_lab.accept_batch($1,$2,$3) as n",
        args,
      )
    ).rows,
  ).toEqual([{ n: 0 }]);
  await expect(
    db.query("select sellerpiece_r2_lab.accept_batch($1,$2,$3)", [
      args[0],
      tenant,
      JSON.stringify([{ id: "e1", value: 2 }]),
    ]),
  ).rejects.toThrow("conflict");
  await expect(
    db.query("select sellerpiece_r2_lab.accept_batch($1,$2,$3)", [
      args[0],
      "22222222-2222-4222-8222-222222222222",
      args[2],
    ]),
  ).rejects.toThrow("Unauthorized");
  expect(
    (await db.query("select count(*)::int as n from sellerpiece_r2_lab.inbox"))
      .rows,
  ).toEqual([{ n: 1 }]);
});
it("bounds batches and rejects duplicate IDs atomically", async () => {
  await expect(
    db.query("select sellerpiece_r2_lab.accept_batch($1,$2,$3)", [
      "sellerpiece-core-r2-test",
      tenant,
      JSON.stringify(
        Array.from({ length: 101 }, (_, i) => ({ id: String(i) })),
      ),
    ]),
  ).rejects.toThrow("exceeds");
  await expect(
    db.query("select sellerpiece_r2_lab.accept_batch($1,$2,$3)", [
      "sellerpiece-core-r2-test",
      tenant,
      '[{"id":"a"},{"id":"a"}]',
    ]),
  ).rejects.toThrow("Duplicate");
});
it("keeps a monotonic persisted reconciliation checkpoint under stale and conflicting delivery", async () => {
  const send = (events: unknown[]) =>
    db.query("select sellerpiece_r2_lab.accept_batch($1,$2,$3)", [
      "sellerpiece-core-r2-test",
      tenant,
      JSON.stringify(events),
    ]);
  await send([
    { id: "v3", entityId: "sku-r2", revision: 3, data: { price: 300 } },
  ]);
  await send([
    { id: "v1", entityId: "sku-r2", revision: 1, data: { price: 100 } },
  ]);
  await send([
    { id: "repair-v3", entityId: "sku-r2", revision: 3, data: { price: 300 } },
  ]);
  expect(
    (
      await db.query<{ revision: number; payload: unknown }>(
        "select revision,payload from sellerpiece_r2_lab.replica_current",
      )
    ).rows,
  ).toEqual([
    {
      revision: 3,
      payload: { entityId: "sku-r2", revision: 3, data: { price: 300 } },
    },
  ]);
  await expect(
    send([
      { id: "valid-first", entityId: "other", revision: 1, data: {} },
      { id: "conflict", entityId: "sku-r2", revision: 1, data: { price: 999 } },
    ]),
  ).rejects.toThrow("revision conflict");
  expect(
    (
      await db.query(
        "select * from sellerpiece_r2_lab.inbox where event_key in ('valid-first','conflict')",
      )
    ).rows,
  ).toEqual([]);
  expect(
    (
      await db.query(
        "select * from sellerpiece_r2_lab.replica_current where entity_id='other'",
      )
    ).rows,
  ).toEqual([]);
});
it("accepts equivalent revisions with different event IDs in one replay batch", async () => {
  await db.query("select sellerpiece_r2_lab.accept_batch($1,$2,$3)", [
    "sellerpiece-core-r2-test",
    tenant,
    JSON.stringify([
      {
        id: "same-version-a",
        entityId: "equivalent",
        revision: 2,
        data: { value: 2 },
      },
      {
        id: "same-version-b",
        entityId: "equivalent",
        revision: 2,
        data: { value: 2 },
      },
    ]),
  ]);
  expect(
    (
      await db.query(
        "select count(*)::int as n from sellerpiece_r2_lab.replica_versions where entity_id='equivalent'",
      )
    ).rows,
  ).toEqual([{ n: 1 }]);
});
it("persists work before delivery, fences expired leases, retries and dead-letters after five attempts", async () => {
  await db.query(
    "select sellerpiece_r2_lab.enqueue($1,'history-lab','retry','{\"id\":\"retry\"}')",
    [tenant],
  );
  type Lease = { lease_token: string; attempts: number; status: string };
  const claim = async () =>
    (
      await db.query<Lease>(
        "select * from sellerpiece_r2_lab.claim_delivery(1)",
      )
    ).rows[0];
  const first = await claim();
  expect(first.attempts).toBe(1);
  expect(
    (await db.query("select * from sellerpiece_r2_lab.claim_delivery(1)")).rows,
  ).toEqual([]);
  await db.exec(
    "update sellerpiece_r2_lab.outbox set lease_until=now()-interval '1 second'",
  );
  const second = await claim();
  expect(second.attempts).toBe(2);
  expect(second.lease_token).not.toBe(first.lease_token);
  await expect(
    db.query(
      "select sellerpiece_r2_lab.finish_delivery($1,'history-lab','retry',$2,true)",
      [tenant, first.lease_token],
    ),
  ).rejects.toThrow("lease");
  await db.query(
    "select sellerpiece_r2_lab.finish_delivery($1,'history-lab','retry',$2,false)",
    [tenant, second.lease_token],
  );
  expect(
    (await db.query("select * from sellerpiece_r2_lab.claim_delivery(1)")).rows,
  ).toEqual([]);
  for (let i = 3; i <= 5; i++) {
    await db.exec(
      "update sellerpiece_r2_lab.outbox set available_at=now()-interval '1 second'",
    );
    const lease = await claim();
    expect(lease.attempts).toBe(i);
    await db.query(
      "select sellerpiece_r2_lab.finish_delivery($1,'history-lab','retry',$2,false)",
      [tenant, lease.lease_token],
    );
  }
  expect(
    (
      await db.query<{ status: string }>(
        "select status from sellerpiece_r2_lab.outbox",
      )
    ).rows[0].status,
  ).toBe("dead");
  expect(
    (await db.query("select * from sellerpiece_r2_lab.claim_delivery(1)")).rows,
  ).toEqual([]);
});
