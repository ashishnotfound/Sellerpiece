import express from "express";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { assertStagingEmail } from "./staging";
import { sessionAccessToken, sameOrigin } from "./sessions";
import { authenticate, requireWriter, serviceClient } from "./supabase";
export const accountRouter = express.Router();
accountRouter.use((req, res, next) => {
  if (process.env.APP_MODE !== "live")
    return res.status(404).json({ error: "Live accounts are disabled" });
  next();
});
accountRouter.use(sameOrigin);
accountRouter.get("/session", async (req, res) => {
  const token = await sessionAccessToken(req, res);
  const client = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const user = await client.auth.getUser(token);
  if (user.error || !user.data.user)
    return res.status(401).json({ error: "Sign in again" });
  if (!user.data.user.email_confirmed_at)
    return res.status(403).json({
      error: "Verify your email before opening your workspace.",
      code: "EMAIL_UNVERIFIED",
    });
  assertStagingEmail(user.data.user.email);
  const profile = await client
    .from("account_profiles")
    .select("full_name,approval,default_workspace,onboarding_completed")
    .eq("user_id", user.data.user.id)
    .maybeSingle();
  if (profile.error) throw profile.error;
  if (!profile.data)
    return res
      .status(401)
      .json({ error: "Account session is unavailable. Sign in again." });
  const memberships = await client
    .from("memberships")
    .select("tenant_id,role,tenants(name)")
    .eq("user_id", user.data.user.id)
    .order("tenant_id");
  if (memberships.error) throw memberships.error;
  res.set("Cache-Control", "no-store").json({
    email: user.data.user.email,
    userId: user.data.user.id,
    ...profile.data,
    workspaces: memberships.data,
  });
});
accountRouter.post("/onboarding", async (req, res) => {
  const identity = await authenticate(req, res);
  requireWriter(identity);
  const input = z
    .object({
      businessName: z.string().trim().min(1).max(100),
      currency: z.enum(["INR", "USD"]),
      country: z.enum(["IN", "US"]),
      timezone: z.enum(["Asia/Calcutta", "UTC", "America/New_York"]),
    })
    .strict()
    .parse(req.body);
  if ((input.currency === "INR") !== (input.country === "IN"))
    return res.status(400).json({ error: "Currency must match your country" });
  const { error } = await serviceClient().rpc("complete_onboarding", {
    p_user: identity.userId,
    p_tenant: identity.tenantId,
    p_name: input.businessName,
    p_preferences: { ...input, lowStockDays: 30 },
  });
  if (error) throw error;
  res.json({ completed: true });
});
accountRouter.patch("/profile", async (req, res) => {
  const identity = await authenticate(req, res);
  const { fullName } = z
    .object({ fullName: z.string().trim().min(1).max(100) })
    .strict()
    .parse(req.body);
  const { error } = await serviceClient()
    .from("account_profiles")
    .update({ full_name: fullName, updated_at: new Date().toISOString() })
    .eq("user_id", identity.userId);
  if (error) throw error;
  res.json({ updated: true });
});
