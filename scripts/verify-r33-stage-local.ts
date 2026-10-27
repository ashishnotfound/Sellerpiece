import { qualificationDatabase } from "../tests/fixtures/r25-database.ts";
import { readFile, writeFile } from "node:fs/promises";
const { db } = await qualificationDatabase();
try {
  await db.exec(await readFile("benchmarks/r33/stage.generated.sql", "utf8"));
  for (const patch of [
    "retry-policy-patch.sql",
    "retained-job-receipts-patch.sql",
  ])
    await db.exec(await readFile("benchmarks/r33/" + patch, "utf8"));
  await writeFile(
    "reports/r33-stage-final.json",
    JSON.stringify({
      at: new Date().toISOString(),
      passed: true,
      scope:
        "PGlite schema remap dry run; Auth schema is synthetic here, not managed qualification",
    }) + "\n",
  );
  console.log("Isolated schema dry run passed");
} catch (e) {
  console.log((e as Error).message);
  process.exitCode = 1;
} finally {
  await db.close();
}
