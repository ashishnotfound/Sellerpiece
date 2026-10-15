import { useState } from "react";
import { request } from "../api";
import type { ResearchKeyword } from "../domain/research";
export function ResearchKeywordPicker({
  onApply,
  disabled = false,
}: {
  onApply: (
    keywords: string[],
    ids: string[],
    backend: string,
  ) => Promise<void> | void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [rows, setRows] = useState<ResearchKeyword[]>([]),
    [page, setPage] = useState(1),
    [total, setTotal] = useState(0),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function load(p = 1) {
    setBusy(true);
    setError("");
    try {
      const r = await request<{ items: ResearchKeyword[]; total: number }>(
        "/api/research/library/keywords?" +
          new URLSearchParams({
            page: String(p),
            q: query,
            decision: "approved",
          }),
      );
      setRows(r.items);
      setTotal(r.total);
      setPage(p);
      setSelected([]);
      setOpen(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="research-keyword-picker">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => void load()}
      >
        Choose approved research keywords
      </button>
      {error && <p role="alert">{error}</p>}
      {open && (
        <section aria-label="Approved research keywords">
          <p>
            Only seller-approved phrases from this workspace are available.
            Applying them changes draft keywords; publication and final schema
            checks remain separate.
          </p>
          <label>
            Search approved keywords
            <input value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <button type="button" onClick={() => void load()} disabled={busy}>
            Search library
          </button>
          {!rows.length && (
            <p>
              No approved keywords. Save or review phrases in Research first.
            </p>
          )}
          {rows.map((row) => (
            <label key={row.id} style={{ display: "block" }}>
              <input
                type="checkbox"
                checked={selected.includes(row.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, row.id]
                      : selected.filter((id) => id !== row.id),
                  )
                }
              />
              {row.phrase}
            </label>
          ))}
          <div className="bulk-controls">
            <button
              type="button"
              disabled={busy || page <= 1}
              onClick={() => void load(page - 1)}
            >
              Previous approved keywords
            </button>
            <span>
              {total} approved phrases · page {page}
            </span>
            <button
              type="button"
              disabled={busy || page * 50 >= total}
              onClick={() => void load(page + 1)}
            >
              Next approved keywords
            </button>
          </div>
          <button
            type="button"
            disabled={busy || disabled || !selected.length}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const r = await request<{
                  keywords: string[];
                  backendSearchTerms: string;
                }>("/api/research/approved", { ids: selected }, "POST");
                await onApply(r.keywords, selected, r.backendSearchTerms);
                setOpen(false);
                setRows([]);
                setSelected([]);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Apply selected approved keywords
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setRows([]);
              setSelected([]);
            }}
          >
            Close keyword library
          </button>
        </section>
      )}
    </div>
  );
}
