export const categories = [
  "infrastructure",
  "authorization",
  "stale_inputs",
  "contention",
  "invalid_request",
  "capacity",
  "lease",
  "stopped",
  "cancelled",
] as const;
export type JobDiagnostic = (typeof categories)[number];
export function diagnosticCategory(error: unknown): JobDiagnostic {
  const e = error as { code?: string; message?: string; status?: number };
  if (
    /^(08|57P0[1235]|ECONN|ETIMEDOUT)/.test(e.code ?? "") ||
    error instanceof TypeError
  )
    return "infrastructure";
  if (/^(40001|40P01|55P03|57014)$/.test(e.code ?? "")) return "contention";
  const m = e.message ?? "";
  if (
    e.status === 401 ||
    e.status === 403 ||
    /access denied|restricted worker login/i.test(m)
  )
    return "authorization";
  if (/capacity/i.test(m)) return "capacity";
  if (/fenced|lease/i.test(m)) return "lease";
  if (/stop/i.test(m)) return "stopped";
  if (/cancel/i.test(m)) return "cancelled";
  if (/changed|stale|expired/i.test(m)) return "stale_inputs";
  return "invalid_request";
}
const empty = () => ({
  scope: "process_local" as const,
  requests: 0,
  failures: 0,
  categories: Object.fromEntries(categories.map((c) => [c, 0])) as Record<
    JobDiagnostic,
    number
  >,
  latencyBuckets: [0, 0, 0, 0, 0, 0, 0],
  latencyUpperBoundsMs: [10, 50, 100, 500, 1000, 5000, null],
  retainedTenantLimit: 128,
});
const scoped = new Map<string, ReturnType<typeof empty>>();
export function recordJobDiagnostic(
  tenant: string,
  category: JobDiagnostic | undefined,
  ms: number,
) {
  const value = scoped.get(tenant) ?? empty();
  scoped.delete(tenant);
  value.requests++;
  if (category) {
    value.failures++;
    value.categories[category]++;
  }
  const duration = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const bucket = [10, 50, 100, 500, 1000, 5000].findIndex(
    (limit) => duration <= limit,
  );
  value.latencyBuckets[bucket < 0 ? 6 : bucket]++;
  scoped.set(tenant, value);
  if (scoped.size > 128) scoped.delete(scoped.keys().next().value!);
}
export function jobDiagnostics(tenant: string) {
  return structuredClone(scoped.get(tenant) ?? empty());
}
