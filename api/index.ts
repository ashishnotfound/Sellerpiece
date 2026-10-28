import { createApp } from "../server/app";
import { initializeServerlessStaging } from "../server/staging";
// Dedicated Node entrypoint: no listen(), filesystem fixture writes or daemon startup.
if (process.env.APP_MODE !== "live")
  throw new Error(
    "Serverless hosting requires APP_MODE=live; fixture persistence is disabled.",
  );
initializeServerlessStaging();
const app = createApp();
// Vercel overwrites X-Forwarded-For. Trust only its single ingress hop here;
// local and self-hosted createApp callers retain Express's default boundary.
app.set("trust proxy", 1);
export const config = { maxDuration: 60 };
export default app;
