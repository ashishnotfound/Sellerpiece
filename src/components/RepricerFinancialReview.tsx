import { useState } from "react";
import type { Product, Workspace } from "../domain/types";
import type { FinancialModel } from "../domain/repricer-financial";
import {
  financialSchema,
  requiredComponents,
  validateFinancial,
} from "../domain/repricer-financial";
import { listingBinding, sameBinding } from "../domain/repricer-integrity";
import { latestObservation, sellerDate } from "../domain/repricer-profiles";
import { costAt } from "../domain/repricer";
import { Modal } from "./Shared";
import { RepricerFeeEditor } from "./RepricerFeeEditor";
import { RepricerAmountInput } from "./RepricerAmountInput";
import { useAutomationHistory } from "../useAutomationHistory";
import type { CostModel } from "../domain/automation-types";

const names: Record<string, string> = {
  cogs: "Product cost",
  packaging: "Packaging",
  referral: "Referral fees",
  fixed: "Fixed / closing fees",
  fulfillment: "Fulfillment fees",
  shipping: "Shipping expense",
  tax: "Tax treatment",
  returns: "Return allowance",
  advertising: "Advertising allowance",
  discount: "Promotional discount",
  customerShipping: "Customer-paid shipping",
};
function minor(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value))
    throw new Error("Enter money with at most two decimal places");
  const [whole, part = ""] = value.split(".");
  const n = BigInt(whole) * 100n + BigInt(part.padEnd(2, "0"));
  if (n > 100000000000n) throw new Error("Amount exceeds supported range");
  return Number(n);
}
export function RepricerFinancialReview({
  workspace,
  product,
  busy,
  onSave,
  onClose,
}: {
  workspace: Workspace;
  product: Product;
  busy: boolean;
  onSave: (action: unknown) => Promise<unknown>;
  onClose: () => void;
}) {
  const old = workspace.automation?.models.find(
    (m) => m.productId === product.id,
  );
  const history = useAutomationHistory<CostModel>(
    !!workspace.automationV3,
    "modelHistory",
    product.id,
  );
  const reviewedRevision = Math.max(
    old?.financial?.revision ?? 0,
    old?.reviewedRevision ?? 0,
    workspace.automationV3?.financialRevisions?.[product.id] ?? 0,
  );
  const priorModels = workspace.automationV3
    ? history.rows
    : (workspace.automation?.modelHistory?.filter(
        (m) => m.productId === product.id,
      ) ?? []);
  const observation =
    workspace.automation && latestObservation(workspace.automation, product.id);
  const now = new Date().toISOString(),
    date = sellerDate(workspace, now);
  const [draft, setDraft] = useState<FinancialModel | null>(() => {
    try {
      const binding = listingBinding(
        workspace,
        product,
        observation?.ownFulfillment ?? "FBA",
      );
      if (old?.financial && sameBinding(old.financial.identity, binding))
        return structuredClone(old.financial);
      const period = (workspace.costPeriods ?? [])
        .filter(
          (c) =>
            c.productId === product.id &&
            c.currency === product.currency &&
            c.date <= date,
        )
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      const values: Record<string, number> = {
        cogs: costAt(workspace, product, now),
        packaging: old?.packaging ?? 0,
        shipping: old?.shipping ?? 0,
        returns: old?.returns ?? 0,
        advertising: old?.advertising ?? 0,
      };
      return {
        version: 1,
        revision: 1,
        identity: binding,
        source: "Seller reviewed",
        reference: "",
        feeVersion: "",
        effectiveDate: date,
        verifiedAt: now,
        validUntil: new Date(Date.parse(now) + 30 * 86400000).toISOString(),
        maxAgeDays: 30,
        required: [...requiredComponents],
        components: requiredComponents.map((id) => ({
          id,
          state: "Unknown",
          amount: values[id] ?? 0,
          effectiveDate: id === "cogs" ? (period?.date ?? "") : "",
          verifiedAt: now,
          reference: "",
        })),
        tax: {
          treatment:
            old?.taxBps && old.taxTreatment === "GST inclusive"
              ? "Inclusive"
              : "None",
          rateBps: old?.taxBps ?? 0,
          inputCredit: 0,
        },
        fees: [],
      };
    } catch {
      return null;
    }
  });
  const [error, setError] = useState("");
  const [schedule, setSchedule] = useState(
    JSON.stringify(draft?.fees ?? [], null, 2),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [extraName, setExtraName] = useState("");
  const revise = (change: Partial<FinancialModel>) =>
    setDraft((d) => (d ? { ...d, ...change } : d));
  return (
    <Modal title={`Review financial model · ${product.sku}`} onClose={onClose}>
      <p>
        Review every required input. Blank or unknown is not verified zero.
        Figures estimate contribution per unit, not realized net profit.
        Historical records remain available.
      </p>
      {!draft ? (
        <p role="status">
          Authorized listing identity is unavailable. Connect the seller account
          and refresh this listing’s offers before reviewing costs.
        </p>
      ) : (
        <form
          className="repricer-financial-review"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            try {
              if (!confirmed)
                throw new Error(
                  "Confirm that all financial sources and values have been reviewed",
                );
              const fees = financialSchema.shape.fees.parse(
                JSON.parse(schedule),
              );
              const value: FinancialModel = {
                ...draft,
                fees,
                identity: listingBinding(
                  workspace,
                  product,
                  draft.identity.fulfillment,
                ),
                revision: reviewedRevision + 1,
                source: "Seller reviewed",
                verifiedAt: now,
                components: draft.components.map((c) => ({
                  ...c,
                  verifiedAt: now,
                  reference: c.reference || draft.reference,
                })),
              };
              const issues = validateFinancial(value, now, date);
              if (issues.length) throw new Error(issues.join("; "));
              const saved = await onSave({
                type: "financialModel",
                productId: product.id,
                expectedRevision: reviewedRevision,
                financial: value,
                confirm: true,
              });
              if (saved === false)
                throw new Error(
                  "Financial review was not saved; check the reported error and retry",
                );
              onClose();
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "Financial review could not be saved",
              );
            }
          }}
        >
          <div className="form-grid">
            <label>
              Reviewed source / document reference
              <input
                required
                maxLength={200}
                value={draft.reference}
                onChange={(e) => revise({ reference: e.target.value })}
              />
            </label>
            <label>
              Fee schedule version
              <input
                required
                maxLength={200}
                value={draft.feeVersion}
                onChange={(e) => revise({ feeVersion: e.target.value })}
              />
            </label>
            <label>
              Reviewed document date
              <input
                type="date"
                required
                value={draft.effectiveDate}
                onChange={(e) => revise({ effectiveDate: e.target.value })}
              />
            </label>
            <label>
              Valid until
              <input
                type="date"
                required
                value={draft.validUntil.slice(0, 10)}
                onChange={(e) =>
                  revise({ validUntil: e.target.value + "T23:59:59Z" })
                }
              />
            </label>
            <label>
              Maximum underlying input age (days)
              <input
                type="number"
                min={1}
                max={365}
                required
                value={draft.maxAgeDays}
                onChange={(e) => revise({ maxAgeDays: Number(e.target.value) })}
              />
            </label>
            <label>
              Fulfillment
              <select
                value={draft.identity.fulfillment}
                onChange={(e) =>
                  revise({
                    identity: {
                      ...draft.identity,
                      fulfillment: e.target
                        .value as FinancialModel["identity"]["fulfillment"],
                    },
                  })
                }
              >
                {["FBA", "FBM", "Easy Ship", "FBM Prime"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <p>
            Seller: {workspace.repricerAccount?.sellerId} ·{" "}
            {product.marketplace} · {product.currency}. COGS must match the
            catalog; keep its actual effective date.
          </p>
          <button
            type="button"
            className="button"
            onClick={() =>
              revise({
                components: draft.components.map((c) =>
                  c.id !== "cogs" && !c.effectiveDate
                    ? { ...c, effectiveDate: draft.effectiveDate }
                    : c,
                ),
              })
            }
          >
            Use this document date for missing non-product inputs
          </button>
          <p>
            Enter original source dates. This action fills blank dates only and
            never refreshes the product-cost date. Legacy percentage allocations
            require an explicit supported tax choice.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Evidence state</th>
                  <th>Amount ({product.currency})</th>
                  <th>Underlying effective date</th>
                </tr>
              </thead>
              <tbody>
                {draft.components.map((c, i) => (
                  <tr key={c.id}>
                    <th scope="row">{names[c.id] ?? c.id}</th>
                    <td>
                      <select
                        aria-label={`${c.id} evidence`}
                        value={c.state}
                        onChange={(e) =>
                          revise({
                            components: draft.components.map((v, j) =>
                              j === i
                                ? {
                                    ...v,
                                    state: e.target.value as typeof v.state,
                                    amount:
                                      e.target.value === "Not applicable"
                                        ? 0
                                        : v.amount,
                                  }
                                : v,
                            ),
                          })
                        }
                      >
                        {["Unknown", "Known", "Not applicable"].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {[
                        "referral",
                        "fixed",
                        "fulfillment",
                        "otherFee",
                        "tax",
                      ].includes(c.id) ? (
                        "Defined below"
                      ) : (
                        <input
                          aria-label={`${c.id} amount`}
                          type="text"
                          inputMode="decimal"
                          defaultValue={
                            c.amount === undefined
                              ? ""
                              : (c.amount / 100).toFixed(2)
                          }
                          onBlur={(e) => {
                            try {
                              const n =
                                e.target.value === ""
                                  ? undefined
                                  : minor(e.target.value);
                              revise({
                                components: draft.components.map((v, j) =>
                                  j === i ? { ...v, amount: n } : v,
                                ),
                              });
                              setError("");
                            } catch (err) {
                              setError((err as Error).message);
                              e.target.setCustomValidity(
                                (err as Error).message,
                              );
                            }
                          }}
                          onInput={(e) => e.currentTarget.setCustomValidity("")}
                        />
                      )}
                    </td>
                    <td>
                      <input
                        aria-label={`${c.id} effective date`}
                        type="date"
                        required
                        value={c.effectiveDate}
                        onChange={(e) =>
                          revise({
                            components: draft.components.map((v, j) =>
                              j === i
                                ? { ...v, effectiveDate: e.target.value }
                                : v,
                            ),
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions">
            <label>
              Other expense name
              <input
                value={extraName}
                maxLength={100}
                onChange={(e) => setExtraName(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const id = "other:" + extraName.trim();
                if (
                  extraName.trim() &&
                  !draft.components.some((c) => c.id === id)
                )
                  revise({
                    components: [
                      ...draft.components,
                      {
                        id,
                        state: "Unknown",
                        effectiveDate: date,
                        verifiedAt: now,
                        reference: "",
                      },
                    ],
                  });
                setExtraName("");
              }}
            >
              Add expense
            </button>
          </div>
          <div className="form-grid">
            <label>
              Tax model
              <select
                value={draft.tax.treatment}
                onChange={(e) =>
                  revise({
                    tax: {
                      ...draft.tax,
                      treatment: e.target
                        .value as FinancialModel["tax"]["treatment"],
                    },
                  })
                }
              >
                {["None", "Inclusive", "Exclusive pass-through"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Tax rate (%)
              <RepricerAmountInput
                required
                maximum={9900}
                value={draft.tax.rateBps}
                onCommit={(amount) =>
                  revise({
                    tax: { ...draft.tax, rateBps: amount ?? 0 },
                  })
                }
              />
            </label>
          </div>
          <p>
            Inclusive extracts tax from receipts. Exclusive adds collected tax
            and deducts the same amount. Input-tax credits and ambiguous
            recoverability are unsupported and hold. Revenue-based fees use
            receipts before exclusive pass-through tax. Shipping receipts and
            shipping expense are separate.
          </p>
          <RepricerFeeEditor
            value={schedule}
            onChange={setSchedule}
            currency={product.currency}
          />
          <details>
            <summary>Reviewed fee schedule and extra requirements</summary>
            <p>
              Amounts are integer minor units; rates are basis points. Bands use
              inclusive from and exclusive to, covering zero through an open
              final band. Each fee has a unique id, component (referral, fixed,
              fulfillment or otherFee), basis (Item or Revenue), and bands with
              from, optional to, rateBps, fixed, optional min/max and rounding
              (Ceil, Floor or Nearest). No Amazon rates are supplied
              automatically. Leave an empty schedule only after explicitly
              confirming that fees do not apply.
            </p>
            <label>
              Fee schedule JSON
              <textarea
                rows={12}
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
              />
            </label>
            <label>
              Additional required component IDs (comma separated)
              <input
                value={draft.required
                  .filter(
                    (id) =>
                      !(requiredComponents as readonly string[]).includes(id),
                  )
                  .join(",")}
                onChange={(e) =>
                  revise({
                    required: [
                      ...requiredComponents,
                      ...e.target.value
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    ],
                  })
                }
              />
            </label>
          </details>
          <p>
            Saved prior versions: {priorModels.length}
            {history.cursor ? "+" : ""}. Current revision:{" "}
            {old?.financial?.revision ?? "Legacy / unverified"}.
          </p>
          <details>
            <summary>Financial model history (read only)</summary>
            {history.busy && <p role="status">Loading model history…</p>}
            {history.error && (
              <p role="alert">
                {history.error}
                <button type="button" onClick={history.retry}>
                  Retry model history
                </button>
              </p>
            )}
            {priorModels.map((m, i) => (
              <details key={i}>
                <summary>
                  {m.financial
                    ? `Revision ${m.financial.revision} · ${m.financial.feeVersion}`
                    : "Legacy model — unverified"}{" "}
                  · {m.currency}
                </summary>
                <p>
                  Source: {m.financial?.reference ?? m.source}; effective:{" "}
                  {m.financial?.effectiveDate ?? "Unknown"}; verified:{" "}
                  {(m.financial?.verifiedAt ?? m.confirmedAt) || "Unknown"}.
                </p>
                <ul>
                  {m.financial?.components.map((c) => (
                    <li key={c.id}>
                      {c.id}: {c.state}, amount {c.amount ?? "Unknown"} minor
                      units; effective {c.effectiveDate}
                    </li>
                  ))}
                </ul>
                <p>
                  Fee schedules:{" "}
                  {m.financial?.fees
                    .map((f) => `${f.id} (${f.bands.length} bands)`)
                    .join(", ") ?? "Legacy flat estimates"}
                </p>
              </details>
            ))}
            {!history.busy && !history.error && !priorModels.length && (
              <p>No prior model versions.</p>
            )}
            {history.cursor && (
              <button
                type="button"
                disabled={history.busy}
                onClick={() => void history.more()}
              >
                Load older models
              </button>
            )}
          </details>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I reviewed every value, applicable fee schedule, tax treatment and
            original effective dates.
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              Save reviewed model
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
