import { it, expect } from "vitest";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
it("recovers persisted checkpoints after process loss before send and after receiver commit", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "sellerpiece-r2-recovery-"));
  if (
    !path
      .resolve(root)
      .startsWith(
        path.resolve(tmpdir()) + path.sep + "sellerpiece-r2-recovery-",
      )
  )
    throw Error("Unexpected cleanup target");
  const run = (stage: string) =>
    new Promise<number | null>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--import", "tsx", "benchmarks/r2/recovery-process.ts", stage, root],
        { stdio: ["ignore", "ignore", "pipe"], windowsHide: true },
      );
      let error = "";
      child.stderr.on("data", (b) => (error += b));
      child.on("error", reject);
      child.on("close", (code) =>
        code === 1 ? reject(Error(error)) : resolve(code),
      );
    });
  try {
    expect(await run("prepare")).toBe(42);
    expect(await run("delivered")).toBe(43);
    expect(await run("finish")).toBe(0);
    const source = new PGlite(path.join(root, "source")),
      target = new PGlite(path.join(root, "target"));
    try {
      expect(
        (
          await source.query(
            "select status,attempts from sellerpiece_r2_lab.outbox",
          )
        ).rows,
      ).toEqual([{ status: "sent", attempts: 3 }]);
      expect(
        (
          await target.query(
            "select count(*)::int as n from sellerpiece_r2_lab.inbox",
          )
        ).rows,
      ).toEqual([{ n: 1 }]);
      expect(
        (
          await target.query(
            "select entity_id,revision,payload from sellerpiece_r2_lab.replica_current",
          )
        ).rows,
      ).toEqual([
        {
          entity_id: "process-sku",
          revision: 5,
          payload: {
            entityId: "process-sku",
            revision: 5,
            data: { value: 500 },
          },
        },
      ]);
    } finally {
      await source.close();
      await target.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);
