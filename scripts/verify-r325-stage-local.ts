import { readFile, writeFile } from "node:fs/promises";
import { qualificationDatabase } from "../tests/fixtures/r25-database";
const { db } = await qualificationDatabase();
let phase = "";
try {
  for (const file of [
    "stage.generated.sql",
    "seed.generated.sql",
    "qualify.sql",
  ]) {
    phase = file;
    await db.exec(await readFile("benchmarks/r325/" + file, "utf8"));
  }
  const result = await db.query(
    "select data from sellerpiece_r325_20261026_private.qualification_results",
  );
  await writeFile(
    "reports/r325-stage-local.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope:
          "PGlite dry run of dedicated cloud SQL schema/seed/qualification; not cloud timing",
        result: result.rows,
      },
      null,
      2,
    ) + "\n",
  );
  console.log("Dedicated-schema SQL dry run passed.");
} catch (error) {
  const message = (error as Error).message;
  await writeFile(
    "reports/r325-stage-local-failure.json",
    JSON.stringify({ at: new Date().toISOString(), phase, message }, null, 2) +
      "\n",
  );
  console.error("Dedicated-schema dry run failed at " + phase + ": " + message);
  process.exitCode = 1;
} finally {
  await db.close();
}
