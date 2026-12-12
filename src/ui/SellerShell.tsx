import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Bell,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  Grid2X2,
  House,
  LogOut,
  MoreHorizontal,
  PanelLeft,
  ArrowUpRight,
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
import { DesignChoice } from "./DesignChoice";
import { IconButton, ReadState } from "./shared";
import { type Scope, formatDate, useRead } from "./frontend";
import type { ScopedPage } from "./ScopedModule";
import {
  accents,
  AppearanceEditor,
  preferenceKey,
  readAppearance,
  type Appearance,
} from "./appearance";
import "./prototype.css";
import "./integration.css";
import "./interaction.css";
import "./hybrid.css";
import "./folio-atlas.css";
import { resolvedChart } from "./chart-appearance";

const SellerDashboard = lazy(() => import("./SellerDashboard"));
const CommandCenter = lazy(() => import("./CommandCenter"));
const IntelligenceStudio = lazy(() => import("./IntelligenceStudio"));
const ScopedModule = lazy(() => import("./ScopedModule"));
const ResearchTools = lazy(() =>
  import("../pages/Research").then((module) => ({
    default: module.ScopedResearch,
  })),
);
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
      "Sales Intelligence",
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
  "Scoped orders": "Sales history",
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
  "Appearance",
  ...Object.keys(workflowParents).filter((page) => page !== "Scoped orders"),
  ...groups.flatMap(({ pages }) => [...pages]),
]);
const routeNames: Record<string, string> = {
  "Bulk Jobs": "Bulk Operations",
  "Scoped orders": "Orders",
};
const routeName = (route: string) => routeNames[route] ?? route;
const searchRoutes = (value: string) => {
  const query = value.trim().toLowerCase();
  return [...supported].filter((route) =>
    [routeName(route), route].some((label) =>
      label.toLowerCase().includes(query),
    ),
  );
};
const scoped = new Set<string>([
  "Profit & loss",
  "Sales history",
  "Scoped orders",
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

function showCommands(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  dialog.querySelector("input")?.focus();
}

function currentPage() {
  try {
    const [route, query] = window.location.hash.slice(1).split("?");
    const hash = decodeURIComponent(route);
    if (
      hash === "Orders" &&
      new URLSearchParams(query).get("source") === "sales-history"
    )
      return "Scoped orders";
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

function OverviewSections({
  scope,
  hybrid,
}: {
  scope: Scope;
  hybrid: boolean;
}) {
  const marker = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = marker.current;
    if (!node) return;
    const main = node.closest("main");
    let intersecting = false;
    const reveal = () => {
      if (
        intersecting &&
        !node.contains(document.activeElement) &&
        ((main?.scrollTop ?? 0) > 32 || window.scrollY > 32)
      )
        setVisible(true);
    };
    const observer = new IntersectionObserver((entries) => {
      intersecting = entries.some((entry) => entry.isIntersecting);
      reveal();
    });
    observer.observe(node);
    main?.addEventListener("scroll", reveal, { passive: true });
    window.addEventListener("scroll", reveal, { passive: true });
    return () => {
      observer.disconnect();
      main?.removeEventListener("scroll", reveal);
      window.removeEventListener("scroll", reveal);
    };
  }, []);
  return (
    <>
      <SellerDashboard scope={scope} hybrid={hybrid} />
      <div className="sp-center-entry" ref={marker}>
        {visible ? (
          <Suspense
            fallback={
              <p className="sp-bootstrap" role="status">
                Loading business command center…
              </p>
            }
          >
            <CommandCenter scope={scope} hybrid={hybrid} />
          </Suspense>
        ) : (
          <button className="sp-period-select" onClick={() => setVisible(true)}>
            Load business command center
          </button>
        )}
      </div>
    </>
  );
}

function ScopedContent({
  page,
  routeHash,
  scope,
  hybrid,
}: {
  page: string;
  routeHash: string;
  scope: Scope;
  hybrid: boolean;
}) {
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
        <OverviewSections scope={scope} hybrid={hybrid} />
      ) : page === "Sales Intelligence" ? (
        <IntelligenceStudio scope={scope} hybrid={hybrid} />
      ) : page === "Research" ? (
        <ResearchTools />
      ) : page === "Bulk Jobs" ? (
        <BulkOperations viewer={read.data.role === "viewer"} />
      ) : page === "Listing Manager" || page === "Create Listing" ? (
        <ListingTools page={page} scope={scope} />
      ) : (
        <ScopedModule key={routeHash} page={page as ScopedPage} scope={scope} />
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
  const requestedWorkspace = sessionStorage.getItem("ledgerboard_workspace");
  const tenantId = account.workspaces.some(
    (entry) => entry.tenant_id === requestedWorkspace,
  )
    ? requestedWorkspace!
    : account.default_workspace;
  const scope = { tenantId, actorId: account.userId };
  return (
    <WorkspaceShell
      key={JSON.stringify(scope)}
      account={account}
      legacy={legacy}
      scope={scope}
    />
  );
}

function WorkspaceShell({
  account,
  legacy,
  scope,
}: {
  account: Account;
  legacy: ReactNode;
  scope: Scope;
}) {
  const [page, setPage] = useState(currentPage);
  const [routeHash, setRouteHash] = useState(() => location.hash);
  const [popover, setPopover] = useState("");
  const [expandedGroup, setExpandedGroup] = useState<string>();
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [sessionChanged, setSessionChanged] = useState(false);
  const { tenantId } = scope;
  const key = preferenceKey(scope, "appearance");
  const [appearance, setAppearance] = useState(() => readAppearance(key));
  const [appearancePreview, setAppearancePreview] = useState<Appearance | null>(
    null,
  );
  const [appearanceNotice, setAppearanceNotice] = useState("");
  const style = appearancePreview ?? appearance;
  const hybrid = style.look !== "Original";
  const commandDialog = useRef<HTMLDialogElement>(null);
  const [commandQuery, setCommandQuery] = useState("");
  const commands = searchRoutes(commandQuery);
  const shortcut = /Mac|iPhone|iPad/i.test(navigator.platform)
    ? "⌘K"
    : "Ctrl K";
  const expanded = style.navigation === "Expanded";
  function saveAppearance(value: Appearance) {
    setAppearance(value);
    setAppearancePreview(null);
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setAppearanceNotice("Appearance saved in this browser.");
    } catch {
      setAppearanceNotice(
        "Browser storage is unavailable. Changes apply until you reload.",
      );
    }
  }
  const isScoped =
    [
      "Overview",
      "Bulk Jobs",
      "Listing Manager",
      "Create Listing",
      "Sales Intelligence",
      "Research",
      "Appearance",
    ].includes(page) || scoped.has(page);
  const activeGroup = groups.find((group) =>
    (group.pages as readonly string[]).includes(workflowParents[page] ?? page),
  );
  const visibleGroup = expandedGroup ?? activeGroup?.label;
  const query = search.trim().toLowerCase();
  const matches = searchRoutes(query);

  useEffect(() => {
    const onHashChange = () => {
      setPage(currentPage());
      setRouteHash(location.hash);
      setPopover("");
      setExpandedGroup(undefined);
      setSearch("");
      setAppearancePreview(null);
    };
    const onSessionChanged = () => setSessionChanged(true);
    const channel =
      typeof BroadcastChannel === "undefined"
        ? undefined
        : new BroadcastChannel("sellerpiece-session");
    channel?.addEventListener("message", onSessionChanged);
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("sellerpiece-session-changed", onSessionChanged);
    const keyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (commandDialog.current?.open) commandDialog.current.close();
        else showCommands(commandDialog.current);
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener(
        "sellerpiece-session-changed",
        onSessionChanged,
      );
      channel?.close();
      window.removeEventListener("keydown", keyboard);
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
  function pageLink(name: string, inline = false) {
    return (
      <a
        key={name}
        href={`#${name}`}
        aria-current={
          (inline ? (workflowParents[page] ?? page) : page) === name
            ? "page"
            : undefined
        }
        onClick={() => {
          setPopover("");
          setSearch("");
        }}
      >
        {inline && <span className="sp-inline-nav-marker" aria-hidden="true" />}
        {routeName(name)}
      </a>
    );
  }

  return (
    <div
      className={`sp-dashboard-shell ${expanded ? "sp-sidebar-expanded" : ""}`}
      data-theme={style.theme.toLowerCase()}
      data-look={hybrid ? "hybrid" : "original"}
      data-design={
        style.look === "Folio × Atlas"
          ? "folio-atlas"
          : style.look.toLowerCase()
      }
      data-chart={resolvedChart(style.chart, hybrid).toLowerCase()}
      data-chart-intensity={style.intensity.toLowerCase()}
      data-dot-size={style.dots.toLowerCase()}
      data-chart-texture={style.texture ? "on" : "off"}
      data-panel-radius={style.corner}
      data-density={style.density.toLowerCase()}
      data-accent={style.customAccent ? "Custom" : style.accent}
      data-motion={style.motion.toLowerCase()}
      data-panels={style.panel.toLowerCase()}
      style={
        {
          "--sp-accent": style.customAccent ?? accents[style.accent],
          "--sp-chart-color":
            style.chartColor ?? style.customAccent ?? accents[style.accent],
          "--sp-panel-radius": `${style.corner}px`,
          "--sp-nav-width": style.sidebar + "px",
          "--sp-text": style.text / 100,
        } as CSSProperties
      }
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
        {expanded && (
          <span className="sp-expanded-wordmark" aria-hidden="true">
            SellerPiece
          </span>
        )}
        <button
          className="sp-nav-expander"
          type="button"
          aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={expanded}
          onClick={() => {
            setPopover("");
            setExpandedGroup(undefined);
            saveAppearance({
              ...appearance,
              navigation: expanded ? "Compact" : "Expanded",
            });
          }}
        >
          <PanelLeft size={15} />
        </button>
        <nav aria-label="Main navigation">
          <a
            href="#Overview"
            aria-label="Overview"
            title="Overview"
            aria-current={page === "Overview" ? "page" : undefined}
            className={`sp-nav-button ${page === "Overview" ? "sp-nav-active" : ""}`}
          >
            <House size={20} />
            {expanded && <span>Overview</span>}
          </a>
          {groups.map(({ label, Icon, pages }, index) => {
            const open = expanded ? visibleGroup === label : popover === label;
            const id = `sp-inline-nav-${index}`;
            const trigger = (
              <button
                key={label}
                aria-label={label}
                title={label}
                aria-expanded={open}
                aria-controls={expanded ? id : undefined}
                onClick={() =>
                  expanded ? setExpandedGroup(open ? "" : label) : toggle(label)
                }
                className={`sp-nav-button ${activeGroup?.label === label ? "sp-nav-active" : ""}`}
              >
                <Icon size={20} />
                {expanded && (
                  <>
                    <span>{label}</span>
                    <ChevronRight
                      className="sp-nav-chevron"
                      size={14}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
            );
            return expanded ? (
              <div
                className="sp-inline-nav-group"
                key={label}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !open) return;
                  setExpandedGroup("");
                  event.currentTarget.querySelector("button")?.focus();
                }}
              >
                {trigger}
                <div className="sp-inline-nav-content" id={id} hidden={!open}>
                  {open && pages.map((name) => pageLink(name, true))}
                </div>
              </div>
            ) : (
              trigger
            );
          })}
        </nav>
        {groups.map(
          ({ label, pages }) =>
            !expanded &&
            popover === label && (
              <div className="sp-nav-popover" key={label}>
                <strong>{label}</strong>
                <nav aria-label={label}>
                  {pages.map((name) => pageLink(name))}
                </nav>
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
            {expanded && <span>Settings</span>}
          </a>
          <button
            className="sp-logout-button"
            aria-label="Log out"
            title="Log out"
            disabled={signingOut}
            onClick={() => void logout()}
          >
            <LogOut size={18} />
            {expanded && <span>Log out</span>}
          </button>
        </div>
      </aside>
      <div className="sp-main-area">
        <header className="sp-topbar">
          <h1>{page === "Returns" ? "Returns & refunds" : routeName(page)}</h1>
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
              {!search && (
                <button
                  className="sp-command-trigger"
                  type="button"
                  aria-label="Open command palette"
                  onClick={() => showCommands(commandDialog.current)}
                >
                  {shortcut}
                </button>
              )}
            </div>
            {popover === "search" && query && (
              <div className="sp-notice-popover">
                <nav aria-label="Module search results">
                  {matches.length ? (
                    matches.map((name) => pageLink(name))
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
                <DesignChoice
                  label="Switch workspace"
                  value={tenantId}
                  options={account.workspaces.map((workspace) => ({
                    value: workspace.tenant_id,
                    label: `${workspace.tenants?.name ?? workspace.tenant_id} · ${workspace.role}`,
                  }))}
                  onChange={(workspaceId) => {
                    if (workspaceId === tenantId) return;
                    sessionStorage.setItem(
                      "ledgerboard_workspace",
                      workspaceId,
                    );
                    // A filter carried between routes belongs to the workspace it was applied in.
                    const [route, query] = location.hash.split("?");
                    if (query)
                      history.replaceState(
                        history.state,
                        "",
                        page === "Scoped orders" ? "#Sales history" : route,
                      );
                    window.location.reload();
                  }}
                />
                <a className="sp-text-link" href="/account">
                  Account settings
                </a>
                <a className="sp-text-link" href="#Appearance">
                  Appearance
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
          className={`sp-main-content ${isScoped ? "" : "sp-legacy-module"} ${page === "Overview" ? "sp-overview-scroll" : ""} ${page === "Appearance" || page === "Sales Intelligence" ? "sp-feature-scroll" : ""}`}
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
            ) : page === "Appearance" ? (
              <>
                <AppearanceEditor
                  value={appearance}
                  onPreview={setAppearancePreview}
                  onApply={saveAppearance}
                />
                {appearanceNotice && (
                  <p className="sp-preference-notice" role="status">
                    {appearanceNotice}
                  </p>
                )}
              </>
            ) : isScoped ? (
              <ScopedContent
                key={JSON.stringify(scope)}
                page={page}
                routeHash={routeHash}
                scope={scope}
                hybrid={hybrid}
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
      <dialog
        className="sp-command-dialog"
        aria-labelledby="sp-command-heading"
        ref={commandDialog}
        onClose={() => setCommandQuery("")}
      >
        <header>
          <h2 id="sp-command-heading">Go to a workspace page</h2>
          <button
            className="sp-icon-button"
            aria-label="Close command palette"
            onClick={() => commandDialog.current?.close()}
          >
            <X size={16} />
          </button>
        </header>
        <input
          type="search"
          aria-label="Find a workspace page"
          autoFocus
          value={commandQuery}
          onChange={(event) => setCommandQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              commandDialog.current
                ?.querySelector<HTMLAnchorElement>("nav a")
                ?.focus();
            }
            if (event.key === "Enter" && commands.length) {
              event.preventDefault();
              location.hash = commands[0];
              commandDialog.current?.close();
            }
          }}
        />
        <nav aria-label="Command results">
          {commands.map((name) => (
            <a
              key={name}
              href={`#${name}`}
              onClick={() => commandDialog.current?.close()}
            >
              {routeName(name)}
              <ArrowUpRight size={14} />
            </a>
          ))}
          {commands.length === 0 && <p>No matching pages.</p>}
        </nav>
      </dialog>
    </div>
  );
}
