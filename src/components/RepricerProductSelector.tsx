import { useState } from "react";
import type { Product, Workspace } from "../domain/types";
import { defaultAutomation } from "../domain/automation";
import { latestObservation } from "../domain/repricer-profiles";
import { isProtected } from "../domain/repricer";
import { money } from "../domain/finance";
import { ProductArt } from "./Shared";

export function RepricerProductSelector({
  workspace,
  products,
  selected,
  onSelect,
}: {
  workspace: Workspace;
  products: Product[];
  selected: string[];
  onSelect: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const state = workspace.automation ?? defaultAutomation();
  const visible = products.filter((p) =>
    `${p.name} ${p.sku} ${p.asin} ${p.marketplace}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const batch = visible.slice(0, 500);
  return (
    <section className="product-picker" aria-label="Choose listings">
      <h3>Products</h3>
      <label>
        Search listings
        <input
          type="search"
          aria-label="Search listings"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Title, SKU, ASIN or marketplace"
        />
      </label>
      <div className="picker-toolbar">
        <span>
          {selected.length} selected · {visible.length} matching listings
        </span>
        <button
          type="button"
          className="text-button"
          onClick={() => onSelect(batch.map((p) => p.id))}
        >
          Select {visible.length > 500 ? "first 500" : "filtered products"}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => onSelect([])}
        >
          Clear selection
        </button>
      </div>
      <div className="picker-list">
        {batch.map((p) => {
          const a = state.assignments.find((a) => a.productId === p.id);
          const enrolled = a?.enrolled ?? Boolean(a?.ruleIds.length);
          return (
            <label className="picker-product" key={p.id}>
              <input
                type="checkbox"
                aria-label={`Choose ${p.sku}`}
                checked={selected.includes(p.id)}
                disabled={selected.length >= 500 && !selected.includes(p.id)}
                onChange={(e) =>
                  onSelect(
                    e.target.checked
                      ? [...selected, p.id]
                      : selected.filter((id) => id !== p.id),
                  )
                }
              />
              <span title="Catalog illustration; product photos are not available">
                <ProductArt category={p.category} color={p.color} />
              </span>
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.sku} · {p.asin} · {p.marketplace}
                </small>
                <small>
                  {latestObservation(state, p.id)?.ownFulfillment ??
                    "Fulfillment unavailable"}{" "}
                  · {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}
                </small>
              </span>
              <span>
                <strong>{money(p.price, p.currency)}</strong>
                <small>
                  {isProtected(p, state)
                    ? "Protected"
                    : !enrolled
                      ? "Not enrolled"
                      : a?.enabled
                        ? "Enrolled · enabled"
                        : "Enrolled · paused"}
                </small>
              </span>
            </label>
          );
        })}
        {!visible.length && (
          <p>No matching listings. Try another title or SKU.</p>
        )}
      </div>
      <small>
        Each seller SKU is selected separately. Illustrations represent catalog
        categories; no product photos or fulfillment data are invented.
      </small>
    </section>
  );
}
