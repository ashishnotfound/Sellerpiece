import type { AutomationReceipt } from "./domain/automation-v3";
export type RecoveryScope = { tenantId: string; actorId: string };
type Status = {
  eventId: string;
  status: "pending" | "completed" | "cancelled" | "expired" | "missing";
  receipt?: AutomationReceipt;
};
type Marker = {
  version: 1;
  eventId: string;
  digest: string;
  createdAt: string;
  offers: boolean;
};
type Transport = {
  storage: Storage;
  request: <T>(
    path: string,
    body?: unknown,
    method?: string,
    scope?: RecoveryScope,
  ) => Promise<T>;
  lock: <T>(key: string, fn: () => Promise<T>) => Promise<T>;
  uuid: () => string;
  digest: (value: string) => Promise<string>;
};
const root = "/api/live/automation/v3/operations";
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => JSON.stringify(k) + ":" + canonical(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export function createRecoveryTransport(t: Transport) {
  const prefix = (scope: RecoveryScope) =>
    `sellerpiece:r325:v1:${scope.actorId}:${scope.tenantId}:`;
  function markers(scope: RecoveryScope, cancel = false) {
    const result: Marker[] = [];
    for (let i = 0; i < t.storage.length; i++) {
      const key = t.storage.key(i);
      if (!key?.startsWith(prefix(scope))) continue;
      const eventId = key.slice(prefix(scope).length);
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(eventId))
        throw new Error("Invalid recovery identifier");
      let m: Marker | null = null;
      try {
        m = JSON.parse(t.storage.getItem(key) ?? "null") as Marker;
      } catch {
        /* Cancel can fence a valid identifier with an unreadable body. */
      }
      if (
        cancel &&
        (!m ||
          m.version !== 1 ||
          key !== prefix(scope) + m.eventId ||
          typeof m.digest !== "string")
      ) {
        result.push({
          version: 1,
          eventId,
          digest: "",
          createdAt: "",
          offers: false,
        });
        continue;
      }
      if (
        !m ||
        m.version !== 1 ||
        typeof m.eventId !== "string" ||
        key !== prefix(scope) + m.eventId ||
        typeof m.digest !== "string"
      )
        throw new Error(
          "Recovery metadata is unreadable; resolve pending operations before editing",
        );
      result.push(m);
    }
    return result;
  }
  const clear = (scope: RecoveryScope, id: string) =>
    t.storage.removeItem(prefix(scope) + id);
  return {
    async save(
      scope: RecoveryScope,
      payload: object,
      offers: boolean,
      action: unknown,
    ) {
      const digest = await t.digest(canonical([offers, action]));
      const marker = await t.lock(prefix(scope) + "prepare", async () => {
        const existing = markers(scope);
        const same = existing.find((m) => m.digest === digest);
        if (same) return same;
        if (existing.length)
          throw new Error(
            "Resolve the pending operation before making another change",
          );
        const m: Marker = {
          version: 1,
          eventId: t.uuid(),
          digest,
          createdAt: new Date().toISOString(),
          offers,
        };
        t.storage.setItem(prefix(scope) + m.eventId, JSON.stringify(m));
        if (t.storage.getItem(prefix(scope) + m.eventId) !== JSON.stringify(m))
          throw new Error("Recovery storage unavailable");
        await t.request(
          root + "/prepare",
          { payload: { ...payload, eventId: m.eventId }, offers },
          "POST",
          scope,
        );
        return m;
      });
      const receipt = await t.request<AutomationReceipt>(
        root + "/" + marker.eventId + "/resume",
        {},
        "POST",
        scope,
      );
      clear(scope, marker.eventId);
      return receipt;
    },
    async recover(scope: RecoveryScope, cancel = false) {
      return t.lock(prefix(scope) + "prepare", async () => {
        const local = markers(scope, cancel),
          pending = await t.request<Status[]>(root, undefined, "GET", scope);
        const ids = [
          ...new Set([
            ...local.map((m) => m.eventId),
            ...pending.map((m) => m.eventId),
          ]),
        ];
        const receipts: AutomationReceipt[] = [];
        for (const id of ids) {
          let status = await t.request<Status>(
            root + "/" + id,
            undefined,
            "GET",
            scope,
          );
          if (
            status.status === "missing" ||
            (cancel && status.status === "pending")
          )
            status = await t.request<Status>(
              root + "/" + id + "/cancel",
              {},
              "POST",
              scope,
            );
          if (status.status === "pending")
            receipts.push(
              await t.request<AutomationReceipt>(
                root + "/" + id + "/resume",
                {},
                "POST",
                scope,
              ),
            );
          else if (status.status === "completed" && status.receipt)
            receipts.push(status.receipt);
          else if (status.status !== "cancelled" && status.status !== "expired")
            throw new Error("Recovery status unavailable");
          clear(scope, id);
        }
        if (
          ids.length &&
          (await t.request<Status[]>(root, undefined, "GET", scope)).length
        )
          throw new Error(
            "More pending operations remain; retry recovery to resolve the next batch",
          );
        return receipts;
      });
    },
  };
}
