import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  ChartNoAxesColumn,
  ChevronDown,
  Clock3,
  FileText,
  Grid2X2,
  House,
  LogOut,
  MoreHorizontal,
  Search,
  Settings,
  X,
} from "lucide-react";
import { request } from "../api";
import { ErrorBoundary } from "../components/ErrorBoundary";
import type {
  FrontendBootstrap,
  FrontendSyncStatus,
} from "../domain/frontend-contract";
import type { Account } from "../pages/PublicSite";
import { IconButton, ReadState } from "./shared";
import { type Scope, formatDate, useRead } from "./frontend";
import type { ScopedPage } from "./ScopedModule";
import "./prototype.css";
import "./integration.css";

const SellerDashboard = lazy(() => import("./SellerDashboard"));
const ScopedModule = lazy(() => import("./ScopedModule"));
const ListingTools = lazy(() =>
  import("../pages/Listings").then((module) => ({
    default: module.ScopedListings,
  })),
);
const BulkOperations = lazy(() =>
  import("../pages/BulkListings").then((module) => ({
    default: module.BulkOperations,
  })),
);
const groups = [
  {
    label: "Modules",
    Icon: MoreHorizontal,
    pages: ["Sales history", "Catalog", "Stock"],
  },
  {
    label: "Analytics",
    Icon: ChartNoAxesColumn,
    pages: [
      "Profit & loss",
      "Product profitability",
      "Advertising",
      "PPC Manager",
      "Reports",
    ],
  },
  {
    label: "Financial activity",
    Icon: FileText,
    pages: [
      "Settlements",
      "Amazon fees",
      "Returns & refunds",
      "Expense history",
    ],
  },
  {
    label: "Operations",
    Icon: Clock3,
    pages: ["Alerts", "Repricer", "PPC Automation", "Bulk Jobs"],
  },
  {
    label: "Listing tools",
    Icon: Grid2X2,
    pages: [
      "Listing Manager",
      "Create Listing",
      "Local Bulk Builder",
      "Research",
    ],
  },
] as const;
const workflowParents: Record<string, string> = {
  Orders: "Sales history",
  Products: "Catalog",
  Inventory: "Stock",
  Returns: "Returns & refunds",
  Refunds: "Returns & refunds",
  Reimbursements: "Returns & refunds",
  Expenses: "Expense history",
  Dashboard: "Profit & loss",
  Cashflow: "Settlements",
};
const supported = new Set<string>([
  "Overview",
  "Settings",
  ...Object.keys(workflowParents),
  ...groups.flatMap(({ pages }) => [...pages]),
]);
const scoped = new Set<string>([
  "Profit & loss",
  "Sales history",
  "Catalog",
  "Product profitability",
  "Stock",
  "Amazon fees",
  "Refunds",
  "Reimbursements",
  "Returns & refunds",
  "Expense history",
  "Settlements",
] satisfies ScopedPage[]);

function currentPage() {
  try {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    return supported.has(hash) ? hash : "Overview";
  } catch {
    return "Overview";
  }
}

function Notifications({ scope }: { scope: Scope }) {
  const { read, retry } = useRead<FrontendSyncStatus>("/status", scope);
  return (
    <div className="sp-notice-popover">
      <strong>Synchronization status</strong>
      <ReadState read={read} retry={retry} label="status" />
      {read.state === "ready" && (
        <>
          <p>
            Last successful Amazon sync:{" "}
            {read.data.asOfLastSuccess
              ? formatDate(read.data.asOfLastSuccess)
              : "Unavailable"}
          </p>
          {read.data.jobs.slice(0, 3).map((job) => (
            <p key={job.id}>
              {job.provider} · {job.status}
            </p>
          ))}
        </>
      )}
      <a className="sp-text-link" href="#Alerts">
        View alerts
      </a>
    </div>
  );
}

