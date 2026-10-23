import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  R2_TENANT as tenant,
  R2_OTHER as other,
  R2_USER as user,
  r2Database,
} from "./fixtures/r2-database";
let db: PGlite;
beforeAll(async () => {
  db = await r2Database();
}, 30000);
afterAll(async () => {
  await db?.close();
});
const save = async (revision: number, state: object) => {
  await db.exec("set role service_role");
  try {
    return await db.query("select save_automation_state($1,$2,$3::jsonb,$4)", [
      tenant,
      revision,
      JSON.stringify(state),
      user,
    ]);
  } finally {
    await db.exec("reset role");
  }
};
const state = {
  revision: 1,
  rules: [{ id: "r", name: "Rule" }],
  assignments: [{ productId: "p", enabled: true }],
  observations: [{ id: "o", ownPrice: 100 }],
  targets: [{ id: "k", kind: "Keyword", bid: 20 }],
  executions: [
    {
      id: "e",
      module: "repricer",
      action: "price",
      status: "Applied (simulation)",
    },
  ],
  approvals: [{ id: "a", status: "Pending" }],
  proposals: [{ id: "proposal" }],
  modelHistory: [{ revision: 1 }],
};
it("does not rewrite unchanged editable tuples, retains canonical history and changes only the modified row", async () => {
  await save(0, state);
  const before = (
    await db.query("select ctid::text from repricing_rules where id='r'")
  ).rows;
  await save(1, { ...state, revision: 2 });
  expect(
    (await db.query("select ctid::text from repricing_rules where id='r'"))
      .rows,
  ).toEqual(before);
  await save(2, {
    ...state,
    revision: 3,
    targets: [{ id: "k", kind: "Keyword", bid: 21 }],
  });
  expect(
    (
      await db.query<{ data: { bid: number } }>(
        "select data from ad_keywords where id='k'",
      )
    ).rows[0].data.bid,
  ).toBe(21);
  expect(
    (await db.query<{ data: unknown }>("select data from automation_state"))
      .rows[0].data,
  ).toEqual({
    ...state,
    revision: 3,
    targets: [{ id: "k", kind: "Keyword", bid: 21 }],
  });
});
it("preserves first historical values, duplicate-ID behavior and profile removal", async () => {
  await save(3, {
    ...state,
    revision: 4,
    rules: [
      { id: "r", name: "first" },
      { id: "r", name: "last" },
    ],
    observations: [{ id: "o", ownPrice: 200 }],
    executions: [{ ...state.executions[0], status: "Changed" }],
  });
  expect(
    (
      await db.query<{ data: { name: string } }>(
        "select data from repricing_rules",
      )
    ).rows[0].data.name,
  ).toBe("last");
  expect(
    (
      await db.query<{ data: { ownPrice: number } }>(
        "select data from competitor_observations",
      )
    ).rows[0].data.ownPrice,
  ).toBe(100);
  expect((await db.query("select id from price_history")).rows).toEqual([
    { id: "e" },
  ]);
  await save(4, { ...state, revision: 5, rules: [] });
  expect((await db.query("select id from repricing_rules")).rows).toEqual([]);
  expect((await db.query("select id from repricing_events")).rows).toEqual([
    { id: "e" },
  ]);
});
it("rolls back malformed saves and rejects missing revisions and stale replay", async () => {
  const before = (await db.query("select data from automation_state")).rows;
  const audit = (await db.query("select count(*) from audit_logs")).rows;
  await expect(
    save(5, { ...state, revision: 6, assignments: [{ enabled: true }] }),
  ).rejects.toThrow();
  await expect(save(5, { rules: [] })).rejects.toThrow("changed");
  await expect(save(0, state)).rejects.toThrow("changed");
  expect(
    (
      await db.query<{ revision: number }>(
        "select revision from automation_state",
      )
    ).rows[0].revision,
  ).toBe(5);
  expect((await db.query("select data from automation_state")).rows).toEqual(
    before,
  );
  expect((await db.query("select count(*) from audit_logs")).rows).toEqual(
    audit,
  );
  expect((await db.query("select id from repricing_rules")).rows).toEqual([]);
});
it("denies authenticated writes, foreign workspaces and reads outside membership", async () => {
  await expect(
    db.query("select save_automation_state($1,0,'{\"revision\":1}',$2)", [
      other,
      user,
    ]),
  ).rejects.toThrow("Writer");
  await db.exec("set role authenticated");
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
    await expect(
      db.query("select save_automation_state($1,5,$2::jsonb,$3)", [
        tenant,
        JSON.stringify({ ...state, revision: 6 }),
        user,
      ]),
    ).rejects.toThrow("permission denied");
    expect(
      (
        await db.query("select * from repricing_rules where tenant_id=$1", [
          other,
        ])
      ).rows,
    ).toEqual([]);
  } finally {
    await db.exec("reset role");
  }
});
it("retains derived projections with mixed duplicate IDs and repairs orphan profiles", async () => {
  await db.query(
    "insert into repricing_rules(tenant_id,id,data) values($1,'orphan','{}')",
    [tenant],
  );
  await save(5, {
    ...state,
    revision: 6,
    rules: [],
    targets: [
      { id: "mixed", kind: "Keyword", bid: 1 },
      { id: "mixed", kind: "Product", bid: 2 },
    ],
    executions: [
      { id: "mixed", module: "ppc" },
      {
        id: "mixed",
        module: "repricer",
        action: "price",
        status: "Applied (simulation)",
      },
    ],
  });
  expect((await db.query("select id from repricing_rules")).rows).toEqual([]);
  expect(
    (
      await db.query<{ data: { kind: string } }>(
        "select data from ad_targets where id='mixed'",
      )
    ).rows[0].data.kind,
  ).toBe("Product");
  expect(
    (
      await db.query<{ data: { kind: string } }>(
        "select data from ad_keywords where id='mixed'",
      )
    ).rows[0].data.kind,
  ).toBe("Keyword");
  expect(
    (
      await db.query<{ data: { module: string } }>(
        "select data from automation_execution_logs where id='mixed'",
      )
    ).rows[0].data.module,
  ).toBe("ppc");
  expect(
    (await db.query("select id from price_history where id='mixed'")).rows,
  ).toEqual([{ id: "mixed" }]);
});
it("restores the previous function without losing canonical or historical records", async () => {
  const before = (await db.query("select data from automation_state")).rows;
  const history = (await db.query("select * from price_history order by id"))
    .rows;
  await db.exec(
    await readFile(
      "supabase/rollback/automation_projection_batching.sql",
      "utf8",
    ),
  );
  expect((await db.query("select data from automation_state")).rows).toEqual(
    before,
  );
  await save(6, { ...state, revision: 7, rules: [] });
  expect(
    (await db.query("select * from price_history order by id")).rows,
  ).toEqual(history);
});
