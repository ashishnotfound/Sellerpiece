import { it, expect } from "vitest";
import { workerDevelopmentConfig } from "../server/recommendation-worker-runtime";
import { recommendationFailure } from "../server/recommendation-worker";
it("requires explicit development flags and refuses Core, arbitrary hosts and unsafe concurrency", () => {
  const env = {
    NODE_ENV: "development",
    SELLERPIECE_R3_ENABLED: "true",
    SELLERPIECE_R33_ENABLED: "true",
    SELLERPIECE_R33_WORKER: "true",
    PGHOST: "127.0.0.1",
    PGUSER: "isolated_worker",
    PGDATABASE: "postgres",
  };
  expect(workerDevelopmentConfig(env).concurrency).toBe(1);
  for (const key of [
    "NODE_ENV",
    "SELLERPIECE_R3_ENABLED",
    "SELLERPIECE_R33_ENABLED",
    "SELLERPIECE_R33_WORKER",
  ])
    expect(() => workerDevelopmentConfig({ ...env, [key]: "" })).toThrow();
  for (const host of ["db.owrztiubkhgfnsyiczzi.supabase.co", "example.com"])
    expect(() => workerDevelopmentConfig({ ...env, PGHOST: host })).toThrow();
  expect(() =>
    workerDevelopmentConfig({ ...env, SELLERPIECE_R33_CONCURRENCY: "5" }),
  ).toThrow();
  for (const patch of [
    { PGDATABASE: "host=db.owrztiubkhgfnsyiczzi.supabase.co dbname=postgres" },
    { PGDATABASE: "postgresql://example.com/postgres" },
    { PGHOSTADDR: "1.2.3.4" },
    { PGSERVICE: "other" },
    { PGSERVICEFILE: "other" },
  ])
    expect(() => workerDevelopmentConfig({ ...env, ...patch })).toThrow(
      /overrides/,
    );
});
it.each(["40001", "40P01", "55P03", "57014"])(
  "retries bounded database contention %s",
  (code) => expect(recommendationFailure({ code })).toBe("contention"),
);