function ScopedContent({ page, scope }: { page: string; scope: Scope }) {
  const { read, retry } = useRead<FrontendBootstrap>("/bootstrap", scope);
  if (read.state !== "ready")
    return (
      <div className="sp-bootstrap">
        <ReadState read={read} retry={retry} label="workspace access" />
      </div>
    );
  if (read.data.tenantId !== scope.tenantId || read.data.mode !== "live")
    return (
      <div className="sp-bootstrap" role="alert">
        Workspace access changed. Select a workspace or reload to continue.
      </div>
    );
  return (
    <Suspense
      fallback={
        <div className="sp-bootstrap" role="status">
          Loading {page.toLowerCase()}…
        </div>
      }
    >
      {page === "Overview" ? (
        <SellerDashboard scope={scope} />
      ) : page === "Bulk Jobs" ? (
        <BulkOperations viewer={read.data.role === "viewer"} />
      ) : page === "Listing Manager" || page === "Create Listing" ? (
        <ListingTools page={page} scope={scope} />
      ) : (
        <ScopedModule key={page} page={page as ScopedPage} scope={scope} />
      )}
    </Suspense>
  );
}

export default function SellerShell({
  account,
  legacy,
}: {
  account: Account;
  legacy: ReactNode;
}) {
  const [page, setPage] = useState(currentPage);
  const [popover, setPopover] = useState("");
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [sessionChanged, setSessionChanged] = useState(false);
  const requestedWorkspace = sessionStorage.getItem("ledgerboard_workspace");
  const tenantId = account.workspaces.some(
    (entry) => entry.tenant_id === requestedWorkspace,
  )
    ? requestedWorkspace!
    : account.default_workspace;
  const scope = { tenantId, actorId: account.userId };
  const isScoped =
    ["Overview", "Bulk Jobs", "Listing Manager", "Create Listing"].includes(
      page,
    ) || scoped.has(page);
  const activeGroup = groups.find((group) =>
    (group.pages as readonly string[]).includes(workflowParents[page] ?? page),
  );
  const query = search.trim().toLowerCase();
  const matches = [
    "Overview",
    "Settings",
    ...groups.flatMap(({ pages }) => [...pages]),
  ].filter((name) => name.toLowerCase().includes(query));

  useEffect(() => {
    const onHashChange = () => {
      setPage(currentPage());
      setPopover("");
      setSearch("");
    };
    const onSessionChanged = () => setSessionChanged(true);
    const channel =
      typeof BroadcastChannel === "undefined"
        ? undefined
        : new BroadcastChannel("sellerpiece-session");
    channel?.addEventListener("message", onSessionChanged);
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("sellerpiece-session-changed", onSessionChanged);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener(
        "sellerpiece-session-changed",
        onSessionChanged,
      );
      channel?.close();
    };
  }, []);

  const toggle = (name: string) =>
    setPopover((current) => (current === name ? "" : name));
  async function logout() {
    setSigningOut(true);
    setActionError("");
    try {
      await request("/api/auth/logout", {}, "POST");
      sessionStorage.clear();
      window.location.assign("/login");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not log out.",
      );
      setSigningOut(false);
    }
  }
  const initials =
    account.full_name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((name) => name[0]?.toUpperCase())
      .join("") || "SP";
  function pageLink(name: string) {
    return (
      <a
        key={name}
        href={`#${name}`}
        aria-current={page === name ? "page" : undefined}
        onClick={() => {
          setPopover("");
          setSearch("");
        }}
      >
        {name}
      </a>
    );
  }

  return (
    <div
      className="sp-dashboard-shell"
      onKeyDown={(event) => {
        if (event.key === "Escape" && popover) {
          setPopover("");
          setSearch("");
        }
      }}
    >
      <a
        className="skip-link"
        href="#sp-main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("sp-main")?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sp-sidebar">
        <a
          href="#Overview"
          className="sp-brand-mark"
          aria-label="SellerPiece overview"
        >
          <span />
          <span />
        </a>
        <nav aria-label="Main navigation">
          <a
            href="#Overview"
            aria-label="Overview"
            title="Overview"
            aria-current={page === "Overview" ? "page" : undefined}
            className={`sp-nav-button ${page === "Overview" ? "sp-nav-active" : ""}`}
          >
            <House size={20} />
          </a>
          {groups.map(({ label, Icon }) => (
            <button
              key={label}
              aria-label={label}
              title={label}
              aria-expanded={popover === label}
              onClick={() => toggle(label)}
              className={`sp-nav-button ${activeGroup?.label === label ? "sp-nav-active" : ""}`}
            >
              <Icon size={20} />
            </button>
          ))}
        </nav>
        {groups.map(
          ({ label, pages }) =>
            popover === label && (
              <div className="sp-nav-popover" key={label}>
                <strong>{label}</strong>
                <nav aria-label={label}>{pages.map(pageLink)}</nav>
              </div>
            ),
        )}
        <div className="sp-sidebar-footer">
          <a
            className={`sp-nav-button ${page === "Settings" ? "sp-nav-active" : ""}`}
            href="#Settings"
            aria-label="Settings"
            title="Settings"
            aria-current={page === "Settings" ? "page" : undefined}
          >
            <Settings size={20} />
          </a>
          <button
            className="sp-logout-button"
            aria-label="Log out"
            title="Log out"
            disabled={signingOut}
            onClick={() => void logout()}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <div className="sp-main-area">
        <header className="sp-topbar">
          <h1>
            {page === "Returns"
              ? "Returns & refunds"
              : page === "Bulk Jobs"
                ? "Bulk Operations"
                : page}
          </h1>
          <div className="sp-top-actions">
            <div className="sp-search-box">
              <Search size={14} />
              <input
                type="search"
                aria-label="Search modules"
                placeholder="Search"
                value={search}
                onFocus={() => {
                  if (query) setPopover("search");
                }}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPopover("search");
                }}
              />
              {search && (
                <button
                  aria-label="Clear search"
                  onClick={() => {
                    setSearch("");
                    setPopover("");
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
            {popover === "search" && query && (
              <div className="sp-notice-popover">
                <nav aria-label="Module search results">
                  {matches.length ? (
                    matches.map(pageLink)
                  ) : (
                    <p>No matching modules.</p>
                  )}
                </nav>
              </div>
            )}
            <button
              className="sp-profile-button"
              aria-label="Account and workspaces"
              aria-expanded={popover === "account"}
              onClick={() => toggle("account")}
            >
              <span className="sp-avatar">{initials}</span>
              <span className="sp-profile-copy">
                <strong>{account.full_name}</strong>
                <small>{account.email}</small>
              </span>
              <ChevronDown size={12} />
            </button>
            {popover === "account" && (
              <div className="sp-notice-popover sp-controls">
                <span>{account.email}</span>
                <label>
                  Workspace
                  <select
                    aria-label="Switch workspace"
                    value={tenantId}
                    onChange={(event) => {
                      sessionStorage.setItem(
                        "ledgerboard_workspace",
                        event.target.value,
                      );
                      window.location.reload();
                    }}
                  >
                    {account.workspaces.map((workspace) => (
                      <option
                        key={workspace.tenant_id}
                        value={workspace.tenant_id}
                      >
                        {workspace.tenants?.name ?? workspace.tenant_id} ·{" "}
                        {workspace.role}
                      </option>
                    ))}
                  </select>
                </label>
                <a className="sp-text-link" href="/account">
                  Account settings
                </a>
                <a className="sp-text-link" href="/connect-amazon">
                  Amazon connection
                </a>
              </div>
            )}
            <IconButton
              label="Notifications"
              onClick={() => toggle("notifications")}
              expanded={popover === "notifications"}
              className="sp-notification-button"
            >
              <Bell size={15} />
            </IconButton>
            {!sessionChanged && popover === "notifications" && (
              <Notifications scope={scope} />
            )}
          </div>
        </header>
        {actionError && (
          <p className="sp-read-state" role="alert">
            {actionError}
          </p>
        )}
        <main
          className={`sp-main-content ${isScoped ? "" : "sp-legacy-module"}`}
          id="sp-main"
          tabIndex={-1}
        >
          <ErrorBoundary key={isScoped ? "reads" : "tools"}>
            {sessionChanged ? (
              <div className="sp-bootstrap" role="status">
                Your account session changed.{" "}
                <a className="sp-text-link" href="/app">
                  Reload the workspace
                </a>
              </div>
            ) : isScoped ? (
              <ScopedContent
                key={JSON.stringify(scope)}
                page={page}
                scope={scope}
              />
            ) : (
              <Suspense
                fallback={
                  <p className="sp-bootstrap" role="status">
                    Loading {page.toLowerCase()}…
                  </p>
                }
              >
                {legacy}
              </Suspense>
            )}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
