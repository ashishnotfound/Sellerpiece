import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { sameOrigin } from "./sessions";
import { platformEvent, visitorHash } from "./platform-observability";
export const visitorRouter = express.Router();
visitorRouter.get("/config", (_req, res) => {
  res
    .set("Cache-Control", "no-store")
    .json({ enabled: process.env.VISITOR_ANALYTICS_ENABLED === "true" });
});
visitorRouter.use(
  sameOrigin,
  rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
visitorRouter.post("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (process.env.VISITOR_ANALYTICS_ENABLED !== "true")
    return res.status(202).json({ recorded: false, reason: "disabled" });
  const input = z
    .object({
      consent: z.literal(true),
      visitorId: z.uuid(),
      sessionId: z.uuid(),
      page: z.enum([
        "/",
        "/features",
        "/about",
        "/support",
        "/login",
        "/signup",
        "/privacy",
        "/terms",
      ]),
      referrerHost: z
        .string()
        .max(200)
        .regex(/^$|^[a-zA-Z0-9.-]+$/)
        .default(""),
    })
    .strict()
    .parse(req.body);
  if (
    req.headers.dnt === "1" ||
    req.headers["sec-gpc"] === "1" ||
    /bot|spider|crawler|headless/i.test(req.headers["user-agent"] ?? "")
  )
    return res
      .status(202)
      .json({ recorded: false, reason: "privacy_or_bot_filter" });
  await platformEvent({
    kind: "page_view",
    surface: "public",
    route: input.page,
    visitor: visitorHash(input.visitorId),
    session: visitorHash("session:" + input.sessionId),
    referrer: input.referrerHost || undefined,
  });
  res.status(202).json({ recorded: process.env.APP_MODE === "live" });
});
