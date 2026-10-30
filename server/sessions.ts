import express, { type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { createHash } from "node:crypto";
import { decryptToken, encryptToken } from "./crypto";
import { platformEvent, visitorHash } from "./platform-observability";
import { assertStagingEmail } from "./staging";
import {
  confirmationEmailHash,
  consumeSignupFlow,
  createSignupFlow,
} from "./signup-flow";
const cookieName = "ledgerboard_session";
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number().int(),
  purpose: z.enum(["account", "recovery"]).optional(),
  recovery_until: z.number().optional(),
});
type Tokens = z.infer<typeof tokenSchema>;
async function accountDestination(accessToken: string, userId: string) {
  const client = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const result = await client
    .from("account_profiles")
    .select("onboarding_completed")
    .eq("user_id", userId)
    .maybeSingle();
  return !result.error && result.data && !result.data.onboarding_completed
    ? "/onboarding"
    : "/app";
}
function pkceClient(
  req: Request,
  res: Response,
  supplied?: Record<string, string>,
  persist?: (entries: Record<string, string>) => Promise<void>,
) {
  let entries: Record<string, string> = supplied ?? {};
  const raw = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith("ledgerboard_verifier="))
    ?.slice("ledgerboard_verifier=".length);
  try {
    if (raw && supplied === undefined)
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
          setItem: async (key, value) => {
            if (key.endsWith("-code-verifier")) {
              entries[key] = value;
              // Supabase awaits this before dispatching the confirmation email.
              if (persist && !key.endsWith("-flows-code-verifier"))
                await persist(
                  Object.fromEntries(
                    Object.entries(entries).filter(
                      ([name]) => !name.endsWith("-flows-code-verifier"),
                    ),
                  ),
                );
            }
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
  ) {
    console.warn(
      JSON.stringify({
        event: "auth_request_denied",
        gate: "sameOrigin",
        code: "ORIGIN_NOT_ALLOWED",
      }),
    );
    return res.status(403).json({
      error:
        "Origin not allowed. Open the official SellerPiece link and try again.",
      code: "ORIGIN_NOT_ALLOWED",
    });
  }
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
    handler: (_req, res) =>
      res.status(429).json({
        error:
          "Too many authentication requests. Please try again in a few minutes.",
        retryAfter: 900,
      }),
  }),
);
authRouter.post("/login", async (req, res) => {
  const credentials = z
    .object({ email: z.email(), password: z.string().min(1).max(512) })
    .strict()
    .parse(req.body);
  assertStagingEmail(credentials.email);
  if (!/^[a-f\d]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY ?? ""))
    return res
      .status(503)
      .json({ error: "Server session encryption is not configured" });
  const { data, error } =
    await publicClient().auth.signInWithPassword(credentials);
  if (error || !data.session) {
    await platformEvent({
      kind: "login_failure",
      surface: "app",
      route: "/api/auth/login",
      category:
        error?.code === "email_not_confirmed"
          ? "email_unverified"
          : "invalid_credentials",
    }).catch(() => {});
    return error?.code === "email_not_confirmed"
      ? res.status(403).json({
          error: "Verify your email before signing in.",
          code: "EMAIL_UNVERIFIED",
        })
      : res.status(401).json({ error: "Invalid email or password" });
  }
  if (!data.user?.email_confirmed_at)
    return res.status(403).json({
      error: "Verify your email before signing in.",
      code: "EMAIL_UNVERIFIED",
    });
  assertStagingEmail(data.user.email);
  writeSession(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at!,
  });
  await platformEvent({
    kind: "login_success",
    surface: "app",
    userId: data.user.id,
    route: "/api/auth/login",
  }).catch(() => {});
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
  assertStagingEmail(input.email);
  const durable = createSignupFlow(input.email);
  const flow = pkceClient(req, res, durable ? {} : undefined, durable?.persist);
  const { data, error } = await flow.client.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { full_name: input.fullName },
      emailRedirectTo: `${process.env.APP_URL}/verify-email${durable ? `?email_flow=${durable.reference}` : ""}`,
    },
  });
  if (!durable) flow.save();
  if (error)
    return res.status(400).json({
      error:
        "Signup could not be completed. Check your details or try again later.",
    });
  const visitor = req.headers["x-analytics-visitor"];
  if (
    process.env.VISITOR_ANALYTICS_ENABLED === "true" &&
    req.headers["x-analytics-consent"] === "yes" &&
    typeof visitor === "string" &&
    z.uuid().safeParse(visitor).success &&
    data.user?.identities?.length
  ) {
    try {
      await platformEvent({
        kind: "signup",
        surface: "public",
        userId: data.user.id,
        route: "/signup",
        visitor: visitorHash(visitor),
      });
    } catch {
      /* registration must not depend on optional analytics */
    }
  }
  res.status(202).json({
    message:
      "Check your inbox for a verification link. Confirm your email to open your workspace.",
  });
});

