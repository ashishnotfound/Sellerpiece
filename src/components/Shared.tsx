import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  X,
} from "lucide-react";
import { toCsv } from "../domain/finance";
export function exportCsv(
  name: string,
  headers: string[],
  rows: (string | number | null)[][],
) {
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + toCsv(headers, rows)], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".csv";
  a.click();
  URL.revokeObjectURL(url);
}
export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="button" onClick={onClick}>
      <Download size={14} /> Export
    </button>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function dismiss() {
    ref.current?.close();
    onClose();
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="modal"
    >
      <header>
        <h2 id={headingId}>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={dismiss}
        >
          <X size={18} />
        </button>
      </header>
      <div className="modal-content">{children}</div>
    </dialog>
  );
}
export function Empty({
  title = "No results",
  description = "Try another date range or change your filters.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="empty" role="status">
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  value?: (row: T) => string | number;
  numeric?: boolean;
};
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  pageSize = 10,
  defaultSort,
  onRow,
  ariaLabel = "Scrollable data table",
  stacked = false,
  onVisibleKeys,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (r: T) => string;
  pageSize?: number;
  defaultSort?: string;
  onRow?: (r: T) => void;
  ariaLabel?: string;
  stacked?: boolean;
  onVisibleKeys?: (keys: string[]) => void;
}) {
  const [sort, setSort] = useState({
    key: defaultSort ?? "",
    descending: true,
  });
  const [page, setPage] = useState(0);
  const col = columns.find((c) => c.key === sort.key);
  const sorted = [...rows].sort((a, b) => {
    if (!col?.value) return 0;
    const av = col.value(a),
      bv = col.value(b);
    const result =
      typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av).localeCompare(String(bv));
    return sort.descending ? -result : result;
  });
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = sorted.slice(current * pageSize, (current + 1) * pageSize);
  const visibleKeys = JSON.stringify(shown.map(rowKey));
  useEffect(() => {
    onVisibleKeys?.(JSON.parse(visibleKeys));
  }, [onVisibleKeys, visibleKeys]);
  return (
    <>
      <div
        className={stacked ? "table-scroll sp-stacked-ledger" : "table-scroll"}
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
      >
        <table role={stacked ? "table" : undefined}>
          <thead role={stacked ? "rowgroup" : undefined}>
            <tr role={stacked ? "row" : undefined}>
              {columns.map((c) => (
                <th
                  key={c.key}
                  data-column={stacked ? c.key : undefined}
                  scope="col"
                  role={stacked ? "columnheader" : undefined}
                  className={c.numeric ? "numeric" : ""}
                  aria-sort={
                    sort.key === c.key
                      ? sort.descending
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  {c.value ? (
                    <button
                      onClick={() => {
                        setSort({
                          key: c.key,
                          descending:
                            sort.key === c.key ? !sort.descending : true,
                        });
                        setPage(0);
                      }}
                    >
                      {c.label}
                      {sort.key === c.key ? (
                        sort.descending ? (
                          <ArrowDown size={12} />
                        ) : (
                          <ArrowUp size={12} />
                        )
                      ) : null}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role={stacked ? "rowgroup" : undefined}>
            {shown.map((row) => (
              <tr key={rowKey(row)} role={stacked ? "row" : undefined}>
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    data-column={stacked ? c.key : undefined}
                    className={c.numeric ? "numeric" : ""}
                    role={stacked ? "cell" : undefined}
                  >
                    {stacked && (
                      <span className="sp-ledger-label" aria-hidden="true">
                        {c.label}
                      </span>
                    )}
                    {i === 0 && onRow ? (
                      <button className="row-link" onClick={() => onRow(row)}>
                        {c.render(row)}
                      </button>
                    ) : (
                      c.render(row)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty />}
      </div>
      <footer className="table-footer">
        <span>
          {rows.length
            ? `${current * pageSize + 1}–${Math.min((current + 1) * pageSize, rows.length)} of ${rows.length}`
            : "0 results"}
        </span>
        <div>
          <button
            aria-label="Previous page"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {current + 1} of {pages}
          </span>
          <button
            aria-label="Next page"
            disabled={current === pages - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </footer>
    </>
  );
}
export function ProductArt({
  color,
  category,
}: {
  color: string;
  category: string;
}) {
  return (
    <span className="product-art" style={{ background: color + "22" }}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        {category.includes("Kitchen") ? (
          <>
            <rect x="19" y="5" width="10" height="6" rx="2" fill="#7b8886" />
            <rect x="15" y="10" width="18" height="32" rx="7" fill={color} />
            <path
              d="M18 15v19"
              stroke="white"
              strokeOpacity=".5"
              strokeWidth="2"
            />
          </>
        ) : category.includes("Bags") ? (
          <>
            <path d="M12 15h24l3 27H9z" fill={color} />
            <path
              d="M18 17V9a6 6 0 0 1 12 0v8"
              fill="none"
              stroke={color}
              strokeWidth="3"
            />
          </>
        ) : category === "Lighting" ? (
          <>
            <path d="M13 11l20-5 6 12-22 6z" fill={color} />
            <path d="M25 20v20M14 41h23" stroke="#6c727a" strokeWidth="3" />
          </>
        ) : (
          <>
            <rect x="11" y="7" width="27" height="35" rx="3" fill={color} />
            <path
              d="M15 7v35M20 15h12M20 21h12M20 27h9"
              stroke="white"
              strokeOpacity=".5"
            />
          </>
        )}
      </svg>
    </span>
  );
}
