import { useEffect, useState } from "react";
import App from "./App";
import { WorkspaceProvider } from "./context";
import { request, initialize, loadWorkspace } from "./api";
import type { Workspace } from "./domain/types";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { createFixture } from "./domain/fixtures";

export default function WorkspaceRoot({
  embedded = false,
}: {
  embedded?: boolean;
}) {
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
      if (embedded && config.mode !== "live")
        throw new Error("Live workspace is unavailable.");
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
          <App embedded={embedded} />
        </ErrorBoundary>
      </WorkspaceProvider>
    );
  return (
    <div className="startup">
      <div className="startup-card sp-recovery">
        <h1>SellerPiece</h1>
        {loading ? (
          <>
            <p>Loading your workspace…</p>
            <div className="skeleton" />
          </>
        ) : live && !embedded ? (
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
            <p role="alert">SellerPiece could not open this workspace.</p>
            <p>Retry the request or return to Overview.</p>
            <button className="button primary" onClick={load}>
              Try again
            </button>
            {embedded && <a href="#Overview">Return to Overview</a>}
          </>
        )}
      </div>
    </div>
  );
}
