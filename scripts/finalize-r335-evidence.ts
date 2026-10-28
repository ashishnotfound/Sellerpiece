/** Assemble portable R3.3.5 evidence; no worker or external service execution. */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const baseline = "61edd23fd60bd88fff62dbb891c2592a76f1625f";
const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
const json = async (file: string) => {
  const text = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  return JSON.parse(text.slice(text.indexOf("{")));
};
const sha = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");
const hashes = async (path: string) => {
  const bytes = await readFile(path);
  if (bytes.includes(0)) throw Error("Null text bytes: " + path);
  return {
    path,
    sha256: sha(bytes),
    normalizedLfSha256: sha(bytes.toString("utf8").replace(/\r\n/g, "\n")),
  };
};
const sourcePaths = [
  ...new Set([
    ...git("diff", "--name-only", baseline).split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n"),
  ]),
]
  .filter((p) =>
    /^(server\/|src\/|tests\/|supabase\/|scripts\/.*r335|scripts\/fixtures\/native-database|benchmarks\/r335\/|\.env.example$)/.test(
      p,
    ),
  )
  .sort();
const reports = (await readdir("reports"))
  .filter((p) => /^r335-/.test(p) && p !== "r335-verification.json")
  .sort();
const unit = await json("reports/r335-final-tests.json"),
  browser = await json("reports/r335-final-browser.json"),
  native = await json("reports/r335-native-final.json"),
  recovery = await json("reports/r335-recovery-final.json"),
  managed = await json("reports/r335-managed-trial2.json"),
  restoration = await json("reports/r335-access-final.json"),
  workers = await json("reports/r335-workers-trial.json"),
  audit = await json("reports/r335-final-audit.json"),
  checks = await json("reports/r335-final-checks.json");
if (
  unit.numFailedTests ||
  unit.numPendingTests ||
  unit.numPassedTests !== 501 ||
  browser.stats.unexpected ||
  browser.stats.flaky ||
  browser.stats.skipped ||
  browser.stats.expected !== 66 ||
  native.status !== "passed" ||
  recovery.status !== "passed" ||
  managed.status !== "passed" ||
  workers.status !== "passed" ||
  !restoration.apiExposureRestored ||
  !restoration.roleRestoredExactly ||
  audit.metadata.vulnerabilities.total ||
  Object.values(checks.exitCodes).some((n) => n !== 0)
)
  throw Error("Final evidence does not meet acceptance");
