import { it, expect } from "vitest";
import { persistentPsql, safeWorkerError } from "../server/recommendation-psql";
import { recommendationFailure } from "../server/recommendation-worker";
it("classifies database restart/fencing/auth failures without retaining raw SQL or secrets", () => {
  for (const code of ["57P01", "57P02", "57P03", "57P05"])
    expect(
      recommendationFailure(
        safeWorkerError("FATAL: " + code + ": password=never-copy"),
      ),
    ).toBe("transient");
  expect(
    safeWorkerError("ERROR: P0001: Worker lease fenced; secret-data").message,
  ).toBe("Worker lease fenced");
  expect(
    recommendationFailure(
      safeWorkerError("ERROR: P0001: Workspace access denied password=secret"),
    ),
  ).toBe("unauthorized");
  expect(safeWorkerError("ERROR: P0001: private secrets and SQL").message).toBe(
    "Worker database request rejected",
  );
});
it("rejects queries after explicit close without spawning a database process", async () => {
  const client = persistentPsql(
    {},
    { program: "never-launch", host: "127.0.0.1" },
    async () => {},
  );
  await client.close();
  await expect(client.query("select 1;")).rejects.toThrow(/closed/);
  expect(client.stats.connections).toBe(0);
});
