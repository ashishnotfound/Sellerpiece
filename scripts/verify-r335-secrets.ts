/** Scan only this phase's public deliverables and built assets; never print values. */
import { readFile, readdir, writeFile, unlink } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
const baseline = "61edd23fd60bd88fff62dbb891c2592a76f1625f";
const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", windowsHide: true })
    .trim()
    .split("\n");
const candidates = [
  ...new Set([
    ...git("diff", "--name-only", baseline),
    ...git("ls-files", "--others", "--exclude-standard"),
  ]),
].filter((p) => p && !p.startsWith(".agents/") && p !== "skills-lock.json");
async function files(root: string): Promise<string[]> {
  const result: string[] = [];
  for (const item of await readdir(root, { withFileTypes: true })) {
    const file = path.join(root, item.name);
    result.push(...(item.isDirectory() ? await files(file) : [file]));
  }
  return result;
}
const secretRoot = path.resolve(".testdata/r335-secrets");
const keys = JSON.parse(
  await readFile(path.join(secretRoot, "dev-b-keys.json"), "utf8"),
) as { api_key: string }[];
const users = JSON.parse(
  await readFile(path.join(secretRoot, "cloud-identities.json"), "utf8"),
) as { password: string }[];
const values = [
  ...keys.map((x) => x.api_key),
  ...users.map((x) => x.password),
].filter((x) => x.length > 12);
const all = [...candidates, ...(await files("dist"))];
let matches = 0,
  nullFiles = 0;
for (const file of all) {
  const bytes = await readFile(file);
  if (bytes.includes(0) && /\.(?:ts|tsx|sql|json|md|txt|toml|ps1)$/.test(file))
    nullFiles++;
  const text = bytes.toString("utf8");
  if (values.some((value) => text.includes(value))) matches++;
  if (
    /(?:sb_secret_[\w-]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})/.test(text)
  )
    matches++;
}
if (matches || nullFiles)
  throw Error(
    `Public scan rejected: matched files=${matches}, null text files=${nullFiles}`,
  );
const removed: string[] = [];
if (process.argv.includes("--cleanup")) {
  for (const name of ["dev-b-keys.json", "cloud-identities.json"]) {
    const target = path.resolve(secretRoot, name);
    if (path.dirname(target) !== secretRoot)
      throw Error("Cleanup path escaped qualification directory");
    await unlink(target);
    removed.push(name);
  }
}
await writeFile(
  "reports/r335-secret-scan.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      files: all.length,
      knownValueCount: values.length,
      matchedFiles: matches,
      nullTextFiles: nullFiles,
      temporaryCopiesRemoved: removed,
      scope:
        "Changed phase deliverables and built assets; exact current lab keys/passwords and JWT/secret-key patterns. No values printed. User CLI authentication and environment configuration untouched.",
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    files: all.length,
    matches,
    nullFiles,
    temporaryCopiesRemoved: removed.length,
  }),
);
