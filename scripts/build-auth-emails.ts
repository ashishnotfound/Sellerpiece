import "dotenv/config";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
export const emailDefinitions = [
  {
    file: "confirmation.html",
    subject: "Verify your email address | SellerLayer",
    label: "VERIFY YOUR EMAIL",
    title: "Welcome to SellerLayer",
    body: "Your SellerLayer account is almost ready. Please confirm your email address to activate your account and securely access your seller dashboard.",
    button: "Verify Email Address",
    url: "{{ .SiteURL }}/verify-email?token_hash={{ .TokenHash }}&amp;type=email",
    security:
      "This one-time link expires. If you didn't create this account, you can safely ignore this email.",
  },
  {
    file: "recovery.html",
    subject: "Reset your SellerLayer password",
    label: "PASSWORD RECOVERY",
    title: "Reset Your Password",
    body: "We received a request to reset your SellerLayer password. Use the secure link below to create a new password.",
    button: "Reset Password",
    url: "{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&amp;type=recovery",
    security:
      "This one-time link expires. If you didn't request this change, you can safely ignore this email. Your password will stay unchanged.",
  },
  {
    file: "email_change.html",
    subject: "Confirm your SellerLayer email change",
    label: "EMAIL ADDRESS CHANGE",
    title: "Confirm your new email address.",
    body: "A change of email address to {{ .NewEmail }} was requested for your SellerLayer account. Follow this link to confirm the change. You may need to confirm messages sent to both your current and new addresses.",
    button: "Confirm email change",
    url: "{{ .ConfirmationURL }}",
    security:
      "If you did not request this change, do not confirm it. Sign in through the SellerLayer website and secure your account.",
  },
  {
    file: "magic_link.html",
    subject: "Your secure SellerLayer sign-in link",
    label: "SECURE SIGN IN",
    title: "Sign in to your workspace.",
    body: "Use this one-time link to sign in securely to your SellerLayer account. No password is included in this email.",
    button: "Sign in securely",
    url: "{{ .SiteURL }}/verify-email?token_hash={{ .TokenHash }}&amp;type=magiclink",
    security:
      "Only use this link if you requested it. It expires and can be used once. Never forward sign-in links to anyone.",
  },
  {
    file: "password_changed.html",
    subject: "Your SellerLayer password was changed",
    label: "ACCOUNT SECURITY",
    title: "Your password was changed.",
    body: "The password for your SellerLayer account was recently changed. If you made this change, no action is needed.",
    button: "Open account security",
    url: "{{ .SiteURL }}/account",
    security:
      "If this wasn't you, open the SellerLayer website directly, request a password reset and contact your support channel. We will never ask you to reply with your password or a verification code.",
  },
];
function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
export function authEmailTemplate(
  definition: (typeof emailDefinitions)[number],
  logoUrl?: string,
) {
  if (logoUrl) {
    const logo = new URL(logoUrl);
    if (logo.protocol !== "https:" || logo.username || logo.password)
      throw new Error(
        "Email logo must be a public HTTPS URL without credentials",
      );
  }
  const logo = logoUrl
    ? `<img src="${escape(logoUrl)}" alt="SellerLayer" width="160" style="display:block;max-width:160px;width:100%;height:auto;border:0;margin-bottom:12px;" />`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="color-scheme" content="light" /><title>${definition.subject}</title></head>
<body style="margin:0;padding:0;background-color:#eef2f8;color:#172b4d;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${definition.subject}. A secure message about your account.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#eef2f8;"><tr><td align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #dbe3f0;border-radius:12px;">
<tr><td style="padding:28px 28px 22px;border-bottom:1px solid #e4eaf3;">${logo}<a href="{{ .SiteURL }}" style="color:#172b4d;text-decoration:none;font-size:24px;font-weight:bold;letter-spacing:-0.5px;">SellerLayer</a><p style="margin:7px 0 0;font-size:12px;line-height:18px;color:#52627c;">Your seller workspace</p></td></tr>
<tr><td style="padding:32px 28px 20px;"><p style="margin:0 0 16px;font-size:11px;line-height:18px;letter-spacing:1.5px;font-weight:bold;color:#175cd3;">${definition.label}</p><h1 style="margin:0 0 18px;font-size:28px;line-height:36px;letter-spacing:-0.5px;color:#172b4d;">${definition.title}</h1><p style="margin:0 0 16px;font-size:15px;line-height:25px;color:#41516b;">${definition.body}</p><p style="margin:0;font-size:13px;line-height:22px;color:#52627c;">Account: <strong style="font-weight:bold;color:#172b4d;">{{ .Email }}</strong></p></td></tr>
<tr><td style="padding:12px 28px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#175cd3" style="background-color:#175cd3;border-radius:7px;"><a href="${definition.url}" style="display:inline-block;border:1px solid #175cd3;border-radius:7px;padding:16px 24px;color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:bold;mso-padding-alt:16px 24px;">${definition.button}</a></td></tr></table></td></tr>
<tr><td style="padding:0 28px 26px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#eef4ff;border-radius:6px;"><tr><td style="padding:16px;font-size:12px;line-height:21px;color:#344563;">${definition.security}</td></tr></table></td></tr>
<tr><td style="padding:0 28px 28px;"><p style="margin:0 0 8px;font-size:12px;line-height:20px;color:#52627c;">If the button does not work, copy this address into your browser:</p><p style="margin:0;font-size:11px;line-height:19px;word-break:break-all;overflow-wrap:anywhere;"><a href="${definition.url}" style="color:#175cd3;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">${definition.url}</a></p></td></tr>
<tr><td style="padding:20px 28px;border-top:1px solid #e4eaf3;font-size:11px;line-height:19px;color:#52627c;">This is an account message from SellerLayer. Never share your password, verification codes or sign-in links. This mailbox may not be monitored; use your established support channel for help.</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="margin:20px 0 0;font-size:11px;line-height:18px;color:#52627c;">SellerLayer · Your seller workspace.</p>
</td></tr></table></body></html>
`;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve("scripts/build-auth-emails.ts")
) {
  await mkdir("supabase/templates", { recursive: true });
  for (const definition of emailDefinitions)
    await writeFile(
      path.join("supabase/templates", definition.file),
      authEmailTemplate(definition, process.env.AUTH_EMAIL_LOGO_URL),
    );
  console.log("Five branded authentication email templates generated.");
}
