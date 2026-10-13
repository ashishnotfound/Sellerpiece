import express, { type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { decryptToken, encryptToken } from "./crypto";
const cookieName = "ledgerboard_session";
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number().int(),
});
type Tokens = z.infer<typeof tokenSchema>;
function publicClient() {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key)
    throw Object.assign(new Error("Supabase is not configured"), {
      status: 503,
    });
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function writeSession(res: Response, tokens: Tokens) {
  res.cookie(
    cookieName,
    encryptToken(
      JSON.stringify(tokens),
      process.env.TOKEN_ENCRYPTION_KEY ?? "",
    ),
    {
      httpOnly: true,
      secure: (process.env.APP_URL ?? "").startsWith("https://"),
      sameSite: "lax",
      path: "/api",
      maxAge: 14 * 86400000,
    },
  );
}
export function parseSession(
  cookie: string | undefined,
  key: string,
): Tokens | null {
  if (!cookie) return null;
  const value = cookie
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  if (!value) return null;
  try {
    return tokenSchema.parse(
      JSON.parse(decryptToken(decodeURIComponent(value), key)),
    );
  } catch {
    return null;
  }
}
export async function sessionAccessToken(req: Request, res: Response) {
  const bearer = req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (bearer) return bearer;
  const session = parseSession(
    req.headers.cookie,
    process.env.TOKEN_ENCRYPTION_KEY ?? "",
  );
  if (!session)
    throw Object.assign(new Error("Sign in to access this workspace"), {
      status: 401,
    });
  if (session.expires_at <= Date.now() / 1000 + 60) {
    const { data, error } = await publicClient().auth.refreshSession({
      refresh_token: session.refresh_token,
    });
    if (error || !data.session)
      throw Object.assign(
        new Error("Your session has expired. Sign in again."),
        { status: 401 },
      );
    writeSession(res, {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at!,
    });
    return data.session.access_token;
  }
  return session.access_token;
}
export function sameOrigin(
  req: Request,
  res: Response,
  next: express.NextFunction,
) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  const expected = process.env.APP_URL ?? "http://127.0.0.1:5173";
  if (
    (origin && origin !== expected) ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return res.status(403).json({ error: "Origin not allowed" });
  next();
}
export const authRouter = express.Router();
authRouter.use((_req, res, next) => {
  if (process.env.APP_MODE !== "live")
    return res.status(404).json({ error: "Live authentication is disabled" });
  next();
});
authRouter.use(
  sameOrigin,
  rateLimit({
    windowMs: 15 * 60000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
authRouter.post("/login", async (req, res) => {
  const credentials = z
    .object({ email: z.email(), password: z.string().min(1).max(512) })
    .strict()
    .parse(req.body);
  if (!/^[a-f\d]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY ?? ""))
    return res
      .status(503)
      .json({ error: "Server session encryption is not configured" });
  const { data, error } =
    await publicClient().auth.signInWithPassword(credentials);
  if (error || !data.session)
    return res.status(401).json({ error: "Invalid email or password" });
  writeSession(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at!,
  });
  res.json({ signedIn: true });
});
authRouter.post("/logout", async (req, res) => {
  const session = parseSession(
    req.headers.cookie,
    process.env.TOKEN_ENCRYPTION_KEY ?? "",
  );
  if (session) {
    const client = publicClient();
    const established = await client.auth.setSession(session);
    if (!established.error) await client.auth.signOut({ scope: "local" });
  }
  res.clearCookie(cookieName, {
    httpOnly: true,
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    sameSite: "lax",
    path: "/api",
  });
  res.json({ signedOut: true });
});
