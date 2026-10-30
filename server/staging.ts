const target = "https://cmveqcqjfhwlpcgwqhks.supabase.co";
function allowed(env: NodeJS.ProcessEnv) {
  return (env.STAGING_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}
/** Additional deployment restriction; never replaces Auth, membership or RLS. */
export function assertStagingEmail(email: string | undefined) {
  if (process.env.SELLERPIECE_STAGING !== "true") return;
  if (!email || !allowed(process.env).includes(email.toLowerCase()))
    throw Object.assign(
      new Error(
        "Private staging is invitation-only. This email is not admitted. Ask the workspace owner to authorize your exact email address before registering or signing in.",
      ),
      { status: 403, code: "STAGING_EMAIL_NOT_ADMITTED" },
    );
}
/** Vercel supplies the stable branch hostname; never derive callbacks from request headers. */
export function initializeServerlessStaging(
  env: NodeJS.ProcessEnv = process.env,
) {
  if (!env.APP_URL && env.VERCEL_BRANCH_URL) {
    if (!/^[a-z\d-]+\.vercel\.app$/i.test(env.VERCEL_BRANCH_URL))
      throw new Error("Invalid Vercel branch origin");
    env.APP_URL = "https://" + env.VERCEL_BRANCH_URL;
  }
  validateServerlessStaging(env);
}
export function validateServerlessStaging(
  env: NodeJS.ProcessEnv = process.env,
) {
  const url = new URL(env.APP_URL ?? "http://invalid");
  if (
    env.SELLERPIECE_STAGING !== "true" ||
    env.VERCEL_ENV !== "preview" ||
    env.APP_MODE !== "live" ||
    env.SUPABASE_URL !== target ||
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".vercel.app") ||
    url.origin !== env.APP_URL ||
    !allowed(env).length ||
    allowed(env).some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    !/^[a-f\d]{64}$/i.test(env.TOKEN_ENCRYPTION_KEY ?? "") ||
    !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.SUPABASE_PUBLISHABLE_KEY ||
    !!env.DISPATCH_SECRET ||
    [
      "SELLERPIECE_R33_WORKER",
      "SELLERPIECE_R335_RESIDENT",
      "SELLERPIECE_R33_ENABLED",
      "AMAZON_AUTHORIZATION_VERIFIED",
      "AMAZON_LISTINGS_WRITE_ENABLED",
    ].some((key) => env[key] === "true")
  )
    throw new Error(
      "Explicit isolated Preview staging configuration required; worker and provider execution must remain disabled",
    );
}
