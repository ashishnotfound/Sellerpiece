import { createClient } from "@supabase/supabase-js";
import type { Request, Response } from "express";
import { sessionAccessToken, parseSession } from "./sessions";
import { serviceClient } from "./supabase";
import { platformEvent } from "./platform-observability";
import { assertStagingEmail } from "./staging";
export type PlatformIdentity = { userId: string; aal: "aal1" | "aal2" };
export function requireStrongOwner(identity: PlatformIdentity, owner: boolean) {
  if (!owner)
    throw Object.assign(Error("Platform owner access required"), {
      status: 403,
    });
  if (identity.aal !== "aal2")
    throw Object.assign(
      Error(
        "Verify an authenticator code before opening platform administration",
      ),
      { status: 403, code: "MFA_REQUIRED" },
    );
}
export async function platformSession(
  req: Request,
  res: Response,
): Promise<PlatformIdentity> {
  if (process.env.SELLERPIECE_STAGING === "true")
    throw Object.assign(
      Error("Private staging platform administration is unavailable"),
      { status: 403 },
    );
  if (process.env.APP_MODE !== "live")
    throw Object.assign(
      Error("Platform administration requires a verified live account"),
      { status: 401 },
    );
  const token = await sessionAccessToken(req, res),
    client = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    ),
    user = await client.auth.getUser(token);
  if (user.error || !user.data.user?.email_confirmed_at)
    throw Object.assign(Error("Verified sign-in required"), { status: 401 });
  assertStagingEmail(user.data.user.email);
  const claims = JSON.parse(
    Buffer.from(token.split(".")[1], "base64url").toString(),
  ) as { session_id?: string; aal?: string };
  if (!claims.session_id || !/^[0-9a-f-]{36}$/i.test(claims.session_id))
    throw Object.assign(Error("Sign in again"), { status: 401 });
  const id = user.data.user.id,
    role = await serviceClient().rpc("platform_owner_status", { p_actor: id });
  const active = await serviceClient().rpc("platform_session_active", {
    p_actor: id,
    p_session: claims.session_id,
  });
  if (active.error || active.data !== true)
    throw Object.assign(Error("Your session has ended. Sign in again."), {
      status: 401,
    });
  if (role.error)
    throw Object.assign(Error("Platform authorization is unavailable"), {
      status: 503,
    });
  if (!role.data) {
    await platformEvent({
      kind: "admin_denied",
      surface: "admin",
      userId: id,
      route: "/api/admin",
      category: "owner_role_required",
    }).catch(() => {});
    throw Object.assign(Error("Platform owner access required"), {
      status: 403,
    });
  }
  // getUser has already validated this exact access token with Supabase; user_metadata is never used.
  let aal: "aal1" | "aal2" = "aal1";
  try {
    if (
      JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())
        .aal === "aal2"
    )
      aal = "aal2";
  } catch {
    /* malformed tokens remain low-assurance and fail closed */
  }
  return { userId: id, aal };
}
export async function platformMfaClient(req: Request, res: Response) {
  const managed = parseSession(
    req.headers.cookie,
    process.env.TOKEN_ENCRYPTION_KEY ?? "",
  );
  if (!managed) throw Object.assign(Error("Sign in again"), { status: 401 });
  const access = await sessionAccessToken(req, res),
    client = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  const result = await client.auth.setSession({
    access_token: access,
    refresh_token: managed.refresh_token,
  });
  if (result.error)
    throw Object.assign(Error("Sign in again"), { status: 401 });
  return client;
}
