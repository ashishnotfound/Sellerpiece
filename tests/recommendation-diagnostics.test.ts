import { it, expect } from "vitest";
import {
  diagnosticCategory,
  recordJobDiagnostic,
  jobDiagnostics,
} from "../server/recommendation-diagnostics";
it.each([
  [{ code: "ECONNRESET" }, "infrastructure"],
  [{ code: "40P01" }, "contention"],
  [new Error("Workspace access denied"), "authorization"],
  [new Error("Job queue capacity exceeded"), "capacity"],
  [new Error("Job inputs changed"), "stale_inputs"],
  [new Error("Worker lease fenced"), "lease"],
  [new Error("Emergency stop active"), "stopped"],
  [new Error("Job cancelled"), "cancelled"],
  [new Error("password=never-copy-me"), "invalid_request"],
])("uses sanitized fixed categories", (error, expected) =>
  expect(diagnosticCategory(error)).toBe(expected),
);
it("bounds per-tenant diagnostics, keeps scopes separate and never retains exception bodies", () => {
  recordJobDiagnostic("scope-a", "capacity", 23);
  recordJobDiagnostic("scope-b", "authorization", 45);
  expect(jobDiagnostics("scope-a").categories.capacity).toBe(1);
  expect(jobDiagnostics("scope-a").categories.authorization).toBe(0);
  expect(JSON.stringify(jobDiagnostics("scope-a"))).not.toContain("password");
  for (let i = 0; i < 129; i++) recordJobDiagnostic("evict-" + i, undefined, 5);
  expect(jobDiagnostics("scope-a").requests).toBe(0);
});
