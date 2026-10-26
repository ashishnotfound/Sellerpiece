import { useState } from "react";
import type { Product, Workspace } from "../domain/types";
import { defaultAutomation } from "../domain/automation";
import {
  effectiveBounds,
  latestObservation,
  formulaPrice,
} from "../domain/repricer-profiles";
import { costAt, fresh, reprice, selectRule } from "../domain/repricer";
import { contribution, financialFloor } from "../domain/repricer-financial";
import { money } from "../domain/finance";
import { Modal } from "./Shared";
import { inputIntegrity } from "../domain/repricer-integrity";

export function RepricerPricingEditor({
  workspace,
  product,
  busy,
  onClose,
  onSave,
}: {
  workspace: Workspace;
  product: Product;
  busy: boolean;
  onClose: () => void;
  onSave: (action: unknown) => Promise<boolean>;
}) {
  const state = workspace.automation ?? defaultAutomation();
  const assignment = state.assignments.find((a) => a.productId === product.id);
  const [ruleId, setRuleId] = useState(
    selectRule(product, state, true)?.id ?? "",
  );
  const [minimum, setMinimum] = useState(
    assignment?.minPrice === undefined ? "" : String(assignment.minPrice / 100),
  );
  const [maximum, setMaximum] = useState(
    assignment?.maxPrice === undefined ? "" : String(assignment.maxPrice / 100),
  );
  const [scMin, setScMin] = useState(
    assignment?.sellerCentralMin === undefined
      ? ""
      : String(assignment.sellerCentralMin / 100),
  );
  const [scMax, setScMax] = useState(
    assignment?.sellerCentralMax === undefined
      ? ""
      : String(assignment.sellerCentralMax / 100),
  );
  const [error, setError] = useState("");
  const now = new Date().toISOString();
  const value = (raw: string) =>
    raw === "" ? undefined : Math.round(Number(raw) * 100);
  const updates = {
    minPrice: value(minimum),
    maxPrice: value(maximum),
    sellerCentralMin: value(scMin),
    sellerCentralMax: value(scMax),
  };
  const selectedRule = state.rules.find((r) => r.id === ruleId);
  const draft = {
    ...workspace,
    automation: {
      ...state,
      assignments: [
        ...state.assignments.filter((a) => a.productId !== product.id),
        {
          ...assignment,
          productId: product.id,
          protected: assignment?.protected ?? false,
          enabled: assignment?.enabled ?? false,
          ...updates,
          ruleIds: ruleId ? [ruleId] : [],
        },
      ],
    },
  };
  let bounds: ReturnType<typeof effectiveBounds> | undefined,
    previewError = "";
  try {
    if (selectedRule)
      bounds = effectiveBounds(draft, product, selectedRule, now);
  } catch (e) {
    previewError = (e as Error).message;
  }
  const decision = reprice(draft, product, now);
  const suggestion =
    workspace.automationV3 || decision.rejection ? undefined : decision.after;
  const observation = latestObservation(state, product.id);
  const observed =
    observation &&
    fresh(observation.observedAt, now, selectedRule?.staleMinutes ?? 60);
  const model = state.models.find(
    (m) => m.productId === product.id && m.currency === product.currency,
  );
  const cost = costAt(workspace, product, now);
  const financialReady =
    !!model?.financial &&
    !inputIntegrity(workspace, product, model, observation, now);
  const inheritedBoundary = (side: "min" | "max") => {
    if (!selectedRule) return undefined;
    const formula = selectedRule[`${side}Formula`];
    if (!formula || formula.kind === "Manual")
      return selectedRule[`${side}Price`];
    if (!model || !financialReady || cost <= 0) return undefined;
    try {
      return formulaPrice(formula, cost, model, selectedRule[`${side}Price`]);
    } catch {
      return undefined;
    }
  };
  const selectedMinimum = updates.minPrice ?? inheritedBoundary("min");
  const selectedMaximum = updates.maxPrice ?? inheritedBoundary("max");
  let floor = bounds?.profitFloor;
  try {
    if (
      floor === undefined &&
      model?.financial &&
      financialReady &&
      selectedRule &&
      cost > 0
    )
      floor = financialFloor(
        model.financial,
        selectedRule.minProfit,
        selectedRule.marginBps,
      );
  } catch {
    /* Invalid assumptions remain unavailable and block repricing. */
  }
  const profit = (price?: number) =>
    model?.financial &&
    financialReady &&
    cost > 0 &&
    price !== undefined &&
    Number.isSafeInteger(price) &&
    price > 0 &&
    price <= 100000000000
      ? (() => {
          try {
            return money(
              contribution(price, model.financial!).profit,
              product.currency,
            );
          } catch {
            return "Unavailable";
          }
        })()
      : "Unavailable";
  const field = (
    label: string,
    input: string,
    setter: (value: string) => void,
  ) => (
    <label>
      {label} ({product.currency})
      <input
        aria-label={`${label} (${product.currency})`}
        type="number"
        min="0.01"
        max="1000000000"
        step="0.01"
        value={input}
        placeholder="Inherit profile"
        onChange={(e) => setter(e.target.value)}
      />
    </label>
  );
  return (
    <Modal title="Edit product pricing" onClose={onClose}>
      <p>
        {product.name}
        <small>
          {product.sku} · {product.asin}
        </small>
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (!ruleId) {
            setError("Choose a pricing profile.");
            return;
          }
          if (
            (updates.minPrice !== undefined &&
              updates.maxPrice !== undefined &&
              updates.minPrice > updates.maxPrice) ||
            (updates.sellerCentralMin !== undefined &&
              updates.sellerCentralMax !== undefined &&
              updates.sellerCentralMin > updates.sellerCentralMax)
          ) {
            setError(
              "Minimum cannot exceed maximum. Your entered prices have not been changed.",
            );
            return;
          }
          if (
            await onSave({
              type: "listingBounds",
              productId: product.id,
              ruleId,
              ...updates,
            })
          )
            onClose();
          else
            setError(
              "Changes were not saved. Review the notification and retry.",
            );
        }}
      >
        <div className="form-grid">
          <label>
            Current Amazon price
            <output>
              {observed &&
              observation.source === "Amazon" &&
              observation.ownPrice !== undefined
                ? money(observation.ownPrice, product.currency)
                : "Unavailable — synchronize offers"}
            </output>
            <small>
              Catalog price: {money(product.price, product.currency)}
            </small>
            {observed && observation.source === "Simulation" && (
              <small>
                Simulation observation:{" "}
                {money(observation.ownPrice ?? product.price, product.currency)}
                . Amazon price has not been synchronized.
              </small>
            )}
          </label>
          <label>
            Profile
            <select
              aria-label="Profile"
              value={ruleId}
              onChange={(e) => setRuleId(e.target.value)}
            >
              <option value="">Choose a profile</option>
              {state.rules
                .filter((r) => (r.currency ?? "INR") === product.currency)
                .map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.name}
                    {r.enabled ? "" : " (paused)"}
                  </option>
                ))}
            </select>
            <small>
              Strategy: {selectedRule?.strategy ?? "Unassigned"}. Edit or
              duplicate a profile to change its strategy.
            </small>
          </label>
          {field("Fixed product minimum", minimum, setMinimum)}
          {field("Fixed product maximum", maximum, setMaximum)}
        </div>
        <p className="data-caption">
          Blank values inherit the profile. Product overrides replace formula
          limits; mandatory profit safeguards remain in force. Saving does not
          enroll or resume this listing.
        </p>
        <section className="price-preview" aria-label="Price preview">
          <h3>Price preview</h3>
          <dl className="preview-values">
            <div>
              <dt>Selected minimum</dt>
              <dd>
                {selectedMinimum === undefined
                  ? "Unavailable"
                  : money(selectedMinimum, product.currency)}
              </dd>
            </div>
            <div>
              <dt>Selected maximum</dt>
              <dd>
                {selectedMaximum === undefined
                  ? "Unavailable"
                  : money(selectedMaximum, product.currency)}
              </dd>
            </div>
            <div>
              <dt>Effective profit floor</dt>
              <dd>
                {floor !== undefined
                  ? money(floor, product.currency)
                  : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Effective safe minimum</dt>
              <dd>
                {bounds ? money(bounds.min, product.currency) : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Estimated profit at minimum</dt>
              <dd>{profit(selectedMinimum)}</dd>
            </div>
            <div>
              <dt>Estimated profit at maximum</dt>
              <dd>{profit(selectedMaximum)}</dd>
            </div>
            <div>
              <dt>Suggested next price</dt>
              <dd>
                {suggestion !== undefined
                  ? money(suggestion, product.currency)
                  : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Estimated profit at suggestion</dt>
              <dd>{profit(suggestion)}</dd>
            </div>
          </dl>
          {bounds && (
            <div
              className="price-range"
              aria-label={`Safe range ${money(bounds.min, product.currency)} to ${money(bounds.max, product.currency)}`}
            >
              <span>{money(bounds.min, product.currency)}</span>
              <meter
                min={bounds.min}
                max={bounds.max > bounds.min ? bounds.max : bounds.min + 1}
                value={Math.min(
                  bounds.max,
                  Math.max(bounds.min, product.price),
                )}
                aria-label="Current catalog price within safe range"
              />
              <span>{money(bounds.max, product.currency)}</span>
            </div>
          )}
          <p role="status">
            {(workspace.automationV3 &&
              "Generate a recommendation or inspect the listing to verify complete decision evidence.") ||
              previewError ||
              decision.rejection ||
              decision.reason ||
              "Choose a profile to preview pricing."}
          </p>
          <p>
            {observed
              ? `Featured Offer observation: ${observation.ownFeatured === null ? "ownership unavailable" : observation.ownFeatured ? "your offer was featured" : "your offer was not featured"} · ${observation.source}`
              : "Competitor data is missing or stale; a competitive suggestion cannot be verified."}
          </p>
          <small>
            Preview uses saved enrollment, protection and global controls.
            Estimates use your confirmed cost assumptions; no future sales or
            Featured Offer ownership are guaranteed.
          </small>
        </section>
        <details className="profile-advanced">
          <summary>Seller Central boundaries</summary>
          <p>
            Enter verified Amazon limits. These intersect with your safe range;
            conflicting constraints pause repricing.
          </p>
          <div className="form-grid">
            {field("Configured Seller Central minimum", scMin, setScMin)}
            {field("Configured Seller Central maximum", scMax, setScMax)}
          </div>
        </details>
        {error && <p role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>
          {busy ? "Saving…" : "Save Changes"}
        </button>
      </form>
    </Modal>
  );
}
