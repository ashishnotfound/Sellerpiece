import { setImmediate } from "node:timers/promises";
import { afterEach, expect, it, vi } from "vitest";
import { encryptToken } from "../server/crypto";
import { startSync } from "../server/sync";
import type { Identity } from "../server/supabase";

const mocks = vi.hoisted(() => ({ client: vi.fn(), lwa: vi.fn() }));
vi.mock("../server/supabase", () => ({
  serviceClient: mocks.client,
  readRows: async () => {
    throw new Error("The worker should not start after a failed claim");
  },
}));
vi.mock("../server/amazon", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lwaToken: mocks.lwa,
}));

type Job = {
  id: string;
  tenant_id: string;
  provider: "sp" | "ads";
  status: "queued" | "running" | "failed" | "succeeded";
  finished_at?: string;
  error_code?: string;
};

const tenantId = "tenant-a";
const identity = { tenantId } as Identity;
const options = {
  provider: "sp",
  start: "2026-01-01",
  end: "2026-01-02",
} as const;

function configureStore(
  onClaim: (job: Job) => { message: string } | null,
  afterInsert?: (job: Job) => void,
) {
  const jobs = new Map<string, Job>();
  const key = "ab".repeat(32);
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", key);
  vi.stubEnv("VERCEL", undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.lwa.mockResolvedValue({ access_token: "fake-access" });
  const credential = {
    encrypted_token: encryptToken("fake-refresh", key),
    region: "EU",
  };
  const active = (job: Job) =>
    job.status === "queued" || job.status === "running";

  mocks.client.mockReturnValue({
    rpc: async () => ({ data: [credential], error: null }),
    from(table: string) {
      expect(table).toBe("sync_jobs");
      return {
        async insert(job: Job) {
          if (
            [...jobs.values()].some(
              (other) =>
                other.tenant_id === job.tenant_id &&
                other.provider === job.provider &&
                active(other),
            )
          )
            return { error: { code: "23505" } };
          const row = { ...job };
          jobs.set(job.id, row);
          afterInsert?.(row);
          return { error: null };
        },
        update(patch: Partial<Job>) {
          const filters: Array<[keyof Job, string]> = [];
          const execute = async () => {
            const job = [...jobs.values()].find((row) =>
              filters.every(([key, value]) => row[key] === value),
            );
            if (!job) return { data: null, error: null };
            if (patch.status === "running") {
              const error = onClaim(job);
              if (error) return { data: null, error };
            }
            Object.assign(job, patch);
            return { data: { id: job.id }, error: null };
          };
          const query = {
            eq(key: keyof Job, value: string) {
              filters.push([key, value]);
              return query;
            },
            select: () => query,
            maybeSingle: execute,
            then: (
              resolve: (result: Awaited<ReturnType<typeof execute>>) => unknown,
            ) => execute().then(resolve),
          };
          return query;
        },
      };
    },
  });
  return jobs;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  mocks.client.mockReset();
  mocks.lwa.mockReset();
});

it("finishes an unclaimed legacy job when startup fails and allows another sync", async () => {
  const jobs = configureStore(() => ({ message: "Temporary database error" }));
  jobs.set("foreign-job", {
    id: "foreign-job",
    tenant_id: "tenant-b",
    provider: "sp",
    status: "queued",
  });

  const id = await startSync(identity, options);
  await vi.waitFor(() =>
    expect(jobs.get(id)).toMatchObject({
      status: "failed",
      finished_at: expect.any(String),
    }),
  );
  expect(jobs.get("foreign-job")?.status).toBe("queued");
  expect(mocks.lwa).toHaveBeenCalledTimes(1);

  const retry = await startSync(identity, options);
  expect(retry).not.toBe(id);
  await vi.waitFor(() => expect(jobs.get(retry)?.status).toBe("failed"));
});

it("does not overwrite a running row when the claim response is lost", async () => {
  const jobs = configureStore((job) => {
    job.status = "running";
    return { message: "The claim response was lost" };
  });

  const id = await startSync(identity, options);
  await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
  expect(jobs.get(id)?.status).toBe("running");
  expect(mocks.lwa).toHaveBeenCalledTimes(1);
});

it("does not revive a job terminalized before its worker claims it", async () => {
  const jobs = configureStore(
    () => null,
    (job) =>
      Object.assign(job, {
        status: "failed",
        error_code: "Unclaimed job reconciled",
      }),
  );

  const id = await startSync(identity, options);
  await setImmediate();
  expect(jobs.get(id)).toMatchObject({
    status: "failed",
    error_code: "Unclaimed job reconciled",
  });
  expect(mocks.lwa).toHaveBeenCalledTimes(1);
});
