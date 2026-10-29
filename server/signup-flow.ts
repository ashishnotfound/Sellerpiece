import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { decryptToken, encryptToken, hashState } from "./crypto";
import { assertStagingEmail } from "./staging";
const capsule = z
  .object({
    purpose: z.literal("signup"),
    emailHash: z.string().regex(/^[a-f0-9]{64}$/),
    entries: z.record(
      z.string().endsWith("-code-verifier"),
      z
        .string()
        .min(1)
        .max(512)
        .refine((v) => !v.includes("/")),
    ),
  })
  .strict()
  .refine(
    (v) =>
      Object.keys(v.entries).length >= 1 &&
      Object.keys(v.entries).length <= 2 &&
      new Set(Object.values(v.entries)).size === 1,
  );
function database() {
  if (
    process.env.SELLERPIECE_STAGING !== "true" ||
    process.env.SUPABASE_URL !== "https://cmveqcqjfhwlpcgwqhks.supabase.co" ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    throw Object.assign(
      new Error("Isolated confirmation storage is unavailable"),
      { status: 503 },
    );
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export const confirmationEmailHash = (email: string) =>
  hashState(email.trim().toLowerCase());
export function createSignupFlow(email: string) {
  if (process.env.SELLERPIECE_STAGING !== "true") return null;
  assertStagingEmail(email);
  const client = database();
  const reference = randomBytes(32).toString("hex");
  const emailHash = confirmationEmailHash(email);
  let persisted = false;
  return {
    reference,
    async persist(entries: Record<string, string>) {
      const fresh = { ...entries };
      // The SDK dual-writes a flow slot and a legacy alias. Persist both on
      // its first awaited write, before the provider can send the email.
      for (const [key, value] of Object.entries(fresh)) {
        const legacy = key.replace(
          /-flow-[a-f0-9]{32}-code-verifier$/,
          "-code-verifier",
        );
        if (legacy !== key) fresh[legacy] = value;
      }
      const value = capsule.parse({
        purpose: "signup",
        emailHash,
        entries: fresh,
      });
      if (persisted) return;
      const { error } = await client.rpc("r40_signup_confirmation", {
        p_action: "store",
        p_hash: hashState(reference),
        p_email_hash: emailHash,
        p_capsule: encryptToken(
          JSON.stringify(value),
          process.env.TOKEN_ENCRYPTION_KEY ?? "",
        ),
      });
      if (error)
        throw Object.assign(
          new Error(
            "Confirmation storage is temporarily unavailable. Try again later.",
          ),
          { status: 503 },
        );
      persisted = true;
    },
  };
}
export async function consumeSignupFlow(reference: string) {
  if (!/^[a-f0-9]{64}$/.test(reference)) return null;
  const { data, error } = await database().rpc("r40_signup_confirmation", {
    p_action: "consume",
    p_hash: hashState(reference),
  });
  if (error)
    throw Object.assign(
      new Error("Confirmation storage is temporarily unavailable"),
      { status: 503 },
    );
  if (!data) return null;
  try {
    return capsule.parse(
      JSON.parse(decryptToken(data, process.env.TOKEN_ENCRYPTION_KEY ?? "")),
    );
  } catch {
    return null;
  }
}
