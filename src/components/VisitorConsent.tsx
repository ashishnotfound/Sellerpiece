import { useEffect, useState } from "react";
import {
  analyticsVisitor,
  analyticsSession,
  configureAnalytics,
} from "../privacy-analytics";
const pages = [
  "/",
  "/features",
  "/about",
  "/support",
  "/login",
  "/signup",
  "/privacy",
  "/terms",
];
export function VisitorConsent() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let current = true;
    void fetch("/api/visitors/config")
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((r: { enabled: boolean }) => {
        if (current) {
          configureAnalytics(r.enabled === true);
          setEnabled(r.enabled === true);
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);
  const [choice, setChoice] = useState(() => {
      try {
        return localStorage.getItem("sellerpiece-analytics-consent") ?? "";
      } catch {
        return "no";
      }
    }),
    [open, setOpen] = useState(!choice);
  const publicPage = pages.includes(location.pathname) && !location.hash;
  useEffect(() => {
    if (!enabled || !publicPage || choice !== "yes") return;
    const visitorId = analyticsVisitor();
    const sessionId = analyticsSession();
    if (!visitorId || !sessionId) return;
    let referrerHost = "";
    try {
      referrerHost = document.referrer
        ? new URL(document.referrer).hostname
        : "";
    } catch {
      /* no referrer */
    }
    void fetch("/api/visitors", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        consent: true,
        visitorId,
        sessionId,
        page: location.pathname,
        referrerHost,
      }),
    }).catch(() => {});
  }, [choice, publicPage, enabled]);
  function choose(value: "yes" | "no") {
    try {
      localStorage.setItem("sellerpiece-analytics-consent", value);
      if (value === "no") {
        localStorage.removeItem("sellerpiece-analytics-browser");
        sessionStorage.removeItem("sellerpiece-analytics-session");
      }
    } catch {
      /* privacy defaults remain off */
    }
    setChoice(value);
    setOpen(false);
  }
  if (!enabled || !publicPage) return null;
  return open ? (
    <aside
      aria-label="Optional website analytics"
      style={{
        position: "fixed",
        bottom: 16,
        left: 16,
        right: 16,
        zIndex: 100,
        background: "#fff",
        border: "1px solid #c9d3df",
        padding: 16,
        borderRadius: 6,
        fontSize: 12,
        boxShadow: "0 2px 8px #0001",
      }}
    >
      <p>
        Optional website analytics are off by default. With permission, we count
        visits using a random browser ID. We do not store IP addresses or
        fingerprint your device.
      </p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button onClick={() => choose("yes")}>Allow anonymous analytics</button>
        <button onClick={() => choose("no")}>Keep analytics off</button>
        <a href="/privacy">Privacy details</a>
      </div>
    </aside>
  ) : (
    <button
      style={{
        position: "fixed",
        bottom: 8,
        left: 8,
        zIndex: 50,
        fontSize: 11,
      }}
      onClick={() => setOpen(true)}
    >
      Privacy choices
    </button>
  );
}
