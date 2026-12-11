import { useState } from "react";
import {
  Activity,
  BellRing,
  ChartNoAxesColumnIncreasing,
  LayoutGrid,
  Search,
  Truck,
  Package,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wallet,
} from "lucide-react";
import type {
  FrontendFinance,
  FrontendInventoryHealth,
  FrontendProductLeaders,
  FrontendRecommendations,
  FrontendSyncStatus,
  SettlementSummary,
} from "../domain/frontend-contract";
import { preferenceKey } from "./appearance";
import {
  dateKey,
  endpoint,
  shiftDate,
  useRead,
  type Currency,
  type Market,
  type Scope,
} from "./frontend";
import {
  readCommandLayout,
  readNamedLayouts,
  type CommandLayout,
  type WidgetName,
} from "./command-layout";
import { CommandLayoutEditor } from "./CommandLayoutEditor";
import {
  Adjustments,
  FinancialPulse,
  ProductPerformance,
  ProductRankingChoice,
} from "./CommandFinance";
import {
  InventoryHealth,
  OperationalAlerts,
  Opportunities,
  RecentActivity,
  SyncStatus,
} from "./CommandOperations";
import {
  Widget,
  WidgetRead,
  WidgetSkeleton,
  WidgetState,
} from "./CommandWidget";
import "./command-center.css";
import { DesignChoice } from "./DesignChoice";

const widgetDetails = {
  "Financial pulse": [Activity, "Open P&L", "#Profit%20%26%20loss"],
  "Product performance": [
    ChartNoAxesColumnIncreasing,
    "Product profitability",
    "#Product%20profitability",
  ],
  "Inventory health": [Package, "Open stock", "#Stock"],
  "Recent adjustments": [
    RotateCcw,
    "Returns & refunds",
    "#Returns%20%26%20refunds",
  ],
  "Operational alerts": [BellRing, "Open alerts", "#Alerts"],
  "Recent activity": [Wallet, "Sales history", "#Sales%20history"],
  "Optimization opportunities": [Sparkles, "Review in Repricer", "#Repricer"],
  "Sync & automation": [RefreshCw, "Amazon connection", "/connect-amazon"],
  "Keyword intelligence": [Search, "Open Research", "#Research"],
  "Reyo Pack operations": [Truck],
} as const;

