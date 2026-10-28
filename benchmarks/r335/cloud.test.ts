/** Local createApp/built browser -> actual managed Auth/PostgREST, lab B only. */
import { it, expect, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, mkdtemp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import express from "express";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createApp } from "../../server/app";
import { FixtureStore } from "../../server/store";
import { parseSession } from "../../server/sessions";
import { encryptToken } from "../../server/crypto";
import { repricerAuditFixture } from "../../tests/fixtures/repricer-audit";
import type { Workspace } from "../../src/domain/types";
import type { AutomationReceipt } from "../../src/domain/automation-v3";
import { processRecommendationChunk } from "../../server/recommendation-worker";
import type { Rpc } from "../../server/automation-v3-repository";
import { rpcSql } from "../../scripts/fixtures/r33-qualification";
import { runResidentLoop } from "../../server/recommendation-resident";
const lab = "cmveqcqjfhwlpcgwqhks",
  schema = "sellerpiece_r335_20261027";
// Namespace adapter only: real SDK, getUser, sign-in/refresh/logout and transport.
// No identity, token, database response, session extraction or RLS mocks.
vi.mock("@supabase/supabase-js", async () => {
  const real = await vi.importActual<typeof import("@supabase/supabase-js")>(
    "@supabase/supabase-js",
  );
  return {
    ...real,
    createClient: (url: string, key: string, options: object = {}) =>
      real.createClient(url, key, {
        ...options,
        db: { schema: "sellerpiece_r335_20261027" },
      }),
  };
});
it("qualifies real managed sessions, tenant REST/RPC isolation and application recovery", async () => {
  const evidence: Record<string, unknown> = {
    at: new Date().toISOString(),
    project: lab,
    schema,
    scope:
      "Local complete createApp and built Chromium UI -> managed Supabase Auth/PostgREST/SQL. Namespace adapter only; synthetic users/data. Not a hosted application server or production qualification.",
    status: "running",
    checks: [] as string[],
    timings: [] as unknown[],
  };
  const check = (name: string) => (evidence.checks as string[]).push(name);
  let phase = "configuration";
  const keys = JSON.parse(
    await readFile(".testdata/r335-secrets/dev-b-keys.json", "utf8"),
  ) as { name: string; api_key: string }[];
  const serviceKey = keys.find((k) => k.name === "service_role")!.api_key;
  const publicKey = keys.find((k) => k.name === "anon")!.api_key;
  const url = `https://${lab}.supabase.co`;
  vi.stubEnv("APP_MODE", "live");
  vi.stubEnv("SELLERPIECE_R3_ENABLED", "true");
  vi.stubEnv("SELLERPIECE_R33_ENABLED", "true");
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKey);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", publicKey);
  const encryption = randomBytes(32).toString("hex");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", encryption);
  const originalFetch = globalThis.fetch;
  const calls: { path: string; ms: number; status: number }[] = [];
  globalThis.fetch = async (input, init) => {
    const target = new URL(
      input instanceof Request ? input.url : String(input),
    );
    if (target.origin !== url && target.hostname !== "127.0.0.1")
      throw new Error("Qualification cannot call external providers");
    const started = performance.now();
    const response = await originalFetch(input, init);
    if (target.origin === url)
      calls.push({
        path: target.pathname,
        ms: performance.now() - started,
        status: response.status,
      });
    return response;
  };
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const users: {
    id: string;
    tenant: string;
    email: string;
    password: string;
  }[] = [];
  const browser = await chromium.launch();
  let server: ReturnType<express.Express["listen"]> | undefined;
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  try {
    phase = "synthetic managed users and isolated seed";
    for (const name of ["A", "B"]) {
      const email = `r335-${name.toLowerCase()}-${randomUUID()}@example.invalid`,
        password = randomBytes(32).toString("hex");
      const { data: created, error: createError } =
        await service.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
        });
      if (createError) throw new Error(createError.message);
      const id = created.user!.id;
      const tenant = randomUUID();
      users.push({ id, tenant, email, password });
      await writeFile(
        ".testdata/r335-secrets/cloud-identities.json",
        JSON.stringify(users),
      );
      // Explicit lab seed replaces the intentionally omitted global signup hook.
      // Do not grant service_role access to managed auth.users to make bootstrap pass.
      ok(
        await service
          .from("tenants")
          .insert({ id: tenant, name: "R33 synthetic " + name, owner_id: id }),
      );
      ok(
        await service
          .from("memberships")
          .insert({ tenant_id: tenant, user_id: id, role: "owner" }),
      );
      ok(
        await service.from("account_profiles").insert({
          user_id: id,
          full_name: "R33 synthetic " + name,
          approval: "approved",
          default_workspace: tenant,
          onboarding_completed: true,
        }),
      );
      ok(
        await service.from("preferences").insert({
          tenant_id: tenant,
          data: {
            businessName: "R33 synthetic",
            timezone: "Asia/Calcutta",
            currency: "INR",
            country: "IN",
            lowStockDays: 30,
          },
        }),
      );
      const { w, s } = repricerAuditFixture(100),
        now = new Date().toISOString(),
        seller = "r33-synthetic-" + name;
      ok(
        await service.rpc("store_credential", {
          p_tenant: tenant,
          p_provider: "sp",
          p_token: "synthetic-unusable",
          p_seller: seller,
          p_region: "IN",
          p_marketplace: "IN",
        }),
      );
      const credential = (
        ok(
          await service.rpc("read_credential", {
            p_tenant: tenant,
            p_provider: "sp",
          }),
        ) as { updated_at: string }[]
      )[0];
      for (const m of s.models) {
        m.source = "Seller estimate";
        m.confirmedAt = now;
        m.financial!.source = "Seller reviewed";
        m.financial!.verifiedAt = now;
        for (const c of m.financial!.components) c.verifiedAt = now;
        Object.assign(m.financial!.identity, {
          tenantId: tenant,
          sellerId: seller,
          accountRevision: credential.updated_at,
        });
      }
      for (const o of s.observations) {
        o.source = "Amazon";
        o.observedAt = now;
        o.quality!.confidence = "Provider";
        o.quality!.recoveryEvidence!.verifiedAt = now;
        Object.assign(o.binding!, {
          tenantId: tenant,
          sellerId: seller,
          accountRevision: credential.updated_at,
        });
      }
      s.revision = 1;
      // Distinct extra listing makes foreign-ID substitution observable.
      w.products.push({
        ...w.products[0],
        id: "only-" + name,
        sku: "ONLY-" + name,
      });
      ok(
        await service.from("products").insert(
          w.products.map((p) => ({
            tenant_id: tenant,
            id: p.id,
            marketplace: p.marketplace,
            currency: p.currency,
            data: p,
          })),
        ),
      );
      ok(
        await service.rpc("save_automation_state", {
          p_tenant: tenant,
          p_expected: 0,
          p_state: s,
          p_actor: id,
        }),
      );
      const file = `.testdata/r335-secrets/activate-${name}.sql`;
      await writeFile(
        file,
        `select ${schema}.activate_automation_v3('${tenant}','${id}',1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from ${schema}.automation_state where tenant_id='${tenant}'));`,
      );
      execFileSync(
        "cmd.exe",
        [
          "/d",
          "/s",
          "/c",
          `npx supabase db query --linked --project-ref ${lab} --file ${file} --agent no`,
        ],
        { stdio: "pipe", windowsHide: true },
      );
      const old = new Date(Date.now() - 86400000).toISOString();
      const retained: {
        tenant_id: string;
        kind: string;
        id: string;
        entity_id: string;
        data: object;
      }[] = [];
      const add = (kind: string, key: string, entity: string, data: object) =>
        retained.push({
          tenant_id: tenant,
          kind,
          id: key,
          entity_id: entity,
          data,
        });
      for (let i = 0; i < 100; i++) {
        const entity = "audit-" + i,
          model = s.models[i],
          observation = s.observations[i];
        const { financial: _financial, ...flat } = model;
        void _financial;
        add("modelHistory", "retained-model-" + entity, entity, {
          ...flat,
          reviewedRevision: 0,
          confirmedAt: old,
        });
        const proposalId = "retained-proposal-" + entity;
        add("proposals", proposalId, entity, {
          id: proposalId,
          module: "repricer",
          entityId: entity,
          ruleId: "audit-rule",
          field: "price",
          before: 10000,
          after: 9900,
          reason: "Synthetic retained history",
          rejection: "Fixture rejected",
          createdAt: old,
          revision: 0,
          status: "Rejected",
        });
        for (let n = 0; n < 2; n++) {
          const oid = `retained-observation-${entity}-${n}`,
            eid = `retained-execution-${entity}-${n}`;
          add("observations", oid, entity, {
            ...observation,
            id: oid,
            observedAt: old,
          });
          add("executions", eid, entity, {
            id: eid,
            proposalId,
            module: "repricer",
            entityId: entity,
            action: "price",
            before: 10000,
            after: 9900,
            status: "Rejected",
            reason: "Synthetic retained history; no price applied",
            createdAt: old,
            actor: "Synthetic fixture",
          });
        }
      }
      ok(await service.from("automation_v3_records").insert(retained));
    }
    check(
      "Two actual managed Auth users, separate populated tenants, production session predicate and namespaced R3 activation",
    );
    const dir = await mkdtemp(path.resolve(".testdata/r335-managed-app-"));
    const app = createApp(new FixtureStore(path.join(dir, "workspace.json")));
    app.use(express.static(path.resolve("dist")));
    app.get(/^(?!\/api\/).*/, (_req, res) =>
      res.sendFile(path.resolve("dist/index.html")),
    );
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((r) => server!.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    vi.stubEnv("APP_URL", base);
    const request = async (
      route: string,
      cookie = "",
      body?: unknown,
      tenant?: string,
      actor?: string,
    ) => {
      const started = performance.now();
      const response = await fetch(base + route, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
          ...(tenant ? { "X-Tenant-ID": tenant } : {}),
          ...(actor ? { "X-Expected-Actor": actor } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      (evidence.timings as unknown[]).push({
        route: route.split("?")[0],
        ms: performance.now() - started,
        status: response.status,
        bytes: Buffer.byteLength(text),
      });
      return {
        status: response.status,
        data: JSON.parse(text),
        cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
        headers: response.headers,
      };
    };
    phase = "real application sign-in and session refresh";
    expect(
      (
        await request("/api/auth/login", "", {
          email: users[0].email,
          password: "invalid",
        })
      ).status,
    ).toBe(401);
    const loginA = await request("/api/auth/login", "", {
      email: users[0].email,
      password: users[0].password,
    });
    const loginB = await request("/api/auth/login", "", {
      email: users[1].email,
      password: users[1].password,
    });
    expect(loginA.status).toBe(200);
    expect(loginB.status).toBe(200);
    expect(loginA.headers.get("set-cookie")?.includes("HttpOnly")).toBe(true);
    const tokens = parseSession(loginA.cookie, encryption)!;
    const nearExpiry =
      "ledgerboard_session=" +
      encodeURIComponent(
        encryptToken(JSON.stringify({ ...tokens, expires_at: 0 }), encryption),
      );
    const refreshed = await request(
      "/api/live/workspace",
      nearExpiry,
      undefined,
      users[0].tenant,
    );
    expect(refreshed.status).toBe(200);
    expect(Boolean(refreshed.cookie)).toBe(true);
    const cookieA = refreshed.cookie;
    const cookieB = loginB.cookie;
    check(
      "Actual password sign-in/invalid credentials, encrypted HttpOnly server cookie and managed refresh via server expiry path",
    );
    phase = "managed PostgREST RLS and application isolation";
    const clientA = createClient(url, publicKey, {
      global: {
        headers: {
          Authorization: `Bearer ${parseSession(cookieA, encryption)!.access_token}`,
        },
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const foreign = await clientA
      .from("products")
      .select("id")
      .eq("tenant_id", users[1].tenant);
    expect(foreign.error).toBeNull();
    expect(foreign.data?.length).toBe(0);
    expect(
      (
        await clientA.rpc("automation_v3_bootstrap", {
          p_tenant: users[0].tenant,
          p_actor: users[0].id,
        })
      ).error !== null,
    ).toBe(true);
    const privateRead = await fetch(
      url + "/rest/v1/credentials?select=tenant_id",
      {
        headers: {
          apikey: publicKey,
          Authorization: `Bearer ${tokens.access_token}`,
          "Accept-Profile": schema + "_private",
        },
      },
    );
    expect(privateRead.status >= 400).toBe(true);
    expect(
      (
        await request(
          "/api/live/workspace",
          cookieA,
          undefined,
          users[1].tenant,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request(
          "/api/live/workspace",
          cookieA,
          undefined,
          users[0].tenant,
          users[1].id,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await request(
          "/api/live/automation/v3/details?ids=" +
            encodeURIComponent('["only-B"]'),
          cookieA,
          undefined,
          users[0].tenant,
        )
      ).status >= 400,
    ).toBe(true);
    const [wa, wb] = await Promise.all(
      users.map((u, i) =>
        request(
          "/api/live/workspace",
          i ? cookieB : cookieA,
          undefined,
          u.tenant,
        ),
      ),
    );
    expect(wa.status).toBe(200);
    expect(wb.status).toBe(200);
    expect(wa.data.tenantId !== wb.data.tenantId).toBe(true);
    expect(wa.data.products.length).toBe(101);
    expect(wb.data.products.length).toBe(101);
    check(
      "Actual managed JWT/RLS foreign rows denied; service-only RPC and private schema denied; tenant/actor/foreign listing substitution rejected; concurrent independent loads",
    );
    const workspace = async () =>
      (
        await request(
          "/api/live/workspace",
          cookieA,
          undefined,
          users[0].tenant,
        )
      ).data as Workspace;
    const historyPath =
      "/api/live/automation/v3/history?kind=observations&limit=1&entity=audit-0";
    const firstHistory = await request(
      historyPath,
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(firstHistory.status).toBe(200);
    expect(firstHistory.data.items.length).toBe(1);
    const secondHistory = await request(
      historyPath + "&before=" + firstHistory.data.nextCursor,
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(secondHistory.status).toBe(200);
    expect(
      secondHistory.data.items[0].id === firstHistory.data.items[0].id,
    ).toBe(false);
    const foreignCursor = await request(
      historyPath + "&before=" + firstHistory.data.nextCursor,
      cookieB,
      undefined,
      users[1].tenant,
    );
    expect(foreignCursor.status).toBe(200);
    expect(
      foreignCursor.data.items.every(
        (r: { data: { binding: { tenantId: string } } }) =>
          r.data.binding.tenantId === users[1].tenant,
      ),
    ).toBe(true);
    check(
      "Six retained rows per modeled listing; bounded history pages distinct and foreign cursor cannot expose another tenant",
    );
    const envelope = async (
      action: Record<string, unknown>,
      ids = ["audit-0"],
    ) => {
      const v = (await workspace()).automationV3!;
      return {
        eventId: randomUUID(),
        generation: v.generation,
        configVersion: v.configVersion,
        listingVersions: ids.map((productId) => ({
          productId,
          version: v.listingVersions[productId],
        })),
        action,
      };
    };
    const prepare = (p: unknown) =>
      request(
        "/api/live/automation/v3/operations/prepare",
        cookieA,
        { payload: p, offers: false },
        users[0].tenant,
      );
    const resume = (id: string, cookie = cookieA, tenant = users[0].tenant) =>
      request(
        `/api/live/automation/v3/operations/${id}/resume`,
        cookie,
        {},
        tenant,
      );
    const save = async (action: Record<string, unknown>, ids?: string[]) => {
      const p = await envelope(action, ids);
      expect((await prepare(p)).status).toBe(200);
      const r = await resume(p.eventId);
      expect(r.status).toBe(200);
      return r.data as AutomationReceipt;
    };
    phase = "durable receipts, replay, conflict and cancellation";
    const p = await envelope({
      type: "pauseListings",
      productIds: ["audit-0"],
    });
    // Bounded edits deliberately omit generation, exactly as the application.
    const bounded = ({ generation: _generation, ...rest }: typeof p) => rest;
    expect((await prepare(bounded(p))).status).toBe(200);
    const committed = await resume(p.eventId);
    expect(committed.status).toBe(200);
    const replay = await resume(p.eventId);
    expect(replay.status).toBe(200);
    expect(replay.data.generation).toBe(committed.data.generation);
    const bVersion = wb.data.automationV3.listingVersions["audit-6"];
    const race1 = await envelope(
      { type: "pauseListings", productIds: ["audit-6"] },
      ["audit-6"],
    );
    const race2 = { ...race1, eventId: randomUUID() };
    expect((await prepare(bounded(race1))).status).toBe(200);
    expect((await prepare(bounded(race2))).status).toBe(200);
    const raced = await Promise.all([
      resume(race1.eventId),
      resume(race2.eventId),
    ]);
    expect(raced.map((r) => r.status).sort()).toEqual([200, 409]);
    const currentB = await request(
      "/api/live/workspace",
      cookieB,
      undefined,
      users[1].tenant,
    );
    expect(currentB.data.automationV3.listingVersions["audit-6"]).toBe(
      bVersion,
    );
    const replayed = await Promise.all([resume(p.eventId), resume(p.eventId)]);
    expect(replayed.map((r) => r.status)).toEqual([200, 200]);
    expect(
      replayed.every((r) => r.data.generation === committed.data.generation),
    ).toBe(true);
    expect(
      ok(
        await service
          .from("automation_v3_receipts")
          .select("id")
          .eq("tenant_id", users[0].tenant)
          .eq("id", p.eventId),
      )?.length,
    ).toBe(1);
    const foreignReceipt = await request(
      `/api/live/automation/v3/operations/${p.eventId}`,
      cookieB,
      undefined,
      users[1].tenant,
    );
    expect(foreignReceipt.data.status).toBe("missing");
    expect(foreignReceipt.data.receipt).toBeUndefined();
    const cancelled = await envelope(
      { type: "pauseListings", productIds: ["audit-1"] },
      ["audit-1"],
    );
    expect((await prepare(bounded(cancelled))).status).toBe(200);
    expect(
      (
        await request(
          `/api/live/automation/v3/operations/${cancelled.eventId}/cancel`,
          cookieA,
          {},
          users[0].tenant,
        )
      ).status,
    ).toBe(200);
    expect((await resume(cancelled.eventId)).status >= 400).toBe(true);
    const expired = await envelope(
      { type: "pauseListings", productIds: ["audit-2"] },
      ["audit-2"],
    );
    expect((await prepare(bounded(expired))).status).toBe(200);
    ok(
      await service
        .from("automation_v325_operations")
        .update({ expires_at: "2000-01-01T00:00:00Z" })
        .eq("tenant_id", users[0].tenant)
        .eq("id", expired.eventId),
    );
    expect((await resume(expired.eventId)).status >= 400).toBe(true);
    check(
      "Durable prepared write/replay produces same generation; foreign receipt denied; cancelled/expired writers rejected",
    );
    phase = "recommendations and approval-time guards";
    await save(
      {
        type: "controls",
        module: "repricer",
        control: {
          ...(await workspace()).automation!.repricer,
          mode: "Manual approval",
        },
        confirm: true,
      },
      [],
    );
    const generated = await save(
      { type: "run", module: "repricer", productIds: ["audit-3"] },
      ["audit-3"],
    );
    const proposal = generated.changes.find(
      (c) =>
        c.kind === "proposals" &&
        !c.deleted &&
        (c.data as { status: string }).status === "Recommended",
    )!;
    expect(Boolean(proposal)).toBe(true);
    await save(
      {
        type: "protection",
        scope: { kind: "SKU", value: "AUDIT-3" },
        protected: true,
      },
      [],
    );
    const stale = await envelope(
      { type: "approve", proposalIds: [proposal.id], confirm: true },
      ["audit-3"],
    );
    const approved = await prepare(stale);
    expect(approved.status).toBe(200);
    const approvalsBefore = ok(
      await service
        .from("automation_v3_records")
        .select("id")
        .eq("tenant_id", users[0].tenant)
        .eq("kind", "approvals"),
    );
    const staleResult = await resume(stale.eventId);
    expect(staleResult.status).toBe(409);
    expect(staleResult.data.error).toBe(
      "Proposal changed or is stale; regenerate recommendations",
    );
    expect(
      ok(
        await service
          .from("automation_v3_records")
          .select("id")
          .eq("tenant_id", users[0].tenant)
          .eq("kind", "approvals"),
      ),
    ).toEqual(approvalsBefore);
    const fresh = await save(
      { type: "run", module: "repricer", productIds: ["audit-5"] },
      ["audit-5"],
    );
    const freshProposal = fresh.changes.find(
      (c) =>
        c.kind === "proposals" &&
        !c.deleted &&
        (c.data as { status: string }).status === "Recommended",
    )!;
    expect(Boolean(freshProposal)).toBe(true);
    const approvalReceipt = await save(
      { type: "approve", proposalIds: [freshProposal.id], confirm: true },
      ["audit-5"],
    );
    expect(
      approvalReceipt.changes.some((c) => c.kind === "approvals" && !c.deleted),
    ).toBe(true);
    expect(
      approvalReceipt.changes.some(
        (c) =>
          c.kind === "executions" &&
          !c.deleted &&
          (c.data as { status: string }).status === "Rejected",
      ),
    ).toBe(true);
    expect(
      JSON.stringify(approvalReceipt).includes("Applied (simulation)"),
    ).toBe(false);
    check(
      "Real recommendation creation; changed protection invalidates approval; provider execution remains blocked",
    );
    phase = "R33 authenticated jobs and restricted SQL capability";
    const endpoint = "/api/live/automation/v3/jobs";
    const jobBody = {
      key: randomUUID(),
      productIds: Array.from({ length: 30 }, (_, i) => "audit-" + (i + 10)),
      semantics: "independent_batches",
    };
    const submitted = await request(
      endpoint,
      cookieA,
      jobBody,
      users[0].tenant,
      users[0].id,
    );
    expect(submitted.status).toBe(201);
    const job = submitted.data;
    expect(
      (await request(endpoint, cookieA, jobBody, users[0].tenant, users[0].id))
        .data.id,
    ).toBe(job.id);
    expect(
      (
        await request(
          endpoint,
          cookieA,
          { ...jobBody, tenantId: users[1].tenant },
          users[0].tenant,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          endpoint + "/" + job.id,
          cookieB,
          undefined,
          users[1].tenant,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await request(
          endpoint + "/" + job.id + "/cancel",
          cookieB,
          {},
          users[1].tenant,
        )
      ).status,
    ).toBe(409);
    expect(
      (await clientA.from("recommendation_jobs").select("id")).error,
    ).not.toBeNull();
    expect(
      (
        await clientA.rpc("recommendation_job_status", {
          p_tenant: users[1].tenant,
          p_actor: users[0].id,
          p_id: job.id,
        })
      ).error,
    ).not.toBeNull();
    const other = await request(
      endpoint,
      cookieB,
      {
        key: randomUUID(),
        productIds: ["audit-10"],
        semantics: "independent_batches",
      },
      users[1].tenant,
    );
    expect(other.status).toBe(201);
    const workerRpc: Rpc = async <T>(
      name: string,
      args: Record<string, unknown>,
    ) => {
      const statement = rpcSql(name, args)
        .replace("select ", "select ")
        .replaceAll("private.", schema + "_private.")
        .replace(/;$/, "");
      // The Management transport is owner-authorized; actual worker execution
      // switches to the capability role in this one transaction-local statement.
      const query =
        "with capability as materialized (select set_config('role','sellerpiece_recommendation_worker',true) as role) " +
        statement +
        " from capability where capability.role='sellerpiece_recommendation_worker';";
      const file = ".testdata/r335-secrets/worker-rpc.sql";
      await writeFile(file, query);
      const raw = execFileSync(
        "cmd.exe",
        [
          "/d",
          "/s",
          "/c",
          `npx supabase db query --linked --project-ref ${lab} --file ${file} --output json --agent no`,
        ],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        },
      );
      const rows = JSON.parse(raw) as { to_jsonb: T }[];
      return rows[0]?.to_jsonb ?? (null as T);
    };
    // Independent tenant gets a scheduling turn before A's second checkpoint.
    const turnA = await processRecommendationChunk(workerRpc, randomUUID());
    expect(turnA?.processed).toBe(25);
    const turnB = await processRecommendationChunk(workerRpc, randomUUID());
    expect(turnB?.id).toBe(other.data.id);
    expect(turnB?.state).toBe("completed");
    const turnA2 = await processRecommendationChunk(workerRpc, randomUUID());
    expect(turnA2?.id).toBe(job.id);
    expect(turnA2?.state).toBe("completed");
    const finished = await request(
      endpoint + "/" + job.id,
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(finished.data.processed).toBe(30);
    expect(finished.data.checkpointCount).toBe(2);
    const results = await request(
      endpoint + "/" + job.id + "/results?checkpoint=0",
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(results.status).toBe(200);
    expect(
      results.data.receipt.changes.filter(
        (c: { kind: string }) => c.kind === "proposals",
      ),
    ).toHaveLength(25);
    phase = "R335 current review and explicit regeneration";
    const inspected = await request(
      endpoint + "/" + job.id + "/review?checkpoint=0",
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(inspected.status).toBe(200);
    expect(
      inspected.data.rows.every(
        (r: { assessment: string }) => r.assessment === "stale",
      ),
    ).toBe(true);
    const regenerate = {
      checkpoint: 0,
      proposalId: inspected.data.rows[0].savedProposalId,
      eventId: randomUUID(),
    };
    const regenerated = await request(
      endpoint + "/" + job.id + "/regenerate",
      cookieA,
      regenerate,
      users[0].tenant,
      users[0].id,
    );
    expect(regenerated.status).toBe(200);
    expect(
      (
        await request(
          endpoint + "/" + job.id + "/regenerate",
          cookieA,
          regenerate,
          users[0].tenant,
          users[0].id,
        )
      ).data,
    ).toEqual(regenerated.data);
    expect(
      (
        await request(
          endpoint + "/" + job.id + "/review?checkpoint=0",
          cookieB,
          undefined,
          users[1].tenant,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await request(
          endpoint + "/" + job.id + "/regenerate",
          cookieB,
          regenerate,
          users[1].tenant,
          users[1].id,
        )
      ).status,
    ).toBe(409);
    const operations = await request(
      endpoint + "/operations",
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(operations.status).toBe(200);
    expect(operations.data.durable.completed).toBe(1);
    expect(operations.data.processLocal.scope).toBe("process_local");
    check(
      "R335 real authenticated current/stale review, explicit single-listing regeneration, stable response replay, foreign review/regeneration denial and scoped durable/process-local operations",
    );
    phase = "R335 managed resident future retry and fresh tenant fairness";
    const retry = await request(
      endpoint,
      cookieA,
      {
        key: randomUUID(),
        productIds: ["audit-60"],
        semantics: "independent_batches",
      },
      users[0].tenant,
      users[0].id,
    );
    expect(retry.status).toBe(201);
    const lease = await workerRpc<{
      tenant: string;
      id: string;
      owner: string;
      fence: number;
    }>("private.recommendation_job_claim", { p_owner: randomUUID() });
    await workerRpc("private.recommendation_job_fail", {
      p_tenant: lease.tenant,
      p_id: lease.id,
      p_owner: lease.owner,
      p_fence: lease.fence,
      p_failure: "transient",
    });
    ok(
      await service
        .from("recommendation_jobs")
        .update({ next_attempt: new Date(Date.now() + 3600000).toISOString() })
        .eq("tenant_id", users[0].tenant)
        .eq("id", retry.data.id),
    );
    const freshJob = await request(
      endpoint,
      cookieB,
      {
        key: randomUUID(),
        productIds: ["audit-60"],
        semantics: "independent_batches",
      },
      users[1].tenant,
      users[1].id,
    );
    expect(freshJob.status).toBe(201);
    const shutdown = new AbortController(),
      done: string[] = [];
    let armRetry: Promise<void> | undefined;
    const resident = await runResidentLoop(
      (owner, signal) => processRecommendationChunk(workerRpc, owner, signal),
      randomUUID(),
      shutdown.signal,
      { idleMinMs: 500, idleMaxMs: 2000, maxRuntimeMs: 90000 },
      {
        emit: (e) => {
          // Arm only after observed idle; Management transport latency cannot
          // accidentally consume the injected future retry window.
          if (
            e.event === "resident_idle" &&
            done.includes(freshJob.data.id) &&
            !armRetry
          ) {
            armRetry = (async () => {
              ok(
                await service
                  .from("recommendation_jobs")
                  .update({
                    next_attempt: new Date(Date.now() + 3000).toISOString(),
                  })
                  .eq("tenant_id", users[0].tenant)
                  .eq("id", retry.data.id),
              );
            })();
            armRetry.catch(() => shutdown.abort());
          }
          if (e.event === "resident_turn" && e.state === "completed") {
            done.push(e.jobId!);
            if (done.length === 2) shutdown.abort();
          }
        },
      },
    );
    await armRetry;
    expect(done).toEqual([freshJob.data.id, retry.data.id]);
    expect(resident.idlePolls).toBeGreaterThan(0);
    evidence.residentManaged = {
      transport:
        "Owner Management transport with transaction-local restricted SQL role; not hosted/dedicated psql login",
      futureRetryWithoutReinvocation: true,
      freshTenantFirst: true,
      ...resident,
    };
    check(
      "R335 resident loop discovers a managed future-due retry while idle and serves fresh independent tenant first; checkpoints remain restricted-role commits",
    );
    phase = "managed retained identity and results";
    ok(
      await service
        .from("recommendation_jobs")
        .update({ updated_at: "2026-01-01T00:00:00Z" })
        .eq("tenant_id", users[0].tenant)
        .eq("id", job.id),
    );
    const archived = await request(
      endpoint + "/maintenance",
      cookieA,
      {},
      users[0].tenant,
      users[0].id,
    );
    expect(archived.status).toBe(200);
    expect(archived.data.archived).toBe(1);
    expect(
      (await request(endpoint, cookieA, jobBody, users[0].tenant, users[0].id))
        .data.id,
    ).toBe(job.id);
    expect(
      (
        await request(
          endpoint + "/" + job.id,
          cookieA,
          undefined,
          users[0].tenant,
        )
      ).data.processed,
    ).toBe(30);
    expect(
      (
        await request(
          endpoint + "/" + job.id + "/results?checkpoint=0",
          cookieA,
          undefined,
          users[0].tenant,
        )
      ).data,
    ).toEqual(results.data);
    expect(
      (
        await request(
          endpoint + "/" + job.id + "/results?checkpoint=0",
          cookieB,
          undefined,
          users[1].tenant,
        )
      ).status,
    ).toBe(409);
    check(
      "Managed pruned metadata retains original submission identity, terminal progress and identical checkpoint results; foreign archived results denied",
    );
    const cancelJob = await request(
      endpoint,
      cookieA,
      { ...jobBody, key: randomUUID() },
      users[0].tenant,
    );
    expect(
      (
        await request(
          endpoint + "/" + cancelJob.data.id + "/cancel",
          cookieA,
          {},
          users[0].tenant,
        )
      ).data.state,
    ).toBe("cancelled");
    expect(
      await processRecommendationChunk(workerRpc, randomUUID()),
    ).toBeNull();
    check(
      "R33 real authenticated submit/status/results/cancel, stable duplicate key, direct REST/RPC denial, two populated tenant turns, restricted SQL worker commits and two durable checkpoints",
    );
    phase =
      "built browser with actual server cookies, recovery and independent stop";
    const context = await browser.newContext();
    await context.route("**/*", (r) =>
      new URL(r.request().url()).origin === base ? r.continue() : r.abort(),
    );
    const parsed = decodeURIComponent(cookieA.split("=").slice(1).join("="));
    await context.addCookies([
      {
        name: "ledgerboard_session",
        value: encodeURIComponent(parsed),
        url: base + "/api",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const pending = await envelope(
      { type: "pauseListings", productIds: ["audit-4"] },
      ["audit-4"],
    );
    expect((await prepare(bounded(pending))).status).toBe(200);
    await page.goto(base + "/app#Repricer");
    await page.getByRole("button", { name: "Products", exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Background jobs", exact: true })
      .click();
    await page
      .getByRole("button", { name: "View saved results", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", {
        name: "Check current recommendations",
        exact: true,
      })
      .click();
    await page
      .getByRole("region", { name: "Current recommendation review" })
      .waitFor();
    await page
      .getByRole("button", { name: "Inspect queue operations", exact: true })
      .click();
    await page.getByRole("region", { name: "Queue operations" }).waitFor();
    check(
      "R335 built browser uses actual managed sessions for saved-result review and scoped queue diagnostics",
    );
    await page.getByRole("button", { name: "Products", exact: true }).click();
    const state = await workspace();
    expect(
      state.automation!.assignments.find((a) => a.productId === "audit-4")!
        .enabled,
    ).toBe(false);
    const tab = await context.newPage();
    await tab.goto(base + "/app#Repricer");
    await tab.getByRole("button", { name: "Products", exact: true }).waitFor();
    await page.getByRole("button", { name: "Products", exact: true }).click();
    let lostEvent = "";
    let lost!: () => void;
    const responseLost = new Promise<void>((r) => {
      lost = r;
    });
    await page.route(
      "**/api/live/automation/v3/operations/*/resume",
      async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        lostEvent = new URL(route.request().url()).pathname.split("/").at(-2)!;
        await route.abort("failed");
        lost();
      },
      { times: 1 },
    );
    await page
      .getByRole("button", { name: "Pause product", exact: true })
      .first()
      .click();
    await responseLost;
    await page.reload();
    await page.getByRole("button", { name: "Products", exact: true }).waitFor();
    expect(
      ok(
        await service
          .from("automation_v3_receipts")
          .select("id")
          .eq("tenant_id", users[0].tenant)
          .eq("id", lostEvent),
      )?.length,
    ).toBe(1);
    check(
      "Managed simultaneous same-SKU CAS has one winner, independent tenant unchanged, concurrent replay one receipt; browser loses committed response and reloads without duplicate",
    );
    const stopped = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
        "/api/live/automation/v3/operations/emergency-stop",
    );
    await page
      .getByRole("button", { name: "Emergency stop all", exact: true })
      .click();
    expect((await stopped).status()).toBe(200);
    expect((await workspace()).automation!.repricer.emergencyStop).toBe(true);
    await page.reload();
    await page.getByRole("button", { name: "Products", exact: true }).waitFor();
    await context.close();
    check(
      "Built application uses real managed sessions in two tabs; discovers/resumes server-pending operation on load, reloads and independently stops",
    );
    phase = "logout and revoked sessions";
    expect((await request("/api/auth/logout", cookieA, {})).status).toBe(200);
    const revoked = await request(
      "/api/live/workspace",
      cookieA,
      undefined,
      users[0].tenant,
    );
    expect(revoked.status === 401 || revoked.status === 403).toBe(true);
    const revokedRest = await clientA
      .from("products")
      .select("id")
      .eq("tenant_id", users[0].tenant);
    expect(revokedRest.error !== null || revokedRest.data?.length === 0).toBe(
      true,
    );
    expect(
      (
        await request(
          "/api/live/workspace",
          nearExpiry,
          undefined,
          users[0].tenant,
        )
      ).status,
    ).toBe(401);
    await request("/api/auth/logout", cookieB, {});
    check(
      "Real logout revokes managed session; still-issued JWT cannot read application/tenant rows; old refresh cookie fails closed",
    );
    evidence.status = "passed";
    evidence.limits = [
      "Local app server to managed services, not hosted server or production capacity",
      "Forced server-cookie expiry exercises actual refresh; JWT wall-clock expiry not waited out",
      "Namespace remap and omitted global signup trigger; account provisioning explicit",
      "Synthetic fixtures, no Amazon or PPC provider calls",
      "Only 100-listing managed workload; local scale comparison is separate",
    ];
  } catch (error) {
    evidence.status = "failed";
    evidence.failedPhase = phase;
    evidence.error = (error as Error).message.replace(
      /eyJ[\w.-]+|sb_(?:secret|publishable)_[\w-]+/g,
      "[redacted]",
    );
    throw error;
  } finally {
    evidence.managedRequests = calls;
    await browser.close();
    if (server) await new Promise<void>((r) => server!.close(() => r()));
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    await mkdir("reports", { recursive: true });
    await writeFile(
      `reports/r335-managed-${process.env.R335_CLOUD_RUN ?? "trial"}.json`,
      JSON.stringify(evidence, null, 2) + "\n",
    );
  }
});
