import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Modal } from "./Shared";

type Page = { name: string; group?: string };

export function CommandPalette({
  pages,
  onNavigate,
  onClose,
}: {
  pages: Page[];
  onNavigate: (name: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => pages.filter((page) => page.name.toLowerCase().includes(query.trim().toLowerCase())),
    [pages, query],
  );
  function choose(name: string) {
    onNavigate(name);
    onClose();
  }
  return (
    <Modal title="Navigate SellerPiece" onClose={onClose}>
      <div className="command-palette">
        <label className="command-search">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Find a workspace</span>
          <input
            autoFocus
            type="search"
            aria-label="Find a workspace"
            placeholder="Find a workspace…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && results[0]) choose(results[0].name);
            }}
          />
        </label>
        <div className="command-results" role="list" aria-label="Workspaces">
          {results.length ? results.map((page) => (
            <div role="listitem" key={page.name}>
              <button onClick={() => choose(page.name)}>
                <span>{page.name}</span>
                <small>{page.group ?? "Workspace"}</small>
              </button>
            </div>
          )) : <p role="status">No matching workspace.</p>}
        </div>
        <p className="command-hint">Enter to open · Esc to close</p>
      </div>
    </Modal>
  );
}