function CenterFilter<T extends string>({
  hybrid,
  label,
  value,
  options,
  onChange,
}: {
  hybrid: boolean;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  if (hybrid)
    return (
      <DesignChoice
        label={label}
        value={value}
        options={options}
        onChange={onChange}
      />
    );
  return (
    <label>
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((item) => (
          <option value={item.value} key={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function CommandCenter({
  scope,
  hybrid,
}: {
  scope: Scope;
  hybrid: boolean;
}) {
  const key = preferenceKey(scope, "overview-widgets");
  const namedKey = preferenceKey(scope, "named-overview-layouts");
  const [layout, setLayout] = useState(() => readCommandLayout(key));
  const [named, setNamed] = useState(() => readNamedLayouts(namedKey));
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [days, setDays] = useState(30);
  const rankBy = layout.rankBy ?? "netSales";
  const [currency, setCurrency] = useState<Currency>("INR");
  const [market, setMarket] = useState<Market>("all");
  const [end] = useState(() => dateKey(new Date()));
  const dimensions = { currency, marketplace: market === "all" ? "" : market };
  const window = { ...dimensions, start: shiftDate(end, 1 - days), end };
  const shown = layout.entries.filter((entry) => entry.shown);
  const uses = (...names: WidgetName[]) =>
    shown.some(({ name, collapsed }) => !collapsed && names.includes(name));
  const finance = useRead<FrontendFinance>(
    uses(
      "Financial pulse",
      "Recent adjustments",
      "Operational alerts",
      "Recent activity",
    )
      ? endpoint("/finance", window)
      : null,
    scope,
  );
  const comparison = useRead<FrontendFinance>(
    uses("Financial pulse", "Recent adjustments")
      ? endpoint("/finance", {
          ...dimensions,
          summary: "1",
          start: shiftDate(window.start, -days),
          end: shiftDate(window.start, -1),
        })
      : null,
    scope,
  );
  const products = useRead<FrontendProductLeaders>(
    uses("Product performance")
      ? endpoint("/finance/product-leaders", {
          ...window,
          growth: rankBy === "growth" ? "1" : "",
        })
      : null,
    scope,
  );
  const stock = useRead<FrontendInventoryHealth>(
    uses("Inventory health", "Operational alerts", "Product performance")
      ? endpoint("/inventory/health", dimensions)
      : null,
    scope,
  );
  const sync = useRead<FrontendSyncStatus>(
    uses("Sync & automation", "Operational alerts", "Recent activity")
      ? "/status"
      : null,
    scope,
  );
  const recommendations = useRead<FrontendRecommendations>(
    uses(
      "Optimization opportunities",
      "Sync & automation",
      "Recent activity",
      "Operational alerts",
    )
      ? "/recommendations"
      : null,
    scope,
  );
  const settlements = useRead<SettlementSummary>(
    uses("Operational alerts", "Recent adjustments")
      ? endpoint("/settlements/summary", { ...window, counts: "1" })
      : null,
    scope,
  );
  const sources = {
    settlement:
      settlements.read.state === "ready" ? settlements.read.data : undefined,
    priorFinance:
      comparison.read.state === "ready" ? comparison.read.data : undefined,
    finance: finance.read.state === "ready" ? finance.read.data : undefined,
    inventory: stock.read.state === "ready" ? stock.read.data : undefined,
    sync: sync.read.state === "ready" ? sync.read.data : undefined,
    recommendations:
      recommendations.read.state === "ready"
        ? recommendations.read.data
        : undefined,
  };
  const content = {
    "Keyword intelligence": (
      <WidgetState
        title="Keyword tracking is not connected"
        detail="Research supports keyword discovery and saved groups. Ranking history and competitor tracking are unavailable in this workspace."
      />
    ),
    "Reyo Pack operations": (
      <WidgetState
        title="Reyo Pack is not connected"
        detail="Packing, label processing and fulfilment exceptions require a connected operational feed."
      />
    ),

    "Financial pulse": (
      <WidgetRead result={finance} label="Financial trends">
        {(data) => (
          <FinancialPulse
            data={data}
            metrics={layout.metrics}
            comparison={comparison.read}
          />
        )}
      </WidgetRead>
    ),
    "Product performance": (
      <>
        <ProductRankingChoice
          rankBy={rankBy}
          onRank={(rankBy) => save({ ...layout, rankBy })}
        />
        <WidgetRead result={products} label="Product rankings">
          {(data) => (
            <ProductPerformance
              data={data}
              currency={currency}
              inventory={sources.inventory}
              rankBy={rankBy}
            />
          )}
        </WidgetRead>
      </>
    ),
    "Inventory health": (
      <WidgetRead
        result={stock}
        label="Inventory health"
        tooLarge="This catalog exceeds the 10,000-record aggregation limit. Select one marketplace for a narrower scope."
      >
        {(data) => <InventoryHealth data={data} />}
      </WidgetRead>
    ),
    "Recent adjustments": (
      <WidgetRead result={finance} label="Adjustment trends">
        {(data) => (
          <Adjustments
            data={data}
            comparison={comparison.read}
            settlement={sources.settlement}
          />
        )}
      </WidgetRead>
    ),
    "Operational alerts": (
      <OperationalAlerts
        {...sources}
        loading={[
          finance.read,
          stock.read,
          sync.read,
          settlements.read,
          recommendations.read,
        ].some((read) => read.state === "loading")}
      />
    ),
    "Recent activity": [finance.read, sync.read, recommendations.read].some(
      (read) => read.state === "loading",
    ) ? (
      <WidgetSkeleton label="recent activity" />
    ) : (
      <RecentActivity {...sources} />
    ),
    "Optimization opportunities": (
      <WidgetRead result={recommendations} label="Recommendation jobs">
        {(data) => <Opportunities data={data} />}
      </WidgetRead>
    ),
    "Sync & automation": (
      <WidgetRead result={sync} label="Synchronization status">
        {() => <SyncStatus {...sources} />}
      </WidgetRead>
    ),
  };
  function save(next: CommandLayout) {
    setLayout(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setMessage("Layout saved in this browser.");
    } catch {
      setMessage("Layout changes apply until you reload.");
    }
  }
  function saveNamed(name: string) {
    const items = [
      { name, layout },
      ...named.filter((item) => item.name !== name),
    ].slice(0, 8);
    setNamed(items);
    try {
      localStorage.setItem(namedKey, JSON.stringify({ version: 2, items }));
      setMessage("Named layout saved in this browser.");
    } catch {
      setMessage("Named layout is available until reload.");
    }
  }
  return (
    <section className="sp-command-center" aria-labelledby="sp-center-heading">
      <header className="sp-cc-header">
        <div>
          <h2 id="sp-center-heading">Business command center</h2>
          <p>Financial trends, stock risks and operational activity</p>
        </div>
        <div className="sp-cc-filters">
          <CenterFilter
            hybrid={hybrid}
            label="Period"
            value={String(days)}
            options={[7, 30, 90].map((day) => ({
              value: String(day),
              label: `Last ${day} days`,
            }))}
            onChange={(value) => setDays(Number(value))}
          />
          <CenterFilter<Market>
            hybrid={hybrid}
            label="Marketplace"
            value={market}
            options={[
              { value: "all", label: "All marketplaces" },
              { value: "IN", label: "India" },
              { value: "US", label: "United States" },
            ]}
            onChange={setMarket}
          />
          <CenterFilter<Currency>
            hybrid={hybrid}
            label="Currency"
            value={currency}
            options={[
              { value: "INR", label: "INR" },
              { value: "USD", label: "USD" },
            ]}
            onChange={setCurrency}
          />
          <button
            type="button"
            className="sp-cc-control sp-cc-edit"
            aria-expanded={editing}
            aria-controls={editing ? "sp-cc-editor" : undefined}
            onClick={() => setEditing(!editing)}
          >
            <LayoutGrid size={15} aria-hidden="true" />{" "}
            {editing ? "Finish editing" : "Edit sections"}
          </button>
        </div>
      </header>
      {editing && (
        <CommandLayoutEditor
          layout={layout}
          named={named}
          onChange={save}
          onSaveNamed={saveNamed}
        />
      )}
      {message && editing && (
        <p className="sp-cc-note" role="status">
          {message}
        </p>
      )}
      <div className="sp-cc-grid">
        {shown.map((entry) => {
          const [Icon, label, href] = widgetDetails[entry.name];
          return (
            <Widget
              entry={entry}
              key={entry.name}
              icon={<Icon size={17} />}
              title={
                entry.name === "Operational alerts"
                  ? "Business Intelligence and Action Centre"
                  : entry.name
              }
              action={label && href ? { label, href } : undefined}
              onToggle={() =>
                save({
                  ...layout,
                  entries: layout.entries.map((item) =>
                    item.name === entry.name
                      ? { ...item, collapsed: !item.collapsed }
                      : item,
                  ),
                })
              }
            >
              {content[entry.name]}
            </Widget>
          );
        })}
      </div>
      {!shown.length && (
        <WidgetState
          title="All sections are hidden"
          detail="Edit sections to show widgets or restore the default layout."
        />
      )}
    </section>
  );
}
