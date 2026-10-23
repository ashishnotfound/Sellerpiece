import { afterAll, beforeAll, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { qualificationDatabase } from "./fixtures/r25-database";
import {
  R2_MIGRATION,
  R2_TENANT as tenant,
  R2_USER as user,
} from "./fixtures/r2-database";
import { repricerAuditFixture } from "./fixtures/repricer-audit";
import { saveListingEdit, type Rpc } from "../server/automation-v3-repository";
let db: PGlite;
beforeAll(async () => {
  ({ db } = await qualificationDatabase());
  await db.exec(await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"));
  await db.exec(
    "alter default privileges in schema public grant all on tables to service_role;alter default privileges in schema public grant all on sequences to service_role",
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261023090829_automation_v3_incremental.sql",
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261023123534_automation_v3_repository.sql",
      "utf8",
    ),
  );
  await db.query("insert into auth.users(id) values($1)", [user]);
  await db.query("insert into auth.sessions(id,user_id) values($1,$1)", [user]);
  await db.query(
    "update account_profiles set approval='approved' where user_id=$1",
    [user],
  );
  await db.query("insert into tenants(id,name) values($1,'R3 synthetic')", [
    tenant,
  ]);
  await db.query("insert into memberships values($1,$2,'owner')", [
    tenant,
    user,
  ]);
  const { w, s } = repricerAuditFixture(2);
  s.revision = 1;
  for (const p of w.products)
    await db.query(
      "insert into products(tenant_id,id,marketplace,currency,data) values($1,$2,$3,$4,$5)",
      [tenant, p.id, p.marketplace, p.currency, JSON.stringify(p)],
    );
  await db.query("select save_automation_state($1,0,$2::jsonb,$3)", [
    tenant,
    JSON.stringify(s),
    user,
  ]);
}, 30000);
afterAll(async () => {
  await db?.close();
});
it("atomically activates exact normalized state, archives legacy JSON and fences legacy writes", async () => {
  const before = (
    await db.query<{ data: unknown }>(
      "select data from automation_state where tenant_id=$1",
      [tenant],
    )
  ).rows[0].data;
  const hash = (
    await db.query<{ hash: string }>(
      "select encode(sha256(convert_to(data::text,'UTF8')),'hex') hash from automation_state where tenant_id=$1",
      [tenant],
    )
  ).rows[0].hash;
  await expect(
    db.query("select activate_automation_v3($1,$2,1,$3)", [
      tenant,
      user,
      "invalid",
    ]),
  ).rejects.toThrow("backup");
  expect(
    (await db.query("select * from automation_v3_control")).rows,
  ).toHaveLength(0);
  await db.query("select activate_automation_v3($1,$2,1,$3)", [
    tenant,
    user,
    hash,
  ]);
  expect(
    (
      await db.query(
        "select data from automation_v3_archive where tenant_id=$1",
        [tenant],
      )
    ).rows,
  ).toEqual([{ data: before }]);
  expect(
    (await db.query("select automation_v3_export($1,$2) data", [tenant, user]))
      .rows,
  ).toEqual([{ data: before }]);
  await expect(
    db.query("select save_automation_state($1,1,$2::jsonb,$3)", [
      tenant,
      JSON.stringify({ ...(before as object), revision: 2 }),
      user,
    ]),
  ).rejects.toThrow("normalized");
  expect(
    (
      await db.query("select data from automation_state where tenant_id=$1", [
        tenant,
      ])
    ).rows,
  ).toEqual([{ data: before }]);
});
it("updates only the affected listing, uses per-listing CAS and replays an identical intent once", async () => {
  const before = (
    await db.query(
      "select kind,id,ctid::text from automation_v3_records where tenant_id=$1 and not(kind='assignments' and id='audit-0') order by kind,id",
      [tenant],
    )
  ).rows;
  const old = (
    await db.query<{ data: Record<string, unknown> }>(
      "select data from automation_v3_records where tenant_id=$1 and kind='assignments' and id='audit-0'",
      [tenant],
    )
  ).rows[0].data;
  const event = "33333333-3333-4333-8333-333333333333";
  const args = [
    tenant,
    user,
    event,
    JSON.stringify({ action: "pause", productId: "audit-0" }),
    1,
    JSON.stringify([{ productId: "audit-0", version: 1 }]),
    JSON.stringify([
      {
        kind: "assignments",
        id: "audit-0",
        expectedVersion: 1,
        data: { ...old, enabled: false },
      },
    ]),
  ];
  const call = () =>
    db.query(
      "select automation_v3_commit($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7::jsonb) result",
      args,
    );
  const response = (await call()).rows;
  expect((await call()).rows).toEqual(response);
  expect(
    (
      await db.query(
        "select kind,id,ctid::text from automation_v3_records where tenant_id=$1 and not(kind='assignments' and id='audit-0') order by kind,id",
        [tenant],
      )
    ).rows,
  ).toEqual(before);
  expect(
    (
      await db.query(
        "select product_id,version from automation_v3_listings where tenant_id=$1 order by product_id",
        [tenant],
      )
    ).rows,
  ).toEqual([
    { product_id: "audit-0", version: 2 },
    { product_id: "audit-1", version: 1 },
  ]);
  expect(
    (
      await db.query(
        "select count(*)::int n from automation_v3_receipts where tenant_id=$1",
        [tenant],
      )
    ).rows,
  ).toEqual([{ n: 1 }]);
  const changed = [...args];
  changed[3] = JSON.stringify({ action: "different" });
  await expect(
    db.query(
      "select automation_v3_commit($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7::jsonb)",
      changed,
    ),
  ).rejects.toThrow("intent");
  const stale = [...args];
  stale[2] = "44444444-4444-4444-8444-444444444444";
  await expect(
    db.query(
      "select automation_v3_commit($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7::jsonb)",
      stale,
    ),
  ).rejects.toThrow("changed");
});
it("rejects immutable conflicts and partial stale batches without persisting their earlier changes", async () => {
  const observation = (
    await db.query<{ id: string; data: Record<string, unknown> }>(
      "select id,data from automation_v3_records where tenant_id=$1 and kind='observations' order by sequence limit 1",
      [tenant],
    )
  ).rows[0];
  const before = (
    await db.query(
      "select kind,id,data,version from automation_v3_records where tenant_id=$1 order by kind,id",
      [tenant],
    )
  ).rows;
  const call = (
    changes: unknown,
    versions: unknown = [{ productId: "audit-0", version: 2 }],
  ) =>
    db.query(
      "select automation_v3_commit($1,$2,$3,$4::jsonb,1,$5::jsonb,$6::jsonb)",
      [
        tenant,
        user,
        crypto.randomUUID(),
        JSON.stringify({ type: "test" }),
        JSON.stringify(versions),
        JSON.stringify(changes),
      ],
    );
  await expect(
    call([
      {
        kind: "observations",
        id: observation.id,
        expectedVersion: 1,
        data: { ...observation.data, ownPrice: 99 },
      },
    ]),
  ).rejects.toThrow("Immutable");
  await expect(
    call([
      {
        kind: "assignments",
        id: "audit-0",
        expectedVersion: 2,
        data: { productId: "audit-0", enabled: true },
      },
      {
        kind: "models",
        id: "audit-0",
        expectedVersion: 99,
        data: { productId: "audit-0" },
      },
    ]),
  ).rejects.toThrow("changed");
  expect(
    (
      await db.query(
        "select kind,id,data,version from automation_v3_records where tenant_id=$1 order by kind,id",
        [tenant],
      )
    ).rows,
  ).toEqual(before);
  await expect(
    call([
      {
        kind: "models",
        id: "audit-1",
        expectedVersion: 1,
        data: { productId: "audit-1" },
      },
    ]),
  ).rejects.toThrow("Listing version");
  await expect(
    call(
      [],
      Array.from({ length: 101 }, (_, i) => ({
        productId: String(i),
        version: 0,
      })),
    ),
  ).rejects.toThrow("bounded");
});
it("rejects unknown deletion kinds and unversioned model history append", async () => {
  const call = (changes: unknown) =>
    db.query(
      "select automation_v3_commit($1,$2,$3,$4::jsonb,1,'[]',$5::jsonb)",
      [tenant, user, crypto.randomUUID(), "{}", JSON.stringify(changes)],
    );
  await expect(
    call([{ kind: "not-a-kind", id: "x", expectedVersion: 0, data: null }]),
  ).rejects.toThrow("kind");
  await expect(
    call([
      {
        kind: "modelHistory",
        id: "new-history",
        expectedVersion: 0,
        data: { productId: "audit-1" },
      },
    ]),
  ).rejects.toThrow("Listing version");
});
it("does not permit deletion and recreation of an immutable decision identity", async () => {
  const proposal = {
    id: "decision-immutable",
    module: "repricer",
    entityId: "audit-0",
    reason: "Original verified explanation",
  };
  await db.query(
    "select automation_v3_commit($1,$2,$3,'{}',1,$4::jsonb,$5::jsonb)",
    [
      tenant,
      user,
      crypto.randomUUID(),
      JSON.stringify([{ productId: "audit-0", version: 2 }]),
      JSON.stringify([
        {
          kind: "proposals",
          id: proposal.id,
          expectedVersion: 0,
          data: proposal,
        },
      ]),
    ],
  );
  await expect(
    db.query(
      "select automation_v3_commit($1,$2,$3,'{}',1,$4::jsonb,$5::jsonb)",
      [
        tenant,
        user,
        crypto.randomUUID(),
        JSON.stringify([{ productId: "audit-0", version: 2 }]),
        JSON.stringify([
          {
            kind: "proposals",
            id: proposal.id,
            expectedVersion: 1,
            data: null,
          },
        ]),
      ],
    ),
  ).rejects.toThrow("Immutable");
});
it("binds a repricer record to its canonical target rather than a conflicting extra identity", async () => {
  await expect(
    db.query(
      "select automation_v3_commit($1,$2,$3,'{}',1,$4::jsonb,$5::jsonb)",
      [
        tenant,
        user,
        crypto.randomUUID(),
        JSON.stringify([{ productId: "audit-0", version: 2 }]),
        JSON.stringify([
          {
            kind: "proposals",
            id: "forged-target",
            expectedVersion: 0,
            data: {
              id: "forged-target",
              module: "repricer",
              entityId: "audit-1",
              productId: "audit-0",
            },
          },
        ]),
      ],
    ),
  ).rejects.toThrow("identity");
});
it("bounds version-key bytes as well as record count", async () => {
  await expect(
    db.query("select automation_v3_commit($1,$2,$3,'{}',1,$4::jsonb,'[]')", [
      tenant,
      user,
      crypto.randomUUID(),
      JSON.stringify([{ productId: "x".repeat(70000), version: 1 }]),
    ]),
  ).rejects.toThrow("bounded");
});
it("fences direct canonical deletion while normalized state is authoritative", async () => {
  await db.exec("begin");
  try {
    await expect(
      db.query("delete from automation_state where tenant_id=$1", [tenant]),
    ).rejects.toThrow("normalized");
  } finally {
    await db.exec("rollback");
  }
});
it("rejects activation with conflicting financial snapshots at the same product and revision", async () => {
  const other = "55555555-5555-4555-8555-555555555555";
  await db.query(
    "insert into tenants(id,name) values($1,'Ambiguous historical models')",
    [other],
  );
  await db.query("insert into memberships values($1,$2,'owner')", [
    other,
    user,
  ]);
  const { s } = repricerAuditFixture(1);
  s.revision = 1;
  s.modelHistory = [structuredClone(s.models[0])];
  s.modelHistory[0].financial!.components[0].amount! += 1;
  await db.query("select save_automation_state($1,0,$2::jsonb,$3)", [
    other,
    JSON.stringify(s),
    user,
  ]);
  const hash = (
    await db.query<{ hash: string }>(
      "select encode(sha256(convert_to(data::text,'UTF8')),'hex') hash from automation_state where tenant_id=$1",
      [other],
    )
  ).rows[0].hash;
  await expect(
    db.query("select activate_automation_v3($1,$2,1,$3)", [other, user, hash]),
  ).rejects.toThrow("Conflicting financial history");
  expect(
    (
      await db.query("select * from automation_v3_records where tenant_id=$1", [
        other,
      ])
    ).rows,
  ).toHaveLength(0);
});
it("fences moving a canonical row out of an activated tenant", async () => {
  await db.exec("begin");
  try {
    await expect(
      db.query(
        "update automation_state set tenant_id='55555555-5555-4555-8555-555555555555' where tenant_id=$1",
        [tenant],
      ),
    ).rejects.toThrow("normalized");
  } finally {
    await db.exec("rollback");
  }
});
it("keeps archives and immutable history safe against direct service-role rewrites", async () => {
  await db.exec("set role service_role");
  try {
    await expect(
      db.query(
        "update automation_v3_archive set data='{}' where tenant_id=$1",
        [tenant],
      ),
    ).rejects.toThrow("Immutable");
    await expect(
      db.query(
        "update automation_v3_records set data='{}' where tenant_id=$1 and kind='observations'",
        [tenant],
      ),
    ).rejects.toThrow("Immutable");
  } finally {
    await db.exec("reset role");
  }
});
it("invalidates per-SKU inputs when authoritative products/costs/orders change and configuration on preference changes", async () => {
  await db.query(
    "update products set data=jsonb_set(data,'{price}','10001') where tenant_id=$1 and id='audit-0'",
    [tenant],
  );
  expect(
    (
      await db.query(
        "select version from automation_v3_listings where tenant_id=$1 and product_id='audit-0'",
        [tenant],
      )
    ).rows,
  ).toEqual([{ version: 3 }]);
  await db.query(
    "insert into cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values($1,'audit-0','2026-10-23',3100,'INR')",
    [tenant],
  );
  await db.query(
    "insert into orders(tenant_id,id,marketplace,currency,order_date,data) values($1,'r3-order','IN','INR','2026-10-23','{\"productId\":\"audit-0\"}')",
    [tenant],
  );
  expect(
    (
      await db.query(
        "select version from automation_v3_listings where tenant_id=$1 and product_id='audit-0'",
        [tenant],
      )
    ).rows,
  ).toEqual([{ version: 5 }]);
  expect(
    (
      await db.query(
        "select version from automation_v3_listings where tenant_id=$1 and product_id='audit-1'",
        [tenant],
      )
    ).rows,
  ).toEqual([{ version: 1 }]);
  await db.query(
    'insert into preferences(tenant_id,data) values($1,\'{"timezone":"UTC"}\')',
    [tenant],
  );
  expect(
    (
      await db.query(
        "select config_version from automation_v3_control where tenant_id=$1",
        [tenant],
      )
    ).rows,
  ).toEqual([{ config_version: 2 }]);
});
it("returns bounded immutable history pages using stable cursors and denies foreign tenant access", async () => {
  const page = (cursor: string | null) =>
    db.query<{ page: { items: { id: string }[]; nextCursor: string | null } }>(
      "select automation_v3_page($1,$2,'observations',$3,1,null) page",
      [tenant, user, cursor],
    );
  const first = (await page(null)).rows[0].page,
    second = (await page(first.nextCursor)).rows[0].page;
  expect(first.items).toHaveLength(1);
  expect(second.items).toHaveLength(1);
  expect(first.items[0].id).not.toBe(second.items[0].id);
  expect(second.nextCursor).toBeNull();
  await expect(
    db.query("select automation_v3_page($1,$2,'observations',null,101,null)", [
      tenant,
      user,
    ]),
  ).rejects.toThrow("page");
  await expect(
    db.query("select automation_v3_page($1,$2,'observations',null,10,null)", [
      tenant,
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ]),
  ).rejects.toThrow("access");
});
it("allows authorized direct product edits to maintain counters while denying client counter mutation", async () => {
  await db.exec("begin;set local role authenticated");
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ]);
    await db.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ session_id: user }),
    ]);
    expect(
      (
        await db.query(
          "select count(*)::int n from automation_v3_records where tenant_id=$1",
          [tenant],
        )
      ).rows[0],
    ).toMatchObject({ n: expect.any(Number) });
    await db.query(
      "update products set data=jsonb_set(data,'{price}','9999') where tenant_id=$1 and id='audit-1'",
      [tenant],
    );
    expect(
      (
        await db.query(
          "select version from automation_v3_listings where tenant_id=$1 and product_id='audit-1'",
          [tenant],
        )
      ).rows,
    ).toEqual([{ version: 2 }]);
    await db.exec("savepoint counter");
    await expect(
      db.query(
        "update automation_v3_listings set version=999 where tenant_id=$1",
        [tenant],
      ),
    ).rejects.toThrow("permission");
    await db.exec("rollback to counter");
  } finally {
    await db.exec("rollback");
  }
});
it("resolves new approval identity and requires its parent proposal and listing version", async () => {
  const cfg = (
    await db.query<{ config_version: number }>(
      "select config_version from automation_v3_control where tenant_id=$1",
      [tenant],
    )
  ).rows[0].config_version;
  const call = (parent: string) =>
    db.query("select automation_v3_commit($1,$2,$3,'{}',$4,'[]',$5::jsonb)", [
      tenant,
      user,
      crypto.randomUUID(),
      cfg,
      JSON.stringify([
        {
          kind: "approvals",
          id: "new-approval",
          expectedVersion: 0,
          data: { id: "new-approval", proposalId: parent },
        },
      ]),
    ]);
  await expect(call("missing")).rejects.toThrow("proposal");
  await expect(call("decision-immutable")).rejects.toThrow("Listing version");
});
it("preserves monotonic listing identity versions across deletion and recreation", async () => {
  const product = (
    await db.query<{ data: unknown }>(
      "select data from products where tenant_id=$1 and id='audit-1'",
      [tenant],
    )
  ).rows[0].data;
  await db.exec("begin");
  try {
    await db.query("delete from products where tenant_id=$1 and id='audit-1'", [
      tenant,
    ]);
    await db.query(
      "insert into products(tenant_id,id,marketplace,currency,data) values($1,'audit-1','IN','INR',$2)",
      [tenant, JSON.stringify(product)],
    );
    expect(
      (
        await db.query(
          "select version from automation_v3_listings where tenant_id=$1 and product_id='audit-1'",
          [tenant],
        )
      ).rows,
    ).toEqual([{ version: 3 }]);
  } finally {
    await db.exec("rollback");
  }
});
it("rejects conflicting normalized financial revisions on every append", async () => {
  const model = (
    await db.query<{ data: Record<string, unknown> }>(
      "select data from automation_v3_records where tenant_id=$1 and kind='models' and id='audit-0'",
      [tenant],
    )
  ).rows[0].data;
  const bad = structuredClone(model) as {
    financial: { components: { amount?: number }[] };
  };
  bad.financial.components[0].amount! += 1;
  await expect(
    db.query(
      "select automation_v3_commit($1,$2,$3,'{}',2,$4::jsonb,$5::jsonb)",
      [
        tenant,
        user,
        crypto.randomUUID(),
        JSON.stringify([{ productId: "audit-0", version: 5 }]),
        JSON.stringify([
          {
            kind: "modelHistory",
            id: "conflict-snapshot",
            expectedVersion: 0,
            data: bad,
          },
        ]),
      ],
    ),
  ).rejects.toThrow("Conflicting financial history");
});
it("does not grant the service role a truncate bypass around immutable records", async () => {
  await db.exec("begin;set local role service_role");
  try {
    await expect(db.exec("truncate automation_v3_archive")).rejects.toThrow(
      "permission",
    );
  } finally {
    await db.exec("rollback");
  }
});
it("does not silently choose between conflicting canonical and projected immutable histories on activation", async () => {
  const other = "55555555-5555-4555-8555-555555555555",
    { s } = repricerAuditFixture(1);
  s.revision = 2;
  await db.query("select save_automation_state($1,1,$2::jsonb,$3)", [
    other,
    JSON.stringify(s),
    user,
  ]);
  await db.query(
    "update competitor_observations set data=jsonb_set(data,'{ownPrice}','123') where tenant_id=$1",
    [other],
  );
  const hash = (
    await db.query<{ hash: string }>(
      "select encode(sha256(convert_to(data::text,'UTF8')),'hex') hash from automation_state where tenant_id=$1",
      [other],
    )
  ).rows[0].hash;
  await expect(
    db.query("select activate_automation_v3($1,$2,2,$3)", [other, user, hash]),
  ).rejects.toThrow("Conflicting immutable legacy");
  expect(
    (
      await db.query("select * from automation_v3_control where tenant_id=$1", [
        other,
      ])
    ).rows,
  ).toHaveLength(0);
});
it("retains financial revisions even if a service caller tries to rewrite a model directly", async () => {
  await db.exec("begin;set local role service_role");
  try {
    await expect(
      db.query(
        "update automation_v3_records set data=jsonb_set(data,'{financial,components,0,amount}','999') where tenant_id=$1 and kind='models' and id='audit-0'",
        [tenant],
      ),
    ).rejects.toThrow("Conflicting financial history");
  } finally {
    await db.exec("rollback");
  }
});
it("rejects financial record reclassification and identity changes", async () => {
  for (const mutation of [
    "kind='rules'",
    "id='renamed-model'",
    "entity_id='audit-1'",
  ]) {
    await db.exec("begin;set local role service_role");
    try {
      await expect(
        db.query(
          `update automation_v3_records set ${mutation} where tenant_id=$1 and kind='models' and id='audit-0'`,
          [tenant],
        ),
      ).rejects.toThrow(
        mutation.startsWith("entity_id")
          ? "Financial record identity mismatch"
          : "Immutable record identity",
      );
    } finally {
      await db.exec("rollback");
    }
  }
});
it("preserves the prior reviewed model before accepting its next financial revision", async () => {
  const old = (
    await db.query<{ data: Record<string, unknown>; version: number }>(
      "select data,version from automation_v3_records where tenant_id=$1 and kind='models' and id='audit-0'",
      [tenant],
    )
  ).rows[0];
  const next = structuredClone(old.data) as { financial: { revision: number } };
  next.financial.revision = 2;
  const changes = [
    { kind: "models", id: "audit-0", expectedVersion: old.version, data: next },
  ];
  const call = (values: unknown) =>
    db.query(
      "select automation_v3_commit($1,$2,$3,'{}',2,$4::jsonb,$5::jsonb)",
      [
        tenant,
        user,
        crypto.randomUUID(),
        JSON.stringify([{ productId: "audit-0", version: 5 }]),
        JSON.stringify(values),
      ],
    );
  await expect(call(changes)).rejects.toThrow("Preserve prior financial");
  await call([
    ...changes,
    {
      kind: "modelHistory",
      id: "reviewed-revision-1",
      expectedVersion: 0,
      data: old.data,
    },
  ]);
  expect(
    (
      await db.query(
        "select data from automation_v3_records where tenant_id=$1 and kind='modelHistory' and id='reviewed-revision-1'",
        [tenant],
      )
    ).rows,
  ).toEqual([{ data: old.data }]);
  expect(
    (
      await db.query(
        "select data from automation_v3_records where tenant_id=$1 and kind='models' and id='audit-0'",
        [tenant],
      )
    ).rows,
  ).toEqual([{ data: next }]);
});
it("reads only selected listing enrollment inputs and rejects unauthorized context access", async () => {
  const read = (ids: string[], actor = user) =>
    db.query<{
      context: {
        products: { id: string }[];
        records: { kind: string; data: { productId?: string } }[];
        listingVersions: { productId: string; version: number }[];
      };
    }>(
      "select automation_v3_edit_context($1,$2,$3,'2026-10-23T10:00:00Z') context",
      [tenant, actor, ids],
    );
  const { context } = (await read(["audit-0"])).rows[0];
  expect(context.products.map((p) => p.id)).toEqual(["audit-0"]);
  expect(
    context.records.every(
      (r) => r.kind === "rules" || r.data.productId === "audit-0",
    ),
  ).toBe(true);
  expect(
    context.records.some((r) => r.kind === "models" || r.kind === "executions"),
  ).toBe(false);
  expect(context.listingVersions).toEqual([
    { productId: "audit-0", version: 6 },
  ]);
  await expect(read(["audit-0", "audit-0"])).rejects.toThrow(
    "Invalid selected listings",
  );
  await expect(read(["foreign"])).rejects.toThrow("Listing unavailable");
  await expect(
    read(["audit-0"], "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"),
  ).rejects.toThrow("Workspace access denied");
  expect(
    (
      await db.query(
        "select has_function_privilege('authenticated','automation_v3_edit_context(uuid,uuid,text[],timestamp with time zone)','execute') context,has_function_privilege('authenticated','automation_v3_replay(uuid,uuid,uuid,jsonb)','execute') replay,has_function_privilege('anon','automation_v3_replay(uuid,uuid,uuid,jsonb)','execute') anonymous",
      )
    ).rows,
  ).toEqual([{ context: false, replay: false, anonymous: false }]);
});
it("preserves the legacy UTC upper window for enrollment across seller midnight", async () => {
  await db.exec("begin");
  try {
    await db.query(
      "insert into orders(tenant_id,id,marketplace,currency,order_date,data) values($1,'local-tomorrow','IN','INR','2026-10-24',$2::jsonb)",
      [
        tenant,
        JSON.stringify({
          id: "local-tomorrow",
          productId: "audit-0",
          marketplace: "IN",
          currency: "INR",
          date: "2026-10-24",
          status: "Shipped",
          units: 14,
        }),
      ],
    );
    const read = async (at: string) =>
      (
        await db.query<{ context: { orders: { id: string }[] } }>(
          "select automation_v3_edit_context($1,$2,array['audit-0'],$3::timestamptz) context",
          [tenant, user, at],
        )
      ).rows[0].context;
    expect(
      (await read("2026-10-23T20:00:00Z")).orders.some(
        (o) => o.id === "local-tomorrow",
      ),
    ).toBe(false);
    expect(
      (await read("2026-10-24T00:00:00Z")).orders.some(
        (o) => o.id === "local-tomorrow",
      ),
    ).toBe(true);
  } finally {
    await db.exec("rollback");
  }
});
it("persists bounded enrollment edits and replays receipts after subsequent edits without duplicate effects", async () => {
  const rpc: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const parameters = Object.keys(args);
    const sql = `select ${name}(${parameters.map((p, i) => `${p}=>$${i + 1}`).join(",")}) result`;
    const values = Object.entries(args).map(([k, v]) =>
      ["p_intent", "p_versions", "p_changes", "p_config"].includes(k)
        ? JSON.stringify(v)
        : v,
    );
    return (await db.query<{ result: T }>(sql, values)).rows[0].result;
  };
  const request = {
    eventId: crypto.randomUUID(),
    configVersion: 2,
    listingVersions: [{ productId: "audit-0", version: 6 }],
    action: {
      type: "listingBounds",
      productId: "audit-0",
      minPrice: 11000,
      maxPrice: 30000,
    },
  };
  const receipt = await saveListingEdit(
    rpc,
    tenant,
    user,
    request,
    "2026-10-23T10:00:00Z",
  );
  expect(receipt.changedRows).toBe(1);
  for (const sql of [
    "update automation_v3_receipts set intent_hash='changed' where tenant_id=$1",
    "delete from automation_v3_receipts where tenant_id=$1",
  ]) {
    await db.exec("begin");
    try {
      await expect(db.query(sql, [tenant])).rejects.toThrow(
        "Immutable mutation receipt",
      );
    } finally {
      await db.exec("rollback");
    }
  }
  expect(receipt.listingVersions).toEqual({ "audit-0": 7 });
  expect(
    (
      await db.query(
        "select data->>'minPrice' minimum from automation_v3_records where tenant_id=$1 and kind='assignments' and id='audit-0'",
        [tenant],
      )
    ).rows,
  ).toEqual([{ minimum: "11000" }]);
  const persisted = (
    await db.query(
      "select count(*)::int count from automation_v3_receipts where tenant_id=$1",
      [tenant],
    )
  ).rows;
  expect(await saveListingEdit(rpc, tenant, user, request)).toEqual(receipt);
  expect(
    (
      await db.query(
        "select count(*)::int count from automation_v3_receipts where tenant_id=$1",
        [tenant],
      )
    ).rows,
  ).toEqual(persisted);
  await expect(
    saveListingEdit(rpc, tenant, user, {
      ...request,
      action: { ...request.action, minPrice: 12000 },
    }),
  ).rejects.toThrow("Idempotency intent changed");
  await expect(
    saveListingEdit(rpc, tenant, user, {
      ...request,
      eventId: crypto.randomUUID(),
    }),
  ).rejects.toThrow("Listing changed");
});
it("allows tenant retirement to cascade through immutable archives without orphaning records", async () => {
  await db.exec("begin;set local role service_role");
  try {
    await db.query("delete from tenants where id=$1", [tenant]);
    expect(
      (
        await db.query(
          "select count(*)::int n from automation_v3_records where tenant_id=$1",
          [tenant],
        )
      ).rows,
    ).toEqual([{ n: 0 }]);
    expect(
      (
        await db.query(
          "select count(*)::int n from automation_v3_archive where tenant_id=$1",
          [tenant],
        )
      ).rows,
    ).toEqual([{ n: 0 }]);
  } finally {
    await db.exec("rollback");
  }
});
it("materializes current normalized data on rollback instead of reviving an obsolete archive", async () => {
  const current = (
    await db.query<{ data: Record<string, unknown> }>(
      "select automation_v3_export($1,$2) data",
      [tenant, user],
    )
  ).rows[0].data;
  const generation = (
    await db.query<{ generation: number }>(
      "select generation from automation_v3_control where tenant_id=$1",
      [tenant],
    )
  ).rows[0].generation;
  await db.query("select deactivate_automation_v3($1,$2,$3)", [
    tenant,
    user,
    generation,
  ]);
  expect(
    (
      await db.query("select data from automation_state where tenant_id=$1", [
        tenant,
      ])
    ).rows,
  ).toEqual([{ data: { ...current, revision: 2 } }]);
  expect(
    (
      await db.query(
        "select active from automation_v3_control where tenant_id=$1",
        [tenant],
      )
    ).rows,
  ).toEqual([{ active: false }]);
  expect(
    (
      await db.query<{ data: { assignments: { enabled: boolean }[] } }>(
        "select data from automation_v3_archive where tenant_id=$1",
        [tenant],
      )
    ).rows[0].data.assignments[0].enabled,
  ).toBe(true);
});
