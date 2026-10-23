import { afterAll, beforeAll, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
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
