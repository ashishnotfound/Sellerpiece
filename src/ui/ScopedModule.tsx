import { exportCsv } from "../components/Shared";
import { DesignChoice } from "./DesignChoice";
import { useRef, useState, type ReactNode } from "react";
import {
  FinanceActivityAnalysis,
  MetricStrip,
  ReturnsAnalysis,
  SalesAnalysis,
  SettlementAnalysis,
  TexturedHistory,
} from "./AnalysisWorkspace";
import type {
  FrontendFinance,
  FrontendRecordMap,
  OrderDateSort,
  ProductProfitRow,
} from "../domain/frontend-contract";
import { completeness, ReadState } from "./shared";
import {
  dateKey,
  endpoint,
  financeEndpoint,
  formatDate,
  money,
  shiftDate,
  spanDays,
  useRead,
  type Currency,
  type Dates,
  type Market,
  type Scope,
} from "./frontend";

type Column<T> = {
  financial?: boolean;
  label: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => unknown;
  renderDetail?: (row: T) => ReactNode;
};
type Kind = keyof FrontendRecordMap;
type TableConfig<T> = {
  path: string;
  dated?: boolean;
  workflow?: string;
  analysis?: "sales" | "settlements";
  financeActivity?: "amazonFees" | "expenses";
  inspection?: string;
  columns: Column<T>[];
  exportPage?: (rows: T[]) => void;
  id: (row: T) => string;
};

