import { afterEach, expect, it, vi } from "vitest";
import {
  normalizedActive,
  loadAutomationAuthority,
} from "../server/automation-authority";
const server = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../server/supabase", () => ({
  serviceClient: () => ({ rpc: server.rpc }),
}));
import type { Identity } from "../server/supabase";
const previous = process.env.SELLERPIECE_R3_ENABLED;
afterEach(() => {
  if (previous === undefined) delete process.env.SELLERPIECE_R3_ENABLED;
  else process.env.SELLERPIECE_R3_ENABLED = previous;
});
function identity(data: unknown, error: unknown = null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data, error }),
  };
  return {
    tenantId: "tenant",
    userId: "actor",
    role: "owner",
    client: { from: () => query },
  } as unknown as Identity;
}
it("supports absent schema only while disabled and fails closed on unavailable authority", async () => {
  delete process.env.SELLERPIECE_R3_ENABLED;
  await expect(
    normalizedActive(identity(null, { code: "42P01" })),
  ).resolves.toBe(false);
  await expect(
    normalizedActive(identity(null, { code: "08006" })),
  ).rejects.toThrow("could not be verified");
  await expect(normalizedActive(identity({ active: true }))).rejects.toThrow(
    "rollback explicitly",
  );
  process.env.SELLERPIECE_R3_ENABLED = "true";
  await expect(
    normalizedActive(identity(null, { code: "42P01" })),
  ).rejects.toThrow("could not be verified");
  await expect(normalizedActive(identity({ active: false }))).resolves.toBe(
    false,
  );
  await expect(normalizedActive(identity({ active: true }))).resolves.toBe(
    true,
  );
});
it("rechecks authority after a legacy read so concurrent activation cannot return the archive", async () => {
  process.env.SELLERPIECE_R3_ENABLED = "true";
  let controls = 0;
  const client = {
    from: (table: string) => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      async maybeSingle() {
        return {
          data:
            table === "automation_v3_control"
              ? { active: ++controls > 1 }
              : { data: { revision: 1 } },
          error: null,
        };
      },
    }),
  };
  server.rpc.mockResolvedValue({
    data: {
      state: { revision: 2 },
      generation: 2,
      configVersion: 1,
      listingVersions: {},
    },
    error: null,
  });
  const result = await loadAutomationAuthority({
    tenantId: "tenant",
    userId: "actor",
    role: "owner",
    client,
  } as unknown as Identity);
  expect(result.state).toEqual({ revision: 2 });
  expect(result.versions?.generation).toBe(2);
});
