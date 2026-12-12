import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ShieldCheck,
  Layers,
  SlidersHorizontal,
} from "lucide-react";
import { initialize, request } from "../api";
import "./public-site.css";
export type Account = {
  email: string;
  userId: string;
  full_name: string;
  approval: string;
  default_workspace: string;
  onboarding_completed: boolean;
  workspaces: { tenant_id: string; role: string; tenants: { name: string } }[];
};
export function SiteFrame({
  children,
  signedIn = false,
}: {
  children: ReactNode;
  signedIn?: boolean;
}) {
  return (
    <div className="public-site">
      <a className="skip-link" href="#site-main">
        Skip to content
      </a>
      <header className="site-header">
        <a className="site-brand" href="/">
          <ChartNoAxesCombined size={26} />
          SellerPiece<span>for Amazon sellers</span>
        </a>
        <nav aria-label="Website">
          <a href="/features">Features</a>
          <a href="/about">About</a>
          <a href="/support">Support</a>
          {signedIn ? (
            <a className="site-button" href="/account">
              Your account
            </a>
          ) : (
            <>
              <a href="/login">Log in</a>
              <a className="site-button" href="/signup">
                Create account <ArrowRight size={15} />
              </a>
            </>
          )}
        </nav>
      </header>
      <main id="site-main">{children}</main>
      <footer className="site-footer">
        <a className="site-brand" href="/">
          SellerPiece
        </a>
        <p>Clear numbers. Considered decisions.</p>
        <div>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/support">Support</a>
        </div>
        <small>Independent software. Not affiliated with Amazon.</small>
      </footer>
    </div>
  );
}
const features = [
  {
    icon: ChartNoAxesCombined,
    title: "Understand your profit",
    text: "Bring orders, fees, refunds and product costs into one clear financial view. See which products contribute to your business.",
  },
  {
    icon: SlidersHorizontal,
    title: "Plan prices with boundaries",
    text: "Build repricing profiles, protect listings and review recommendations against your minimum and maximum prices.",
  },
  {
    icon: Layers,
    title: "Keep operations together",
    text: "Manage inventory, cashflow, expenses and saved reports in the same workspace as your advertising plans.",
  },
  {
    icon: ShieldCheck,
    title: "Stay in control",
    text: "Separate seller workspaces, approval workflows and clear audit trails support deliberate decisions.",
  },
];
export function PublicSite() {
  const path = window.location.pathname;
  if (path === "/")
    return (
      <SiteFrame>
        <section className="site-hero">
          <div>
            <p className="site-eyebrow">YOUR SELLER BUSINESS, IN FOCUS</p>
            <h1>
              Know your numbers.
              <br />
              <em>Choose your next move.</em>
            </h1>
            <p className="site-lead">
              A considered workspace for profit, inventory, pricing and
              advertising. Built to help independent Amazon sellers see the
              whole business.
            </p>
            <div className="site-actions">
              <a className="site-button" href="/signup">
                Create your account <ArrowRight size={17} />
              </a>
              <a href="/features">Explore the workspace →</a>
            </div>
            <p className="site-note">
              Free development access. No administrator approval or payment
              details required.
            </p>
          </div>
          <div
            className="site-preview"
            aria-label="Illustrative product preview"
          >
            <div className="preview-top">
              SellerPiece <span>ILLUSTRATIVE PREVIEW</span>
            </div>
            <div className="preview-title">
              Your business at a glance<span>This month</span>
            </div>
            <div className="preview-metrics">
              <div>
                Sales<strong>₹1,24,800</strong>
                <small>Orders, organized</small>
              </div>
              <div>
                Net profit<strong>₹28,460</strong>
                <small>Costs included</small>
              </div>
            </div>
            <div className="preview-bars" aria-hidden="true">
              {[35, 52, 45, 68, 56, 78, 66, 91, 74, 88, 82, 97].map(
                (height, i) => (
                  <i key={i} style={{ height: `${height}%` }} />
                ),
              )}
            </div>
            <div className="preview-bottom">
              <ShieldCheck size={18} />
              Recommendations await your review
            </div>
            <p>Sample figures, not connected seller data.</p>
          </div>
        </section>
        <section className="site-features">
          <p className="site-eyebrow">FROM INFORMATION TO ACTION</p>
          <h2>One workspace. A clearer perspective.</h2>
          <div className="feature-grid">
            {features.map(({ icon: Icon, title, text }) => (
              <article key={title}>
                <Icon size={24} />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="site-invitation">
          <div>
            <h2>Start with your own workspace.</h2>
            <p>
              Verified accounts receive a separate, empty workspace. Import your
              own records after verifying your email.
            </p>
          </div>
          <a className="site-button" href="/signup">
            Create your account →
          </a>
        </section>
      </SiteFrame>
    );
  if (path === "/features")
    return (
      <SiteFrame>
        <section className="site-copy">
          <p className="site-eyebrow">BUILT AROUND YOUR BUSINESS</p>
          <h1>Clarity across your operations.</h1>
          <div className="feature-grid">
            {features.map(({ icon: Icon, title, text }) => (
              <article key={title}>
                <Icon />
                <h2>{title}</h2>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <h2>Current testing capabilities</h2>
          <p>
            Financial reports, costs, inventory plans, saved reports, repricing
            profiles, enrollment and approval queues persist in your seller
            workspace. Pricing and PPC recommendations can be reviewed locally.
          </p>
          <h2>Amazon connections are under review</h2>
          <p>
            Public Amazon authorization is not yet approved. Live price changes,
            autonomous repricing, bid changes and budget increases remain
            disabled. A connection is shown as successful only after genuine
            authorization.
          </p>
          <a className="site-button" href="/signup">
            Request testing access →
          </a>
        </section>
      </SiteFrame>
    );
  const copy: Record<string, [string, string[]]> = {
    "/about": [
      "Built for a considered seller business.",
      [
        "SellerPiece is an independent Amazon seller management platform in private testing. It brings financial analysis, inventory, pricing plans and advertising review into one workspace.",
        "We are developing the platform around transparent calculations, separate seller data and deliberate approvals. We do not claim approved public Amazon integration while developer registration is under review.",
      ],
    ],
    "/support": [
      "Help with your workspace.",
      [
        "For private testing support, use the contact channel provided with your testing invitation. Include the page name and what you were trying to do. Never send passwords, API credentials or private customer records.",
        "For sign-in problems, request a password recovery link. Verify your email to start setting up your workspace; no administrator approval is needed.",
      ],
    ],
    "/privacy": [
      "Privacy policy — testing template",
      [
        "This editable policy is a draft for private testing. The operator must supply its legal identity, contact details, jurisdiction and retention periods before public release.",
        "SellerPiece processes account details and seller records provided by users to operate their workspace. Authentication and application records are stored in Supabase. Seller workspaces are isolated by database access policies.",
        "Live Amazon authorizations are unavailable until independently verified. Requests to access or delete testing data should use the operator contact provided with your invitation.",
      ],
    ],
    "/terms": [
      "Terms of use — testing template",
      [
        "This editable draft requires the operator's legal identity, applicable jurisdiction and contact details before public release.",
        "The platform is provided for authorized private testing without subscriptions or paid checkout. Users must provide records they are authorized to process and keep their sign-in credentials private.",
        "Recommendations and simulations require your review. Live Amazon pricing and advertising changes are disabled during development. The operator has not established production service commitments.",
      ],
    ],
  };
  const [title, paragraphs] = copy[path] ?? [
    "Page unavailable",
    ["This page could not be found. Return to the homepage."],
  ];
  return (
    <SiteFrame>
      <section className="site-copy">
        <h1>{title}</h1>
        {paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <a href="/">Back to home →</a>
      </section>
    </SiteFrame>
  );
}
export function AuthPage({
  page,
  account,
}: {
  page: string;
  account?: Account;
}) {
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).has("error") ||
    new URLSearchParams(window.location.hash.slice(1)).has("error")
      ? "This recovery link is invalid, expired or already used. Request a new password reset email."
      : "",
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [staging, setStaging] = useState<boolean | null>(null);
  const [accessUnavailable, setAccessUnavailable] = useState(false);
  useEffect(() => {
    if (page !== "/signup") return;
    let active = true;
    void initialize()
      .then((value) => {
        if (active) setStaging(value.staging === true);
      })
      .catch(() => {
        if (active) setAccessUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [page]);
  const [confirmed, setConfirmed] = useState(false);
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const code = params.get("code");
  const link = params.get("token_hash") ?? code;
  const recovery = page === "/reset-password";
  useEffect(() => {
    if (recovery) history.replaceState(null, "", window.location.pathname);
  }, [recovery]);
  const title =
    page === "/signup"
      ? "Create your account"
      : page === "/forgot-password"
        ? "Recover your password"
        : page === "/verify-email"
          ? "Verify your email"
          : recovery
            ? "Set a new password"
            : page === "/onboarding"
              ? "Make this workspace yours"
              : page === "/account"
                ? "Your account"
                : "Welcome back";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const data = new FormData(event.currentTarget),
      value = (key: string) => String(data.get(key) ?? "");
    try {
      if (page === "/signup") {
        if (value("password") !== value("confirmPassword"))
          throw new Error("Passwords must match");
        const result = await request<{ message: string }>(
          "/api/auth/signup",
          {
            fullName: value("fullName"),
            email: value("email"),
            password: value("password"),
          },
          "POST",
        );
        sessionStorage.setItem(
          "ledgerboard_verification_email",
          value("email"),
        );
        sessionStorage.setItem(
          "ledgerboard_verification_requested_at",
          String(Date.now()),
        );
        setMessage(result.message);
        window.location.assign("/verify-email");
      } else if (page === "/forgot-password") {
        const result = await request<{ message: string }>(
          "/api/auth/forgot-password",
          { email: value("email") },
          "POST",
        );
        setMessage(result.message);
      } else if (page === "/onboarding") {
        await request(
          "/api/account/onboarding",
          {
            businessName: value("businessName"),
            country: value("country"),
            currency: value("country") === "IN" ? "INR" : "USD",
            timezone: value("timezone"),
          },
          "POST",
        );
        window.location.assign("/connect-amazon");
      } else if (page === "/account") {
        await request(
          "/api/account/profile",
          { fullName: value("fullName") },
          "PATCH",
        );
        setMessage("Account details saved.");
      } else if (recovery) {
        if (value("password") !== value("confirmPassword"))
          throw new Error("Passwords must match");
        const result = await request<{ message: string }>(
          "/api/auth/reset-password",
          { password: value("password") },
          "POST",
        );
        setMessage(result.message);
      } else {
        await request(
          "/api/auth/login",
          { email: value("email"), password: value("password") },
          "POST",
        );
        sessionStorage.removeItem("ledgerboard_workspace");
        window.location.assign("/app");
      }
    } catch (e) {
      if (
        page === "/login" &&
        (e as Error & { code?: string }).code === "EMAIL_UNVERIFIED"
      ) {
        sessionStorage.setItem(
          "ledgerboard_verification_email",
          value("email"),
        );
        window.location.assign("/verify-email");
      }
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const result = await request<{ next: string }>(
        code ? "/api/auth/exchange" : "/api/auth/confirm",
        code
          ? {
              code,
              ...(params.get("sb_flow_id")
                ? { flowId: params.get("sb_flow_id") }
                : {}),
            }
          : { tokenHash: link, type: recovery ? "recovery" : "email" },
        "POST",
      );
      history.replaceState(null, "", window.location.pathname);
      if (recovery) setConfirmed(true);
      else window.location.assign(result.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const passwordFields = (
    <>
      <label>
        Password
        <input
          name="password"
          type="password"
          minLength={page === "/login" ? 1 : 12}
          maxLength={128}
          autoComplete={page === "/login" ? "current-password" : "new-password"}
          required
        />
      </label>
      {page !== "/login" && (
        <>
          <small>At least 12 characters.</small>
          <label>
            Confirm password
            <input
              name="confirmPassword"
              type="password"
              minLength={12}
              autoComplete="new-password"
              required
            />
          </label>
        </>
      )}
    </>
  );
  return (
    <SiteFrame signedIn={Boolean(account)}>
      <section className="auth-layout">
        <div className="auth-card">
          <h1>{title}</h1>
          {page === "/login" && (
            <p>Use the email address for your seller account.</p>
          )}
          {page === "/forgot-password" && (
            <p>Enter your account email to request a password reset link.</p>
          )}
          {page === "/onboarding" && (
            <p>
              Set the business name, country and timezone for your workspace.
            </p>
          )}
          {page === "/signup" && staging === null && !accessUnavailable && (
            <p role="note">
              Checking registration access. Private staging is invitation-only;
              use your invited email address.
            </p>
          )}
          {page === "/signup" && staging && (
            <p className="auth-invitation" role="note">
              <strong>Invitation-only staging.</strong> Use the exact email
              address authorized by the workspace owner. Verifying an email does
              not grant an invitation. If your address has not been admitted,
              ask the owner for access before registering.
            </p>
          )}
          {page === "/signup" && accessUnavailable && (
            <p role="note">
              Registration access requirements could not be checked. Private
              staging requires an invitation. Ask the workspace owner if your
              address is admitted.
            </p>
          )}
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="auth-success" role="status">
              {message}
            </p>
          )}
          {page === "/verify-email" || (recovery && link && !confirmed) ? (
            <>
              <p>
                {link
                  ? "Confirm this link to continue. Links can be used once."
                  : "Open the verification link sent to your email. Check your spam folder too."}
              </p>
              {link && (
                <button
                  className="site-button"
                  disabled={busy}
                  onClick={confirm}
                >
                  {busy ? "Verifying…" : "Confirm email link"}
                </button>
              )}
            </>
          ) : (
            <form onSubmit={submit}>
              {page === "/signup" || page === "/account" ? (
                <label>
                  Full name
                  <input
                    name="fullName"
                    maxLength={100}
                    defaultValue={account?.full_name}
                    autoComplete="name"
                    required
                  />
                </label>
              ) : null}
              {["/signup", "/login", "/forgot-password"].includes(page) && (
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    spellCheck={false}
                    required
                  />
                </label>
              )}
              {["/signup", "/login", "/reset-password"].includes(page) &&
                passwordFields}
              {page === "/onboarding" && (
                <>
                  <label>
                    Business name
                    <input name="businessName" maxLength={100} required />
                  </label>
                  <label>
                    Country
                    <select name="country">
                      <option value="IN">India · INR</option>
                      <option value="US">United States · USD</option>
                    </select>
                  </label>
                  <label>
                    Timezone
                    <select name="timezone">
                      <option value="Asia/Calcutta">India</option>
                      <option value="America/New_York">New York</option>
                      <option value="UTC">UTC</option>
                    </select>
                  </label>
                </>
              )}
              {page === "/signup" && (
                <label className="auth-consent">
                  <input type="checkbox" required />I agree to the{" "}
                  <a href="/terms">testing terms</a> and{" "}
                  <a href="/privacy">privacy policy</a>.
                </label>
              )}
              {page === "/account" && (
                <>
                  <p>{account?.email}</p>
                  <p>Access: {account?.approval}</p>
                </>
              )}
              <button className="site-button" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : page === "/signup"
                    ? "Create account"
                    : page === "/forgot-password"
                      ? "Request recovery link"
                      : page === "/onboarding"
                        ? "Open my workspace"
                        : recovery
                          ? "Update password"
                          : page === "/account"
                            ? "Save account details"
                            : "Log in"}
                <ArrowRight size={16} />
              </button>
            </form>
          )}
          <div className="auth-links">
            {page === "/login" ? (
              <>
                <a href="/forgot-password">Forgot password?</a>
                <a href="/signup">Create an account</a>
              </>
            ) : !account ? (
              <a href="/login">Back to login</a>
            ) : null}
            {page === "/account" && <a href="/app">Back to workspace</a>}
          </div>
        </div>
        <aside
          className="sp-auth-context"
          aria-label="Account setup information"
        >
          <ShieldCheck size={26} aria-hidden="true" />
          <h2>
            {recovery || page === "/forgot-password"
              ? "Account recovery"
              : "Seller workspace access"}
          </h2>
          {recovery || page === "/forgot-password" ? (
            <p>Open the link from your inbox to choose a new password.</p>
          ) : page === "/onboarding" ? (
            <ol>
              <li>Verify email</li>
              <li aria-current="step">Set up workspace</li>
              <li>Connect Amazon when ready</li>
            </ol>
          ) : (
            <p>
              {staging
                ? "Use the email address invited by the workspace owner."
                : "A verified account keeps your listings and financial records in a separate seller workspace."}
            </p>
          )}
        </aside>
      </section>
    </SiteFrame>
  );
}