function field<T, K extends keyof T>(key: K, label: string): Column<T> {
  return {
    label,
    sortValue: (row) => row[key],
    render: (row) => String(row[key] ?? "—"),
  };
}
function recordDate<T>(key: keyof T, label: string): Column<T> {
  return {
    label,
    sortValue: (row) => row[key],
    render: (row) => {
      const value = row[key];
      return typeof value === "string" ? (
        <time dateTime={value} title={value}>
          {formatDate(value, {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </time>
      ) : (
        "—"
      );
    },
  };
}
function amount<T extends { currency: Currency }>(
  key: keyof T,
  label: string,
): Column<T> {
  return {
    financial: true,
    label,
    sortValue: (row) => row[key],
    render: (row) => {
      const value = row[key];
      return money(typeof value === "number" ? value : null, row.currency);
    },
  };
}
function columnsFor<K extends Kind>(
  kind: K,
  options: Omit<TableConfig<FrontendRecordMap[K]>, "path" | "id"> &
    Partial<Pick<TableConfig<FrontendRecordMap[K]>, "id">>,
): TableConfig<FrontendRecordMap[K]> {
  return { path: `/records/${kind}`, id: (row) => row.id, ...options };
}
type Product = FrontendRecordMap["products"];
const productColumns: Column<Product>[] = [
  {
    ...field<Product, "name">("name", "Product"),
    render: ({ name }) => (
      <strong className="sp-record-identity">{name}</strong>
    ),
  },
  field("sku", "SKU"),
  field("asin", "ASIN"),
  field("marketplace", "Marketplace"),
];
type Inventory = FrontendRecordMap["inventory"];
const observationDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

function stockQuantity(value: number | undefined) {
  if (value === undefined)
    return <span className="sp-record-unavailable">Unavailable</span>;
  return (
    <strong className="sp-stock-quantity" data-zero={value === 0}>
      {value}
    </strong>
  );
}

function observedAt(timestamp: string, exact = false) {
  return (
    <time className="sp-stock-time" dateTime={timestamp} title={timestamp}>
      {exact ? timestamp : `${observationDate.format(new Date(timestamp))} UTC`}
    </time>
  );
}

function inventoryObservation(
  key: "amazonFbm" | "amazonFba" | "amazonFbaInbound",
  label: string,
): Column<Inventory> {
  function render(row: Inventory, exact: boolean) {
    const observation = row[key];
    return (
      <span className="sp-stock-observation">
        {stockQuantity(observation?.quantity)}
        {observation && observedAt(observation.observedAt, exact)}
      </span>
    );
  }
  return {
    label,
    sortValue: (row) =>
      row[key]
        ? `${row[key].quantity} · ${row[key].observedAt}`
        : "Unavailable",
    render: (row) => render(row, false),
    renderDetail: (row) => render(row, true),
  };
}

function ledger(
  kind: "fees" | "refunds" | "reimbursements",
  workflow?: string,
) {
  return columnsFor(kind, {
    dated: true,
    workflow,
    financeActivity: kind === "fees" ? "amazonFees" : undefined,
    id: (row) => JSON.stringify([row.marketplace, row.source, row.id]),
    columns: [
      recordDate("date", "Date"),
      field("marketplace", "Marketplace"),
      amount("amount", "Amount"),
      field("status", "Status"),
      field("source", "Source"),
      field("orderId", "Order"),
    ],
  });
}

const profitability: TableConfig<ProductProfitRow> = {
  path: "/finance/products",
  dated: true,
  workflow: "Products",
  id: (row) => row.product.id,
  columns: [
    { label: "Product", render: ({ product }) => product.name },
    { label: "SKU", render: ({ product }) => product.sku },
    field("orderCount", "Orders"),
    field("units", "Units"),
    {
      label: "Net sales",
      financial: true,
      sortValue: (row) => row.netSales,
      render: ({ netSales, product }) => money(netSales, product.currency),
    },
    {
      label: "Net profit",
      financial: true,
      sortValue: (row) => row.netProfit,
      render: ({ netProfit, product }) => money(netProfit, product.currency),
    },
    { label: "Completeness", render: completeness },
  ],
};

type Filter = Dates & { currency: Currency; market: Market };
const initialFilter = (): Filter => {
  const end = dateKey(new Date());
  return { start: shiftDate(end, -29), end, currency: "INR", market: "all" };
};

function FilterForm({
  filter,
  onApply,
  dated,
  windowBound,
}: {
  filter: Filter;
  onApply: (value: Filter) => void;
  dated?: boolean;
  windowBound: boolean;
}) {
  const [draft, setDraft] = useState(filter);
  const [error, setError] = useState("");
  return (
    <form
      className="sp-controls sp-module-filters"
      onSubmit={(event) => {
        event.preventDefault();
        if (
          dated &&
          (draft.start > draft.end || (windowBound && spanDays(draft) > 366))
        ) {
          setError(
            windowBound
              ? "Choose an inclusive range of 1–366 days."
              : "Start date must be on or before the end date.",
          );
          return;
        }
        setError("");
        onApply(draft);
      }}
    >
      <DesignChoice<Market>
        label="Marketplace"
        value={draft.market}
        options={[
          { value: "all", label: "All marketplaces" },
          { value: "IN", label: "India" },
          { value: "US", label: "United States" },
        ]}
        onChange={(market) => setDraft({ ...draft, market })}
      />
      <DesignChoice<Currency>
        label="Currency"
        value={draft.currency}
        options={[
          { value: "INR", label: "INR" },
          { value: "USD", label: "USD" },
        ]}
        onChange={(currency) => setDraft({ ...draft, currency })}
      />
      {dated && (
        <>
          <label>
            From
            <input
              required
              type="date"
              value={draft.start}
              onChange={(event) =>
                setDraft({ ...draft, start: event.target.value })
              }
            />
          </label>
          <label>
            Through
            <input
              required
              type="date"
              value={draft.end}
              onChange={(event) =>
                setDraft({ ...draft, end: event.target.value })
              }
            />
          </label>
        </>
      )}
      <button className="sp-period-select" type="submit">
        Apply filters
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function RecordTable<T>({
  scope,
  config,
  title,
  returnsAnalytics = false,
}: {
  scope: Scope;
  config: TableConfig<T>;
  title: string;
  returnsAnalytics?: boolean;
}) {
  const [params, setParams] = useState<{ filter: Filter; cursors: string[] }>(
    () => ({ filter: initialFilter(), cursors: [] }),
  );
  const { filter, cursors } = params;
  const [collectionQuery, setCollectionQuery] = useState("");
  const [collectionDraft, setCollectionDraft] = useState("");
  const [orderBy, setOrderBy] = useState<"" | OrderDateSort>("");
  const canSearchCollection =
    config.path === "/records/orders" || config.path === "/records/products";
  const path = endpoint(config.path, {
    start: config.dated ? filter.start : "",
    end: config.dated ? filter.end : "",
    currency: filter.currency,
    marketplace: filter.market === "all" ? "" : filter.market,
    cursor: cursors.at(-1) ?? "",
    limit: "50",
    q: canSearchCollection ? collectionQuery : "",
    sort: orderBy,
  });
  const { read, retry } = useRead<T[]>(path, scope);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ label: string; descending: boolean }>();
  const [hidden, setHidden] = useState<string[]>([]);
  const [selected, setSelected] = useState<T>();
  const drawer = useRef<HTMLDialogElement>(null);
  const detailTitle =
    config.inspection ??
    (config.financeActivity ? title + " record" : undefined) ??
    (config.analysis === "sales"
      ? "Order details"
      : config.analysis
        ? "Settlement details"
        : undefined);
  const displayedColumns = config.columns.filter(
    ({ label }) => !hidden.includes(label),
  );
  const textValue = (column: Column<T>, row: T) =>
    String(column.sortValue?.(row) ?? column.render(row) ?? "");
  const column = config.columns.find(({ label }) => label === sort?.label);
  const rows =
    read.state === "ready"
      ? read.data.filter((row) =>
          config.columns.some((field) =>
            textValue(field, row)
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase()),
          ),
        )
      : [];
  if (column && sort)
    rows.sort((a, b) => {
      const first = column.sortValue?.(a);
      const second = column.sortValue?.(b);
      const order =
        typeof first === "number" && typeof second === "number"
          ? first - second
          : textValue(column, a).localeCompare(
              textValue(column, b),
              undefined,
              { numeric: true },
            );
      return order * (sort.descending ? -1 : 1);
    });
  const pageSearch = (
    <label>
      Search this page
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
    </label>
  );
  const toolbar = (
    <FilterForm
      filter={filter}
      dated={config.dated}
      windowBound={
        returnsAnalytics ||
        Boolean(config.analysis) ||
        config.path.startsWith("/finance")
      }
      onApply={(next) => setParams({ filter: next, cursors: [] })}
    />
  );
  return (
    <div
      className={
        detailTitle || returnsAnalytics ? "sp-analysis-workspace" : undefined
      }
    >
      {returnsAnalytics && (
        <>
          <div className="sp-analysis-heading">
            <p>
              Review recorded financial impact and trace individual adjustments.
            </p>
          </div>
          <div className="sp-panel sp-analysis-toolbar">{toolbar}</div>
          <ReturnsAnalysis scope={scope} filter={filter} />
        </>
      )}
      {config.financeActivity && (
        <>
          <div className="sp-panel sp-analysis-toolbar">{toolbar}</div>
          <FinanceActivityAnalysis
            scope={scope}
            filter={filter}
            metric={config.financeActivity}
          />
        </>
      )}
      {config.inspection && (
        <div className="sp-analysis-heading">
          <p>
            {config.path === "/records/products"
              ? "Search product name, SKU or ASIN and review recorded prices."
              : "Review recorded stock and compare Amazon inventory observations."}
          </p>
        </div>
      )}
      {config.analysis && (
        <>
          <div className="sp-analysis-heading">
            <p>
              {config.analysis === "sales"
                ? "Track order activity and recorded financial performance."
                : "Track Amazon payout expectations, receipts, and reconciliation differences."}
            </p>
            <a className="sp-period-select" href={`#${config.workflow}`}>
              {config.analysis === "sales"
                ? "Open orders workspace & export ↗"
                : "Reconcile & export ↗"}
            </a>
          </div>
          <div className="sp-panel sp-analysis-toolbar">{toolbar}</div>
          {config.analysis === "sales" ? (
            <SalesAnalysis scope={scope} filter={filter} />
          ) : (
            <SettlementAnalysis scope={scope} filter={filter} />
          )}
        </>
      )}
      <section
        data-record-inspection={Boolean(config.inspection) || undefined}
        data-record-ledger={config.analysis}
        className={`sp-panel sp-module-panel ${config.analysis ? "sp-analysis-table" : ""}`}
        aria-label={title}
      >
        {config.analysis ? (
          <h2>
            {config.analysis === "sales" ? "Orders" : "Settlement history"}
          </h2>
        ) : returnsAnalytics ? (
          <h2>{title} ledger</h2>
        ) : config.financeActivity ? (
          <h2>{title} records</h2>
        ) : (
          toolbar
        )}
        {canSearchCollection && (
          <form
            className="sp-record-tools"
            onSubmit={(event) => {
              event.preventDefault();
              setCollectionQuery(collectionDraft.trim());
              setParams({ filter, cursors: [] });
            }}
          >
            <label>
              {config.path === "/records/orders"
                ? "Search all matching Amazon orders"
                : "Search the catalog"}
              <input
                type="search"
                maxLength={80}
                pattern={"[\\p{L}\\p{N} \\-]+"}
                title="Use letters, numbers, spaces, and hyphens"
                value={collectionDraft}
                onChange={(event) => setCollectionDraft(event.target.value)}
              />
            </label>
            <button type="submit" className="sp-period-select">
              Search collection
            </button>
          </form>
        )}
        <ReadState read={read} retry={retry} label={title.toLowerCase()} />
        {((read.state === "ready" && read.data.length > 0) ||
          config.workflow) && (
          <div className="sp-record-tools">
            {read.state === "ready" && read.data.length > 0 && (
              <>
                {config.analysis !== "sales" &&
                  (config.path === "/records/products" ? (
                    <details className="sp-page-search">
                      <summary>Filter current page</summary>
                      {pageSearch}
                    </details>
                  ) : (
                    pageSearch
                  ))}
                <span aria-live="polite">
                  {rows.length} of {read.data.length} records on this page
                </span>
              </>
            )}
            {config.workflow && !config.analysis && (
              <a
                className="sp-period-select sp-record-action"
                href={`#${config.workflow}`}
              >
                Open {config.workflow.toLowerCase()} workspace ↗
              </a>
            )}
            {config.analysis === "sales" && (
              <DesignChoice
                label="Order dates"
                value={orderBy}
                options={[
                  { value: "", label: "Default order" },
                  { value: "date-desc", label: "Newest first" },
                  { value: "date-asc", label: "Oldest first" },
                ]}
                onChange={(order) => {
                  setOrderBy(order);
                  setSort(undefined);
                  setParams({ filter, cursors: [] });
                }}
              />
            )}
            {config.exportPage && rows.length > 0 && (
              <button
                type="button"
                className="sp-period-select"
                onClick={() => config.exportPage?.(rows)}
              >
                Export this page
              </button>
            )}
            {config.analysis && (
              <details className="sp-column-picker">
                <summary>Columns</summary>
                {config.columns.map(({ label }) => (
                  <label key={label}>
                    <input
                      type="checkbox"
                      checked={!hidden.includes(label)}
                      disabled={
                        !hidden.includes(label) && displayedColumns.length === 1
                      }
                      onChange={() =>
                        setHidden((current) =>
                          current.includes(label)
                            ? current.filter((item) => item !== label)
                            : [...current, label],
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </details>
            )}
          </div>
        )}
        {read.state === "ready" &&
          (!rows.length ? (
            <div className="sp-empty sp-results-empty">
              <p role="status">
                {query
                  ? "No matches on this page. Clear the search or browse another page."
                  : collectionQuery
                    ? `No records match “${collectionQuery}” in this collection.`
                    : "No records match these filters."}
              </p>
              {(query || collectionQuery) && (
                <button
                  type="button"
                  className="sp-period-select"
                  onClick={() => {
                    if (query) setQuery("");
                    else {
                      setCollectionQuery("");
                      setCollectionDraft("");
                      setParams({ filter, cursors: [] });
                    }
                  }}
                >
                  {query ? "Clear page search" : "Clear collection search"}
                </button>
              )}
            </div>
          ) : (
            <div
              className="sp-table-scroll"
              tabIndex={0}
              role="region"
              aria-label={`${title} results`}
            >
              <table className="sp-record-table">
                <thead>
                  <tr>
                    {displayedColumns.map(({ label, financial }) => (
                      <th
                        data-financial={financial}
                        key={label}
                        scope="col"
                        aria-sort={
                          sort?.label === label
                            ? sort.descending
                              ? "descending"
                              : "ascending"
                            : undefined
                        }
                      >
                        <button
                          aria-label={`Sort this page by ${label}`}
                          onClick={() =>
                            setSort({
                              label,
                              descending:
                                sort?.label === label && !sort.descending,
                            })
                          }
                        >
                          {label}
                          <span className="sp-sort-mark" aria-hidden="true">
                            {sort?.label === label
                              ? sort.descending
                                ? "↓"
                                : "↑"
                              : "↕"}
                          </span>
                        </button>
                      </th>
                    ))}
                    {detailTitle && <th scope="col">Details</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={config.id(row)}>
                      {displayedColumns.map(({ label, render, financial }) => (
                        <td
                          key={label}
                          data-financial={financial}
                          data-label={label}
                        >
                          {render(row)}
                        </td>
                      ))}
                      {detailTitle && (
                        <td>
                          <button
                            type="button"
                            className="sp-period-select"
                            onClick={() => {
                              setSelected(row);
                              drawer.current?.showModal();
                            }}
                          >
                            View
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        {(cursors.length > 0 || (read.state === "ready" && read.next)) && (
          <nav className="sp-page-controls" aria-label="Result pages">
            <button
              className="sp-period-select"
              disabled={!cursors.length}
              onClick={() =>
                setParams({ filter, cursors: cursors.slice(0, -1) })
              }
            >
              Previous page
            </button>
            <span aria-live="polite">Page {cursors.length + 1}</span>
            <button
              className="sp-period-select"
              disabled={read.state !== "ready" || !read.next}
              onClick={() => {
                if (read.state === "ready" && read.next)
                  setParams({ filter, cursors: [...cursors, read.next] });
              }}
            >
              Next page
            </button>
          </nav>
        )}
      </section>
      {detailTitle && (
        <dialog
          className="sp-record-drawer"
          ref={drawer}
          aria-label={detailTitle}
        >
          <header>
            <h2>{detailTitle}</h2>
            <button
              type="button"
              className="sp-period-select"
              onClick={() => drawer.current?.close()}
            >
              Close
            </button>
          </header>
          {selected !== undefined && (
            <dl>
              {config.columns.map(({ label, render, renderDetail }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{(renderDetail ?? render)(selected)}</dd>
                </div>
              ))}
            </dl>
          )}
          {config.workflow && (
            <a className="sp-text-link" href={`#${config.workflow}`}>
              {config.analysis === "sales"
                ? "Open order workspace ↗"
                : config.analysis
                  ? "Open reconciliation ↗"
                  : "Open management tools ↗"}
            </a>
          )}
        </dialog>
      )}
    </div>
  );
}

function ProfitLoss({ scope }: { scope: Scope }) {
  const [filter, setFilter] = useState(initialFilter);
  const { read, retry } = useRead<FrontendFinance>(
    financeEndpoint(
      { start: filter.start, end: filter.end },
      filter.currency,
      filter.market,
    ),
    scope,
  );
  const rows = [
    ["sales", "Ordered sales"],
    ["discounts", "Discounts"],
    ["refunds", "Refunds"],
    ["netSales", "Net sales"],
    ["amazonFees", "Amazon fees"],
    ["cogs", "Manufacturing costs"],
    ["shipping", "Shipping"],
    ["taxes", "Taxes"],
    ["advertising", "Advertising"],
    ["expenses", "Operating expenses"],
    ["reimbursement", "Reimbursements"],
    ["netProfit", "Net profit"],
  ] as const;
  return (
    <section
      className="sp-analysis-workspace sp-profit-workspace"
      aria-label="Profit and loss"
    >
      <div className="sp-analysis-heading">
        <p>
          Review recorded earnings, costs, and coverage for the selected period.
        </p>
        <a className="sp-period-select" href="#Dashboard">
          Open dashboard views and exports ↗
        </a>
      </div>
      <div className="sp-panel sp-analysis-toolbar">
        <FilterForm filter={filter} onApply={setFilter} dated windowBound />
      </div>
      <ReadState read={read} retry={retry} label="financials" />
      {read.state === "ready" && (
        <>
          <MetricStrip
            metrics={[
              {
                label: "Net profit",
                value: money(read.data.totals.netProfit, filter.currency),
                note: completeness(read.data.totals),
              },
              {
                label: "Net sales",
                value: money(read.data.totals.netSales, filter.currency),
              },
              {
                label: "Amazon fees",
                value: money(read.data.totals.amazonFees, filter.currency),
              },
              {
                label: "Operating expenses",
                value: money(read.data.totals.expenses, filter.currency),
              },
            ]}
          />
          <div className="sp-profit-coverage">
            <span>Amazon source coverage unverified</span>
            <a href="#Settings">Open settings ↗</a>
          </div>
          <div className="sp-analysis-split">
            <section
              className="sp-panel sp-analysis-support"
              aria-labelledby="profit-statement-heading"
            >
              <h2 id="profit-statement-heading">Profit and loss statement</h2>
              <dl className="sp-statement">
                {rows.map(([key, label]) => {
                  const { totals, currency } = read.data;
                  const isPartialCost =
                    key === "cogs" && totals.missingCostLines > 0;
                  const value =
                    isPartialCost && totals.cogs === 0 ? null : totals[key];
                  return (
                    <div
                      key={key}
                      data-subtotal={
                        key === "netSales" || key === "netProfit" || undefined
                      }
                    >
                      <dt>{label}</dt>
                      <dd
                        className={
                          key === "netProfit"
                            ? value === null || value === 0
                              ? "sp-fin-neutral"
                              : value < 0
                                ? "sp-fin-loss"
                                : "sp-fin-gain"
                            : undefined
                        }
                      >
                        {isPartialCost
                          ? value === null
                            ? "Unknown"
                            : `${money(value, currency)} known`
                          : money(value, currency)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
            <div className="sp-profit-analysis">
              <TexturedHistory
                title="Daily net sales"
                points={read.data.daily.map((day) => ({
                  date: day.date,
                  value: day.netSales,
                }))}
                format={(value) => money(value, filter.currency)}
              />
              <section className="sp-panel sp-analysis-support">
                <h2>Operating expense categories</h2>
                {!read.data.expenseBreakdown.length && (
                  <p>No recorded operating expenses in this period.</p>
                )}
                <dl className="sp-statement">
                  {read.data.expenseBreakdown.map(
                    ({ category, amount: value }) => (
                      <div key={category}>
                        <dt>{category}</dt>
                        <dd>{money(value, read.data.currency)}</dd>
                      </div>
                    ),
                  )}
                </dl>
              </section>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function ReturnsActivity({ scope }: { scope: Scope }) {
  const [view, setView] = useState<"refunds" | "reimbursements">("refunds");
  return (
    <>
      <div
        className="sp-module-switch"
        role="group"
        aria-label="Returns activity"
      >
        <button
          className="sp-period-select"
          aria-pressed={view === "refunds"}
          onClick={() => setView("refunds")}
        >
          Refunds
        </button>
        <button
          className="sp-period-select"
          aria-pressed={view === "reimbursements"}
          onClick={() => setView("reimbursements")}
        >
          Reimbursements
        </button>
      </div>
      <RecordTable
        key={view}
        returnsAnalytics
        scope={scope}
        title={view === "refunds" ? "Refunds" : "Reimbursements"}
        config={ledger(view, "Returns")}
      />
    </>
  );
}

export const scopedPages = [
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
] as const;
export type ScopedPage = (typeof scopedPages)[number];

export default function ScopedModule({
  scope,
  page,
}: {
  scope: Scope;
  page: ScopedPage;
}) {
  switch (page) {
    case "Returns & refunds":
      return <ReturnsActivity scope={scope} />;
    case "Profit & loss":
      return <ProfitLoss scope={scope} />;
    case "Sales history":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={columnsFor("orders", {
            dated: true,
            analysis: "sales",
            workflow: "Orders",
            exportPage: (orders) =>
              exportCsv(
                "sellerpiece-orders-page",
                [
                  "Date",
                  "Amazon order",
                  "Product ID",
                  "Marketplace",
                  "Currency",
                  "Units",
                  "Ordered sales (minor units)",
                  "Status",
                ],
                orders.map((order) => [
                  order.date,
                  order.amazonOrderId ?? null,
                  order.productId,
                  order.marketplace,
                  order.currency,
                  order.units,
                  order.sales,
                  order.status,
                ]),
              ),
            id: (row) => JSON.stringify([row.marketplace, row.id]),
            columns: [
              recordDate("date", "Date"),
              field("amazonOrderId", "Amazon order"),
              field("productId", "Product ID"),
              field("marketplace", "Marketplace"),
              field("units", "Units"),
              amount("sales", "Ordered sales"),
              {
                label: "Status",
                sortValue: (row) => row.status,
                render: ({ status }) => (
                  <span
                    className="sp-record-status"
                    data-status={status.toLowerCase()}
                  >
                    {status}
                  </span>
                ),
              },
            ],
          })}
        />
      );
    case "Catalog":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={columnsFor("products", {
            workflow: "Products",
            inspection: "Product details",
            columns: [...productColumns, amount("price", "Price")],
          })}
        />
      );
    case "Product profitability":
      return <RecordTable title={page} scope={scope} config={profitability} />;
    case "Stock":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={columnsFor("inventory", {
            workflow: "Inventory",
            inspection: "Inventory details",
            columns: [
              ...productColumns,
              {
                label: "Recorded stock",
                sortValue: (row) =>
                  row.amazonMissing?.includes("stock")
                    ? "Unavailable"
                    : row.stock,
                render: (row) =>
                  stockQuantity(
                    row.amazonMissing?.includes("stock")
                      ? undefined
                      : row.stock,
                  ),
              },
              {
                label: "Recorded inbound",
                sortValue: (row) =>
                  row.amazonMissing?.includes("inbound")
                    ? "Unavailable"
                    : row.inbound,
                render: (row) =>
                  stockQuantity(
                    row.amazonMissing?.includes("inbound")
                      ? undefined
                      : row.inbound,
                  ),
              },
              inventoryObservation("amazonFbm", "FBM available"),
              inventoryObservation("amazonFba", "FBA fulfillable"),
              inventoryObservation("amazonFbaInbound", "FBA inbound"),
              {
                label: "Last Amazon observation",
                sortValue: (row) => row.amazonObservedAt ?? "Unavailable",
                render: (row) =>
                  row.amazonObservedAt
                    ? observedAt(row.amazonObservedAt)
                    : stockQuantity(undefined),
                renderDetail: (row) =>
                  row.amazonObservedAt
                    ? observedAt(row.amazonObservedAt, true)
                    : stockQuantity(undefined),
              },
            ],
          })}
        />
      );
    case "Amazon fees":
      return <RecordTable title={page} scope={scope} config={ledger("fees")} />;
    case "Refunds":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={ledger("refunds", "Returns")}
        />
      );
    case "Reimbursements":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={ledger("reimbursements", "Returns")}
        />
      );
    case "Expense history":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={columnsFor("expenses", {
            dated: true,
            workflow: "Expenses",
            financeActivity: "expenses",
            columns: [
              recordDate("date", "Date"),
              field("name", "Expense"),
              field("category", "Category"),
              field("recurrence", "Recurrence"),
              amount("amount", "Amount"),
            ],
          })}
        />
      );
    case "Settlements":
      return (
        <RecordTable
          title={page}
          scope={scope}
          config={columnsFor("settlements", {
            dated: true,
            analysis: "settlements",
            workflow: "Cashflow",
            columns: [
              field("reference", "Reference"),
              amount("expectedAmount", "Expected payout"),
              amount("receivedAmount", "Received payout"),
              {
                label: "Difference",
                render: (row) =>
                  money(
                    row.receivedAmount === undefined
                      ? null
                      : row.receivedAmount - row.expectedAmount,
                    row.currency,
                  ),
              },
              field("status", "Status"),
              recordDate("expectedDate", "Expected date"),
              recordDate("receivedDate", "Received date"),
              recordDate("periodStart", "Period start"),
              recordDate("periodEnd", "Period end"),
            ],
          })}
        />
      );
  }
}
