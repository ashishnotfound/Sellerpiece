import { useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  Filter as FilterIcon,
  Search,
  Globe2,
  X,
} from "lucide-react";
import { useWorkspace } from "../context";
import { Modal } from "./Shared";
import { DesignChoice } from "../ui/DesignChoice";
export function Filters({
  embedded = false,
  searchLabel = "Search by product, SKU, ASIN or tag",
}: {
  embedded?: boolean;
  searchLabel?: string;
}) {
  const { filter, setFilter, workspace } = useWorkspace();
  const [search, setSearch] = useState(filter.search);
  const [period, setPeriod] = useState(false);
  const [start, setStart] = useState(filter.start);
  const [end, setEnd] = useState(filter.end);
  const validRange =
    start <= end && (+new Date(end) - +new Date(start)) / 86400000 < 3650;
  const today =
    workspace.mode === "fixture"
      ? "2026-10-13"
      : new Intl.DateTimeFormat("en-CA", {
          timeZone: workspace.preferences.timezone,
        }).format(new Date());
  function preset(name: string) {
    const now = new Date(today + "T00:00:00Z");
    let a = today,
      b = today;
    if (name === "Yesterday") {
      a = b = new Date(+now - 86400000).toISOString().slice(0, 10);
    }
    if (name === "Month to date") a = today.slice(0, 7) + "-01";
    if (name === "Last month") {
      a = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
        .toISOString()
        .slice(0, 10);
      b = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))
        .toISOString()
        .slice(0, 10);
    }
    if (name === "Last 30 days")
      a = new Date(+now - 29 * 86400000).toISOString().slice(0, 10);
    setFilter({ ...filter, start: a, end: b });
    setStart(a);
    setEnd(b);
    setPeriod(false);
  }
  return (
    <>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilter({ ...filter, search });
        }}
      >
        <label className="search">
          <Search size={15} />
          <input
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearch("");
                setFilter({ ...filter, search: "" });
              }}
            >
              <X size={14} />
            </button>
          )}
        </label>
        <button
          type="button"
          className="filter-control"
          onClick={() => setPeriod(true)}
        >
          <CalendarDays size={15} />
          <span>
            {filter.start.slice(5)} – {filter.end.slice(5)}
          </span>
          <ChevronDown size={12} />
        </button>
        {embedded ? (
          <>
            <DesignChoice
              label="Marketplace"
              value={filter.marketplace}
              options={[
                { value: "all", label: "All marketplaces" },
                { value: "IN", label: "Amazon India" },
                { value: "US", label: "Amazon US" },
              ]}
              onChange={(marketplace) =>
                setFilter({
                  ...filter,
                  marketplace,
                  ...(marketplace === "all"
                    ? {}
                    : {
                        currency: marketplace === "IN" ? "INR" : "USD",
                      }),
                })
              }
            />
            <DesignChoice
              label="Currency"
              value={filter.currency}
              options={[
                { value: "INR", label: "INR" },
                { value: "USD", label: "USD" },
              ]}
              onChange={(currency) =>
                setFilter({ ...filter, currency, marketplace: "all" })
              }
            />
          </>
        ) : (
          <>
            <label className="filter-control">
              <Globe2 size={15} />
              <select
                aria-label="Marketplace"
                value={filter.marketplace}
                onChange={(e) => {
                  const marketplace = e.target.value;
                  setFilter({
                    ...filter,
                    marketplace,
                    ...(marketplace !== "all"
                      ? { currency: marketplace === "IN" ? "INR" : "USD" }
                      : {}),
                  });
                }}
              >
                <option value="all">All marketplaces</option>
                <option value="IN">Amazon India</option>
                <option value="US">Amazon US</option>
              </select>
            </label>
            <select
              aria-label="Currency"
              className="currency"
              value={filter.currency}
              onChange={(e) =>
                setFilter({
                  ...filter,
                  currency: e.target.value as "INR" | "USD",
                  marketplace: "all",
                })
              }
            >
              <option>INR</option>
              <option>USD</option>
            </select>
          </>
        )}
        <button className="filter-submit" type="submit">
          <FilterIcon size={14} /> Filter
        </button>
      </form>
      {filter.search && (
        <div className="active-filter">
          Showing products matching “{filter.search}”
        </div>
      )}
      {period && (
        <Modal title="Select period" onClose={() => setPeriod(false)}>
          <div className="period-presets">
            {[
              "Today",
              "Yesterday",
              "Month to date",
              "Last month",
              "Last 30 days",
            ].map((name) => (
              <button key={name} onClick={() => preset(name)}>
                {name}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (validRange) {
                setFilter({ ...filter, start, end });
                setPeriod(false);
              }
            }}
          >
            <h3>Custom range</h3>
            <div className="form-grid">
              <label>
                Start date
                <input
                  type="date"
                  value={start}
                  required
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                End date
                <input
                  type="date"
                  min={start}
                  value={end}
                  required
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
            {!validRange && (
              <p className="error">
                Choose an ordered date range of no more than 10 years.
              </p>
            )}
            <button className="button primary" disabled={!validRange}>
              Apply range
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
