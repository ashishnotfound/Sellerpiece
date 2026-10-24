import { afterEach, expect, it, vi } from "vitest";
import { saveNormalizedEdit } from "../src/api";
import { repricerAuditFixture } from "./fixtures/repricer-audit";
afterEach(() => vi.unstubAllGlobals());
it("bounds distinct PPC listings rather than campaign count", async () => {
  const { w } = repricerAuditFixture();
  w.automationV3 = {
    generation: 1,
    configVersion: 1,
    listingVersions: { "audit-0": 1 },
  };
  w.automation!.campaigns = Array.from({ length: 101 }, (_, i) => ({
    id: `c-${i}`,
    name: "Synthetic",
    productId: "audit-0",
    marketplace: "IN",
    currency: "INR",
    budget: 100,
    state: "Active",
    type: "Sponsored Products",
    observedAt: "2026-10-13T10:00:00Z",
  }));
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  const send = vi.fn(async (_url: string, options: { body: string }) => {
    expect(JSON.parse(options.body).listingVersions).toEqual([
      { productId: "audit-0", version: 1 },
    ]);
    return Response.json({
      version: 3,
      generation: 2,
      configVersion: 1,
      listingVersions: { "audit-0": 1 },
      changes: [],
      changedRows: 0,
      config: null,
    });
  });
  vi.stubGlobal("fetch", send);
  await saveNormalizedEdit(w, { type: "run", module: "ppc" });
  expect(send).toHaveBeenCalledOnce();
});
it("reuses the original intent after two lost responses even when local versions have refreshed", async () => {
  const { w } = repricerAuditFixture();
  w.automationV3 = {
    generation: 1,
    configVersion: 1,
    listingVersions: { "audit-0": 1 },
  };
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  const bodies: unknown[] = [];
  const action = { type: "pauseListings", productIds: ["audit-0"] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options: { body: string }) => {
      bodies.push(JSON.parse(options.body));
      if (bodies.length <= 2) throw new TypeError("Lost response");
      return Response.json({
        version: 3,
        generation: 2,
        configVersion: 1,
        listingVersions: { "audit-0": 2 },
        changes: [],
        changedRows: 0,
        config: null,
      });
    }),
  );
  await expect(saveNormalizedEdit(w, action)).rejects.toThrow("Lost response");
  w.automationV3.generation = 2;
  w.automationV3.listingVersions["audit-0"] = 2;
  await saveNormalizedEdit(w, action);
  expect(bodies).toHaveLength(3);
  expect(bodies[1]).toEqual(bodies[0]);
  expect(bodies[2]).toEqual(bodies[0]);
});