const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const application = [];
for (const variant of ["baseline", "optimized"]) {
  const r = await json(`reports/r335-application-${variant}.json`);
  application.push({
    variant,
    scope: r.scope,
    method: r.method,
    extraMigration: r.extraMigration,
    results: r.results.map(
      (x: {
        count: number;
        loads: {
          bytes: number;
          ms: number;
          cpuMicros: { user: number; system: number };
          sampledRss: number;
        }[];
        ui: { overviewMs: number; nextPageMs: number }[];
        updates: { ms: number }[];
        recommendations: { ms: number }[];
        approvals: { ms: number }[];
        history: { ms: number }[];
      }) => ({
        count: x.count,
        bytes: x.loads[0].bytes,
        httpMedianMs: median(x.loads.map((v) => v.ms)),
        firstScreenMedianMs: median(x.ui.map((v) => v.overviewMs)),
        editMedianMs: median(x.updates.map((v) => v.ms)),
        recommendationMedianMs: median(x.recommendations.map((v) => v.ms)),
        approvalMedianMs: median(x.approvals.map((v) => v.ms)),
        historyApiMedianMs: median(x.history.map((v) => v.ms)),
        productsNextPageMedianMs: median(x.ui.map((v) => v.nextPageMs)),
        parentLoadCpuMedianMicros: median(
          x.loads.map((v) => v.cpuMicros.user + v.cpuMicros.system),
        ),
        sampledMaxParentRss: Math.max(...x.loads.map((v) => v.sampledRss)),
      }),
    ),
  });
}
const value = {
  at: new Date().toISOString(),
  baseline,
  branch: git("branch", "--show-current"),
  sourceHead: git("rev-parse", "HEAD"),
  commits: git("log", "--reverse", "--format=%H%x09%s", `${baseline}..HEAD`)
    .split("\n")
    .map((line) => {
      const [hash, subject] = line.split("\t");
      return { hash, subject };
    }),
  acceptance: {
    localDevelopment: "passed within documented finite/synthetic scope",
    isolatedManagedDevelopment:
      "14 groups; local server; Management API restricted-role worker transport",
    production: "not qualified or authorized",
    r34: "requires separate scope/authorization",
  },
  boundaries: {
    coreApplicationDataOrConfigurationAccessed: false,
    devAChanged: false,
    newProjectCreated: false,
    productionDeployedOrActivated: false,
    amazonOrProviderWrites: false,
    ppcSpendingChanges: false,
    paidApplicationAiCalls: false,
    defaultFlagsOff: true,
    unrelatedPreserved: [".agents/", "skills-lock.json"],
  },
  tests: {
    baseline: { tests: 468, files: 67 },
    final: {
      tests: unit.numTotalTests,
      passed: unit.numPassedTests,
      failed: unit.numFailedTests,
      pending: unit.numPendingTests,
      files: unit.testResults.length,
      durationMs:
        Math.max(
          ...unit.testResults.map((r: { endTime: number }) => r.endTime),
        ) - unit.startTime,
    },
    browser: browser.stats,
    checks,
    builtSmoke: await json("reports/r335-built-smoke.json"),
    dependencyVulnerabilities: audit.metadata.vulnerabilities.total,
  },
  qualification: {
    native,
    nativeRecoveryTiming: await json("reports/r335-native-timed.json"),
    recovery,
    managed: {
      report: "reports/r335-managed-trial2.json",
      scope: managed.scope,
      groups: managed.checks,
      limits: managed.limits,
    },
    restoration,
    stage: await json("benchmarks/r335/manifest.json"),
    stageDryRun: await json("reports/r335-stage-local.json"),
  },
  performance: {
    application,
    applicationReverseOrder: [
      await json("reports/r335-application-reverse-optimized.json"),
      await json("reports/r335-application-reverse-baseline.json"),
    ],
    workerReport: "reports/r335-workers-trial.json",
    profiles: workers.profiles.map(
      (p: {
        transport: string;
        catalogProducts: number;
        processedPerSample: number;
        samples: {
          completionMs: number;
          lifecycleMs: number;
          firstClaimIncludingStartupMs: number;
          queueWaitMs: number;
          claimedLeaseWallMs: number;
          sampledParentRss: number;
          pgStatementCalls: number;
          parentCpuMicros: { user: number; system: number };
          transportStats: {
            queries: number;
            connections: number;
            processStarts: number;
          };
        }[];
      }) => ({
        transport: p.transport,
        catalogProducts: p.catalogProducts,
        processedPerSample: p.processedPerSample,
        samples: p.samples.length,
        completionMedianMs: median(p.samples.map((x) => x.completionMs)),
        lifecycleMedianMs: median(p.samples.map((x) => x.lifecycleMs)),
        firstClaimMedianMs: median(
          p.samples.map((x) => x.firstClaimIncludingStartupMs),
        ),
        queueWaitMedianMs: median(p.samples.map((x) => x.queueWaitMs)),
        claimedLeaseWallMedianMs: median(
          p.samples.map((x) => x.claimedLeaseWallMs),
        ),
        pgStatementCalls: p.samples.map((x) => x.pgStatementCalls),
        transportStats: p.samples.map((x) => x.transportStats),
        parentCpuMedianMicros: median(
          p.samples.map(
            (x) => x.parentCpuMicros.user + x.parentCpuMicros.system,
          ),
        ),
        sampledMaxParentRss: Math.max(
          ...p.samples.map((x) => x.sampledParentRss),
        ),
      }),
    ),
    fairness: workers.fairness,
    idleSoak: workers.idleSoak,
    method: workers.method,
  },
  review: await json("reports/r335-review.json"),
  secretScan: await json("reports/r335-secret-scan.json"),
  remaining: [
    "Conservative global generation; regeneration can stale other proposals",
    "Archived failed retry requires fresh selection; finite archive capacity",
    "Finite development runner; hosted/pooled least-privilege remote login unqualified",
    "Two-minute idle sample, not multi-hour/production soak",
    "Mandatory pre-beta signup/provisioning/email confirmation",
    "Elapsed JWT expiry beyond refresh-path coverage",
    "Current production backup/restore/canary/rollback and explicit rollout authorization",
  ],
  financialDomainChanges: git(
    "diff",
    "--name-only",
    baseline,
    "--",
    "src/domain",
  ),
  sourceFiles: await Promise.all(sourcePaths.map(hashes)),
  evidenceFiles: await Promise.all(reports.map((p) => hashes("reports/" + p))),
  hashMethod:
    "sha256 actual workspace bytes; normalizedLfSha256 canonical UTF-8 LF for Git comparison. Manifest excludes itself/docs. sourceHead is preceding qualification commit.",
};
await writeFile(
  "reports/r335-verification.json",
  JSON.stringify(value, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    sourceFiles: value.sourceFiles.length,
    evidenceFiles: value.evidenceFiles.length,
    tests: value.tests.final.tests,
    browser: value.tests.browser.expected,
  }),
);
