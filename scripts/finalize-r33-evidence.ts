/** Assemble portable local evidence only; does not run workers or contact services. */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const baseline = "a6b67ede5225e5c6c7912d06844729fd20fe6248";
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
  if (bytes.includes(0)) throw Error("Null bytes in " + path);
  return {
    path,
    sha256: sha(bytes),
    normalizedLfSha256: sha(bytes.toString("utf8").replace(/\r\n/g, "\n")),
  };
};
const changed = git("diff", "--name-only", baseline).split("\n");
const untracked = git("ls-files", "--others", "--exclude-standard").split("\n");
const sourcePaths = [...new Set([...changed, ...untracked])]
  .filter((p) =>
    /^(server\/|src\/|tests\/|supabase\/|scripts\/.*r33|scripts\/fixtures\/r33|benchmarks\/r33\/|benchmarks\/r325\/application|\.env.example$)/.test(
      p,
    ),
  )
  .sort();
const reports = (await readdir("reports"))
  .filter((p) => /^r33-/.test(p) && p !== "r33-verification.json")
  .sort();
const unit = await json("reports/r33-final-tests.json");
const browser = await json("reports/r33-final-browser.json");
const managed = await json("reports/r33-managed-final.json");
const native = await json("reports/r33-native-login-final.json");
const restoration = await json("reports/r33-access-final.json");
const fairness = await json("reports/r33-fairness-final.json");
const audit = await json("reports/r33-final-audit.json");
if (
  unit.numFailedTests ||
  unit.numPendingTests ||
  unit.numPassedTests !== 468 ||
  browser.stats.unexpected ||
  browser.stats.flaky ||
  browser.stats.skipped ||
  browser.stats.expected !== 65 ||
  managed.status !== "passed" ||
  native.status !== "passed" ||
  !restoration.apiExposureRestored ||
  audit.metadata.vulnerabilities.total
)
  throw Error("Final evidence does not meet recorded acceptance");
const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const application = [];
for (const variant of ["baseline", "optimized"]) {
  const r = await json(`reports/r33-application-${variant}.json`);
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
        loadSampledMaxRss: x.loads.reduce(
          (a, v) => Math.max(a, v.sampledRss),
          0,
        ),
      }),
    ),
  });
}
const workers = await json("reports/r33-workers-trial.json");
const value = {
  phase: "R3.3",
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
    localDevelopment: "passed",
    isolatedManagedDevelopment:
      "passed within explicit namespace/local-server scope",
    production: "not qualified or authorized",
    r34: "not authorized",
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
    baseline: { tests: 434, files: 65 },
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
    focused: { tests: 42, files: 3 },
    browser: browser.stats,
    static: {
      typescript: "passed",
      lint: "passed",
      build: "passed; existing bundler advisory retained",
      dependencyVulnerabilities: audit.metadata.vulnerabilities.total,
    },
    builtSmoke: await json("reports/r33-built-smoke.json"),
  },
  qualification: {
    native,
    managed: {
      report: "reports/r33-managed-final.json",
      scope: managed.scope,
      groups: managed.checks,
      limits: managed.limits,
    },
    restoration,
    initialStage: await json("benchmarks/r33/manifest.json"),
    patches: [
      "benchmarks/r33/retry-policy-patch.sql",
      "benchmarks/r33/retained-job-receipts-patch.sql",
    ],
    remapDryRun: await json("reports/r33-stage-final.json"),
  },
  performance: {
    application,
    workerProfiles: workers.profiles.map(
      (p: {
        catalogListings: number;
        processedPerSample: number;
        samples: {
          ms: number;
          sampledRss: number;
          cpuMicros: { user: number; system: number };
          maxContextBytes: number;
        }[];
      }) => ({
        catalogListings: p.catalogListings,
        processedPerSample: p.processedPerSample,
        samples: p.samples.length,
        medianMs: median(p.samples.map((v) => v.ms)),
        sampledMaxParentRss: Math.max(...p.samples.map((v) => v.sampledRss)),
        parentCpuMedianMicros: median(
          p.samples.map((v) => v.cpuMicros.user + v.cpuMicros.system),
        ),
        maxContextBytes: Math.max(...p.samples.map((v) => v.maxContextBytes)),
      }),
    ),
    fairness: { ...fairness.fairness, turns: undefined },
    limits: [
      "Five 100-product samples per catalog size, not five complete large sweeps",
      "Single full fairness observations include psql spawn/connection and sampling overhead",
      "Original worker trial sampled leases after checkpoint and observed zero; corrected final samples after claim",
      "Final fairnessOnly flag and empty profile samples supersede shared full-profile method boilerplate; wording subsequently corrected without timing rerun",
      "RPC round trips are not internal SQL counts; parent sampled RSS is not total peak memory",
      "Dashboard measurements use initial R33 schema, not later job-only patches; no managed/production throughput claim",
    ],
  },
  review: await json("reports/r33-security-review.json"),
  experiments: await json("reports/r33-experiments.json"),
  secretScan: await json("reports/r33-secret-scan.json"),
  remaining: [
    "Bounded one-shot worker: later invocation needed for future-due retries",
    "Existing global generation can require regenerating earlier checkpoint proposals",
    "Hot failed metadata required for retry; archived failures require fresh selection; finite archive backpressure",
    "Mandatory pre-beta signup/provisioning/email confirmation blocker",
    "Elapsed JWT expiry, hosted runtime, least-privilege managed login and pooled/retained load qualification",
    "Current production backup/restoration/dependency/canary/rollback plans and explicit rollout authorization",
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
    "sha256 is actual workspace bytes; normalizedLfSha256 is canonical UTF-8 LF for Git blob comparison. Manifest excludes itself and documentation commit. sourceHead is preceding qualification source commit.",
};
await writeFile(
  "reports/r33-verification.json",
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
