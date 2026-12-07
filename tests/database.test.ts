import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { newBulkJob } from "../server/bulk-repository";
import { blankListing } from "../server/bulk-import";
let db: PGlite;
const tenantA = "11111111-1111-4111-8111-111111111111",
  tenantB = "22222222-2222-4222-8222-222222222222";
const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role authenticated; create role anon; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),created_at timestamptz default now(),email text); create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$; grant usage on schema auth to authenticated; grant execute on function auth.uid(),auth.jwt() to authenticated;`,
  );
  // Minimal managed Storage stand-in; application migrations must only add a
  // bucket and policies, never redefine the hosted Storage schema.
  await db.exec(
    `create schema storage; create table storage.buckets(id text primary key,name text not null,public boolean not null default false,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id bigint generated always as identity primary key,bucket_id text not null,name text not null); create function storage.allow_only_operation(text) returns boolean language sql stable as $$select current_setting('storage.operation',true) = $1$$; alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant execute on function storage.allow_only_operation(text) to authenticated; grant select on storage.objects to authenticated;`,
  );
  // Synthetic Storage metadata emulates successful provisioning through the API.
  await db.exec(`insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('sellerpiece-listing-media','sellerpiece-listing-media',false,5242880,array['image/png','image/jpeg'])`);
  const files = (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files)
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await db.exec(
    `insert into auth.users(id) values('${userA}'),('${userB}');insert into auth.sessions values('${userA}','${userA}'),('${userB}','${userB}');update account_profiles set approval='approved' where user_id in ('${userA}','${userB}');insert into tenants(id,name) values('${tenantA}','A'),('${tenantB}','B');insert into memberships(tenant_id,user_id,role) values('${tenantA}','${userA}','owner'),('${tenantB}','${userB}','owner'); insert into products(tenant_id,id,marketplace,currency,data) values('${tenantA}','p1','IN','INR','{"name":"A product"}'),('${tenantB}','p1','IN','INR','{"name":"B product"}');`,
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});

async function asUser(user: string, sql: string, operation = "object.get_authenticated") {
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${user}',false);select set_config('request.jwt.claims','{"session_id":"${user}"}',false);select set_config('storage.operation','${operation}',false);`,
  );
  try {
    return await db.query(sql);
  } finally {
    await db.exec("reset role;");
  }
}
describe("Postgres tenant isolation", () => {
  describe("manual legacy synchronization reconciliation", () => {
    const startedAt = "2026-10-22T08:30:00.123456Z";
    const disposition = "confirmed_stopped_and_reconciled";
    const legacyCheckpoint = {
      provider: "sp",
      start: "2026-10-01",
      end: "2026-10-10",
    };

    async function insertRunningJob(
      tenant = tenantA,
      checkpoint: Record<string, string> = legacyCheckpoint,
    ) {
      const jobId = randomUUID();
      await db.query(
        `insert into public.sync_jobs
           (tenant_id, id, provider, status, started_at, checkpoint)
         values ($1, $2, 'sp', 'running', $3, $4::jsonb)`,
        [tenant, jobId, startedAt, JSON.stringify(checkpoint)],
      );
      return jobId;
    }

    async function reconcile({
      tenant = tenantA,
      jobId,
      observedStart = startedAt,
      actor = userA,
      decision = disposition,
    }: {
      tenant?: string;
      jobId: string;
      observedStart?: string | null;
      actor?: string;
      decision?: string;
    }) {
      return (
        await db.query<{ reconciled: boolean }>(
          "select public.reconcile_legacy_sync_job($1,$2,$3,$4,$5) reconciled",
          [tenant, jobId, observedStart, actor, decision],
        )
      ).rows[0].reconciled;
    }

    async function readJob(jobId: string) {
      return (
        await db.query<{
          status: string;
          error_code: string | null;
          finished: boolean;
          checkpoint: Record<string, string>;
        }>(
          `select status,error_code,finished_at is not null as finished,checkpoint
         from public.sync_jobs where id=$1`,
          [jobId],
        )
      ).rows[0];
    }

    it("closes the exact running job once, retaining its checkpoint and creating no retry", async () => {
      await db.exec("begin");
      try {
        const jobId = await insertRunningJob();
        await db.exec("set local role service_role");
        expect(
          await reconcile({
            jobId,
            observedStart: "2026-10-22T08:30:00.123457Z",
          }),
        ).toBe(false);
        expect(await reconcile({ tenant: tenantB, actor: userB, jobId })).toBe(
          false,
        );
        expect(await reconcile({ jobId })).toBe(true);
        expect(await reconcile({ jobId })).toBe(false);
        await db.exec("reset role");

        expect(await readJob(jobId)).toEqual({
          status: "failed",
          error_code: "legacy_sync_reconciled",
          finished: true,
          checkpoint: legacyCheckpoint,
        });
        expect(
          (
            await db.query(
              `select tenant_id,actor_id,action,entity from public.audit_logs
           where action='legacy_sync_reconciled'`,
            )
          ).rows,
        ).toEqual([
          {
            tenant_id: tenantA,
            actor_id: userA,
            action: "legacy_sync_reconciled",
            entity: jobId,
          },
        ]);
        expect(
          (
            await db.query(
              "select id,status from public.sync_jobs where tenant_id=$1 and provider='sp'",
              [tenantA],
            )
          ).rows,
        ).toEqual([{ id: jobId, status: "failed" }]);
      } finally {
        await db.exec("rollback");
      }
    });

    it("requires service execution and an approved writer with explicit reconciliation evidence", async () => {
      await db.exec("begin");
      try {
        const jobId = await insertRunningJob();
        const signature =
          "public.reconcile_legacy_sync_job(uuid,uuid,timestamptz,uuid,text)";
        expect(
          (
            await db.query(
              `select has_function_privilege('anon',$1,'EXECUTE') as anonymous,
                  has_function_privilege('authenticated',$1,'EXECUTE') as browser,
                  has_function_privilege('service_role',$1,'EXECUTE') as service`,
              [signature],
            )
          ).rows,
        ).toEqual([{ anonymous: false, browser: false, service: true }]);

        await db.exec("savepoint denied_browser; set local role authenticated");
        await expect(reconcile({ jobId })).rejects.toMatchObject({
          code: "42501",
        });
        await db.exec(
          "rollback to savepoint denied_browser; set local role service_role",
        );

        await db.exec("savepoint denied_attestation");
        await expect(
          reconcile({ jobId, decision: "retry_after_timeout" }),
        ).rejects.toMatchObject({ code: "22023" });
        await db.exec(
          "rollback to savepoint denied_attestation; savepoint denied_start",
        );
        await expect(
          reconcile({ jobId, observedStart: null }),
        ).rejects.toMatchObject({ code: "22023" });
        await db.exec(
          "rollback to savepoint denied_start; savepoint denied_foreign_actor",
        );
        await expect(reconcile({ jobId, actor: userB })).rejects.toMatchObject({
          code: "42501",
        });
        await db.exec("rollback to savepoint denied_foreign_actor; reset role");

        await db.query(
          "update public.memberships set role='viewer' where tenant_id=$1 and user_id=$2",
          [tenantA, userA],
        );
        await db.exec("savepoint denied_viewer; set local role service_role");
        await expect(reconcile({ jobId })).rejects.toMatchObject({
          code: "42501",
        });
        await db.exec("rollback to savepoint denied_viewer");

        await db.query(
          "update public.memberships set role='admin' where tenant_id=$1 and user_id=$2",
          [tenantA, userA],
        );
        await db.query(
          "update public.account_profiles set approval='suspended' where user_id=$1",
          [userA],
        );
        await db.exec("savepoint denied_suspended; set local role service_role");
        await expect(reconcile({ jobId })).rejects.toMatchObject({
          code: "42501",
        });
        await db.exec("rollback to savepoint denied_suspended");
        expect(await readJob(jobId)).toMatchObject({
          status: "running",
          finished: false,
        });

        await db.query(
          "update public.account_profiles set approval='approved' where user_id=$1",
          [userA],
        );
        await db.exec("set local role service_role");
        expect(await reconcile({ jobId })).toBe(true);
      } finally {
        await db.exec("rollback");
      }
    });

    it("protects separately tracked durable jobs and receipts marked durable", async () => {
      await db.exec("begin");
      try {
        const marked = await insertRunningJob(tenantA, {
          ...legacyCheckpoint,
          version: "r40a",
        });
        const tracked = await insertRunningJob(tenantB);
        await db.query(
          "insert into private.amazon_read_runs(id,tenant_id,actor_id,binding) values($1,$2,$3,'{}'::jsonb)",
          [tracked, tenantB, userB],
        );
        await db.exec("set local role service_role");
        expect(await reconcile({ jobId: marked })).toBe(false);
        expect(
          await reconcile({ tenant: tenantB, actor: userB, jobId: tracked }),
        ).toBe(false);
        await db.exec("reset role");

        expect(await readJob(marked)).toMatchObject({
          status: "running",
          finished: false,
        });
        expect(await readJob(tracked)).toMatchObject({
          status: "running",
          finished: false,
        });
        expect(
          (
            await db.query(
              "select id from public.audit_logs where action='legacy_sync_reconciled'",
            )
          ).rows,
        ).toEqual([]);
      } finally {
        await db.exec("rollback");
      }
    });

    it("leaves the job running if its audit write fails", async () => {
      await db.exec("begin");
      try {
        const jobId = await insertRunningJob();
        await db.exec(`alter table public.audit_logs add constraint synthetic_block_reconciliation_audit
          check (action <> 'legacy_sync_reconciled')`);
        await db.exec("savepoint denied_audit; set local role service_role");
        await expect(reconcile({ jobId })).rejects.toMatchObject({
          code: "23514",
        });
        await db.exec("rollback to savepoint denied_audit");
        expect(await readJob(jobId)).toMatchObject({
          status: "running",
          error_code: null,
          finished: false,
        });
      } finally {
        await db.exec("rollback");
      }
    });
  });

  it("does not persist unreviewed zero COGS from a resumable Amazon page", async () => {
    await db.exec("begin");
    try {
      await db.query(
        "insert into cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values($1,'p1','2026-10-01',0,'INR')",
        [tenantA],
      );
      const importOrder = async () => {
        const binding = { sellerId: "OWNERSELLER", marketplace: "IN", start: "2026-10-01", end: "2026-10-27" };
        const run = (await db.query<{ result: { id: string } }>(
          "select public.r40_amazon_read($1,$2,'start',null,null,$3::jsonb) result",
          [tenantA, userA, JSON.stringify(binding)],
        )).rows[0].result;
        const claim = (await db.query<{ result: { lease: string } }>(
          "select public.r40_amazon_read($1,$2,'claim',$3) result",
          [tenantA, userA, run.id],
        )).rows[0].result;
        await db.query(
          "select public.r40_amazon_read($1,$2,'commit',$3,$4,$5::jsonb)",
          [tenantA, userA, run.id, claim.lease, JSON.stringify({
            phase: "done",
            orders: [{ id: "r40-zero:line", amazonOrderId: "r40-zero", productId: "p1", date: "2026-10-10", marketplace: "IN", currency: "INR", units: 1, sales: 10000, status: "Shipped" }],
            intervalMs: 0,
          })],
        );
      };
      await importOrder();
      const countCost = async () => (await db.query<{ n: number }>(
        "select count(*)::int n from financial_events where tenant_id=$1 and source='configured-cogs' and id='r40-zero:line:cogs'",
        [tenantA],
      )).rows[0].n;
      expect(await countCost()).toBe(0);
      await db.query(
        "select store_product_configuration($1,'p1',$2::jsonb,'2026-10-01',$3)",
        [tenantA, JSON.stringify({ cost: 0, zeroCostConfirmed: true }), userA],
      );
      await importOrder();
      expect(await countCost()).toBe(1);
    } finally {
      await db.exec("rollback");
    }
  });
  it("fences leased imports on credential replacement/disconnect and keeps secrets service-only", async () => {
    await db.exec("begin");
    try {
      await db.exec("set local role service_role");
      const call = async (action: string, data = {}) =>
        (
          await db.query<{
            result: { revision: string; connected: boolean; allowed: boolean };
          }>("select r40_amazon_connection($1,$2,$3,$4::jsonb) result", [
            tenantA,
            userA,
            action,
            JSON.stringify(data),
          ])
        ).rows[0].result;
      const prior = await call("attempt");
      expect(prior.allowed).toBe(true);
      const revision = randomUUID();
      await call("save", {
        expectedRevision: prior.revision,
        revision,
        encryptedToken: "v1.synthetic.encrypted.payload",
        sellerId: "OWNERSELLER",
        marketplace: "IN",
      });
      const read = async (
        action: string,
        job: string | null = null,
        lease: string | null = null,
        data = {},
      ) =>
        (
          await db.query<{
            result: {
              id: string;
              lease: string;
              phase: string;
              status: string;
              metrics: { processed: number };
            };
          }>("select r40_amazon_read($1,$2,$3,$4,$5,$6::jsonb) result", [
            tenantA,
            userA,
            action,
            job,
            lease,
            JSON.stringify(data),
          ])
        ).rows[0].result;
      const run = await read("start", null, null, {
        sellerId: "OWNERSELLER",
        marketplace: "IN",
        start: "2026-10-01",
        end: "2026-10-02",
        connectionRevision: revision,
        datasets: ["orders"],
      });
      expect(run.phase).toBe("orders");
      const lease = await read("claim", run.id);
      await call("save", {
        expectedRevision: revision,
        revision: randomUUID(),
        encryptedToken: "v1.synthetic.replaced.payload",
        sellerId: "OWNERSELLER",
        marketplace: "US",
      });
      expect((await read("status", run.id)).status).toBe("failed");
      await db.exec("savepoint stale_commit");
      await expect(
        read("commit", run.id, lease.lease, { phase: "done", products: [] }),
      ).rejects.toThrow("Connection revision changed");
      await db.exec("rollback to savepoint stale_commit");
      const current = await call("read");
      await call("disconnect", { expectedRevision: current.revision });
      expect((await call("read")).connected).toBe(false);
      expect(
        (
          await db.query(
            "select count(*)::int n from private.credentials where tenant_id=$1 and provider='sp'",
            [tenantA],
          )
        ).rows[0],
      ).toEqual({ n: 0 });
      expect(
        (
          await db.query(
            "select has_function_privilege('authenticated','public.r40_amazon_connection(uuid,uuid,text,jsonb)','EXECUTE') allowed",
          )
        ).rows[0],
      ).toEqual({ allowed: false });
      expect(
        (
          await db.query(
            "select has_table_privilege('authenticated','private.amazon_connection_state','SELECT') allowed",
          )
        ).rows[0],
      ).toEqual({ allowed: false });
      for (let i = 0; i < 9; i++) await call("attempt");
      expect((await call("attempt")).allowed).toBe(false);
      expect(
        (
          await db.query(
            "select count(*)::int n from audit_logs where tenant_id=$1 and action like 'amazon_private_%'",
            [tenantA],
          )
        ).rows[0],
      ).toEqual({ n: 3 });
    } finally {
      await db.exec("rollback");
    }
  });
  it("makes explicitly saved inventory available without erasing source observations or other missing flags", async () => {
    await db.exec("begin");
    try {
      await db.query(
        "insert into products(tenant_id,id,marketplace,currency,data) values($1,'IN:manual-snapshot','IN','INR',$2::jsonb)",
        [
          tenantA,
          JSON.stringify({
            stock: 0,
            inbound: 0,
            amazonMissing: ["stock", "inbound", "cost"],
            amazonFbm: { quantity: 17 },
          }),
        ],
      );
      await db.query(
        "select store_product_configuration($1,'IN:manual-snapshot',$2::jsonb,'2026-10-29',$3)",
        [tenantA, JSON.stringify({ stock: 0, inbound: 8 }), userA],
      );
      expect(
        (
          await db.query(
            "select data from products where tenant_id=$1 and id='IN:manual-snapshot'",
            [tenantA],
          )
        ).rows[0],
      ).toEqual({
        data: {
          stock: 0,
          inbound: 8,
          amazonMissing: ["cost"],
          amazonFbm: { quantity: 17 },
        },
      });
      expect(
        (
          await db.query(
            "select count(*)::int n from audit_logs where tenant_id=$1 and entity='IN:manual-snapshot'",
            [tenantA],
          )
        ).rows[0],
      ).toEqual({ n: 1 });
      await db.exec("savepoint before_inventory_rollback");
      await db.exec(
        (
          await readFile(
            "supabase/rollback/r40a_saved_inventory_availability.sql",
            "utf8",
          )
        )
          .replace(/^begin;/, "")
          .replace(/commit;\s*$/, ""),
      );
      expect(
        (
          await db.query(
            "select data->'amazonFbm' snapshot from products where tenant_id=$1 and id='IN:manual-snapshot'",
            [tenantA],
          )
        ).rows[0],
      ).toEqual({ snapshot: { quantity: 17 } });
      // Rollback changes only the routine. Restore it without losing data or grants.
      await db.exec("rollback to savepoint before_inventory_rollback");
    } finally {
      await db.exec("rollback");
    }
  });
  it("persists FBM and FBA observations independently without replacing saved or missing quantities", async () => {
    const { readAmazonPage } = await import("../server/amazon-read-page");
    await db.exec("begin");
    try {
      for (const tenant of [tenantA, tenantB])
        await db.query(
          "insert into products(tenant_id,id,marketplace,currency,data) values($1,'IN:merchant','IN','INR',$2::jsonb)",
          [
            tenant,
            JSON.stringify({
              id: "IN:merchant",
              sku: "merchant",
              asin: "B000000001",
              name: "Saved",
              stock: 42,
              inbound: 8,
              cost: 250,
              tags: ["protected"],
            }),
          ],
        );
      const binding = {
        sellerId: "OWNERSELLER",
        marketplace: "IN" as const,
        start: "2026-10-01",
        end: "2026-10-27",
      };
      const invoke = async (
        action: string,
        job: string | null = null,
        lease: string | null = null,
        data: unknown = {},
      ) =>
        (
          await db.query<{ r: { id: string; lease: string } }>(
            "select public.r40_amazon_read($1,$2,$3,$4,$5,$6::jsonb) r",
            [tenantA, userA, action, job, lease, JSON.stringify(data)],
          )
        ).rows[0].r;
      const job = (await invoke("start", null, null, binding)).id;
      const pageRun = {
        id: job,
        tenant_id: tenantA,
        binding,
        phase: "listings" as const,
        cursor: null,
        pages: 0,
      };
      const listing = (quantity?: number) => ({
        items: [
          {
            sku: "merchant",
            summaries: [{ asin: "B000000001", itemName: "Listing" }],
            fulfillmentAvailability:
              quantity === undefined
                ? []
                : [{ fulfillmentChannelCode: "DEFAULT", quantity }],
          },
        ],
      });
      let expectedFbm: unknown;
      const samples = [
        {
          phase: "listings" as const,
          data: { ...listing(17), pagination: { nextToken: "L2" } },
        },
        { phase: "listings" as const, data: listing() },
        {
          phase: "inventory" as const,
          data: {
            payload: {
              inventorySummaries: [
                {
                  sellerSku: "merchant",
                  inventoryDetails: {
                    fulfillableQuantity: 0,
                    inboundWorkingQuantity: 2,
                    inboundShippedQuantity: 3,
                    inboundReceivingQuantity: 0,
                  },
                },
              ],
            },
            pagination: { nextToken: "F2" },
          },
        },
        {
          phase: "inventory" as const,
          data: {
            payload: {
              inventorySummaries: [
                {
                  sellerSku: "merchant",
                  inventoryDetails: { inboundWorkingQuantity: 9 },
                },
              ],
            },
          },
        },
      ];
      for (const sample of samples) {
        const page = await readAmazonPage(
          {
            get: async () => ({
              data: sample.data,
              requestId: "request",
              intervalMs: 0,
            }),
          },
          { ...pageRun, phase: sample.phase },
        );
        if (page.products[0]?.amazonFbm)
          expectedFbm = page.products[0].amazonFbm;
        await invoke("commit", job, (await invoke("claim", job)).lease, {
          ...page,
          intervalMs: 0,
        });
      }
      const saved = (
        await db.query<{ data: Record<string, unknown> }>(
          "select data from products where tenant_id=$1 and id='IN:merchant'",
          [tenantA],
        )
      ).rows[0].data;
      expect(saved).toMatchObject({
        stock: 42,
        inbound: 8,
        cost: 250,
        tags: ["protected"],
        amazonFbm: expectedFbm,
        amazonFba: { quantity: 0 },
        amazonFbaInbound: { quantity: 5 },
      });
      const foreign = (
        await db.query<{ data: Record<string, unknown> }>(
          "select data from products where tenant_id=$1 and id='IN:merchant'",
          [tenantB],
        )
      ).rows[0].data;
      expect(foreign).not.toHaveProperty("amazonFbm");
      expect(foreign).toMatchObject({ stock: 42, inbound: 8 });
    } finally {
      await db.exec("rollback");
    }
  });
  it("restricts signup capsules to service storage, admitted emails, expiry and one use", async () => {
    await db.exec("begin");
    try {
      await db.exec(
        "update private.staging_access_policy set enabled=true; insert into private.staging_allowed_emails(email) values('capsule@example.test')",
      );
      const hash = "a".repeat(64);
      const emailHash = (await import("node:crypto"))
        .createHash("sha256")
        .update("capsule@example.test")
        .digest("hex");
      await db.exec("savepoint foreign_email");
      await expect(
        db.query(
          "select public.r40_signup_confirmation('store',$1,'ciphertext',$2)",
          [hash, "b".repeat(64)],
        ),
      ).rejects.toThrow();
      await db.exec("rollback to savepoint foreign_email");
      await db.query(
        "select public.r40_signup_confirmation('store',$1,'ciphertext',$2)",
        [hash, emailHash],
      );
      expect(
        (
          await db.query(
            "select has_function_privilege('authenticated','public.r40_signup_confirmation(text,text,text,text)','execute') allowed",
          )
        ).rows[0],
      ).toEqual({ allowed: false });
      expect(
        (
          await db.query(
            "select has_table_privilege('anon','private.email_confirmation_flows','select') allowed",
          )
        ).rows[0],
      ).toEqual({ allowed: false });
      expect(
        (
          await db.query(
            "select public.r40_signup_confirmation('consume',$1) value",
            [hash],
          )
        ).rows[0],
      ).toEqual({ value: "ciphertext" });
      expect(
        (
          await db.query(
            "select public.r40_signup_confirmation('consume',$1) value",
            [hash],
          )
        ).rows[0],
      ).toEqual({ value: null });
      await db.query(
        "select public.r40_signup_confirmation('store',$1,'expired',$2)",
        [hash, emailHash],
      );
      await db.exec(
        "update private.email_confirmation_flows set expires_at=now()-interval '1 second'",
      );
      expect(
        (
          await db.query(
            "select public.r40_signup_confirmation('consume',$1) value",
            [hash],
          )
        ).rows[0],
      ).toEqual({ value: null });
    } finally {
      await db.exec("rollback");
    }
  });
  it("drains Amazon reads before additive rollback and retains imported application records", async () => {
    await db.exec("begin");
    try {
      const rollback = (
        await readFile(
          "supabase/rollback/r40a_resumable_amazon_reads.sql",
          "utf8",
        )
      )
        .replace(/^begin;/, "")
        .replace(/commit;\s*$/, "");
      const run = (
        await db.query<{ result: { id: string } }>(
          "select public.r40_amazon_read($1,$2,'start',null,null,$3::jsonb) result",
          [
            tenantA,
            userA,
            JSON.stringify({
              sellerId: "OWNERSELLER",
              marketplace: "IN",
              start: "2026-10-01",
              end: "2026-10-27",
            }),
          ],
        )
      ).rows[0].result;
      const claimed = (
        await db.query<{ result: { lease: string } }>(
          "select public.r40_amazon_read($1,$2,'claim',$3) result",
          [tenantA, userA, run.id],
        )
      ).rows[0].result;
      await db.query(
        "select public.r40_amazon_read($1,$2,'commit',$3,$4,$5::jsonb)",
        [
          tenantA,
          userA,
          run.id,
          claimed.lease,
          JSON.stringify({
            phase: "inventory",
            products: [
              {
                id: "IN:r40-retained",
                sku: "r40-retained",
                asin: "B000000001",
                name: "Retained import",
                price: 500,
              },
            ],
            intervalMs: 0,
          }),
        ],
      );
      await db.exec("savepoint active_rollback");
      await expect(db.exec(rollback)).rejects.toThrow(/Drain R4.0A/);
      await db.exec("rollback to savepoint active_rollback");
      await db.query("select public.r40_amazon_read($1,$2,'cancel',$3)", [
        tenantA,
        userA,
        run.id,
      ]);
      const before = (
        await db.query<{ n: number }>(
          "select count(*)::integer n from products",
        )
      ).rows[0].n;
      await db.exec(rollback);
      expect(
        (
          await db.query<{ name: string | null }>(
            "select to_regclass('private.amazon_read_runs')::text name",
          )
        ).rows[0].name,
      ).toBeNull();
      expect(
        (
          await db.query<{ n: number }>(
            "select count(*)::integer n from products",
          )
        ).rows[0].n,
      ).toBe(before);
      expect(
        (await db.query("select id from sync_jobs where id=$1", [run.id])).rows,
      ).toHaveLength(1);
      expect(
        (
          await db.query(
            "select id from products where tenant_id=$1 and id='IN:r40-retained'",
            [tenantA],
          )
        ).rows,
      ).toHaveLength(1);
    } finally {
      await db.exec("rollback");
    }
  });
  it("fences Amazon import commits, isolates owners and rolls back data with its cursor", async () => {
    await db.exec("begin");
    try {
      const invoke = async (
        actor: string,
        action: string,
        job: string | null = null,
        lease: string | null = null,
        data: unknown = {},
      ) =>
        (
          await db.query<{ result: Record<string, unknown> }>(
            "select public.r40_amazon_read($1,$2,$3,$4,$5,$6::jsonb) as result",
            [tenantA, actor, action, job, lease, JSON.stringify(data)],
          )
        ).rows[0].result;
      await db.exec("savepoint foreign_owner");
      await expect(invoke(userB, "start")).rejects.toThrow(/owner/);
      await db.exec("rollback to savepoint foreign_owner");
      const run = await invoke(userA, "start", null, null, {
        sellerId: "OWNERSELLER",
        marketplace: "IN",
        start: "2026-10-01",
        end: "2026-10-27",
      });
      const job = String(run.id);
      await db.exec("savepoint concurrent_start");
      await expect(
        invoke(userA, "start", null, null, {
          sellerId: "OWNERSELLER",
          marketplace: "IN",
          start: "2026-10-01",
          end: "2026-10-27",
        }),
      ).rejects.toThrow(/one_running_job/);
      await db.exec("rollback to savepoint concurrent_start");
      const claim = await invoke(userA, "claim", job);
      expect(claim.lease).toBeTruthy();
      expect((await invoke(userA, "claim", job)).waiting).toBe(true);
      await db.exec("savepoint stale_commit");
      await expect(
        invoke(userA, "commit", job, randomUUID(), {
          products: [
            {
              id: "IN:r40",
              sku: "r40",
              asin: "B000000001",
              name: "Never committed",
            },
          ],
        }),
      ).rejects.toThrow(/lease/);
      await db.exec("rollback to savepoint stale_commit");
      expect(
        (await db.query("select id from products where id='IN:r40'")).rows,
      ).toHaveLength(0);
      await invoke(userA, "commit", job, String(claim.lease), {
        phase: "inventory",
        products: [
          {
            id: "IN:r40",
            sku: "r40",
            asin: "B000000001",
            name: "Imported",
            price: 500,
            amazonMissing: ["cost", "stock", "inbound"],
          },
        ],
        raw: [
          {
            id: "r40-page",
            provider: "r40-listings",
            data: { source: "amazon-sp-api", requestId: "test" },
          },
        ],
        nextToken: null,
        intervalMs: 1000,
      });
      const imported = (
        await db.query<{ data: { name: string; cost: number } }>(
          "select data from products where tenant_id=$1 and id='IN:r40'",
          [tenantA],
        )
      ).rows[0].data;
      expect(imported.name).toBe("Imported");
      expect(imported.cost).toBe(0);
      expect((await invoke(userA, "status", job)).phase).toBe("inventory");
      await db.query(
        "update private.amazon_read_runs set ready_at=now()-interval '1 minute' where id=$1",
        [job],
      );
      const firstLease = await invoke(userA, "claim", job);
      await db.query(
        "update private.amazon_read_runs set lease_until=now()-interval '1 minute' where id=$1",
        [job],
      );
      const recovered = await invoke(userA, "claim", job);
      expect(recovered.lease).not.toBe(firstLease.lease);
      await db.exec("savepoint expired_worker");
      await expect(
        invoke(userA, "commit", job, String(firstLease.lease), {
          phase: "orders",
        }),
      ).rejects.toThrow(/lease/);
      await db.exec(
        "rollback to savepoint expired_worker;savepoint atomic_page",
      );
      await expect(
        invoke(userA, "commit", job, String(recovered.lease), {
          phase: "orders",
          products: [
            {
              id: "IN:rolled-back",
              sku: "rolled-back",
              asin: "B000000001",
              name: "Uncommitted",
            },
          ],
          events: [
            {
              id: "bad",
              marketplace: "US",
              currency: "USD",
              source: "amazon-finances",
            },
          ],
        }),
      ).rejects.toThrow(/Financial binding/);
      await db.exec("rollback to savepoint atomic_page");
      expect(
        (await db.query("select id from products where id='IN:rolled-back'"))
          .rows,
      ).toHaveLength(0);
      expect((await invoke(userA, "status", job)).phase).toBe("inventory");
      expect(
        (
          await db.query<{ allowed: boolean }>(
            "select has_function_privilege('authenticated','public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb)','EXECUTE') allowed",
          )
        ).rows[0].allowed,
      ).toBe(false);
    } finally {
      await db.exec("rollback");
    }
  });
  it("keeps listing media private and scoped to active tenant members", async () => {
    const policy = await readFile(
      "supabase/migrations/20261119182700_listing_media_bucket.sql",
      "utf8",
    );
    await db.exec(`update storage.buckets set file_size_limit=1 where id='sellerpiece-listing-media'`);
    try {
      await expect(db.exec(policy)).rejects.toThrow(/bucket configuration conflicts/);
    } finally {
      await db.exec("rollback");
      await db.exec(`update storage.buckets set file_size_limit=5242880 where id='sellerpiece-listing-media'`);
    }
    await db.exec(policy);
    const bucket = await db.query<{
      public: boolean;
      file_size_limit: number;
      allowed_mime_types: string[];
    }>(
      "select public,file_size_limit,allowed_mime_types from storage.buckets where id='sellerpiece-listing-media'",
    );
    expect(bucket.rows).toEqual([
      {
        public: false,
        file_size_limit: 5242880,
        allowed_mime_types: ["image/png", "image/jpeg"],
      },
    ]);
    await expect(
      asUser(
        userA,
        `insert into storage.objects(bucket_id,name) values('sellerpiece-listing-media','${tenantA}/${"d".repeat(64)}')`,
      ),
    ).rejects.toThrow();
    await db.exec("begin");
    try {
      const image = "c".repeat(64);
      await db.query("select register_listing_media($1,$2,$3)", [
        userA,
        tenantA,
        JSON.stringify({
          id: image,
          size: 100,
          width: 100,
          height: 100,
          type: "image/png",
        }),
      ]);
      await db.query(
        "insert into storage.objects(bucket_id,name) values($1,$2)",
        ["sellerpiece-listing-media", `${tenantA}/${image}`],
      );
      const visible = async (user: string) =>
        (
          await asUser(
            user,
            "select name from storage.objects where bucket_id='sellerpiece-listing-media'",
          )
        ).rows;
      expect(await visible(userA)).toEqual([{ name: `${tenantA}/${image}` }]);
      expect(await visible(userB)).toEqual([]);
      expect((await asUser(userA, "select name from storage.objects", "object.sign")).rows).toEqual([]);
      expect((await asUser(userA, "select name from storage.objects", "object.list")).rows).toEqual([]);
      await db.query(
        "update listing_media set ready=false where tenant_id=$1 and id=$2",
        [tenantA, image],
      );
      expect(await visible(userA)).toEqual([]);
      await db.query(
        "update listing_media set ready=true where tenant_id=$1 and id=$2",
        [tenantA, image],
      );
      await db.query(
        "update account_profiles set approval='suspended' where user_id=$1",
        [userA],
      );
      expect(await visible(userA)).toEqual([]);
      await db.query(
        "update account_profiles set approval='approved' where user_id=$1",
        [userA],
      );
      await db.query("delete from auth.sessions where user_id=$1", [userA]);
      expect(await visible(userA)).toEqual([]);
    } finally {
      await db.exec("rollback");
    }
  });
  it("finds a paused private import after newer unrelated sync receipts", async () => {
    await db.exec("begin");
    try {
      const started = await db.query<{ result: { id: string } }>(
        "select public.r40_amazon_read($1,$2,'start',null,null,$3::jsonb) result",
        [tenantA, userA, JSON.stringify({ sellerId: "OWNERSELLER", marketplace: "IN", start: "2026-10-01", end: "2026-10-02" })],
      );
      const job = started.rows[0].result.id;
      await db.query(
        "insert into public.sync_jobs(tenant_id,provider,status,checkpoint,created_at) select $1,'ads','failed','{}'::jsonb,now()+n*interval '1 second' from generate_series(1,15) n",
        [tenantA],
      );
      const oldReceiptPage = await db.query<{ id: string }>(
        "select id from public.sync_jobs where tenant_id=$1 order by created_at desc limit 15",
        [tenantA],
      );
      expect(oldReceiptPage.rows.some((row) => row.id === job)).toBe(false);
      const discovered = await db.query<{ id: string }>(
        "select id from public.sync_jobs where tenant_id=$1 and provider='sp' and checkpoint @> '{\"version\":\"r40a\"}'::jsonb order by created_at desc limit 1",
        [tenantA],
      );
      expect(discovered.rows).toEqual([{ id: job }]);
    } finally {
      await db.exec("rollback");
    }
  });
  it("enforces private staging signup in the Auth trigger without metadata-based access", async () => {
    await db.exec("begin");
    try {
      await db.exec(
        "update private.staging_access_policy set enabled=true; insert into private.staging_allowed_emails(email) values('owner@example.test'); savepoint denied_signup",
      );
      await expect(
        db.query(
          "insert into auth.users(id,email) values($1,'foreign@example.test')",
          [randomUUID()],
        ),
      ).rejects.toThrow(/Private staging/);
      await db.exec("rollback to savepoint denied_signup");
      const user = randomUUID();
      await db.query(
        "insert into auth.users(id,email) values($1,'owner@example.test')",
        [user],
      );
      expect(
        (
          await db.query("select * from account_profiles where user_id=$1", [
            user,
          ])
        ).rows,
      ).toHaveLength(1);
      await db.query("insert into auth.sessions(id,user_id) values($1,$1)", [
        user,
      ]);
      expect(
        (await asUser(user, "select * from account_profiles")).rows,
      ).toHaveLength(1);
      await db.exec(
        "delete from private.staging_allowed_emails where email='owner@example.test'",
      );
      expect(
        (await asUser(user, "select * from account_profiles")).rows,
      ).toHaveLength(0);
      await db.exec(
        "insert into private.staging_allowed_emails(email) values('owner@example.test')",
      );
      await db.query(
        "update auth.users set email='foreign@example.test' where id=$1",
        [user],
      );
      expect(
        (await asUser(user, "select * from account_profiles")).rows,
      ).toHaveLength(0);
      expect(
        (
          await db.query<{ allowed: boolean }>(
            "select has_table_privilege('authenticated','private.staging_allowed_emails','SELECT') as allowed",
          )
        ).rows[0].allowed,
      ).toBe(false);
    } finally {
      await db.exec("rollback");
    }
  });
  it("repairs missing signup provisioning as service role without managed Auth table privileges", async () => {
    const user = randomUUID();
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select has_table_privilege('service_role','auth.users','SELECT') as allowed",
        )
      ).rows[0].allowed,
    ).toBe(false);
    await db.exec("begin");
    try {
      await db.exec(
        "alter table auth.users disable trigger ledgerboard_new_account",
      );
      await db.query("insert into auth.users(id) values($1)", [user]);
      await db.exec(
        "alter table auth.users enable trigger ledgerboard_new_account; set local role service_role",
      );
      const first = await db.query<{ id: string }>(
        "select ensure_seller_account($1,'Recovered seller') as id",
        [user],
      );
      const second = await db.query<{ id: string }>(
        "select ensure_seller_account($1,'Changed name') as id",
        [user],
      );
      expect(second.rows[0].id).toBe(first.rows[0].id);
      expect(
        (await db.query("select * from memberships where user_id=$1", [user]))
          .rows,
      ).toHaveLength(1);
      expect(
        (
          await db.query(
            "select * from audit_logs where actor_id=$1 and action='account_provisioned'",
            [user],
          )
        ).rows,
      ).toHaveLength(1);
    } finally {
      await db.exec("rollback");
    }
  });
  it("atomically accepts mass rows once, retains edited drafts on replay and denies cross-tenant media", async () => {
    const userA = randomUUID(),
      tenantA = randomUUID();
    await db.exec(
      `insert into auth.users(id) values('${userA}');insert into auth.sessions values('${userA}','${userA}');update account_profiles set approval='approved' where user_id='${userA}';insert into tenants(id,name) values('${tenantA}','Mass test');insert into memberships values('${tenantA}','${userA}','owner');`,
    );
    const job = randomUUID(),
      draft = randomUUID(),
      hash = "a".repeat(64),
      image = "b".repeat(64);
    const data = {
      ...blankListing("IN"),
      name: "Mass SQL product",
      sku: "MASS-SQL-ONE",
      productType: "WALL_ART",
      imageAssets: [image],
    };
    await db.query("select register_listing_media($1,$2,$3)", [
      userA,
      tenantA,
      JSON.stringify({
        id: image,
        size: 100,
        width: 1000,
        height: 1000,
        type: "image/png",
      }),
    ]);
    expect(
      (await asUser(userB, "select * from listing_media")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        userA,
        `select register_listing_media('${userA}','${tenantA}','{}')`,
      ),
    ).rejects.toThrow();
    const intake = newBulkJob(
      "Mass SQL",
      "IN",
      [],
      [
        {
          row: 1,
          source: {},
          data,
          definitionId: null,
          issues: [],
          provenance: {},
          status: "valid",
        },
      ],
    );
    intake.id = job;
    intake.mass = {
      total: 1,
      manifest: hash,
      sealed: true,
      accepted: {},
      cursor: 0,
    };
    await db.query("select save_bulk_listing_job($1,$2,$3,0,$4,null)", [
      userA,
      tenantA,
      job,
      JSON.stringify(intake),
    ]);
    const args = [
      userA,
      tenantA,
      job,
      1,
      hash,
      draft,
      JSON.stringify(data),
      null,
    ];
    await db.query(
      "select accept_mass_listing_row($1,$2,$3,$4,$5,$6,$7,$8)",
      args,
    );
    await db.query("select save_listing_draft($1,$2,$3,1,$4,null)", [
      userA,
      tenantA,
      draft,
      JSON.stringify({ ...data, name: "Later seller edit" }),
    ]);
    await db.query(
      "select accept_mass_listing_row($1,$2,$3,$4,$5,$6,$7,$8)",
      args,
    );
    expect(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from listing_mass_rows where job_id=$1",
          [job],
        )
      ).rows[0].n,
    ).toBe(1);
    expect(
      (
        await db.query<{ name: string }>(
          "select data->>'name' name from listing_drafts where id=$1",
          [draft],
        )
      ).rows[0].name,
    ).toBe("Later seller edit");
    await expect(
      db.query("select accept_mass_listing_row($1,$2,$3,$4,$5,$6,$7,$8)", [
        userB,
        tenantA,
        ...args.slice(2),
      ]),
    ).rejects.toThrow(/Writer/);
    await expect(
      asUser(
        userA,
        `select accept_mass_listing_row('${userA}','${tenantA}','${job}',1,'${hash}','${draft}','{}',null)`,
      ),
    ).rejects.toThrow();
    expect(
      (await asUser(userB, "select * from listing_mass_rows")).rows,
    ).toHaveLength(0);
    const orphan = "d".repeat(64);
    await db.query("select register_listing_media($1,$2,$3)", [
      userA,
      tenantA,
      JSON.stringify({
        id: orphan,
        size: 100,
        width: 1000,
        height: 1000,
        type: "image/png",
        ready: false,
      }),
    ]);
    await db.query(
      "update listing_media set created_at=now()-interval '3 days' where tenant_id=$1",
      [tenantA],
    );
    const cleanup = await db.query<{ ids: string[] }>(
      "select claim_listing_media_cleanup($1,$2) ids",
      [userA, tenantA],
    );
    expect(cleanup.rows[0].ids).toEqual([orphan]);
    await expect(
      db.query("select save_listing_draft($1,$2,$3,0,$4,null)", [
        userA,
        tenantA,
        randomUUID(),
        JSON.stringify({ ...data, sku: "CLEANUP-RACE", imageAssets: [orphan] }),
      ]),
    ).rejects.toThrow(/Image/);
    await expect(
      asUser(
        userB,
        `select claim_listing_media_cleanup('${userB}','${tenantA}')`,
      ),
    ).rejects.toThrow();
  });
  it("separates platform ownership from seller roles and protects all private admin records", async () => {
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select platform_owner_status($1) as allowed",
          [userA],
        )
      ).rows[0].allowed,
    ).toBe(false);
    await expect(
      db.query("select platform_snapshot($1,current_date-30,current_date)", [
        userA,
      ]),
    ).rejects.toThrow(/owner/);
    await db.query("insert into private.platform_owners(user_id) values($1)", [
      userA,
    ]);
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select platform_owner_status($1) as allowed",
          [userA],
        )
      ).rows[0].allowed,
    ).toBe(true);
    for (const table of [
      "platform_owners",
      "platform_events",
      "platform_admin_audit",
      "platform_providers",
      "platform_exports",
      "platform_activity",
      "platform_api_windows",
    ])
      await expect(
        asUser(userA, "select * from private." + table),
      ).rejects.toThrow();
    await expect(
      asUser(
        userA,
        `select platform_snapshot('${userA}',current_date-30,current_date)`,
      ),
    ).rejects.toThrow();
    const r = await db.query<{ data: Record<string, unknown> }>(
      "select platform_snapshot($1,current_date-30,current_date) as data",
      [userA],
    );
    expect(
      (r.rows[0].data.platform as { organizations: number }).organizations,
    ).toBe(
      (await db.query<{ n: number }>("select count(*)::int as n from tenants"))
        .rows[0].n,
    );
    await expect(
      db.query("select platform_snapshot($1,current_date-30,current_date)", [
        userB,
      ]),
    ).rejects.toThrow(/owner/);
  });
  it("keeps provider ciphertext server-only and audits credential changes without the secret", async () => {
    await db.query("select platform_provider_save($1,$2,$3,$4,$5,false)", [
      userA,
      "nvidia",
      JSON.stringify({ enabled: false, model: "" }),
      "v1.ENCRYPTED_SYNTHETIC_SECRET",
      "MASKED-ID",
    ]);
    const p = await db.query<{ data: { items: Record<string, unknown>[] } }>(
      "select platform_page($1,$2) as data",
      [userA, "providers"],
    );
    expect(p.rows[0].data.items[0]).not.toHaveProperty("ciphertext");
    expect(JSON.stringify(p.rows[0])).not.toContain(
      "ENCRYPTED_SYNTHETIC_SECRET",
    );
    const a = await db.query(
      "select details from private.platform_admin_audit",
    );
    expect(JSON.stringify(a.rows)).not.toContain("ENCRYPTED_SYNTHETIC_SECRET");
    await expect(
      db.query("select platform_provider_secret($1,$2)", [userB, "nvidia"]),
    ).rejects.toThrow(/owner/);
    await expect(
      db.query("select platform_account_action($1,$2,$3)", [
        userA,
        userA,
        "suspend",
      ]),
    ).rejects.toThrow(/not allowed/);
  });
  it("derives distinct visitors and logins from real event records without historical inventions", async () => {
    const visitor = "a".repeat(64);
    await db.query("select record_platform_event($1,$2,$3,$4,$5)", [
      "page_view",
      "public",
      null,
      "/",
      visitor,
    ]);
    await db.query("select record_platform_event($1,$2,$3,$4,$5)", [
      "page_view",
      "public",
      null,
      "/features",
      visitor,
    ]);
    await db.query("select record_platform_event($1,$2,$3,$4)", [
      "login_success",
      "app",
      userB,
      "/api/auth/login",
    ]);
    const r = await db.query<{
      data: {
        traffic: { pageViews: number; uniqueVisitors: number };
        users: { loginSuccess: number };
      };
    }>("select platform_snapshot($1,current_date,current_date) as data", [
      userA,
    ]);
    expect(r.rows[0].data.traffic.pageViews).toBe(2);
    expect(r.rows[0].data.traffic.uniqueVisitors).toBe(1);
    expect(r.rows[0].data.users.loginSuccess).toBe(1);
    const retention = await db.query<{
      data: { dryRun: boolean; automaticDeletionEnabled: boolean };
    }>("select platform_retention_preview($1) as data", [userA]);
    expect(retention.rows[0].data).toMatchObject({
      dryRun: true,
      automaticDeletionEnabled: false,
    });
  });
  it("retains bulk history without preventing workspace membership removal", async () => {
    const tenant = randomUUID(),
      j = newBulkJob(
        "history.csv",
        "IN",
        [],
        [
          {
            row: 2,
            source: {},
            data: blankListing("IN"),
            definitionId: null,
            issues: [],
            provenance: {},
            status: "draft",
          },
        ],
      );
    await db.query("insert into tenants(id,name) values($1,$2)", [
      tenant,
      "Isolated membership history probe",
    ]);
    await db.query(
      "insert into memberships(tenant_id,user_id,role) values($1,$2,$3)",
      [tenant, userA, "owner"],
    );
    await db.query("select save_bulk_listing_job($1,$2,$3,0,$4,null)", [
      userA,
      tenant,
      j.id,
      JSON.stringify(j),
    ]);
    await db.query(
      "delete from memberships where tenant_id=$1 and user_id=$2",
      [tenant, userA],
    );
    expect(
      (
        await asUser(
          userA,
          `select id from listing_bulk_jobs where id='${j.id}'`,
        )
      ).rows,
    ).toHaveLength(0);
    await expect(
      db.query("select save_bulk_listing_job($1,$2,$3,1,$4,null)", [
        userA,
        tenant,
        j.id,
        JSON.stringify(j),
      ]),
    ).rejects.toThrow(/Writer/);
  });
  it("excludes revoked, suspended and non-writer actors from background bulk dispatch", async () => {
    await db.exec("begin");
    try {
      const job = newBulkJob(
        "dispatch.csv",
        "IN",
        [],
        [
          {
            row: 2,
            source: {},
            data: blankListing("IN"),
            definitionId: null,
            issues: [],
            provenance: {},
            status: "draft",
          },
        ],
      );
      job.status = "queued";
      job.task = "validate";
      await db.query("select save_bulk_listing_job($1,$2,$3,0,$4,null)", [
        userA,
        tenantA,
        job.id,
        JSON.stringify(job),
      ]);
      const eligible = async () =>
        (
          await db.query<{ id: string }>(
            "select id from eligible_bulk_dispatch(3)",
          )
        ).rows.some((row) => row.id === job.id);
      expect(await eligible()).toBe(true);
      await db.query(
        "update memberships set role='viewer' where tenant_id=$1 and user_id=$2",
        [tenantA, userA],
      );
      expect(await eligible()).toBe(false);
      await db.query(
        "update memberships set role='owner' where tenant_id=$1 and user_id=$2",
        [tenantA, userA],
      );
      await db.query(
        "update account_profiles set approval='suspended' where user_id=$1",
        [userA],
      );
      expect(await eligible()).toBe(false);
      await db.query(
        "update account_profiles set approval='approved' where user_id=$1",
        [userA],
      );
      await db.query(
        "update listing_bulk_jobs set data=jsonb_set(data,'{task}',to_jsonb('submit'::text)) where tenant_id=$1 and id=$2",
        [tenantA, job.id],
      );
      expect(await eligible()).toBe(false);
      await db.query(
        "update listing_bulk_jobs set data=jsonb_set(data,'{task}',to_jsonb('validate'::text)) where tenant_id=$1 and id=$2",
        [tenantA, job.id],
      );
      expect(await eligible()).toBe(true);
      await db.query(
        "delete from memberships where tenant_id=$1 and user_id=$2",
        [tenantA, userA],
      );
      expect(await eligible()).toBe(false);
    } finally {
      await db.exec("rollback");
    }
  });
  it("isolates bulk jobs, original files, templates and submission claims; denies forged actors and stale writes", async () => {
    const j = newBulkJob(
      "private.csv",
      "IN",
      ["SKU"],
      [
        {
          row: 2,
          source: { SKU: "PRIVATE" },
          data: { ...blankListing("IN"), sku: "PRIVATE" },
          definitionId: null,
          issues: [],
          provenance: {},
          status: "valid",
        },
      ],
    );
    await db.query("select save_bulk_listing_job($1,$2,$3,0,$4,$5)", [
      userA,
      tenantA,
      j.id,
      JSON.stringify(j),
      JSON.stringify({
        filename: "private.csv",
        content: Buffer.from("SKU\nPRIVATE").toString("base64"),
        checksum: "synthetic",
      }),
    ]);
    await db.query("select save_bulk_listing_template($1,$2,$3,$4)", [
      userA,
      tenantA,
      randomUUID(),
      JSON.stringify({ name: "Private mapping" }),
    ]);
    for (const table of [
      "listing_bulk_jobs",
      "listing_bulk_files",
      "listing_bulk_templates",
    ]) {
      expect((await asUser(userA, "select * from " + table)).rows).toHaveLength(
        1,
      );
      expect((await asUser(userB, "select * from " + table)).rows).toHaveLength(
        0,
      );
      await expect(asUser(userA, `delete from ${table}`)).rejects.toThrow();
    }
    await expect(
      db.query("select save_bulk_listing_job($1,$2,$3,1,$4,null)", [
        userB,
        tenantA,
        j.id,
        JSON.stringify(j),
      ]),
    ).rejects.toThrow(/Writer/);
    await expect(
      db.query("select save_bulk_listing_job($1,$2,$3,10,$4,null)", [
        userA,
        tenantA,
        j.id,
        JSON.stringify(j),
      ]),
    ).rejects.toThrow(/changed/);
    await expect(
      asUser(
        userA,
        `select save_bulk_listing_job('${userA}','${tenantA}','${j.id}',1,'{}',null)`,
      ),
    ).rejects.toThrow();
  });
  it("reserves overlapping bulk SKUs atomically and denies invalid leases and browser execution", async () => {
    const make = () => {
      const j = newBulkJob(
        "x.csv",
        "IN",
        [],
        [
          {
            row: 2,
            source: {},
            data: { ...blankListing("IN"), sku: "RESERVED-SKU" },
            definitionId: null,
            issues: [],
            provenance: {},
            status: "valid",
          },
        ],
      );
      j.status = "processing";
      j.task = "submit";
      j.leaseToken = randomUUID();
      j.leaseUntil = new Date(Date.now() + 60000).toISOString();
      return j;
    };
    const a = make(),
      b = make();
    for (const j of [a, b])
      await db.query("select save_bulk_listing_job($1,$2,$3,0,$4,null)", [
        userA,
        tenantA,
        j.id,
        JSON.stringify(j),
      ]);
    await db.query("select reserve_bulk_listing_feed($1,$2,$3,1,$4)", [
      userA,
      tenantA,
      a.id,
      a.leaseToken,
    ]);
    await expect(
      db.query("select reserve_bulk_listing_feed($1,$2,$3,1,$4)", [
        userA,
        tenantA,
        b.id,
        b.leaseToken,
      ]),
    ).rejects.toThrow(/reserved/);
    await expect(
      db.query("select reserve_bulk_listing_feed($1,$2,$3,1,$4)", [
        userA,
        tenantA,
        a.id,
        "forged",
      ]),
    ).rejects.toThrow(/lease/);
    expect(
      (await asUser(userB, "select * from listing_bulk_claims")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        userA,
        `select reserve_bulk_listing_feed('${userA}','${tenantA}','${a.id}',1,'${a.leaseToken}')`,
      ),
    ).rejects.toThrow();
  });
  it("keeps the privileged listing permission helper service-only", async () => {
    await expect(
      asUser(userA, `select private.listing_writer('${userA}','${tenantA}')`),
    ).rejects.toThrow();
    await db.exec("set role service_role");
    try {
      expect(
        (
          await db.query<{ listing_writer: boolean }>(
            "select private.listing_writer($1,$2)",
            [userA, tenantA],
          )
        ).rows[0].listing_writer,
      ).toBe(true);
    } finally {
      await db.exec("reset role");
    }
  });
  it("persists listing revisions atomically and rejects cross-tenant access, direct client writes and stale versions", async () => {
    const id = "f1111111-1111-4111-8111-111111111111";
    const data = {
      name: "Seller-owned draft",
      sku: "TEST-LISTING",
      marketplace: "IN",
      productType: "WALL_ART",
      creationType: "new",
      asin: "",
      parentSku: "",
      attributes: {},
      keywords: [],
      notes: "",
      images: [],
      archived: false,
    };
    await db.query("select save_listing_draft($1,$2,$3,0,$4,null)", [
      userA,
      tenantA,
      id,
      JSON.stringify(data),
    ]);
    expect((await asUser(userA, "select id from listing_drafts")).rows).toEqual(
      [{ id }],
    );
    expect(
      (await asUser(userB, "select id from listing_drafts")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(userA, `update listing_drafts set revision=100 where id='${id}'`),
    ).rejects.toThrow();
    await expect(
      db.query("select save_listing_draft($1,$2,$3,1,$4,null)", [
        userB,
        tenantA,
        id,
        JSON.stringify(data),
      ]),
    ).rejects.toThrow(/Writer/);
    await db.query("select save_listing_draft($1,$2,$3,1,$4,null)", [
      userA,
      tenantA,
      id,
      JSON.stringify({ ...data, name: "Changed draft" }),
    ]);
    await expect(
      db.query("select save_listing_draft($1,$2,$3,1,$4,null)", [
        userA,
        tenantA,
        id,
        JSON.stringify(data),
      ]),
    ).rejects.toThrow(/changed/);
    expect(
      (
        await db.query(
          "select revision from listing_revisions where draft_id=$1 order by revision",
          [id],
        )
      ).rows,
    ).toEqual([{ revision: 1 }, { revision: 2 }]);
    expect(
      (
        await db.query<{ data: Record<string, unknown> }>(
          "select data from listing_drafts where id=$1",
          [id],
        )
      ).rows[0].data,
    ).toMatchObject({ name: "Changed draft" });
  });
  it("does not reuse listing submission IDs for another revision and records uncertain outcomes without resubmitting", async () => {
    const id = "f1111111-1111-4111-8111-111111111111",
      request = "f2222222-2222-4222-8222-222222222222";
    const call = (revision: number, status: string) =>
      db.query<{
        record_listing_submission: { replayed: boolean; status: string };
      }>("select record_listing_submission($1,$2,$3,$4,$5,$6,$7)", [
        userA,
        tenantA,
        request,
        id,
        revision,
        status,
        "{}",
      ]);
    expect(
      (await call(2, "intent")).rows[0].record_listing_submission.replayed,
    ).toBe(false);
    expect(
      (await call(2, "intent")).rows[0].record_listing_submission.replayed,
    ).toBe(true);
    expect(
      (await call(2, "uncertain")).rows[0].record_listing_submission.status,
    ).toBe("uncertain");
    expect(
      (await call(2, "intent")).rows[0].record_listing_submission.replayed,
    ).toBe(true);
    await expect(call(1, "intent")).rejects.toThrow(/already used/);
    await expect(
      db.query(
        "select record_listing_submission($1,$2,$3,$4,2,'intent','{}')",
        [userA, tenantA, "f3333333-3333-4333-8333-333333333333", id],
      ),
    ).rejects.toThrow(/unique|duplicate/);
    expect(
      (await asUser(userB, "select * from listing_submissions")).rows,
    ).toHaveLength(0);
  });
  it("opens registration without approval while requiring verified email for direct RLS access", async () => {
    const user = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,null)",
      [user],
    );
    await db.query("insert into auth.sessions values($1,$1)", [user]);
    const profile = await db.query<{
      approval: string;
      default_workspace: string;
    }>(
      "select approval,default_workspace from account_profiles where user_id=$1",
      [user],
    );
    expect(profile.rows[0].approval).toBe("approved");
    await db.query(
      "insert into products(tenant_id,id,marketplace,currency,data) values($1,'verified-product','IN','INR','{}')",
      [profile.rows[0].default_workspace],
    );
    expect((await asUser(user, "select * from products")).rows).toHaveLength(0);
    await expect(
      asUser(
        user,
        `update auth.users set email_confirmed_at=now() where id='${user}'`,
      ),
    ).rejects.toThrow();
    await db.query(
      "update auth.users set email_confirmed_at=now() where id=$1",
      [user],
    );
    expect((await asUser(user, "select id from products")).rows).toEqual([
      { id: "verified-product" },
    ]);
  });
  it("reconciles actual records outside the window without exposing another seller's history", async () => {
    for (const [id, status, date, tenant] of [
      ["estimate", "estimated", "2026-10-01", tenantA],
      ["replacement", "actual", "2026-11-01", tenantA],
      ["other", "actual", "2026-10-01", tenantB],
    ]) {
      await db.query(
        "insert into financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values($1,$2,'IN','INR','window-test','window-component','sale',100,$3,$4,'{}')",
        [tenant, id, date, status],
      );
    }
    expect(
      (
        await asUser(
          userA,
          `select id from financial_window('${tenantA}','2026-10-01','2026-10-31') where source='window-test'`,
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await asUser(
          userA,
          `select id from financial_window('${tenantB}','2026-10-01','2026-11-01')`,
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await asUser(
          userA,
          `select id from financial_window('${tenantA}','2026-11-01','2026-11-01') where source='window-test'`,
        )
      ).rows,
    ).toEqual([{ id: "replacement" }]);
  });
  it("provisions once and ignores client metadata for permissions", async () => {
    const profile = await db.query<{
      default_workspace: string;
      approval: string;
    }>(
      "select default_workspace,approval from account_profiles where user_id=$1",
      [userA],
    );
    const original = profile.rows[0].default_workspace;
    const again = await db.query<{ id: string }>(
      "select public.ensure_seller_account($1,'Ignored replacement name') as id",
      [userA],
    );
    expect(again.rows[0].id).toBe(original);
    expect(
      (await db.query("select * from products where tenant_id=$1", [original]))
        .rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        userA,
        `select public.ensure_seller_account('${userB}','attacker')`,
      ),
    ).rejects.toThrow();
    await expect(
      asUser(
        userA,
        `update account_profiles set approval='approved' where user_id='${userA}'`,
      ),
    ).rejects.toThrow();
  });
  it("blocks pending and suspended users even with valid workspace memberships", async () => {
    for (const approval of ["pending", "suspended"]) {
      await db.query(
        "update account_profiles set approval=$1 where user_id=$2",
        [approval, userA],
      );
      expect((await asUser(userA, "select * from products")).rows).toHaveLength(
        0,
      );
      await expect(
        asUser(
          userA,
          `insert into products(tenant_id,id,marketplace,currency,data) values('${tenantA}','blocked','IN','INR','{}')`,
        ),
      ).rejects.toThrow();
    }
    await db.query(
      "update account_profiles set approval='approved' where user_id=$1",
      [userA],
    );
  });
  it("revokes RLS access when the managed session has been removed", async () => {
    await db.query("delete from auth.sessions where user_id=$1", [userA]);
    expect((await asUser(userA, "select * from products")).rows).toHaveLength(
      0,
    );
    expect(
      (await asUser(userA, "select * from account_profiles")).rows,
    ).toHaveLength(0);
    await db.query("insert into auth.sessions values($1,$1)", [userA]);
  });
  it("checks actor membership for onboarding and atomic imports", async () => {
    await expect(
      db.query("select complete_onboarding($1,$2,'Cross tenant','{}')", [
        userA,
        tenantB,
      ]),
    ).rejects.toThrow();
    await expect(
      db.query("select import_seller_records($1,$2,'{}')", [userA, tenantB]),
    ).rejects.toThrow();
    await expect(
      asUser(
        userA,
        `select import_seller_records('${userA}','${tenantA}','{}')`,
      ),
    ).rejects.toThrow();
  });
  it("persists enrollment separately from profile assignment in tenant-scoped state and projections", async () => {
    await db.exec("set role service_role");
    try {
      const state = {
        revision: 1,
        assignments: [
          {
            productId: "p1",
            ruleIds: ["profile"],
            enrolled: false,
            enabled: false,
            protected: true,
            minPrice: 13500,
            maxPrice: 19900,
          },
        ],
      };
      await db.query("select save_automation_state($1,0,$2::jsonb,$3)", [
        tenantB,
        JSON.stringify(state),
        userB,
      ]);
      const persisted = await db.query<{
        data: { enrolled: boolean; enabled: boolean; protected: boolean };
      }>(
        "select data from repricing_assignments where tenant_id=$1 and id='p1'",
        [tenantB],
      );
      expect(persisted.rows[0].data).toMatchObject({
        enrolled: false,
        enabled: false,
        protected: true,
      });
      await db.query("select save_automation_state($1,1,$2::jsonb,$3)", [
        tenantB,
        JSON.stringify({
          ...state,
          revision: 2,
          assignments: [{ ...state.assignments[0], enrolled: true }],
        }),
        userB,
      ]);
      expect(
        (
          await db.query<{ data: { enrolled: boolean } }>(
            "select data from repricing_assignments where tenant_id=$1 and id='p1'",
            [tenantB],
          )
        ).rows[0].data.enrolled,
      ).toBe(true);
    } finally {
      await db.exec("reset role");
    }
    expect(
      (
        await asUser(
          userA,
          `select * from repricing_assignments where tenant_id='${tenantB}'`,
        )
      ).rows,
    ).toEqual([]);
    await db.exec("set role service_role");
    try {
      await db.query("delete from automation_state where tenant_id=$1", [
        tenantB,
      ]);
      await db.query("delete from repricing_assignments where tenant_id=$1", [
        tenantB,
      ]);
    } finally {
      await db.exec("reset role");
    }
  });
  it("locks automation revisions, isolates rules and denies client or foreign approvals", async () => {
    const state = JSON.stringify({
      revision: 1,
      rules: [{ id: "r1", name: "A rule" }],
      models: [
        {
          productId: "r1-product",
          financial: { version: 1, revision: 2, feeVersion: "synthetic-v2" },
        },
      ],
      modelHistory: [
        {
          productId: "r1-product",
          feeBps: 1700,
          confirmedAt: "2020-01-01T00:00:00Z",
        },
      ],
      approvals: [],
      executions: [],
    });
    await db.exec("set role service_role");
    try {
      await db.exec(
        `select save_automation_state('${tenantA}',0,'${state}','${userA}')`,
      );
      await expect(
        db.exec(
          `select save_automation_state('${tenantA}',0,'${state}','${userA}')`,
        ),
      ).rejects.toThrow("changed");
      await expect(
        db.exec(
          `select save_automation_state('${tenantA}',1,'{"revision":2}','${userB}')`,
        ),
      ).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
    expect(
      (await asUser(userB, "select * from repricing_rules")).rows,
    ).toHaveLength(0);
    expect(
      (await asUser(userA, "select id from repricing_rules")).rows,
    ).toEqual([{ id: "r1" }]);
    const persisted = await asUser(userA, "select data from automation_state");
    expect(persisted.rows).toEqual([{ data: JSON.parse(state) }]);
    await expect(
      asUser(
        userA,
        `insert into seller_approvals(tenant_id,id,data) values('${tenantA}','forged','{}')`,
      ),
    ).rejects.toThrow();
    await expect(
      asUser(
        userA,
        `select save_automation_state('${tenantA}',1,'{"revision":2}','${userA}')`,
      ),
    ).rejects.toThrow();
  });
  it("isolates saved reports and rejects viewer or foreign writes", async () => {
    await asUser(
      userA,
      `insert into saved_reports values('${tenantA}','r1','{"name":"A report"}')`,
    );
    expect(
      (await asUser(userB, "select * from saved_reports")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(userA, `insert into saved_reports values('${tenantB}','r2','{}')`),
    ).rejects.toThrow();
  });
  it("removes deleted profile projections transactionally without deleting price history or another seller's profiles", async () => {
    await db.exec("set role service_role");
    try {
      await db.exec(
        `select save_automation_state('${tenantB}',0,'{"revision":1,"rules":[{"id":"remove-me"}],"executions":[{"id":"historical-price","module":"repricer","action":"price","status":"Applied (simulation)"}]}','${userB}')`,
      );
      await db.exec(
        `select save_automation_state('${tenantB}',1,'{"revision":2,"rules":[]}','${userB}')`,
      );
      expect(
        (
          await db.query(
            `select id from repricing_rules where tenant_id='${tenantB}'`,
          )
        ).rows,
      ).toHaveLength(0);
      expect(
        (
          await db.query(
            `select id from price_history where tenant_id='${tenantB}'`,
          )
        ).rows,
      ).toEqual([{ id: "historical-price" }]);
      expect(
        (
          await db.query(
            `select id from repricing_rules where tenant_id='${tenantA}'`,
          )
        ).rows,
      ).toEqual([{ id: "r1" }]);
      await expect(
        db.exec(
          `select save_automation_state('${tenantB}',1,'{"revision":2,"rules":[{"id":"stale"}]}','${userB}')`,
        ),
      ).rejects.toThrow("changed");
    } finally {
      await db.exec("reset role");
    }
  });
  it("isolates cash records and blocks direct client writes", async () => {
    await db.exec(
      `insert into cash_entries values('${tenantA}','cash-a','{"amount":100,"currency":"INR","direction":"In"}'),('${tenantB}','cash-b','{"amount":200,"currency":"INR","direction":"In"}')`,
    );
    expect((await asUser(userA, "select id from cash_entries")).rows).toEqual([
      { id: "cash-a" },
    ]);
    await db.exec(
      `update cash_entries set data=data||'{"deleted":true}' where tenant_id='${tenantA}' and id='cash-a'`,
    );
    await expect(
      db.exec(
        `update cash_entries set data=data-'deleted' where tenant_id='${tenantA}' and id='cash-a'`,
      ),
    ).rejects.toThrow();
    await expect(
      asUser(
        userA,
        `insert into cash_entries values('${tenantA}','unaudited','{"amount":1,"currency":"INR","direction":"In"}')`,
      ),
    ).rejects.toThrow();
  });
  it("receives settlements in one transaction, rejects changed retries and protects cash history", async () => {
    await db.exec(
      `insert into settlements values('${tenantA}','s1','ref1','IN','{"reference":"ref1","marketplace":"IN","currency":"INR","status":"Pending","expectedAmount":100}')`,
    );
    await db.exec("set role service_role");
    try {
      await db.exec(
        `select receive_settlement('${tenantA}','s1','2026-10-01',90,'${userA}'); select receive_settlement('${tenantA}','s1','2026-10-01',90,'${userA}')`,
      );
      expect(
        (
          await db.query(
            `select data->>'amount' as amount from cash_entries where id='settlement:s1'`,
          )
        ).rows,
      ).toEqual([{ amount: "90" }]);
      expect(
        (
          await db.query(
            `select * from audit_logs where action='settlement_received'`,
          )
        ).rows,
      ).toHaveLength(1);
      await expect(
        db.exec(
          `select receive_settlement('${tenantA}','s1','2026-10-01',100,'${userA}')`,
        ),
      ).rejects.toThrow();
      await expect(
        db.exec(`delete from cash_entries where id='settlement:s1'`),
      ).rejects.toThrow();
      await expect(
        db.exec(
          `update settlements set data=data||'{"expectedAmount":90}' where id='s1'`,
        ),
      ).rejects.toThrow();
      await expect(
        db.exec(
          `select receive_settlement('${tenantA}','s1','2026-10-01',90,'${userB}')`,
        ),
      ).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
    expect(
      (await asUser(userB, "select * from settlements")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        userA,
        `select receive_settlement('${tenantA}','s1','2026-10-01',90,'${userA}')`,
      ),
    ).rejects.toThrow();
  });
  it("commits product costs and audit records atomically and rolls back invalid costs", async () => {
    await db.exec(
      `set role service_role;select public.store_product_configuration('${tenantA}','p1','{"cost":100}','2026-10-01','${userA}');reset role;`,
    );
    expect(
      (
        await db.query(
          `select unit_cost from cost_history where tenant_id='${tenantA}'`,
        )
      ).rows,
    ).toEqual([{ unit_cost: 100 }]);
    await db.exec("set role service_role");
    try {
      await expect(
        db.exec(
          `select public.store_product_configuration('${tenantA}','p1','{"cost":-1}','2026-10-02','${userA}')`,
        ),
      ).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
    const result = await db.query(
      `select data->>'cost' as cost from products where tenant_id='${tenantA}' and id='p1'`,
    );
    expect(result.rows).toEqual([{ cost: "100" }]);
  });
  it("preserves unreviewed historical zero and audits reviewed zero revisions", async () => {
    await db.exec(`insert into cost_history(tenant_id,product_id,effective_date,unit_cost,currency)
      values('${tenantB}','p1','1970-01-01',0,'INR')`);
    expect((await db.query(`select zero_reviewed_at from cost_history where tenant_id='${tenantB}' and product_id='p1'`)).rows)
      .toEqual([{ zero_reviewed_at: null }]);
    await db.exec("set role service_role");
    try {
      await expect(db.exec(`select public.store_product_configuration('${tenantA}','p1','{"cost":0}','2026-10-03','${userA}')`))
        .rejects.toThrow(/Zero cost requires explicit review/);
      await db.exec(`select public.store_product_configuration('${tenantA}','p1','{"cost":0,"zeroCostConfirmed":true}','2026-10-03','${userA}')`);
      await db.exec(`select public.store_product_configuration('${tenantA}','p1','{"cost":50}','2026-10-03','${userA}')`);
    } finally {
      await db.exec("reset role");
    }
    const rows = (await db.query(`select unit_cost,zero_reviewed_by,zero_reviewed_at from cost_history
      where tenant_id='${tenantA}' and product_id='p1' and effective_date='2026-10-03'`)).rows;
    expect(rows).toEqual([{ unit_cost: 50, zero_reviewed_by: null, zero_reviewed_at: null }]);
    expect((await db.query(`select old_unit_cost,old_zero_reviewed_by,old_zero_reviewed_at,new_unit_cost,actor_id from cost_history_revisions
      where tenant_id='${tenantA}' and product_id='p1' and effective_date='2026-10-03'`)).rows)
      .toEqual([{ old_unit_cost: 0, old_zero_reviewed_by: userA,
        old_zero_reviewed_at: expect.any(Date), new_unit_cost: 50, actor_id: userA }]);
    expect((await db.query(`select data ? 'zeroCostConfirmed' as leaked from products
      where tenant_id='${tenantA}' and id='p1'`)).rows).toEqual([{ leaked: false }]);
    await expect(asUser(userA, `select * from cost_history_revisions where tenant_id='${tenantA}'`)).rejects.toThrow();
  });
  it("consumes OAuth state once and rejects expired state", async () => {
    await db.exec(
      `set role service_role;select public.store_oauth_state('hash1','${tenantA}','${userA}','sp','EU','IN');`,
    );
    try {
      expect(
        (await db.query("select * from public.consume_oauth_state('hash1')"))
          .rows,
      ).toHaveLength(1);
      expect(
        (await db.query("select * from public.consume_oauth_state('hash1')"))
          .rows,
      ).toHaveLength(0);
      await db.exec(
        `insert into private.oauth_states values('expired','${tenantA}','${userA}','sp',now()-interval '1 minute','EU','IN')`,
      );
      expect(
        (await db.query("select * from public.consume_oauth_state('expired')"))
          .rows,
      ).toHaveLength(0);
    } finally {
      await db.exec("reset role");
    }
  });
  it("denies client invocation of credential RPCs", async () => {
    await expect(
      asUser(userA, `select * from public.read_credential('${tenantA}','sp')`),
    ).rejects.toThrow();
  });
  it("blocks viewer mutations", async () => {
    const viewer = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await db.exec(
      `insert into auth.users(id) values('${viewer}');insert into auth.sessions values('${viewer}','${viewer}');update account_profiles set approval='approved' where user_id='${viewer}';insert into memberships values('${tenantA}','${viewer}','viewer');`,
    );
    await expect(
      asUser(
        viewer,
        `insert into products(tenant_id,id,marketplace,currency,data) values('${tenantA}','viewer-write','IN','INR','{}')`,
      ),
    ).rejects.toThrow();
  });
  it("receives purchase orders atomically and only once", async () => {
    await db.exec(
      `update products set data='{"stock":5,"inbound":0}' where tenant_id='${tenantA}' and id='p1';insert into purchase_orders values('${tenantA}','po1','{"productId":"p1","quantity":3,"status":"Draft"}')`,
    );
    await asUser(
      userA,
      `select public.transition_purchase_order('${tenantA}','po1','Ordered')`,
    );
    await asUser(
      userA,
      `select public.transition_purchase_order('${tenantA}','po1','Received')`,
    );
    await asUser(
      userA,
      `select public.transition_purchase_order('${tenantA}','po1','Received')`,
    );
    const result = await asUser(
      userA,
      `select data from products where id='p1'`,
    );
    expect(result.rows).toEqual([{ data: { stock: 8, inbound: 0 } }]);
  });
  it("restricts reads to own tenant", async () => {
    const result = await asUser(userA, "select tenant_id from products");
    expect(result.rows).toEqual([{ tenant_id: tenantA }]);
  });
  it("prevents cross-tenant insert", async () => {
    await expect(
      asUser(
        userA,
        `insert into products(tenant_id,id,marketplace,currency,data) values('${tenantB}','attack','IN','INR','{}')`,
      ),
    ).rejects.toThrow();
  });
  it("prevents moving a row to another tenant", async () => {
    await expect(
      asUser(
        userA,
        `update products set tenant_id='${tenantB}' where tenant_id='${tenantA}'`,
      ),
    ).rejects.toThrow();
  });
  it("cannot grant itself membership in another tenant", async () => {
    await expect(
      asUser(
        userA,
        `insert into memberships values('${tenantB}','${userA}','owner')`,
      ),
    ).rejects.toThrow();
  });
  it("isolates 20 seller accounts by indexed tenant keys", async () => {
    for (let n = 3; n <= 20; n++) {
      const id = `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
      await db.exec(
        `insert into tenants(id,name) values('${id}','Seller ${n}');insert into products(tenant_id,id,marketplace,currency,data) values('${id}','p1','IN','INR','{}');`,
      );
    }
    expect((await asUser(userB, "select * from products")).rows).toHaveLength(
      1,
    );
  });
  it("blocks anonymous financial data access", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from products")).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
  });
  it("enforces tenant-scoped event uniqueness and integral amounts", async () => {
    await db.exec(
      `insert into financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values('${tenantA}','f1','IN','INR','amazon','sale','sale',100,'2026-10-01','actual','{}')`,
    );
    await expect(
      db.exec(
        `insert into financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values('${tenantA}','f1','IN','INR','amazon','sale','sale',100,'2026-10-01','actual','{}')`,
      ),
    ).rejects.toThrow();
  });
  it("keeps encrypted credentials outside the data API", async () => {
    await expect(
      asUser(userA, "select * from private.credentials"),
    ).rejects.toThrow();
  });
});

describe("Phase 3A durable AI budgets and research isolation", () => {
  it("denies spending by default and atomically reserves only approved bounded work", async () => {
    await db.exec(
      `update account_profiles set approval='approved' where user_id='${userA}';insert into private.platform_owners(user_id) values('${userA}') on conflict do nothing;insert into private.platform_providers(id,settings,ciphertext) values('groq','{"enabled":true,"model":"qwen/qwen3.8-27b","tasks":["keywords","vision"],"dailyTokenLimit":10000,"maxRequestTokens":1000,"estimatedInputPricePerMillion":1,"estimatedOutputPricePerMillion":2,"currency":"USD","pricingSource":"synthetic"}','synthetic-ciphertext') on conflict(id) do update set settings=excluded.settings,ciphertext=excluded.ciphertext;`,
    );
    const args = [
      userA,
      tenantA,
      randomUUID(),
      "groq",
      "qwen/qwen3.8-27b",
      "keywords",
      "b".repeat(64),
      "test-v1",
      100,
      100,
      300,
    ];
    await expect(
      db.query("select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)", args),
    ).rejects.toThrow(/disabled/);
    await db.query("select ai_set_limits($1,null,$2)", [
      userA,
      JSON.stringify({
        enabled: true,
        dailyCostMicro: 10000,
        testCostMicro: 1000,
        testRequests: 3,
      }),
    ]);
    await db.query("select ai_set_limits($1,$2,$3)", [
      userA,
      tenantA,
      JSON.stringify({
        enabled: true,
        dailyRequests: 5,
        dailyTokens: 2000,
        dailyCostMicro: 2000,
        concurrency: 1,
      }),
    ]);
    const reserve = () =>
      db.query<{ r: { kind: string; requestId: string } }>(
        "select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as r",
        args,
      );
    expect((await reserve()).rows[0].r.kind).toBe("created");
    expect((await reserve()).rows[0].r.kind).toBe("reserved");
    const duplicate = [...args];
    duplicate[2] = randomUUID();
    expect(
      (
        await db.query<{ r: { kind: string } }>(
          "select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as r",
          duplicate,
        )
      ).rows[0].r.kind,
    ).toBe("reserved");
    const other = [...duplicate];
    other[6] = "c".repeat(64);
    await expect(
      db.query("select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)", other),
    ).rejects.toThrow(/concurrency/);
    expect(
      (
        await db.query<{ ok: boolean }>("select ai_mark_sent($1,$2) as ok", [
          userA,
          args[2],
        ])
      ).rows[0].ok,
    ).toBe(true);
    expect(
      (
        await db.query<{ ok: boolean }>("select ai_mark_sent($1,$2) as ok", [
          userA,
          args[2],
        ])
      ).rows[0].ok,
    ).toBe(false);
    const result = {
      keywords: [
        {
          phrase: "red poster",
          kind: "primary",
          intent: "Decor",
          cluster: "Color",
          explanation: "Supplied color",
          facts: ["red"],
          relevant: true,
        },
      ],
      notes: [],
    };
    await db.query("select ai_finish($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      userA,
      args[2],
      "succeeded",
      JSON.stringify(result),
      10,
      10,
      50,
      null,
      false,
    ]);
    expect(
      (
        await db.query<{ r: { kind: string } }>(
          "select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as r",
          duplicate,
        )
      ).rows[0].r.kind,
    ).toBe("cached");
    await db.query("select materialize_research($1,$2,$3,null,$4)", [
      userA,
      tenantA,
      args[2],
      JSON.stringify({ title: "red poster" }),
    ]);
    expect(
      (await asUser(userA, "select phrase from research_keywords")).rows,
    ).toHaveLength(1);
    expect(
      (await asUser(userB, "select phrase from research_keywords")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(userA, `select ai_configuration('${userA}','${tenantA}')`),
    ).rejects.toThrow();
    await expect(
      asUser(userA, "select * from private.ai_requests"),
    ).rejects.toThrow();
  });
  it("preserves uncertain charges and denies cross-tenant operations and direct writes", async () => {
    const request = randomUUID();
    await db.query("select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)", [
      userA,
      tenantA,
      request,
      "groq",
      "qwen/qwen3.8-27b",
      "keywords",
      "d".repeat(64),
      "test-v1",
      100,
      100,
      300,
    ]);
    await db.query("select ai_mark_sent($1,$2)", [userA, request]);
    await db.query("select ai_finish($1,$2,$3,null,null,null,100,$4,true)", [
      userA,
      request,
      "failed",
      "transport_uncertain",
    ]);
    const r = await db.query<{
      status: string;
      cost_charged_micro: number;
      input_tokens: number | null;
    }>(
      "select status,cost_charged_micro::int,input_tokens from private.ai_requests where id=$1",
      [request],
    );
    expect(r.rows[0]).toMatchObject({
      status: "uncertain",
      cost_charged_micro: 300,
      input_tokens: null,
    });
    await expect(
      db.query("select ai_configuration($1,$2)", [userB, tenantA]),
    ).rejects.toThrow(/authorization/);
    await expect(
      db.query("select materialize_research($1,$2,$3,null,$4)", [
        userB,
        tenantB,
        request,
        "{}",
      ]),
    ).rejects.toThrow();
    await expect(
      asUser(
        userA,
        `insert into research_groups(tenant_id,name) values('${tenantA}','forged')`,
      ),
    ).rejects.toThrow();
    const kw = (
      await db.query<{ id: string }>(
        "select id from research_keywords where tenant_id=$1",
        [tenantA],
      )
    ).rows[0];
    await expect(
      db.query("select review_research_keyword($1,$2,$3,$4,$5,$6)", [
        userB,
        tenantA,
        kw.id,
        "red poster",
        "approved",
        [],
      ]),
    ).rejects.toThrow(/Writer/);
    await db.query("select review_research_keyword($1,$2,$3,$4,$5,$6)", [
      userA,
      tenantA,
      kw.id,
      "red poster",
      "approved",
      ["art"],
    ]);
    expect(
      (
        await asUser(
          userA,
          "select decision from research_keywords where phrase='red poster'",
        )
      ).rows[0],
    ).toMatchObject({ decision: "approved" });
  });

  it("recovers expired unsent reservations and honors budget revocation immediately before send", async () => {
    const first = randomUUID(),
      second = randomUUID(),
      hash = "e".repeat(64);
    const args = (id: string) => [
      userA,
      tenantA,
      id,
      "groq",
      "qwen/qwen3.8-27b",
      "keywords",
      hash,
      "test-v1",
      100,
      100,
      300,
    ];
    await db.query(
      "select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
      args(first),
    );
    await db.query(
      "update private.ai_requests set expires_at=now()-interval '1 second' where id=$1",
      [first],
    );
    const r = await db.query<{ r: { kind: string } }>(
      "select ai_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as r",
      args(second),
    );
    expect(r.rows[0].r.kind).toBe("created");
    expect(
      (
        await db.query<{ n: number }>(
          "select cost_charged_micro::int as n from private.ai_requests where id=$1",
          [first],
        )
      ).rows[0].n,
    ).toBe(0);
    await db.exec("update private.ai_policy set enabled=false");
    expect(
      (
        await db.query<{ ok: boolean }>("select ai_mark_sent($1,$2) as ok", [
          userA,
          second,
        ])
      ).rows[0].ok,
    ).toBe(false);
    await db.exec("update private.ai_policy set enabled=true");
    expect(
      (
        await db.query<{ ok: boolean }>("select ai_mark_sent($1,$2) as ok", [
          userA,
          second,
        ])
      ).rows[0].ok,
    ).toBe(true);
    await db.query("select ai_finish($1,$2,$3,null,null,null,10,$4,false)", [
      userA,
      second,
      "failed",
      "synthetic_rejection",
    ]);
  });
});
