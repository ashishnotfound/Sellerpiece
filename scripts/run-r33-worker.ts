import { runDevelopmentWorker } from "../server/recommendation-worker-runtime";
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
await runDevelopmentWorker(process.env, controller.signal);
