import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignupFlow, consumeSignupFlow } from "../server/signup-flow";
const previous = { ...process.env };
afterEach(() => {
  process.env = { ...previous };
  vi.unstubAllGlobals();
});
function setup() {
  process.env.SELLERPIECE_STAGING = "true";
  process.env.SUPABASE_URL = "https://cmveqcqjfhwlpcgwqhks.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
  process.env.TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  process.env.STAGING_ALLOWED_EMAILS = "owner@example.test";
  const records = new Map<string, string>();
  const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (body.p_action === "store") {
      records.set(body.p_hash, body.p_capsule);
      return Response.json(null);
    }
    const value = records.get(body.p_hash) ?? null;
    records.delete(body.p_hash);
    return Response.json(value);
  });
  vi.stubGlobal("fetch", fetcher);
  return { records, fetcher };
}
describe("durable signup-only PKCE capsules", () => {
  it("stores encrypted fresh verifiers and atomically consumes a nonce once", async () => {
    const { records } = setup();
    const flow = createSignupFlow("OWNER@example.test")!;
    await flow.persist({ "sb-test-code-verifier": "private-verifier" });
    expect([...records.keys()][0]).not.toBe(flow.reference);
    expect([...records.values()][0]).not.toContain("private-verifier");
    const results = await Promise.all([
      consumeSignupFlow(flow.reference),
      consumeSignupFlow(flow.reference),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)).toMatchObject({
      entries: { "sb-test-code-verifier": "private-verifier" },
    });
  });
  it("rejects recovery or unrelated storage entries before persistence", async () => {
    const { fetcher } = setup();
    const flow = createSignupFlow("owner@example.test")!;
    await expect(
      flow.persist({ "sb-test-code-verifier": "verifier/recovery" }),
    ).rejects.toThrow();
    await expect(flow.persist({ access_token: "secret" })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("fails closed on storage failure and disallowed admission or target", async () => {
    setup();
    vi.stubGlobal("fetch", async () =>
      Response.json({ message: "failure" }, { status: 503 }),
    );
    await expect(
      createSignupFlow("owner@example.test")!.persist({
        "sb-code-verifier": "verifier",
      }),
    ).rejects.toThrow();
    expect(() => createSignupFlow("foreign@example.test")).toThrow();
    process.env.SUPABASE_URL = "https://wrong-project.example";
    expect(() => createSignupFlow("owner@example.test")).toThrow();
    await expect(consumeSignupFlow("a".repeat(64))).rejects.toThrow();
  });
});
