import { lazy, Suspense, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  CalendarClock,
  ChevronDown,
  Grid2X2,
  HelpCircle,
  LayoutDashboard,
  MapPin,
  Menu,
  Package,
  Plus as PlusListing,
  Receipt,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  ShoppingCart,
  Table2,
  TrendingUp,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { useWorkspace } from "./context";
import { config } from "./api";
import { Filters } from "./components/Filters";
import { ProductsTable } from "./components/ProductsTable";
import { Modal } from "./components/Shared";
import { CommandPalette } from "./components/CommandPalette";
import { Dashboard, type DashboardView } from "./pages/Dashboard";
import { Orders } from "./pages/Orders";
import { Inventory } from "./pages/Inventory";
import { Advertising } from "./pages/Advertising";
import { Expenses } from "./pages/Expenses";
import { Reports } from "./pages/Reports";
import { Settings } from "./pages/Settings";
import { Alerts } from "./pages/Alerts";
const Cashflow = lazy(() =>
  import("./pages/Cashflow").then((m) => ({ default: m.Cashflow })),
);
const Listings = lazy(() =>
  import("./pages/Listings").then((m) => ({ default: m.Listings })),
);
const BulkListings = lazy(() =>
  import("./pages/BulkListings").then((m) => ({ default: m.BulkListings })),
);
const LocalBulkBuilder = lazy(() =>
  import("./pages/LocalBulkBuilder").then((m) => ({
    default: m.LocalBulkBuilder,
  })),
);
const Research = lazy(() =>
  import("./pages/Research").then((m) => ({ default: m.Research })),
);
const loadAutomationWorkspace = () =>
  import("./pages/AutomationWorkspace").then((m) => ({
    default: m.AutomationWorkspace,
  }));
const AutomationWorkspace = lazy(loadAutomationWorkspace);
const nav = [
  { name: "Dashboard", icon: LayoutDashboard, group: "OVERVIEW" },
  { name: "Products", icon: Package, group: "OPERATIONS" },
  { name: "Orders", icon: ShoppingCart },
  { name: "Returns", icon: RotateCcw },
  { name: "Inventory", icon: Boxes },
  { name: "Listing Manager", icon: Package, group: "LISTINGS" },
  { name: "Create Listing", icon: PlusListing },
  { name: "Bulk Jobs", icon: Package },
  { name: "Local Bulk Builder", icon: Package },
  { name: "Research", icon: Activity, group: "RESEARCH" },
  { name: "Advertising", icon: TrendingUp, group: "OPTIMIZATION" },
  { name: "PPC Manager", icon: BarChart3 },
  { name: "PPC Automation", icon: SettingsIcon },
  { name: "Repricer", icon: TrendingUp },
  { name: "Expenses", icon: Wallet, group: "FINANCE" },
  { name: "Cashflow", icon: Wallet },
  { name: "Reports", icon: Receipt },
  { name: "Alerts", icon: Bell, group: "WORKSPACE" },
  { name: "Settings", icon: SettingsIcon },
];
const views = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Tiles", icon: Grid2X2 },
  { name: "Chart", icon: Activity },
  { name: "P&L", icon: Table2 },
  { name: "Map", icon: MapPin },
  { name: "Trends", icon: TrendingUp },
];
const workspaces = [
  { label: "Overview", lead: "Dashboard", pages: ["Dashboard", "Alerts"] },
  { label: "Operations", lead: "Orders", pages: ["Orders", "Returns", "Inventory", "Products"] },
  { label: "Catalog", lead: "Listing Manager", pages: ["Listing Manager", "Create Listing", "Bulk Jobs", "Local Bulk Builder", "Research"] },
  { label: "Growth", lead: "Advertising", pages: ["Advertising", "PPC Manager", "PPC Automation", "Repricer"] },
  { label: "Finance", lead: "Expenses", pages: ["Expenses", "Cashflow", "Reports"] },
] as const;
const accountWorkspace = { label: "Account", pages: ["Settings"] } as const;
export default function App() {
  const {
    workspace,
    notice,
    setNotice,
    filter,
    busy,
    recovery,
    recoverPending,
    save,
    stopping,
  } = useWorkspace();
  const periodDays = Math.max(
    30,
    Math.ceil((Date.parse(filter.end) - Date.parse(filter.start)) / 86400000) +
      1,
  );
  const requiredStart = new Date(
    Date.parse(filter.start) - periodDays * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  const periodLoaded =
    !workspace.loadedPeriod ||
    (requiredStart >= workspace.loadedPeriod.start &&
      filter.end <= workspace.loadedPeriod.end);
  const [page, setPage] = useState(() =>
    nav.some(
      (n) => n.name === decodeURIComponent(window.location.hash.slice(1)),
    )
      ? decodeURIComponent(window.location.hash.slice(1))
      : "Dashboard",
  );
  const [view, setView] = useState<DashboardView>("Overview");
  const [automationModule, setAutomationModule] = useState<Awaited<
    ReturnType<typeof loadAutomationWorkspace>
  > | null>(null);
  useEffect(() => {
    if (!["Repricer", "PPC Manager", "PPC Automation"].includes(page)) return;
    let current = true;
    // Load code during reconciliation; the editing workspace still mounts only
    // after the existing authority/recovery gates below have cleared.
    void loadAutomationWorkspace()
      .then((module) => {
        if (current) setAutomationModule(module);
      })
      .catch(() => {}); // The normal lazy boundary retains import error handling.
    return () => {
      current = false;
    };
  }, [page]);
  const AutomationPage = automationModule?.default ?? AutomationWorkspace;
  const listingPage =
    page === "Listing Manager" ||
    page === "Create Listing" ||
    page === "Bulk Jobs" ||
    page === "Local Bulk Builder" ||
    page === "Research";
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    const change = () => {
      const name = decodeURIComponent(window.location.hash.slice(1));
      if (nav.some((n) => n.name === name)) setPage(name);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  function navigate(name: string) {
    window.location.hash = name;
    setPage(name);
    setMenu(false);
  }
  const activeWorkspace =
    workspaces.find((section) => section.pages.some((name) => name === page)) ??
    accountWorkspace;
  return (
    <div className={page === "Dashboard" ? "app sp-dashboard" : "app"}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      {menu && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "open" : "")} aria-label="All workspaces" inert={!menu}>
        <div className="brand" aria-label="SellerPiece">
          <span className="sellerpiece-brand-mark" aria-hidden="true">
            P
          </span>
          <span className="sellerpiece-wordmark">
            Seller<span>Piece</span>
          </span>
          <small>PRIVATE BETA</small>
          <button className="sp-drawer-close" aria-label="Close navigation" onClick={() => setMenu(false)}><X size={18} /></button>
        </div>
        <div className="workspace-label">
          <span className="workspace-avatar">DB</span>
          <div>
            <strong>{workspace.preferences.businessName}</strong>
            <small>
              {workspace.mode === "fixture"
                ? "Fixture workspace"
                : "Live workspace"}
            </small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {nav.map((item) => (
            <div key={item.name}>
              {item.group && <p className="nav-group">{item.group}</p>}
              <a
                href={"#" + item.name}
                className={page === item.name ? "nav-item active" : "nav-item"}
                aria-current={page === item.name ? "page" : undefined}
                onClick={() => setMenu(false)}
              >
                <item.icon size={17} />
                <span>{item.name}</span>
                {item.name === "Dashboard" && <ChevronDown size={12} />}
              </a>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => setHelp(true)}>
            <HelpCircle size={17} /> Help & documentation
          </button>
          <span>
            <span className="status-dot" />{" "}
            {workspace.mode === "fixture"
              ? "Local fixture mode"
              : "Live data mode"}
          </span>
          <small>Independent seller analytics</small>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            <Menu size={20} />
          </button>
          <div className="brand sp-header-brand" aria-label="SellerPiece">
            <span className="sellerpiece-brand-mark" aria-hidden="true">P</span>
            <span className="sellerpiece-wordmark">Seller<span>Piece</span></span>
          </div>
          <nav className="sp-primary-nav" aria-label="Workspaces">
            {workspaces.map((section) => (
              <a
                key={section.label}
                href={"#" + section.lead}
                className={activeWorkspace.label === section.label ? "active" : ""}
                aria-current={activeWorkspace.label === section.label ? "location" : undefined}
                onClick={() => navigate(section.lead)}
              >{section.label}</a>
            ))}
          </nav>
          <div className="topbar-right">
            <button className="command-trigger" aria-label="Search pages" onClick={() => setCommandOpen(true)}>
              <Search size={16} aria-hidden="true" />
              <span>Search pages</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className="icon-button help-icon"
              aria-label="Help"
              onClick={() => setHelp(true)}
            >
              <HelpCircle size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Alerts"
              onClick={() => navigate("Alerts")}
            >
              <Bell size={16} />
            </button>
            <button
              className="account-button"
              aria-label="Open account settings"
              onClick={() => navigate("Settings")}
            >
              <span className="user-avatar">
                <UserRound size={15} />
              </span>
              <span>
                {workspace.mode === "fixture"
                  ? "Demo account"
                  : workspace.preferences.businessName}
              </span>
              <ChevronDown size={12} />
            </button>
          </div>
        </header>
        <div className="sp-workspace-heading">
          <div className="sp-workspace-identity">
            <span>{workspace.preferences.businessName} / {activeWorkspace.label}</span>
            <h1>{page === "Returns" ? "Returns & refunds" : page}</h1>
          </div>
          <button className="sp-all-tools" onClick={() => setMenu(true)} aria-label="Open navigation"><Grid2X2 size={17} /> All tools</button>
        </div>
        <nav className="sp-context-nav" aria-label={activeWorkspace.label + " pages"}>
          {activeWorkspace.pages.map((name) => (
            <a key={name} href={"#" + name} aria-current={page === name ? "page" : undefined} onClick={() => navigate(name)}>{name}</a>
          ))}
        </nav>
        {page === "Dashboard" && (
          <nav className="view-tabs" aria-label="Dashboard views">
            {views.map((v) => (
              <button key={v.name} aria-pressed={view === v.name} className={view === v.name ? "active" : ""} onClick={() => setView(v.name as DashboardView)}>
                <v.icon size={15} />{v.name}
              </button>
            ))}
          </nav>
        )}
        <main id="main">
          {(workspace.quality?.amazonReadImports ||
            workspace.products.some((p) => p.amazonObservedAt)) && (
            <div className="notice" role="status">
              Amazon read imports are provisional. Dataset permissions, missing
              prices/stock/COGS and unreconciled financial components must be
              reviewed in Settings → Connections. Profit, margin and forecasts
              are incomplete until those gaps are resolved; missing values are
              unavailable, not verified zero. FBA inventory is a source-specific
              snapshot, not a combined warehouse total.
            </div>
          )}
          {config.staging && (
            <p role="status" className="notice">
              Private staging · Background recommendation and bulk workers are
              unavailable. Manual recommendations, local bulk creation and draft
              saves remain available. Amazon writes and paid AI are disabled.
            </p>
          )}
          {!listingPage && <Filters />}
          {listingPage ? (
            <Suspense
              fallback={<p role="status">Loading listing workspace…</p>}
            >
              {page === "Research" ? (
                <Research />
              ) : page === "Local Bulk Builder" ? (
                <LocalBulkBuilder />
              ) : page === "Bulk Jobs" ? (
                <BulkListings />
              ) : (
                <Listings page={page} />
              )}
            </Suspense>
          ) : workspace.mode === "live" && (busy || !periodLoaded) ? (
            <section className="panel settings-panel">
              <p role="status">
                {busy
                  ? "Refreshing your workspace…"
                  : "This period has not been loaded. Select a shorter period to view complete results."}
              </p>
              {workspace.automationV3?.actorId &&
                ["Repricer", "PPC Manager", "PPC Automation"].includes(
                  page,
                ) && (
                  <button
                    className="button danger"
                    disabled={stopping}
                    onClick={() =>
                      void save("automation/actions", { type: "stop" })
                    }
                  >
                    Emergency stop all
                  </button>
                )}
            </section>
          ) : page === "Dashboard" ? (
            <Dashboard view={view} />
          ) : page === "Products" ? (
            <ProductsTable title="Product profitability & costs" />
          ) : page === "Orders" ? (
            <Orders />
          ) : page === "Returns" ? (
            <Orders returns />
          ) : page === "Inventory" ? (
            <Inventory />
          ) : page === "Advertising" ? (
            <Advertising />
          ) : page === "Repricer" ||
            page === "PPC Manager" ||
            page === "PPC Automation" ? (
            <Suspense
              fallback={<p role="status">Loading automation workspace…</p>}
            >
              <AutomationPage key={page} page={page} />
            </Suspense>
          ) : page === "Expenses" ? (
            <Expenses />
          ) : page === "Cashflow" ? (
            <Suspense fallback={<p role="status">Loading cashflow…</p>}>
              <Cashflow />
            </Suspense>
          ) : page === "Reports" ? (
            <Reports />
          ) : page === "Alerts" ? (
            <Alerts />
          ) : (
            <Settings />
          )}
        </main>
        <footer className="app-footer">
          <span>SellerPiece · Independent Amazon seller analytics</span>
          <span>
            <CalendarClock size={12} />
            {workspace.mode === "fixture"
              ? "Fixture period: Jul–Oct 2026"
              : "Data freshness available in connections"}
          </span>
        </footer>
      </div>
      <nav className="sp-mobile-dock" aria-label="Quick navigation">
        <a href="#Dashboard" aria-current={page === "Dashboard" ? "page" : undefined} onClick={() => navigate("Dashboard")}><LayoutDashboard size={19} />Overview</a>
        <a href="#Orders" aria-current={page === "Orders" ? "page" : undefined} onClick={() => navigate("Orders")}><ShoppingCart size={19} />Orders</a>
        <a href="#Inventory" aria-current={page === "Inventory" ? "page" : undefined} onClick={() => navigate("Inventory")}><Boxes size={19} />Stock</a>
        <button onClick={() => setMenu(true)}><Grid2X2 size={19} />All tools</button>
      </nav>
      {recovery === "error" && (
        <div className="toast" role="alert">
          <span>A pending operation needs recovery. Editing is paused.</span>
          {notice && <span>{notice}</span>}
          <button onClick={() => void recoverPending()}>Retry recovery</button>
          <button onClick={() => void recoverPending(true)}>
            Cancel pending
          </button>
        </div>
      )}
      {notice && recovery !== "error" && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {help && (
        <Modal title="About this workspace" onClose={() => setHelp(false)}>
          <p>
            SellerPiece is an independent seller-management workspace
            for authorized Amazon marketplace accounts. It is not affiliated
            with Amazon.
          </p>
          <h3>Explore the dashboard</h3>
          <p>
            Choose Overview, Tiles, Chart, P&L or Trends. Apply a date range, marketplace,
            currency or product filter. Select a product to inspect
            profitability and edit its cost. Exports include the active filters.
          </p>
          <h3>Data & integration status</h3>
          <p>
            This workspace uses clearly labeled fixtures. Live mode needs a
            dedicated Supabase database and authorized Amazon credentials. See
            the project README and feature matrix for setup and remaining parity
            gaps.
          </p>
          <p>
            Private staging remains read-only for Amazon imports. Visit
            Settings → Connections to review authorization and dataset status.
          </p>
        </Modal>
      )}
      {commandOpen && (
        <CommandPalette
          pages={nav}
          onNavigate={navigate}
          onClose={() => setCommandOpen(false)}
        />
      )}
    </div>
  );
}
