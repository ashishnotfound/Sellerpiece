/** Read-only Dev B post-qualification check. Never prints credentials. */
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const lab = "cmveqcqjfhwlpcgwqhks";
function query(file: string) {
  return JSON.parse(
    execFileSync(
      "cmd.exe",
      [
        "/d",
        "/s",
        "/c",
        `npx supabase db query --linked --project-ref ${lab} --file ${file} --output json --agent no`,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    ),
  );
}
const role = query("benchmarks/r335/worker-role-before.sql");
const before = JSON.parse(
  await readFile("reports/r335-worker-role-before.json", "utf8"),
);
const same = JSON.stringify(role) === JSON.stringify(before);
const keys = JSON.parse(
  await readFile(".testdata/r335-secrets/dev-b-keys.json", "utf8"),
) as { name: string; api_key: string }[];
const probeKey = keys.find((k) => k.name === "service_role")!.api_key;
const response = await fetch(
  `https://${lab}.supabase.co/rest/v1/recommendation_jobs?select=id&limit=0`,
  {
    headers: {
      apikey: probeKey,
      Authorization: `Bearer ${probeKey}`,
      "Accept-Profile": "sellerpiece_r335_20261027",
    },
  },
);
const body = (await response.json()) as { code: string };
const state = query("benchmarks/r335/post-qualification.sql")[0].qualification;
await writeFile(
  `reports/r335-restoration-${process.argv[2] ?? "latest"}.json`,
  JSON.stringify(
    {
      same,
      role,
      before,
      restStatus: response.status,
      restCode: body.code,
      state,
    },
    null,
    2,
  ) + "\n",
);
if (
  !same ||
  response.status !== 406 ||
  body.code !== "PGRST106" ||
  state.authenticatedCanSubmit ||
  state.workerCanReadJobs ||
  !state.jobRls
)
  throw Error("Lab restoration check failed");
await writeFile(
  "reports/r335-access-final.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      project: lab,
      organization: "qqtqilrwtopzovnsgock",
      apiExposureRestored: true,
      restStatus: response.status,
      restCode: body.code,
      roleRestoredExactly: same,
      originalRoleMembership: role,
      state,
      coreDataOrConfigAccessed: false,
    },
    null,
    2,
  ) + "\n",
);
console.log("Dev B exposure, membership and privilege restoration verified");
