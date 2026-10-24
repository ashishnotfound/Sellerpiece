import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { r3Application } from "./fixtures/r3-application";
import { saveListingEdit } from "../server/automation-v3-repository";
const injected = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => injected.client,
}));
import { loadLiveWorkspace, type Identity } from "../server/supabase";
let f: Awaited<ReturnType<typeof r3Application>>, id: Identity;
beforeAll(async () => {
  f = await r3Application();
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:55449");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-unusable-key");
  vi.stubEnv("SELLERPIECE_R3_ENABLED", "true");
  // A thin PostgREST protocol double backed by actual migrated PostgreSQL.
  // Authentication is synthetic; SQL RLS is independently tested under roles.
  const builder = (source: string, args: unknown[] = []) => {
    const filters: { key: string; value: unknown; operator: string }[] = [];
    let columns = "*",
      single = false,
      first = 0,
      last = 999;
    const orders: string[] = [];
    const query = {
      select: (fields: string) => {
        columns = fields;
        return query;
      },
      eq: (key: string, value: unknown) => {
        filters.push({ key, value, operator: "=" });
        return query;
      },
      gte: (key: string, value: unknown) => {
        filters.push({ key, value, operator: ">=" });
        return query;
      },
      lte: (key: string, value: unknown) => {
        filters.push({ key, value, operator: "<=" });
        return query;
      },
      order: (key: string, options?: { ascending?: boolean }) => {
        orders.push(key + (options?.ascending === false ? " desc" : " asc"));
        return query;
      },
      range: (from: number, to: number) => {
        first = from;
        last = to;
        return query;
      },
      limit: (limit: number) => {
        last = limit - 1;
        return query;
      },
      maybeSingle: () => {
        single = true;
        return query;
      },
      then: (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) => {
        const values = [...args, ...filters.map((x) => x.value)];
        const statement = `select ${columns} from ${source}${filters.length ? " where " + filters.map((x, i) => `${x.key}${x.operator}$${args.length + i + 1}`).join(" and ") : ""}${orders.length ? " order by " + orders.join(",") : ""} limit ${last - first + 1} offset ${first}`;
        return f.db
          .query(statement, values)
          .then(
            (result) =>
              resolve({
                data: single ? (result.rows[0] ?? null) : result.rows,
                error: null,
              }),
            reject,
          );
      },
    };
    return query;
  };
  injected.client = {
    from: (table: string) => builder("public." + table),
    rpc: (name: string, args: Record<string, unknown>) => {
      if (name === "financial_window")
        return builder("public.financial_window($1,$2,$3)", [
          args.p_tenant,
          args.p_start,
          args.p_end,
        ]);
      if (name === "read_credential")
        return f.db
          .query(
            "select * from private.credentials where tenant_id=$1 and provider=$2",
            [args.p_tenant, args.p_provider],
          )
          .then((r) => ({ data: r.rows, error: null }));
      return f.rpc(name, args).then((data) => ({ data, error: null }));
    },
  };
  id = {
    tenantId: f.tenant,
    userId: f.user,
    role: "owner",
    client: injected.client as SupabaseClient,
  };
}, 30000);
afterAll(async () => {
  await f?.db.close();
  vi.unstubAllEnvs();
});
it("hydrates the actual application loader from normalized records, preserving metadata and excluding credentials", async () => {
  const w = await loadLiveWorkspace(id, {
    start: "2026-10-01",
    end: "2026-10-13",
  });
  expect(w.automationV3?.generation).toBe(1);
  expect(w.automation?.assignments).toHaveLength(2);
  expect(w.repricerAccount?.sellerId).toBe("synthetic-seller");
  expect(JSON.stringify(w)).not.toContain("synthetic-unusable");
  await saveListingEdit(f.rpc, f.tenant, f.user, {
    eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    configVersion: 1,
    listingVersions: [{ productId: "audit-0", version: 1 }],
    action: { type: "pauseListings", productIds: ["audit-0"] },
  });
  expect((await loadLiveWorkspace(id)).automation?.assignments[0].enabled).toBe(
    false,
  );
  expect(
    (
      await f.db.query<{ data: { assignments: { enabled: boolean }[] } }>(
        "select data from automation_state where tenant_id=$1",
        [f.tenant],
      )
    ).rows[0].data.assignments[0].enabled,
  ).toBe(true);
});
it("fails closed on a disabled active tenant and uses current materialized legacy state after explicit rollback", async () => {
  process.env.SELLERPIECE_R3_ENABLED = "false";
  await expect(loadLiveWorkspace(id)).rejects.toThrow("requires R3 support");
  await f.rpc("deactivate_automation_v3", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_generation: 2,
  });
  const w = await loadLiveWorkspace(id);
  expect(w.automationV3).toBeUndefined();
  expect(w.automation?.assignments[0].enabled).toBe(false);
});
