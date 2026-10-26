import { beforeAll, afterAll, beforeEach, afterEach, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { r3Application } from "./fixtures/r3-application";
let f: Awaited<ReturnType<typeof r3Application>>;
beforeAll(async () => {
  f = await r3Application();
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
beforeEach(async () => {
  await f.db.exec("begin");
});
afterEach(async () => {
  await f.db.exec("rollback");
});
const versions = async () =>
  (
    await f.db.query<{ product_id: string; version: number }>(
      "select product_id,version::int from automation_v3_listings where tenant_id=$1 order by product_id",
      [f.tenant],
    )
  ).rows;
it("uses one statement trigger for stable product updates with a private authorized function", async () => {
  const triggers = await f.db.query<{ name: string; statement: boolean }>(
    "select tgname name,(tgtype&1)=0 statement from pg_trigger where tgrelid='products'::regclass and tgname='automation_v325_product_update'",
  );
  expect(triggers.rows).toEqual([
    { name: "automation_v325_product_update", statement: true },
  ]);
  expect(
    (
      await f.db.query<{ allowed: boolean }>(
        "select has_function_privilege('anon','private.automation_v325_product_update()','execute') allowed",
      )
    ).rows[0].allowed,
  ).toBe(false);
});
it("advances every updated listing once, including no-op updates, and ignores zero-row statements", async () => {
  await f.db.exec("update products set data=data");
  expect(await versions()).toEqual([
    { product_id: "audit-0", version: 2 },
    { product_id: "audit-1", version: 2 },
  ]);
  await f.db.exec("update products set data=data where id='missing'");
  expect((await versions()).map((r) => r.version)).toEqual([2, 2]);
});
it("preserves moved-key tombstones and gives a new key its own version", async () => {
  await f.db.exec(
    "update products set id='audit-moved',data=jsonb_set(data,'{id}','\"audit-moved\"') where id='audit-0'",
  );
  expect(await versions()).toEqual([
    { product_id: "audit-0", version: 2 },
    { product_id: "audit-1", version: 1 },
    { product_id: "audit-moved", version: 1 },
  ]);
});
it("handles mixed insert/upsert updates without double invalidation", async () => {
  await f.db.query(
    "insert into products(tenant_id,id,marketplace,currency,data) select tenant_id,id,marketplace,currency,data from products where id='audit-0' on conflict(tenant_id,id) do update set data=excluded.data",
  );
  expect((await versions()).map((r) => r.version)).toEqual([2, 1]);
});
it("does not count overlapping moved keys as stable rows", async () => {
  await f.db.query(
    "insert into products(tenant_id,id,marketplace,currency,data) select tenant_id,x,'IN','INR',data||jsonb_build_object('id',x) from products cross join (values('chain-2'),('chain-1')) v(x) where id='audit-0'",
  );
  await f.db.exec(
    "update products set id=case id when 'chain-2' then 'chain-3' else 'chain-2' end where id like 'chain-%'",
  );
  const rows = (await versions()).filter((r) =>
    r.product_id.startsWith("chain-"),
  );
  expect(rows).toEqual([
    { product_id: "chain-1", version: 2 },
    { product_id: "chain-2", version: 3 },
    { product_id: "chain-3", version: 1 },
  ]);
  expect(
    (await f.db.query("select * from private.automation_v325_moved_products"))
      .rows,
  ).toHaveLength(0);
});
it("isolates populated tenants and respects authenticated RLS and expired sessions", async () => {
  const other = randomUUID(),
    user = randomUUID(),
    session = randomUUID();
  await f.db.query("insert into auth.users(id) values($1)", [user]);
  await f.db.query(
    "update account_profiles set approval='approved' where user_id=$1",
    [user],
  );
  await f.db.query(
    "insert into tenants(id,name) values($1,'Independent synthetic tenant')",
    [other],
  );
  await f.db.query("insert into memberships values($1,$2,'owner')", [
    other,
    user,
  ]);
  await f.db.query(
    "insert into products(tenant_id,id,marketplace,currency,data) select $1,id,marketplace,currency,data from products where tenant_id=$2",
    [other, f.tenant],
  );
  await f.db.query(
    "insert into automation_v3_control(tenant_id,active,config_version,generation,config,collections) select $1,active,config_version,generation,config,collections from automation_v3_control where tenant_id=$2",
    [other, f.tenant],
  );
  await f.db.query(
    "insert into automation_v3_listings select $1,product_id,version from automation_v3_listings where tenant_id=$2",
    [other, f.tenant],
  );
  await f.db.query("insert into auth.sessions(id,user_id) values($1,$2)", [
    session,
    f.user,
  ]);
  await f.db.query(
    "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
    [f.user, JSON.stringify({ sub: f.user, session_id: session })],
  );
  await f.db.exec(
    "set local role authenticated;update products set data=data;reset role",
  );
  expect((await versions()).map((r) => r.version)).toEqual([2, 2]);
  expect(
    (
      await f.db.query<{ v: number }>(
        "select version::int v from automation_v3_listings where tenant_id=$1",
        [other],
      )
    ).rows.map((r) => r.v),
  ).toEqual([1, 1]);
  await f.db.query("delete from auth.sessions where id=$1", [session]);
  await f.db.exec(
    "set local role authenticated;update products set data=data;reset role",
  );
  expect((await versions()).map((r) => r.version)).toEqual([2, 2]);
  await f.db.exec("update products set data=data");
  expect((await versions()).map((r) => r.version)).toEqual([3, 3]);
  expect(
    (
      await f.db.query<{ v: number }>(
        "select version::int v from automation_v3_listings where tenant_id=$1",
        [other],
      )
    ).rows.map((r) => r.v),
  ).toEqual([2, 2]);
  expect(
    (
      await f.db.query<{ allowed: boolean }>(
        "select has_table_privilege('authenticated','private.automation_v325_moved_products','insert') allowed",
      )
    ).rows[0].allowed,
  ).toBe(false);
});
for (const reverse of [false, true])
  it(`keeps moved-key captures separate for disjoint modifying CTE statements (reverse=${reverse})`, async () => {
    await f.db.query(
      "insert into products(tenant_id,id,marketplace,currency,data) select tenant_id,x,'IN','INR',data||jsonb_build_object('id',x) from products cross join (values('chain-2'),('chain-1')) v(x) where id='audit-0'",
    );
    const move =
        "update products set id=case id when 'chain-2' then 'chain-3' else 'chain-2' end where id like 'chain-%'",
      noop = "update products set data=data where id='audit-0'";
    await f.db.exec(
      reverse
        ? `with moved as(${move} returning id) ${noop}`
        : `with noop as(${noop} returning id) ${move}`,
    );
    expect(
      (await versions()).filter((r) => r.product_id.startsWith("chain-")),
    ).toEqual([
      { product_id: "chain-1", version: 2 },
      { product_id: "chain-2", version: 3 },
      { product_id: "chain-3", version: 1 },
    ]);
    expect(
      (await f.db.query("select * from private.automation_v325_moved_products"))
        .rows,
    ).toHaveLength(0);
  });
it("keeps dormant tenants dormant and restores exact row-trigger behavior on rollback", async () => {
  await f.db.query(
    "update automation_v3_control set active=false where tenant_id=$1",
    [f.tenant],
  );
  await f.db.exec("update products set data=data");
  expect((await versions()).map((r) => r.version)).toEqual([1, 1]);
  await f.db.query(
    "update automation_v3_control set active=true where tenant_id=$1",
    [f.tenant],
  );
  const rollback = (
    await readFile(
      "supabase/rollback/automation_v325_invalidation_batching.sql",
      "utf8",
    )
  ).replace(/^begin;|commit;\s*$/g, "");
  await f.db.exec(rollback);
  await f.db.exec("update products set data=data");
  expect((await versions()).map((r) => r.version)).toEqual([2, 2]);
});
