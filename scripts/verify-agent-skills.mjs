import { log } from "node:console";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const lock = JSON.parse(await readFile(join(root, "skills-lock.json"), "utf8"));
if (lock.schemaVersion !== 1) throw Error("Unsupported skill lock format");

const skillRoot = join(root, ".agents", "skills");
const installed = (await readdir(skillRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const reviewed = Object.keys(lock.skills).sort();
if (JSON.stringify(installed) !== JSON.stringify(reviewed)) {
  throw Error("Installed skill folders differ from the reviewed lock");
}

for (const name of reviewed) {
  const skill = lock.skills[name];
  const folder = join(skillRoot, name);
  const entries = (
    await readdir(folder, { recursive: true, withFileTypes: true })
  ).filter((entry) => !entry.isDirectory());
  const paths = entries
    .map((entry) => join(entry.parentPath.slice(folder.length), entry.name))
    .map((entry) => entry.replace(/\\/g, "/").replace(/^\//, ""))
    .sort();
  if (
    JSON.stringify(paths) !== JSON.stringify(Object.keys(skill.files).sort())
  ) {
    throw Error(`Unreviewed or missing files in ${name}`);
  }
  for (const path of paths) {
    const content = await readFile(join(folder, path), "utf8");
    const hash = createHash("sha256")
      .update(content.replace(/\r\n/g, "\n"))
      .digest("hex");
    if (hash !== skill.files[path])
      throw Error(`Hash mismatch for ${name}/${path}`);
  }
}
log(`Verified ${reviewed.length} repository skill bundles`);
