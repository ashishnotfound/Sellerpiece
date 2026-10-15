import { randomUUID, createHmac } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { serviceClient } from "./supabase";
const observed = new Map<string, number>();
export type PlatformEvent = {
  kind:
    | "login_success"
    | "login_failure"
    | "authenticated_activity"
    | "api_error"
    | "slow_request"
    | "provider_check"
    | "page_view"
    | "signup"
    | "admin_denied";
  surface: "public" | "app" | "admin" | "system";
  userId?: string;
  route?: string;
  visitor?: string;
  session?: string;
  referrer?: string;
  category?: string;
  requestId?: string;
  durationMs?: number;
  provider?: string;
};
export async function platformEvent(e: PlatformEvent) {
  if (process.env.APP_MODE !== "live") return;
  const r = await serviceClient().rpc("record_platform_event", {
    p_kind: e.kind,
    p_surface: e.surface,
    p_user: e.userId ?? null,
    p_route: e.route ?? "",
    p_visitor: e.visitor ?? null,
    p_referrer: e.referrer ?? null,
    p_category: e.category ?? "",
    p_request: e.requestId ?? null,
    p_duration: e.durationMs ?? null,
    p_provider: e.provider ?? null,
    p_session: e.session ?? null,
  });
  if (r.error)
    console.warn(
      JSON.stringify({
        event: "platform_telemetry_unavailable",
        component: e.surface,
      }),
    );
}
export async function authenticatedActivity(userId: string) {
  if (Date.now() - (observed.get(userId) ?? 0) < 300000) return;
  observed.set(userId, Date.now());
  if (observed.size > 10000) observed.clear();
  await platformEvent({
    kind: "authenticated_activity",
    surface: "app",
    userId,
  }).catch(() => {});
}
export function visitorHash(id: string) {
  const key =
    process.env.ANALYTICS_HASH_KEY ?? process.env.TOKEN_ENCRYPTION_KEY;
  if (!key || key.length < 32)
    throw Object.assign(
      Error("Privacy-preserving analytics is not configured"),
      { status: 503 },
    );
  return createHmac("sha256", key)
    .update("sellerpiece-consented-visitor:" + id)
    .digest("hex");
}
export function observeRequests(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const started = Date.now(),
    requestId = randomUUID();
  res.setHeader("X-Request-ID", requestId);
  res.locals.requestId = requestId;
  res.on("finish", () => {
    if (
      process.env.APP_MODE !== "live" ||
      !req.originalUrl.startsWith("/api/") ||
      req.originalUrl.startsWith("/api/health")
    )
      return;
    const surface = req.originalUrl.startsWith("/api/admin")
      ? "admin"
      : req.originalUrl.startsWith("/api/internal")
        ? "system"
        : req.originalUrl.startsWith("/api/visitors")
          ? "public"
          : "app";
    const route =
      (
        req.baseUrl +
        (typeof req.route?.path === "string" ? req.route.path : "")
      )
        .replace(/[^a-zA-Z0-9/:_-]/g, "")
        .slice(0, 100) || "/api/unmatched";
    const duration = Date.now() - started;
    // Best-effort operational counters; never record request bodies, queries, tokens, IPs or error payloads.
    void (async () => {
      try {
        await serviceClient().rpc("record_api_window", {
          p_surface: surface,
          p_route: route,
          p_status: res.statusCode,
          p_duration: duration,
        });
      } catch {
        /* best-effort counter */
      }
    })();
    if (res.statusCode >= 400 || duration > 2000)
      void platformEvent({
        kind: res.statusCode >= 400 ? "api_error" : "slow_request",
        surface,
        route,
        category: "http_" + res.statusCode,
        requestId,
        durationMs: duration,
      }).catch(() => {});
  });
  next();
}
