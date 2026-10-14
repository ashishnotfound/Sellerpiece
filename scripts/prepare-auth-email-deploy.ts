import "dotenv/config";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const project = "owrztiubkhgfnsyiczzi";
if (process.env.SUPABASE_URL !== `https://${project}.supabase.co`)
  throw new Error("Email deployment project mismatch");
const snapshot = JSON.parse(
  await readFile(".testdata/auth-mail-before.private.json", "utf8"),
);
const directory = path.resolve(".testdata/auth-email-deploy");
await mkdir(path.join(directory, "supabase/templates"), { recursive: true });
for (const file of [
  "confirmation",
  "recovery",
  "email_change",
  "magic_link",
  "password_changed",
])
  await copyFile(
    `supabase/templates/${file}.html`,
    path.join(directory, `supabase/templates/${file}.html`),
  );
const site = process.env.APP_URL ?? "http://127.0.0.1:5173";
const parsed = new URL(site);
if (
  parsed.protocol !== "https:" &&
  !["127.0.0.1", "localhost"].includes(parsed.hostname)
)
  throw new Error("Public authentication URLs require HTTPS");
const string = (value: string) => JSON.stringify(value);
let configuration = `project_id = "sellerboard"\n[auth]\nenable_signup = true\nminimum_password_length = 12\nsite_url = ${string(site)}\nadditional_redirect_urls = [${string(site + "/verify-email")},${string(site + "/reset-password")}]\n[auth.email]\nenable_signup = true\nenable_confirmations = true\ndouble_confirm_changes = true\nmax_frequency = "60s"\n`;
const provided = Boolean(process.env.SMTP_HOST);
const smtpReady =
  provided ||
  Boolean(
    snapshot.smtp_host && snapshot.smtp_admin_email && snapshot.smtp_pass,
  );
if (provided) {
  if (process.env.SMTP_SENDER_VERIFIED !== "true")
    throw new Error(
      "Verify the sender/domain with the provider and set SMTP_SENDER_VERIFIED=true before deploying SMTP",
    );
  const fields = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"] as const;
  if (fields.some((field) => !process.env[field]))
    throw new Error(
      "SMTP requires host, username, password and verified sender email in private configuration",
    );
  const port = Number(process.env.SMTP_PORT ?? 587);
  if (![465, 587, 2525].includes(port))
    throw new Error("Use the provider's supported secure SMTP submission port");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.SMTP_FROM!))
    throw new Error("A verified sender email is required");
  configuration += `[auth.email.smtp]\nenabled = true\nhost = ${string(process.env.SMTP_HOST!)}\nport = ${port}\nuser = ${string(process.env.SMTP_USER!)}\npass = ${string(process.env.SMTP_PASS!)}\nadmin_email = ${string(process.env.SMTP_FROM!)}\nsender_name = ${string(process.env.SMTP_SENDER_NAME ?? "SellerLayer")}\n`;
}
if (smtpReady) {
  for (const [kind, subject] of [
    ["confirmation", "Verify your email address | SellerLayer"],
    ["recovery", "Reset your SellerLayer password"],
    ["email_change", "Confirm your SellerLayer email change"],
    ["magic_link", "Your secure SellerLayer sign-in link"],
  ])
    configuration += `[auth.email.template.${kind}]\nsubject = ${string(subject)}\ncontent_path = "./supabase/templates/${kind}.html"\n`;
  configuration +=
    '[auth.email.notification.password_changed]\nenabled = true\nsubject = "Your SellerLayer password was changed"\ncontent_path = "./supabase/templates/password_changed.html"\n';
}
await writeFile(path.join(directory, "supabase/config.toml"), configuration, {
  mode: 0o600,
});
await writeFile(
  "reports/auth-email-deployment.json",
  JSON.stringify(
    {
      project,
      at: new Date().toISOString(),
      smtpConfigured: smtpReady,
      templatesPrepared: 5,
      templatesIncluded: smtpReady,
      emailDeliveryVerified: false,
      blocker: smtpReady
        ? null
        : "No SMTP provider credentials or verified sender are configured; the default provider restricts public delivery and custom templates.",
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify({
    project,
    privateConfigurationPrepared: true,
    templatesIncluded: smtpReady,
    blocked: !smtpReady,
  }),
);
