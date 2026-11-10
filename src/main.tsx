import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { VisitorConsent } from "./components/VisitorConsent";
const AdminControlCenter = lazy(() =>
  import("./pages/AdminControlCenter").then((m) => ({
    default: m.AdminControlCenter,
  })),
);
import { WorkspaceProvider } from "./context";
import { request, initialize, loadWorkspace } from "./api";
import type { Workspace } from "./domain/types";
import "./styles.css";
import "./workspace-shell.css";
import "./precision-system.css";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { createFixture } from "./domain/fixtures";
import { VerifyEmail } from "./pages/VerifyEmail";
import { OwnerAmazonConnection } from "./components/OwnerAmazonConnection";
import {
  PublicSite,
  AuthPage,
  SiteFrame,
  type Account,
} from "./pages/PublicSite";
function WorkspaceRoot() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true);
    setError("");
    try {
      const config = await initialize();
      setLive(config.mode === "live");
      setWorkspace(
        window.location.pathname.replace(/\/+$/, "") === "/demo" &&
          config.mode === "live"
          ? createFixture()
          : await loadWorkspace(),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  if (workspace)
    return (
      <WorkspaceProvider initial={workspace}>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </WorkspaceProvider>
    );
  return (
    <div className="startup">
      <div className="startup-card">
        <h1>SellerPiece</h1>
        {loading ? (
          <>
            <p>Loading your workspace…</p>
            <div className="skeleton" />
          </>
        ) : live ? (
          <>
            <h2>Sign in to your seller workspace</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  await request(
                    "/api/auth/login",
                    {
                      email: String(f.get("email")),
                      password: String(f.get("password")),
                    },
                    "POST",
                  );
                  await load();
                } catch (error) {
                  setError((error as Error).message);
                }
              }}
            >
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button className="button primary">Sign in</button>
            </form>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </>
        ) : (
          <>
            <h2>Workspace unavailable</h2>
            <p role="alert">{error}</p>
            <p>
              Start the local API with <code>npm run server</code>.
            </p>
            <button className="button primary" onClick={load}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
function Root() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const protectedPage = [
    "/app",
    "/onboarding",
    "/account",
    "/connect-amazon",
  ].includes(path);
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!protectedPage) return;
    void request<Account>("/api/account/session")
      .then((user) => {
        setAccount(user);
        if (
          user.approval === "approved" &&
          !user.onboarding_completed &&
          ["/app", "/connect-amazon"].includes(path)
        )
          window.location.replace("/onboarding");
        if (user.onboarding_completed && path === "/onboarding")
          window.location.replace("/app");
      })
      .catch((e: Error) => setError(e.message));
  }, [path, protectedPage]);
  const legacyWorkspace =
    /^#(?:Dashboard|Products|Orders|Advertising|Repricer|PPC(?:%20| )Manager|PPC(?:%20| )Automation|Inventory|Returns|Expenses|Cashflow|Reports|Alerts|Settings|Research|Local(?:%20| )Bulk(?:%20| )Builder|Bulk(?:%20| )Jobs|Listing(?:%20| )Manager|Create(?:%20| )Listing)$/.test(
      window.location.hash,
    );
  if (path === "/demo" || (path === "/" && legacyWorkspace))
    return <WorkspaceRoot />;
  if (path === "/admin")
    return (
      <Suspense fallback={<p role="status">Loading administration…</p>}>
        <AdminControlCenter />
      </Suspense>
    );
  if (protectedPage) {
    if (error)
      return (
        <SiteFrame>
          <section className="site-copy">
            <h1>Sign in to continue</h1>
            <p role="alert">{error}</p>
            <a className="site-button" href="/login">
              Log in →
            </a>
          </section>
        </SiteFrame>
      );
    if (!account)
      return (
        <SiteFrame>
          <section className="site-copy">
            <p role="status">Loading your account…</p>
          </section>
        </SiteFrame>
      );
    if (account.approval !== "approved")
      return (
        <SiteFrame>
          <section className="site-copy">
            <h1>Access to this account is suspended</h1>
            <p>Contact support if you believe this is a mistake.</p>
            <button
              className="site-button"
              onClick={async () => {
                await request("/api/auth/logout", {}, "POST");
                sessionStorage.clear();
                window.location.assign("/login");
              }}
            >
              Log out
            </button>
          </section>
        </SiteFrame>
      );
    if (path === "/connect-amazon")
      return (
        <SiteFrame>
          <section className="site-copy">
            <OwnerAmazonConnection />
            <a className="site-button" href="/app">
              Skip for now — open dashboard
            </a>
          </section>
        </SiteFrame>
      );
    if (path !== "/app") return <AuthPage page={path} account={account} />;
    return (
      <>
        <div className="live-account-bar">
          <span>
            {account.full_name} · {account.email}
          </span>
          <label>
            Workspace{" "}
            <select
              aria-label="Switch workspace"
              value={
                sessionStorage.getItem("ledgerboard_workspace") ??
                account.default_workspace
              }
              onChange={(e) => {
                sessionStorage.setItem("ledgerboard_workspace", e.target.value);
                window.location.reload();
              }}
            >
              {account.workspaces.map((w) => (
                <option key={w.tenant_id} value={w.tenant_id}>
                  {w.tenants?.name ?? w.tenant_id} · {w.role}
                </option>
              ))}
            </select>
          </label>
          <a href="/account">Account settings</a>
          <button
            onClick={async () => {
              await request("/api/auth/logout", {}, "POST");
              sessionStorage.clear();
              window.location.assign("/login");
            }}
          >
            Log out
          </button>
        </div>
        <WorkspaceRoot />
      </>
    );
  }
  if (path === "/verify-email") return <VerifyEmail />;
  if (
    [
      "/login",
      "/signup",
      "/forgot-password",
      "/verify-email",
      "/reset-password",
    ].includes(path)
  )
    return <AuthPage page={path} />;
  return <PublicSite />;
}
createRoot(document.getElementById("root")!).render(
  <>
    <Root />
    <VisitorConsent />
  </>,
);
