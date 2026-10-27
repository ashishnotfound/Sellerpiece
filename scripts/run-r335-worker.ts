/** Explicit supervised development command only. Never imported by app startup. */
import { randomUUID } from "node:crypto";
import { runDevelopmentWorker } from "../server/recommendation-worker-runtime";
import { recommendationFailure } from "../server/recommendation-worker";
const controller = new AbortController(),
  runId = randomUUID();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
try {
  const stats = await runDevelopmentWorker(process.env, controller.signal, {
    resident: true,
    emit: (event) =>
      process.stdout.write(
        JSON.stringify({
          entryPoint: "development_resident",
          runId,
          ...event,
        }) + "\n",
      ),
  });
  process.stdout.write(
    JSON.stringify({
      event: "resident_exit",
      entryPoint: "development_resident",
      runId,
      stats,
    }) + "\n",
  );
} catch (error) {
  process.stderr.write(
    JSON.stringify({
      event: "resident_exit_error",
      entryPoint: "development_resident",
      runId,
      category: recommendationFailure(error),
    }) + "\n",
  );
  process.exitCode = 1;
}
