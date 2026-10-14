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
  purpose: z.enum(["account", "recovery"]).optional(),
  recovery_until: z.number().optional(),
});
type Tokens = z.infer<typeof tokenSchema>;
function pkceClient(req: Request, res: Response) {
  let entries: Record<string, string> = {};
  const raw = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith("ledgerboard_verifier="))
    ?.slice("ledgerboard_verifier=".length);
  try {
    if (raw)
      entries = z
        .record(z.string(), z.string())
        .parse(
          JSON.parse(
            decryptToken(
              decodeURIComponent(raw),
              process.env.TOKEN_ENCRYPTION_KEY ?? "",
            ),
          ),
        );
  } catch {
    entries = {};
  }
  const save = () =>
    res.cookie(
      "ledgerboard_verifier",
      encryptToken(
        JSON.stringify(entries),
        process.env.TOKEN_ENCRYPTION_KEY ?? "",
      ),
      {
        httpOnly: true,
        secure: (process.env.APP_URL ?? "").startsWith("https://"),
        sameSite: "lax",
        path: "/api",
        maxAge: 3600000,
      },
    );
  const client = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        flowType: "pkce",
        // The SDK uses custom storage only when persistence is enabled.
        // This adapter persists verifiers exclusively; session tokens use our
        // separately encrypted HttpOnly session cookie below.
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: {
          getItem: (key) => entries[key] ?? null,
          setItem: (key, value) => {
            if (key.endsWith("-code-verifier")) entries[key] = value;
          },
          removeItem: (key) => {
            delete entries[key];
          },
        },
      },
    },
  );
  return { client, save };
}
export function publicClient() {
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
  if (session.purpose === "recovery")
    throw Object.assign(new Error("Finish resetting your password first"), {
      status: 403,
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
    skip: (req) => req.method === "GET",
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

authRouter.post("/signup", async (req, res) => {
  const input = z
    .object({
      email: z.email(),
      password: z.string().min(12).max(128),
      fullName: z.string().trim().min(1).max(100),
    })
    .strict()
    .parse(req.body);
  const flow = pkceClient(req, res);
  const { error } = await flow.client.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { full_name: input.fullName },
      emailRedirectTo: `${process.env.APP_URL}/verify-email`,
    },
  });
  flow.save();
  if (error)
    return res.status(400).json({
      error:
        "Signup could not be completed. Check your details or try again later.",
    });
  res.status(202).json({
    message:
      "Check your email to verify your account. Testing access also requires approval.",
  });
});
authRouter.post("/forgot-password", async (req, res) => {
  const { email } = z.object({ email: z.email() }).strict().parse(req.body);
  const flow = pkceClient(req, res);
  const { error } = await flow.client.auth.resetPasswordForEmail(email, {
    redirectTo: `${process.env.APP_URL}/reset-password`,
  });
  flow.save();
  if (error)
    return res.status(503).json({
      error: "Password recovery is temporarily unavailable. Try again later.",
    });
  res.status(202).json({
    message:
      "If an account exists for this email, a recovery link has been requested.",
  });
});
authRouter.post("/confirm", async (req, res) => {
  const input = z
    .object({
      tokenHash: z.string().min(16).max(512),
      type: z.enum(["email", "recovery"]),
    })
    .strict()
    .parse(req.body);
  const { data, error } = await publicClient().auth.verifyOtp({
    token_hash: input.tokenHash,
    type: input.type,
  });
  if (error || !data.session)
    return res.status(400).json({
      error: "This link is invalid or has expired. Request a new link.",
    });
  writeSession(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at!,
    purpose: input.type === "recovery" ? "recovery" : "account",
    ...(input.type === "recovery"
      ? { recovery_until: Date.now() + 15 * 60000 }
      : {}),
  });
  res.json({ next: input.type === "recovery" ? "/reset-password" : "/app" });
});
authRouter.post("/exchange", async (req, res) => {
  const { code, flowId } = z
    .object({
      code: z.string().min(16).max(512),
      flowId: z
        .string()
        .regex(/^[a-f0-9]{32}$/)
        .optional(),
    })
    .strict()
    .parse(req.body);
  const flow = pkceClient(req, res);
  const { data, error } = await flow.client.auth.exchangeCodeForSession(
    code,
    flowId ? { flowId } : undefined,
  );
  flow.save();
  if (error || !data.session)
    return res
      .status(400)
      .json({
        error:
          "This link has expired or was opened in another browser. Request a new link in this browser.",
      });
  // SDK returns this from the server-held verifier suffix, not URL input.
  const recovery =
    (data as typeof data & { redirectType?: string }).redirectType ===
    "recovery";
  writeSession(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at!,
    purpose: recovery ? "recovery" : "account",
    ...(recovery ? { recovery_until: Date.now() + 15 * 60000 } : {}),
  });
  res.json({ next: recovery ? "/reset-password" : "/app" });
});
authRouter.post("/reset-password", async (req, res) => {
  const { password } = z
    .object({ password: z.string().min(12).max(128) })
    .strict()
    .parse(req.body);
  const session = parseSession(
    req.headers.cookie,
    process.env.TOKEN_ENCRYPTION_KEY ?? "",
  );
  if (
    !session ||
    session.purpose !== "recovery" ||
    (session.recovery_until ?? 0) < Date.now()
  )
    return res.status(403).json({
      error: "Open a valid recovery link before resetting your password.",
    });
  const client = publicClient();
  const established = await client.auth.setSession(session);
  if (established.error)
    return res
      .status(401)
      .json({ error: "Recovery session expired. Request a new link." });
  const updated = await client.auth.updateUser({ password });
  if (updated.error)
    return res.status(400).json({
      error:
        "Password could not be changed. Use a new password of at least 12 characters.",
    });
  await client.auth.signOut({ scope: "global" });
  res.clearCookie(cookieName, { path: "/api" });
  res.json({ message: "Password updated. Sign in with your new password." });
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
