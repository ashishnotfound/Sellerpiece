import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { MailCheck, ShieldCheck, ArrowRight } from "lucide-react";
import { request } from "../api";
import { SiteFrame } from "./PublicSite";
export function VerifyEmail() {
  const [link] = useState(() => new URLSearchParams(window.location.search));
  const [email, setEmail] = useState(
    () => sessionStorage.getItem("ledgerboard_verification_email") ?? "",
  );
  const [nextAllowed, setNextAllowed] = useState(
    () =>
      Number(
        sessionStorage.getItem("ledgerboard_verification_requested_at") ?? 0,
      ) + 60000,
  );
  const [now, setNow] = useState(Date.now),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [error, setError] = useState(() =>
    link.has("error") ||
    new URLSearchParams(window.location.hash.slice(1)).has("error")
      ? "This link has expired or has already been used. Request another verification email, or log in if your email is already verified."
      : "",
  );
  const token = link.get("token_hash"),
    code = link.get("code"),
    hasLink = Boolean(token || code);
  const [consumed, setConsumed] = useState(false);
  useEffect(() => {
    history.replaceState(null, "", window.location.pathname);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil((nextAllowed - now) / 1000));
  const started = useRef(false);
  const verify = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const type =
        link.get("type") === "magiclink"
          ? "magiclink"
          : link.get("type") === "email_change"
            ? "email_change"
            : "email";
      const result = await request<{ next?: string; message?: string }>(
        code ? "/api/auth/exchange" : "/api/auth/confirm",
        code
          ? {
              code,
              ...(link.get("email_flow")
                ? { emailFlow: link.get("email_flow") }
                : {}),
              ...(link.get("sb_flow_id")
                ? { flowId: link.get("sb_flow_id") }
                : {}),
            }
          : { tokenHash: token, type },
        "POST",
      );
      setConsumed(true);
      if (result.next) {
        sessionStorage.removeItem("ledgerboard_workspace");
        sessionStorage.removeItem("ledgerboard_verification_email");
        sessionStorage.removeItem("ledgerboard_verification_requested_at");
        window.location.assign(result.next);
      } else
        setMessage(
          result.message ??
            "Check both your current and new inboxes to finish changing your email.",
        );
    } catch (e) {
      setError((e as Error).message);
      setConsumed(true);
    } finally {
      setBusy(false);
    }
  }, [code, link, token]);
  useEffect(() => {
    if (!hasLink || started.current) return;
    started.current = true;
    void verify();
  }, [hasLink, verify]);
  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request<{ message: string; retryAfter: number }>(
        "/api/auth/resend-verification",
        { email },
        "POST",
      );
      sessionStorage.setItem("ledgerboard_verification_email", email);
      setMessage(result.message);
      const requested = Date.now();
      sessionStorage.setItem(
        "ledgerboard_verification_requested_at",
        String(requested),
      );
      setNextAllowed(requested + result.retryAfter * 1000);
      setNow(requested);
    } catch (e) {
      const failure = e as Error & { retryAfter?: number };
      setError(failure.message);
      if (failure.retryAfter) {
        setNextAllowed(Date.now() + failure.retryAfter * 1000);
        setNow(Date.now());
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <SiteFrame>
      <section className="auth-layout">
        <div className="auth-card inbox-card">
          <div className="inbox-icon">
            <MailCheck size={30} />
          </div>
          <h1>
            {hasLink && !consumed ? "Confirm your email" : "Check your inbox"}
          </h1>
          <p>
            {hasLink && !consumed
              ? "Verifying your email and opening your workspace…"
              : "Open the verification link sent to your email. Check your spam folder too. Once verified, you can set up your workspace."}
          </p>
          {hasLink && !consumed && (
            <button className="site-button" disabled={busy} onClick={verify}>
              {busy ? "Verifying…" : "Verify email"}
              <ArrowRight size={16} />
            </button>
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
          <form onSubmit={resend}>
            <label>
              Email address
              <input
                type="email"
                name="email"
                spellCheck={false}
                autoComplete="email"
                value={email}
                maxLength={254}
                required
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button className="site-button" disabled={busy || remaining > 0}>
              {busy
                ? "Please wait…"
                : remaining
                  ? `Resend available in ${remaining}s`
                  : "Resend Verification Email"}
            </button>
            <small>
              A new link replaces the previous one. Requests are limited to
              protect your inbox.
            </small>
          </form>
          <div className="auth-links">
            <a href="/login">Already verified? Log in</a>
            <a href="/signup">Use a different email</a>
          </div>
        </div>
        <aside className="sp-auth-context" aria-label="Account setup stages">
          <ShieldCheck size={26} aria-hidden="true" />
          <h2>Workspace setup</h2>
          <ol>
            <li aria-current="step">Verify email</li>
            <li>Set up workspace</li>
            <li>Connect Amazon when ready</li>
          </ol>
        </aside>
      </section>
    </SiteFrame>
  );
}
