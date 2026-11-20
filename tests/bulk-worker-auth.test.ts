import { expect, it, vi } from "vitest";
import { eligibleBulkWorkerJobs } from "../server/bulk-worker";

it("selects background jobs through the current writer authorization gate", async () => {
  const jobs = [{ id: "job", tenant_id: "tenant", actor_id: "actor" }];
  const rpc = vi.fn().mockResolvedValue({ data: jobs, error: null });

  expect(await eligibleBulkWorkerJobs({ rpc } as never)).toEqual(jobs);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("eligible_bulk_dispatch", {
    p_limit: 3,
  });
});
