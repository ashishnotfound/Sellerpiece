import { useState } from "react";
import { useWorkspace } from "../context";
import { analytics, money } from "../domain/finance";
import type { Product } from "../domain/types";
import { FinancialRows } from "./FinancialRows";
import { Modal, ProductArt } from "./Shared";
export function ProductDetail({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  const { workspace, filter, save, busy } = useWorkspace();
  const [cost, setCost] = useState(String(product.cost / 100));
  const [zeroCostConfirmed, setZeroCostConfirmed] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(filter.start);
  const [tags, setTags] = useState(product.tags.join(", "));
  const [group, setGroup] = useState(product.group);
  return (
    <Modal title="Product profitability" onClose={onClose}>
      <div className="product-heading">
        <ProductArt {...product} />
        <div>
          <h3>{product.name}</h3>
          <p>
            {product.sku} · {product.asin}
          </p>
        </div>
      </div>
      {workspace.quality?.amazonReadImports || product.amazonObservedAt ? (
        <p role="status">
          Imported financial components are provisional; profitability requires
          source reconciliation and effective COGS.
        </p>
      ) : (
        <FinancialRows
          summary={analytics(workspace, filter, product.id)}
          currency={product.currency}
        />
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await save(
              `products/${product.id}`,
              {
                cost: Math.round(Number(cost) * 100),
                ...(Number(cost) === 0 ? { zeroCostConfirmed } : {}),
                effectiveDate,
                tags: tags
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean),
                group,
              },
              "PATCH",
            )
          )
            onClose();
        }}
      >
        <h3>Cost configuration</h3>
        <p className="hint">
          Cost periods apply from their effective date until the next period.
          Recorded return credits use the original order's cost.
        </p>
        <label>
          Unit cost ({product.currency})
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </label>
        {Number(cost) === 0 && <label>
          <input type="checkbox" required checked={zeroCostConfirmed}
            onChange={(e) => setZeroCostConfirmed(e.target.checked)} />
          I reviewed this SKU and confirm its unit cost is genuinely zero.
        </label>}
        <label>
          Effective from
          <input
            type="date"
            required
            value={effectiveDate}
            onChange={(e) => setEffectiveDate(e.target.value)}
          />
        </label>
        <label>
          Tags (comma separated)
          <input value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <label>
          Product group
          <input value={group} onChange={(e) => setGroup(e.target.value)} />
        </label>
        <div className="form-actions">
          <span>
            Sale price{" "}
            {product.amazonMissing?.includes("price")
              ? "Unavailable"
              : money(product.price, product.currency)}
          </span>
          <button className="button primary" disabled={busy}>
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
