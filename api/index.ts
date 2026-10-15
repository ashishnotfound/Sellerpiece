import { createApp } from "../server/app";
// Dedicated Node entrypoint: no listen(), filesystem fixture writes or daemon startup.
if (process.env.APP_MODE !== "live")
  throw new Error(
    "Serverless hosting requires APP_MODE=live; fixture persistence is disabled.",
  );
const app = createApp();
export const config = { maxDuration: 60 };
export default app;
