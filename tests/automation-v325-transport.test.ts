import { expect, it } from "vitest";
import { createRecoveryTransport } from "../src/automation-recovery";

function harness() {
  const values = new Map<string, string>();
  let ids = 0,
    prepares = 0,
    resumes = 0,
    fail = false;
  const operations = new Map<
    string,
    { status: string; payload?: unknown; receipt?: unknown }
  >();
  const calls: { path: string; scope: unknown }[] = [];
  let tail = Promise.resolve();
  let gate: Promise<void> | undefined, started!: () => void;
  const preparing = new Promise<void>((r) => {
    started = r;
  });
  const storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };
  const request = async <T>(
    path: string,
    body?: unknown,
    _method?: string,
    scope?: unknown,
  ): Promise<T> => {
    calls.push({ path, scope });
    const b = body as { payload: { eventId: string } };
    const id = path.split("/").at(-2)!;
    if (path.endsWith("/prepare")) {
      prepares++;
      started();
      await gate;
      operations.set(b.payload.eventId, {
        status: "pending",
        payload: b.payload,
      });
      return { eventId: b.payload.eventId, status: "pending" } as T;
    }
    if (path.endsWith("/resume")) {
      resumes++;
      const op = operations.get(id)!;
      op.status = "completed";
      op.receipt = { generation: 2, version: 3 };
      if (fail) throw new TypeError("response lost");
      return op.receipt as T;
    }
    if (path.endsWith("/cancel")) {
      operations.set(id, { status: "cancelled" });
      return { eventId: id, status: "cancelled" } as T;
    }
    if (path.endsWith("/operations"))
      return [...operations]
        .filter(([, o]) => o.status === "pending")
        .map(([eventId]) => ({ eventId, status: "pending" })) as T;
    return {
      eventId: path.split("/").at(-1),
      ...operations.get(path.split("/").at(-1)!),
      status: operations.get(path.split("/").at(-1)!)?.status ?? "missing",
    } as T;
  };
  const transport = () =>
    createRecoveryTransport({
      storage,
      request,
      lock: async (_key, fn) => {
        const previous = tail;
        let release!: () => void;
        tail = new Promise((r) => {
          release = r;
        });
        await previous;
        try {
          return await fn();
        } finally {
          release();
        }
      },
      uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
      digest: async (s) => s,
    });
  return {
    values,
    transport,
    operations,
    calls,
    preparing,
    setGate: (v: Promise<void>) => {
      gate = v;
    },
    setFail: (v: boolean) => {
      fail = v;
    },
    counts: () => ({ prepares, resumes }),
  };
}
const scope = { tenantId: "tenant-a", actorId: "actor-a" };
it("recovers a lost committed response after recreating the client using identifiers only", async () => {
  const h = harness();
  h.setFail(true);
  await expect(
    h
      .transport()
      .save(
        scope,
        { eventId: "unused", secretFinancial: "server-only" },
        false,
        { type: "stop" },
      ),
  ).rejects.toThrow("response lost");
  expect([...h.values.values()].join("")).not.toContain("secretFinancial");
  h.setFail(false);
  expect(await h.transport().recover(scope)).toEqual([
    { generation: 2, version: 3 },
  ]);
  expect(h.counts()).toEqual({ prepares: 1, resumes: 1 });
  expect(h.values.size).toBe(0);
});
it("two tabs reserve the same intent once and always pin the original actor and tenant", async () => {
  const h = harness();
  h.setFail(true);
  await Promise.allSettled([
    h.transport().save(scope, { eventId: "unused" }, false, { type: "stop" }),
    h.transport().save(scope, { eventId: "unused" }, false, { type: "stop" }),
  ]);
  expect(h.counts().prepares).toBe(1);
  expect([...h.values.keys()]).toHaveLength(1);
  expect(
    h.calls.every((c) => JSON.stringify(c.scope) === JSON.stringify(scope)),
  ).toBe(true);
  const other = { tenantId: "tenant-b", actorId: "actor-b" };
  await h.transport().recover(other);
  expect(h.values.size).toBe(1);
});
it("fences a missing operation before clearing local metadata and fails closed if storage fails", async () => {
  const h = harness();
  h.setFail(true);
  await expect(
    h.transport().save(scope, { eventId: "unused" }, false, {}),
  ).rejects.toThrow();
  h.operations.clear();
  await h.transport().recover(scope);
  expect(h.calls.some((c) => c.path.endsWith("/cancel"))).toBe(true);
  expect(h.values.size).toBe(0);
  const broken = createRecoveryTransport({
    storage: {
      ...({} as Storage),
      setItem: () => {
        throw new Error("blocked");
      },
    },
    request: async () => {
      throw new Error("must not send");
    },
    lock: async (_key, fn) => fn(),
    uuid: () => "",
    digest: async () => "",
  });
  await expect(broken.save(scope, {}, false, {})).rejects.toThrow();
});
it("startup recovery waits for another tab to finish durable preparation", async () => {
  const h = harness();
  let release!: () => void;
  h.setGate(
    new Promise((r) => {
      release = r;
    }),
  );
  h.setFail(true);
  const save = h.transport().save(scope, { eventId: "unused" }, false, {});
  await h.preparing;
  const recovery = h.transport().recover(scope);
  release();
  await Promise.allSettled([save, recovery]);
  expect(h.calls.some((c) => c.path.endsWith("/cancel"))).toBe(false);
  expect(h.counts().prepares).toBe(1);
});
