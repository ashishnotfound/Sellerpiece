import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { VisitorConsent } from "./components/VisitorConsent";
import { request } from "./api";
import "./styles.css";
import "./ui/theme.css";
import "./ui/account.css";
import { VerifyEmail } from "./pages/VerifyEmail";
import { OwnerAmazonConnection } from "./components/OwnerAmazonConnection";
import {
  PublicSite,
  AuthPage,
  SiteFrame,
  type Account,
} from "./pages/PublicSite";

const WorkspaceRoot = lazy(() => import("./WorkspaceRoot"));
const SellerShell = lazy(() => import("./ui/SellerShell"));
const AdminControlCenter = lazy(() =>
  import("./pages/AdminControlCenter").then((m) => ({
    default: m.AdminControlCenter,
  })),
);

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
        <div className="sp-auth">
          <SiteFrame>
            <section className="site-copy">
              <h1>Sign in to continue</h1>
              <p role="alert">{error}</p>
              <a className="site-button" href="/login">
                Log in →
              </a>
            </section>
          </SiteFrame>
        </div>
      );
    if (!account)
      return (
        <div className="sp-auth">
          <SiteFrame>
            <section className="site-copy">
              <p role="status">Loading your account…</p>
            </section>
          </SiteFrame>
        </div>
      );
    if (account.approval !== "approved")
      return (
        <div className="sp-auth">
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
        </div>
      );
    if (
      !account.onboarding_completed &&
      (path === "/app" || path === "/connect-amazon")
    )
      return (
        <p className="sp-route-loading" role="status">
          Opening workspace setup…
        </p>
      );
    if (path === "/connect-amazon")
      return (
        <div className="sp-auth">
          <SiteFrame signedIn>
            <section className="site-copy sp-connect-page">
              <OwnerAmazonConnection />
              <a className="site-button" href="/app">
                Skip for now — open dashboard
              </a>
            </section>
          </SiteFrame>
        </div>
      );
    if (path !== "/app")
      return (
        <div className="sp-auth">
          <AuthPage page={path} account={account} />
        </div>
      );
    return (
      <SellerShell account={account} legacy={<WorkspaceRoot embedded />} />
    );
  }
  if (path === "/verify-email")
    return (
      <div className="sp-auth">
        <VerifyEmail />
      </div>
    );
  if (
    [
      "/login",
      "/signup",
      "/forgot-password",
      "/verify-email",
      "/reset-password",
    ].includes(path)
  )
    return (
      <div className="sp-auth">
        <AuthPage page={path} />
      </div>
    );
  return <PublicSite />;
}
createRoot(document.getElementById("root")!).render(
  <>
    <Suspense
      fallback={
        <p className="sp-route-loading" role="status">
          Loading SellerPiece…
        </p>
      }
    >
      <Root />
    </Suspense>
    <VisitorConsent />
  </>,
);
