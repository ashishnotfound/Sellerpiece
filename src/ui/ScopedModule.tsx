import { useState, type ReactNode } from "react";
import type {
  FrontendFinance,
  FrontendRecordMap,
  ProductProfitRow,
} from "../domain/frontend-contract";
import { completeness, ReadState } from "./shared";
import {
  dateKey,
  endpoint,
  financeEndpoint,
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
  label: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => unknown;
};
type Kind = keyof FrontendRecordMap;
type TableConfig<T> = {
  path: string;
  dated?: boolean;
  workflow?: string;
  columns: Column<T>[];
  id: (row: T) => string;
};

function field<T, K extends keyof T>(key: K, label: string): Column<T> {
  return {
    label,
    sortValue: (row) => row[key],
    render: (row) => String(row[key] ?? "—"),
  };
}
function amount<T extends { currency: Currency }>(
  key: keyof T,
  label: string,
): Column<T> {
  return {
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
  field("name", "Product"),
  field("sku", "SKU"),
  field("asin", "ASIN"),
  field("marketplace", "Marketplace"),
];
function ledger(
  kind: "fees" | "refunds" | "reimbursements",
  workflow?: string,
) {
  return columnsFor(kind, {
    dated: true,
    workflow,
    id: (row) => JSON.stringify([row.marketplace, row.source, row.id]),
    columns: [
      field("date", "Date"),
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
      sortValue: (row) => row.netSales,
      render: ({ netSales, product }) => money(netSales, product.currency),
    },
    {
      label: "Net profit",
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
      <label>
        Marketplace
        <select
          value={draft.market}
          onChange={(event) =>
            setDraft({ ...draft, market: event.target.value as Market })
          }
        >
          <option value="all">All marketplaces</option>
          <option value="IN">India</option>
          <option value="US">United States</option>
        </select>
      </label>
      <label>
        Currency
        <select
          value={draft.currency}
          onChange={(event) =>
            setDraft({ ...draft, currency: event.target.value as Currency })
          }
        >
          <option value="INR">INR</option>
          <option value="USD">USD</option>
        </select>
      </label>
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
}: {
  scope: Scope;
  config: TableConfig<T>;
  title: string;
}) {
  const [params, setParams] = useState<{ filter: Filter; cursors: string[] }>(
    () => ({ filter: initialFilter(), cursors: [] }),
  );
  const { filter, cursors } = params;
  const path = endpoint(config.path, {
    start: config.dated ? filter.start : "",
    end: config.dated ? filter.end : "",
    currency: filter.currency,
    marketplace: filter.market === "all" ? "" : filter.market,
    cursor: cursors.at(-1) ?? "",
    limit: "50",
  });
  const { read, retry } = useRead<T[]>(path, scope);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ label: string; descending: boolean }>();
  const textValue = (column: Column<T>, row: T) =>
    String(column.render(row) ?? "");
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
  return (
    <section className="sp-panel sp-module-panel" aria-label={title}>
      <FilterForm
        filter={filter}
        dated={config.dated}
        windowBound={config.path.startsWith("/finance")}
        onApply={(next) => setParams({ filter: next, cursors: [] })}
      />
      <ReadState read={read} retry={retry} label={title.toLowerCase()} />
      {((read.state === "ready" && read.data.length > 0) ||
        config.workflow) && (
        <div className="sp-record-tools">
          {read.state === "ready" && read.data.length > 0 && (
            <>
              <label>
                Search this page
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <span aria-live="polite">
                {rows.length} of {read.data.length} records on this page
              </span>
            </>
          )}
          {config.workflow && (
            <a
              className="sp-period-select sp-record-action"
              href={`#${config.workflow}`}
            >
              Open {config.workflow.toLowerCase()} workspace ↗
            </a>
          )}
        </div>
      )}
      {read.state === "ready" &&
        (!rows.length ? (
          <p className="sp-empty">
            {query
              ? "No matches on this page. Clear the search or browse another page."
              : "No records match these filters."}
          </p>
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
                  {config.columns.map(({ label }) => (
                    <th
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
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={config.id(row)}>
                    {config.columns.map(({ label, render }) => (
                      <td key={label}>{render(row)}</td>
                    ))}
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
            onClick={() => setParams({ filter, cursors: cursors.slice(0, -1) })}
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
    <section className="sp-panel sp-module-panel" aria-label="Profit and loss">
      <FilterForm filter={filter} onApply={setFilter} dated windowBound />
      <a className="sp-text-link sp-tool-link" href="#Dashboard">
        Open dashboard views and exports ↗
      </a>
      <ReadState read={read} retry={retry} label="financials" />
      {read.state === "ready" && (
        <>
          <p className="sp-finance-caption">
            {completeness(read.data.totals)} · Amazon source coverage unverified
          </p>
          <dl className="sp-metric-list">
            {rows.map(([key, label]) => {
              const { totals, currency } = read.data;
              const isPartialCost =
                key === "cogs" && totals.missingCostLines > 0;
              const value =
                isPartialCost && totals.cogs === 0 ? null : totals[key];
              return (
                <div key={key}>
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
          <dl className="sp-metric-list">
            {read.data.expenseBreakdown.map(({ category, amount: value }) => (
              <div key={category}>
                <dt>{category}</dt>
                <dd>{money(value, read.data.currency)}</dd>
              </div>
            ))}
          </dl>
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
            workflow: "Orders",
            id: (row) => JSON.stringify([row.marketplace, row.id]),
            columns: [
              field("date", "Date"),
              field("amazonOrderId", "Amazon order"),
              field("productId", "Product ID"),
              field("marketplace", "Marketplace"),
              field("units", "Units"),
              amount("sales", "Ordered sales"),
              field("status", "Status"),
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
            columns: [
              ...productColumns,
              {
                label: "Recorded stock",
                render: (row) =>
                  row.amazonMissing?.includes("stock")
                    ? "Unavailable"
                    : row.stock,
              },
              {
                label: "Recorded inbound",
                render: (row) =>
                  row.amazonMissing?.includes("inbound")
                    ? "Unavailable"
                    : row.inbound,
              },
              {
                label: "FBM available",
                render: (row) =>
                  row.amazonFbm
                    ? `${row.amazonFbm.quantity} · ${row.amazonFbm.observedAt}`
                    : "Unavailable",
              },
              {
                label: "FBA fulfillable",
                render: (row) =>
                  row.amazonFba
                    ? `${row.amazonFba.quantity} · ${row.amazonFba.observedAt}`
                    : "Unavailable",
              },
              {
                label: "FBA inbound",
                render: (row) =>
                  row.amazonFbaInbound
                    ? `${row.amazonFbaInbound.quantity} · ${row.amazonFbaInbound.observedAt}`
                    : "Unavailable",
              },
              {
                label: "Last Amazon observation",
                render: (row) => row.amazonObservedAt ?? "Unavailable",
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
            columns: [
              field("date", "Date"),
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
            workflow: "Cashflow",
            columns: [
              field("reference", "Reference"),
              field("expectedDate", "Expected date"),
              amount("expectedAmount", "Expected payout"),
              field("receivedDate", "Received date"),
              amount("receivedAmount", "Received payout"),
              field("status", "Status"),
            ],
          })}
        />
      );
  }
}
