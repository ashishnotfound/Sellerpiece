import { it, expect } from "vitest";
import { r3Application } from "./fixtures/r3-application";
import { seedRetainedHistories } from "./fixtures/r325-history";
import { reprice } from "../src/domain/repricer";
import type { DecisionContext } from "../server/automation-v3-actions";
it("retains representative rejected/legacy histories without changing the current R1 result", async () => {
  const f = await r3Application();
  try {
    const context = () =>
      f.rpc<DecisionContext>("automation_v3_decision_context", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_products: ["audit-0"],
        p_now: "2026-10-13T10:00:00Z",
      });
    const before = (await context()).workspace,
      expected = reprice(before, before.products[0], "2026-10-13T10:00:00Z");
    expect(await seedRetainedHistories(f)).toEqual({
      observations: 4,
      modelHistory: 2,
      proposals: 2,
      executions: 4,
    });
    const after = (await context()).workspace;
    expect(reprice(after, after.products[0], "2026-10-13T10:00:00Z")).toEqual(
      expected,
    );
    const first = await f.rpc<{ items: { id: string }[]; nextCursor: string }>(
      "automation_v3_page",
      {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_kind: "observations",
        p_limit: 1,
      },
    );
    const next = await f.rpc<{ items: { id: string }[] }>(
      "automation_v3_page",
      {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_kind: "observations",
        p_limit: 1,
        p_before: first.nextCursor,
      },
    );
    expect(first.items[0].id).not.toBe(next.items[0].id);
  } finally {
    await f.db.close();
  }
});