const resendInput = z.object({ email: z.email().max(254) }).strict();
const resendHandler = (_req: Request, res: Response) => {
  const retryAfter = Math.max(1, Number(res.getHeader("Retry-After")) || 60);
  return res.set("Retry-After", String(retryAfter)).status(429).json({
    error: "Please wait before requesting another verification email.",
    retryAfter,
  });
};
authRouter.post(
  "/resend-verification",
  (req, res, next) => {
    req.body = resendInput.parse(req.body);
    next();
  },
  rateLimit({
    windowMs: 3600000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: resendHandler,
  }),
  rateLimit({
    windowMs: 60000,
    limit: 1,
    keyGenerator: (req) =>
      createHash("sha256")
        .update(String(req.body.email).trim().toLowerCase())
        .digest("hex"),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: resendHandler,
  }),
  async (req, res) => {
    const { email } = resendInput.parse(req.body);
    assertStagingEmail(email);
    const durable = createSignupFlow(email);
    const flow = pkceClient(
      req,
      res,
      durable ? {} : undefined,
      durable?.persist,
    );
    const { error } = await flow.client.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: `${process.env.APP_URL}/verify-email${durable ? `?email_flow=${durable.reference}` : ""}`,
      },
    });
    if (!durable) flow.save();
    if (
      error &&
      ["over_email_send_rate_limit", "over_request_rate_limit"].includes(
        error.code ?? "",
      )
    )
      return resendHandler(req, res);
    if (
      error &&
      ((error.status ?? 0) >= 500 ||
        error.code === "email_address_not_authorized")
    )
      return res.status(503).json({
        error:
          "Verification email could not be sent right now. Try again later.",
      });
    // Use the same response for unknown/already verified accounts.
    res.status(202).json({
      message:
        "If this address needs verification, a new link has been requested. Check your inbox and spam folder.",
      retryAfter: 60,
    });
  },
);
authRouter.post("/forgot-password", async (req, res) => {
  const { email } = z.object({ email: z.email() }).strict().parse(req.body);
  assertStagingEmail(email);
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
      type: z.enum(["email", "recovery", "magiclink", "email_change"]),
    })
    .strict()
    .parse(req.body);
  const { data, error } = await publicClient().auth.verifyOtp({
    token_hash: input.tokenHash,
    type: input.type,
  });
  if (!error && input.type === "email_change" && !data.session)
    return res.status(202).json({
      message:
        "Confirm the link in both your current and new inboxes to finish changing your email.",
    });
  if (error || !data.session)
    return res.status(400).json({
      error:
        "This link is invalid, expired or already used. Request a new link, or log in if your email is already verified.",
    });
  if (!data.user?.email_confirmed_at)
    return res.status(403).json({
      error: "Email confirmation is required before opening your workspace.",
    });
  assertStagingEmail(data.user.email);
  writeSession(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at!,
    purpose: input.type === "recovery" ? "recovery" : "account",
    ...(input.type === "recovery"
      ? { recovery_until: Date.now() + 15 * 60000 }
      : {}),
  });
  res.json({
    next:
      input.type === "recovery"
        ? "/reset-password"
        : await accountDestination(data.session.access_token, data.user.id),
  });
});
authRouter.post("/exchange", async (req, res) => {
  const { code, flowId, emailFlow } = z
    .object({
      code: z.string().min(16).max(512),
      emailFlow: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      flowId: z
        .string()
        .regex(/^[a-f0-9]{32}$/)
        .optional(),
    })
    .strict()
    .parse(req.body);
  // Consume before exchange: concurrent/replayed links cannot obtain a session.
  // A failed exchange burns this flow; request a fresh email or sign in again.
  const stored = emailFlow ? await consumeSignupFlow(emailFlow) : null;
  if (emailFlow && !stored)
    return res.status(400).json({
      error:
        "This confirmation link has expired or was already used. Request a new email or sign in.",
    });
  const flow = pkceClient(req, res, stored?.entries);
  const { data, error } = await flow.client.auth.exchangeCodeForSession(
    code,
    flowId ? { flowId } : undefined,
  );
  if (!stored) flow.save();
  if (error || !data.session)
    return res.status(400).json({
      error:
        "This link has expired or was opened in another browser. Request a new link in this browser.",
    });
  if (!data.user?.email_confirmed_at)
    return res.status(403).json({
      error: "Email confirmation is required before opening your workspace.",
    });
  assertStagingEmail(data.user.email);
  // SDK returns this from the server-held verifier suffix, not URL input.
  const recovery =
    (data as typeof data & { redirectType?: string }).redirectType ===
    "recovery";
  if (
    stored &&
    (recovery ||
      !data.user.email ||
      confirmationEmailHash(data.user.email) !== stored.emailHash)
  )
    return res
      .status(403)
      .json({ error: "Confirmation identity does not match this signup." });
  writeSession(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at!,
    purpose: recovery ? "recovery" : "account",
    ...(recovery ? { recovery_until: Date.now() + 15 * 60000 } : {}),
  });
  res.json({
    next: recovery
      ? "/reset-password"
      : await accountDestination(data.session.access_token, data.user.id),
  });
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
