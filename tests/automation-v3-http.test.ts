import { afterAll, beforeAll, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFile } from "node:fs/promises";
const state = vi.hoisted(() => ({ role: "owner", rpc: vi.fn() }));
vi.mock("../server/supabase", async () => {
  const real =
    await vi.importActual<typeof import("../server/supabase")>(
      "../server/supabase",
    );
  return {
    ...real,
    authenticate: async () => ({
      tenantId: "11111111-1111-4111-8111-111111111111",
      userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      role: state.role,
      client: {},
    }),
    serviceClient: () => ({ rpc: state.rpc }),
  };
});
import { liveRouter } from "../server/live";
import { r3Application } from "./fixtures/r3-application";
import { processRecommendationChunk } from "../server/recommendation-worker";
let persisted: Awaited<ReturnType<typeof r3Application>>;
beforeAll(async () => {
  persisted = await r3Application();
}, 30000);
afterAll(async () => {
  await persisted?.db.close();
});
let server: Server, url: string;
const original = {
  APP_MODE: process.env.APP_MODE,
  SELLERPIECE_R3_ENABLED: process.env.SELLERPIECE_R3_ENABLED,
};
beforeAll(async () => {
  process.env.APP_MODE = "live";
  const app = express();
  app.use(express.json());
  app.use("/api/live", liveRouter);
  app.use(
    (
      error: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(error.status ?? 400).json({ error: error.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  for (const [k, v] of Object.entries(original)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
const body = {
  eventId: "33333333-3333-4333-8333-333333333333",
  configVersion: 1,
  listingVersions: [{ productId: "audit-0", version: 1 }],
  action: { type: "pauseListings", productIds: ["audit-0"] },
};
const send = (input: unknown = body, origin?: string) =>
  fetch(url + "/api/live/automation/v3/actions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(input),
  });
it("gates durable jobs off by default and derives submission/status/cancel scope from the session", async () => {
  const endpoint = url + "/api/live/automation/v3/jobs";
  process.env.SELLERPIECE_R3_ENABLED = "true";
  delete process.env.SELLERPIECE_R33_ENABLED;
  expect((await fetch(endpoint)).status).toBe(404);
  await persisted.db.exec(
    await readFile(
      "supabase/migrations/20261027074907_automation_r33_recommendation_jobs.sql",
      "utf8",
    ),
  );
  for (const file of [
    "20261027083913_automation_r33_retry_policy_guard.sql",
    "20261027085251_automation_r33_retained_job_receipts.sql",
  ])
    await persisted.db.exec(
      await readFile("supabase/migrations/" + file, "utf8"),
    );
  process.env.SELLERPIECE_R33_ENABLED = "true";
  state.role = "owner";
  state.rpc.mockImplementation(
    async (name: string, args: Record<string, unknown>) => ({
      data: await persisted.rpc(name, args),
      error: null,
    }),
  );
  const post = (suffix: string, input: unknown) =>
    fetch(endpoint + suffix, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Expected-Actor": persisted.user,
      },
      body: JSON.stringify(input),
    });
  const input = {
    key: crypto.randomUUID(),
    productIds: ["audit-0"],
    semantics: "independent_batches",
  };
  expect((await post("", { ...input, tenantId: "foreign" })).status).toBe(400);
  const created = await post("", input);
  expect(created.status).toBe(201);
  const job = await created.json();
  expect(job.state).toBe("queued");
  expect((await (await fetch(endpoint + "/" + job.id)).json()).id).toBe(job.id);
  state.role = "viewer";
  expect((await post("/" + job.id + "/cancel", {})).status).toBe(403);
  state.role = "owner";
  expect((await (await post("/" + job.id + "/cancel", {})).json()).state).toBe(
    "cancelled",
  );
  await persisted.db.exec(
    await readFile(
      "supabase/migrations/20261027135757_automation_r335_operations.sql",
      "utf8",
    ),
  );
  const operations = await fetch(endpoint + "/operations");
  expect(operations.status).toBe(200);
  expect((await operations.json()).durable.cancelled).toBe(1);
  expect((await fetch(endpoint + "/operations?tenantId=foreign")).status).toBe(
    400,
  );
  expect(
    (await post("/maintenance", { arbitraryTable: "products" })).status,
  ).toBe(400);
  state.role = "viewer";
  expect((await post("/maintenance", {})).status).toBe(403);
  state.role = "owner";
  expect((await post("/maintenance", {})).status).toBe(200);
  await persisted.db.exec("begin");
  try {
    const complete = await (
      await post("", { ...input, key: crypto.randomUUID() })
    ).json();
    await processRecommendationChunk(persisted.rpc, crypto.randomUUID());
    const saved = await (
      await fetch(endpoint + "/" + complete.id + "/results?checkpoint=0")
    ).json();
    const proposalId = saved.receipt.changes.find(
      (c: { kind: string }) => c.kind === "proposals",
    ).data.id;
    expect(
      (await fetch(endpoint + "/" + complete.id + "/review?checkpoint=0"))
        .status,
    ).toBe(200);
    const regenerate = {
      checkpoint: 0,
      proposalId,
      eventId: crypto.randomUUID(),
    };
    state.role = "viewer";
    expect(
      (await post("/" + complete.id + "/regenerate", regenerate)).status,
    ).toBe(403);
    state.role = "owner";
    expect(
      (
        await post("/" + complete.id + "/regenerate", {
          ...regenerate,
          tenantId: "foreign",
        })
      ).status,
    ).toBe(400);
    expect(
      (await post("/" + complete.id + "/regenerate", regenerate)).status,
    ).toBe(200);
  } finally {
    state.role = "owner";
    await persisted.db.exec("rollback");
  }
  delete process.env.SELLERPIECE_R33_ENABLED;
});
it("prepares, discovers, resumes and cancels durable requests without exposing bodies", async () => {
  await persisted.db.exec("begin");
  try {
    process.env.SELLERPIECE_R3_ENABLED = "true";
    state.role = "owner";
    state.rpc.mockImplementation(
      async (name: string, args: Record<string, unknown>) => ({
        data: await persisted.rpc(name, args),
        error: null,
      }),
    );
    const op = { ...body, eventId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" };
    const endpoint = url + "/api/live/automation/v3/operations";
    const post = (path: string, data: unknown = {}, actor = persisted.user) =>
      fetch(endpoint + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Actor": actor,
        },
        body: JSON.stringify(data),
      });
    const prepared = await post("/prepare", { payload: op, offers: false });
    expect(prepared.status).toBe(200);
    expect((await prepared.json()).payload).toBeUndefined();
    expect(await (await fetch(endpoint)).json()).toEqual([
      expect.objectContaining({ eventId: op.eventId }),
    ]);
    const rejected = await post(
      "/" + op.eventId + "/resume",
      {},
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    );
    expect(rejected.status).toBe(409);
    const completed = await post("/" + op.eventId + "/resume");
    expect(completed.status).toBe(200);
    const receipt = await completed.json();
    expect(await (await post("/" + op.eventId + "/resume")).json()).toEqual(
      receipt,
    );
    expect(
      await (await post("/" + op.eventId + "/cancel")).json(),
    ).toMatchObject({ status: "completed", receipt });
    state.role = "viewer";
    state.rpc.mockClear();
    expect(
      (await post("/prepare", { payload: op, offers: false })).status,
    ).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  } finally {
    state.role = "owner";
    await persisted.db.exec("rollback");
  }
});
it("keeps the route disabled by default without making privileged requests", async () => {
  delete process.env.SELLERPIECE_R3_ENABLED;
  state.rpc.mockClear();
  expect((await send()).status).toBe(404);
  expect(state.rpc).not.toHaveBeenCalled();
});
it("uses authenticated workspace identity and the original receipt on retry", async () => {
  process.env.SELLERPIECE_R3_ENABLED = "true";
  state.role = "owner";
  state.rpc.mockResolvedValue({
    data: { version: 3, changedRows: 0, listingVersions: { "audit-0": 1 } },
    error: null,
  });
  expect((await send()).status).toBe(200);
  expect(state.rpc).toHaveBeenLastCalledWith(
    "automation_v3_replay",
    expect.objectContaining({
      p_tenant: "11111111-1111-4111-8111-111111111111",
      p_actor: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      p_event: body.eventId,
    }),
  );
  expect((await send({ ...body, tenantId: "foreign" })).status).toBe(400);
});
it("denies viewer writes and cross-origin requests before privileged RPCs", async () => {
  state.rpc.mockClear();
  state.role = "viewer";
  expect((await send()).status).toBe(403);
  expect(state.rpc).not.toHaveBeenCalled();
  state.role = "owner";
  expect((await send(body, "https://unrelated.example")).status).toBe(403);
  expect(state.rpc).not.toHaveBeenCalled();
});
it("validates cursor history and derives read identity for viewers", async () => {
  process.env.SELLERPIECE_R3_ENABLED = "true";
  state.role = "viewer";
  state.rpc.mockClear();
  state.rpc.mockResolvedValue({
    data: { items: [], nextCursor: null, configVersion: 1 },
    error: null,
  });
  const result = await fetch(
    url +
      "/api/live/automation/v3/history?kind=executions&entity=audit-0&limit=25",
  );
  expect(result.status).toBe(200);
  expect(state.rpc).toHaveBeenLastCalledWith(
    "automation_v3_page",
    expect.objectContaining({
      p_tenant: "11111111-1111-4111-8111-111111111111",
      p_actor: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      p_entity: "audit-0",
      p_limit: 25,
    }),
  );
  state.rpc.mockClear();
  expect(
    (
      await fetch(
        url + "/api/live/automation/v3/history?kind=executions&limit=101",
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await fetch(
        url + "/api/live/automation/v3/history?kind=executions&before=-1",
      )
    ).status,
  ).toBe(400);
  expect(state.rpc).not.toHaveBeenCalled();
  state.role = "owner";
});
it("persists a critical action through the actual live router and replays its original receipt", async () => {
  process.env.SELLERPIECE_R3_ENABLED = "true";
  state.role = "owner";
  state.rpc.mockImplementation(
    async (name: string, args: Record<string, unknown>) => ({
      data: await persisted.rpc(name, args),
      error: null,
    }),
  );
  const w = await persisted.workspace(),
    v = w.automationV3;
  const input = {
    eventId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    generation: v.generation,
    configVersion: v.configVersion,
    listingVersions: [],
    action: { type: "stop" },
  };
  const first = await send(input);
  expect(first.status).toBe(200);
  const receipt = await first.json();
  expect((await persisted.workspace()).automation.repricer.emergencyStop).toBe(
    true,
  );
  expect(await (await send(input)).json()).toEqual(receipt);
  expect(
    (await persisted.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(1);
});

it("stops independently of pending recovery and invalidates older prepared input", async () => {
  const f = await r3Application();
  try {
    process.env.SELLERPIECE_R3_ENABLED = "true";
    state.role = "owner";
    state.rpc.mockImplementation(
      async (name: string, args: Record<string, unknown>) => ({
        data: await f.rpc(name, args),
        error: null,
      }),
    );
    await f.rpc("automation_v325_prepare", {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_event: body.eventId,
      p_payload: body,
      p_offers: false,
    });
    const endpoint = url + "/api/live/automation/v3/operations";
    const response = await fetch(endpoint + "/emergency-stop", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Expected-Actor": f.user,
      },
      body: JSON.stringify({ eventId: "ffffffff-ffff-4fff-8fff-ffffffffffff" }),
    });
    expect(response.status).toBe(200);
    expect((await f.workspace()).automation.repricer.emergencyStop).toBe(true);
    const resumed = await fetch(endpoint + "/" + body.eventId + "/resume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(resumed.status).toBe(409);
    expect((await f.workspace()).automation.assignments[0].enabled).toBe(true);
  } finally {
    await f.db.close();
  }
});
it("bounds lazy detail reads under authenticated identity, including viewer access", async () => {
  process.env.SELLERPIECE_R3_ENABLED = "true";
  state.role = "viewer";
  state.rpc.mockImplementation(
    async (name: string, args: Record<string, unknown>) => ({
      data: await persisted.rpc(name, args),
      error: null,
    }),
  );
  const query = new URLSearchParams({ ids: JSON.stringify(["audit-0"]) });
  const response = await fetch(
    url + "/api/live/automation/v3/details?" + query,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect((await response.json()).state.models).toHaveLength(1);
  expect(state.rpc).toHaveBeenLastCalledWith("automation_v3_details", {
    p_tenant: persisted.tenant,
    p_actor: persisted.user,
    p_products: ["audit-0"],
  });
  expect(
    (
      await fetch(
        url + "/api/live/automation/v3/details?" + query + "&tenantId=foreign",
      )
    ).status,
  ).toBe(400);
  state.rpc.mockClear();
  const oversized = new URLSearchParams({
    ids: JSON.stringify(Array.from({ length: 101 }, (_, i) => "audit-" + i)),
  });
  expect(
    (await fetch(url + "/api/live/automation/v3/details?" + oversized)).status,
  ).toBe(400);
  expect(state.rpc).not.toHaveBeenCalled();
});
