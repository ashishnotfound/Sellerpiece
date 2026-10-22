import type { FinancialModel } from "../domain/repricer-financial";
import { RepricerAmountInput } from "./RepricerAmountInput";
export function RepricerFeeEditor({
  value,
  onChange,
  currency,
}: {
  value: string;
  onChange: (v: string) => void;
  currency: string;
}) {
  let fees: FinancialModel["fees"];
  try {
    fees = JSON.parse(value);
    if (
      !Array.isArray(fees) ||
      fees.some(
        (f) =>
          !f ||
          typeof f.id !== "string" ||
          !Array.isArray(f.bands) ||
          f.bands.some((b) => !b || typeof b !== "object"),
      )
    )
      throw new Error("Invalid fee editor structure");
  } catch {
    return (
      <p>
        Correct the fee schedule in advanced settings to use the fee editor.
      </p>
    );
  }
  const save = () => onChange(JSON.stringify(fees, null, 2));
  return (
    <section aria-label="Reviewed fees" className="repricer-fee-editor">
      <h3>Applicable fees</h3>
      <p>
        Enter reviewed amounts in {currency} and percentage rates. No Amazon
        rates are supplied.
      </p>
      {fees.map((fee, i) => (
        <fieldset key={i}>
          <legend>Fee {i + 1}</legend>
          <div className="form-grid">
            <label>
              Fee identifier
              <input
                required
                value={fee.id}
                onChange={(e) => {
                  fees[i].id = e.target.value;
                  save();
                }}
              />
            </label>
            <label>
              Fee component
              <select
                value={fee.component}
                onChange={(e) => {
                  fees[i].component = e.target.value as typeof fee.component;
                  save();
                }}
              >
                {["referral", "fixed", "fulfillment", "otherFee"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Charge on
              <select
                value={fee.basis}
                onChange={(e) => {
                  fees[i].basis = e.target.value as typeof fee.basis;
                  save();
                }}
              >
                <option value="Item">Item price</option>
                <option value="Revenue">
                  Revenue including shipping, less discounts
                </option>
              </select>
            </label>
          </div>
          {fee.bands.map((b, j) => (
            <fieldset key={j}>
              <legend>Price band {j + 1}</legend>
              <div className="form-grid">
                {(
                  [
                    ["from", "From (included)"],
                    ["to", "To (excluded; blank means no limit)"],
                    ["rateBps", "Percentage fee (%)"],
                    ["fixed", "Fixed charge"],
                    ["min", "Minimum fee (optional)"],
                    ["max", "Maximum fee (optional)"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <RepricerAmountInput
                      required={
                        key === "from" || key === "rateBps" || key === "fixed"
                      }
                      value={b[key]}
                      maximum={key === "rateBps" ? 9900 : 100000000000}
                      onCommit={(amount) => {
                        if (
                          amount === undefined &&
                          ["to", "min", "max"].includes(key)
                        )
                          delete fees[i].bands[j][key];
                        else fees[i].bands[j][key] = amount ?? 0;
                        save();
                      }}
                    />
                  </label>
                ))}
                <label>
                  Rounding
                  <select
                    value={b.rounding}
                    onChange={(e) => {
                      fees[i].bands[j].rounding = e.target
                        .value as typeof b.rounding;
                      save();
                    }}
                  >
                    {["Ceil", "Floor", "Nearest"].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
              </div>
              {j > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    fees[i].bands.splice(j, 1);
                    delete fees[i].bands.at(-1)!.to;
                    save();
                  }}
                >
                  Remove band
                </button>
              )}
            </fieldset>
          ))}
          <div className="actions">
            <button
              type="button"
              disabled={fee.bands.length >= 30}
              onClick={() => {
                const last = fees[i].bands.at(-1)!;
                last.to = last.to ?? last.from + 1;
                fees[i].bands.push({
                  from: last.to,
                  rateBps: 0,
                  fixed: 0,
                  rounding: "Ceil",
                });
                save();
              }}
            >
              Add price band
            </button>
            <button
              type="button"
              onClick={() => {
                fees.splice(i, 1);
                save();
              }}
            >
              Remove fee
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={fees.length >= 12}
        onClick={() => {
          fees.push({
            id: "reviewed-fee-" + (fees.length + 1),
            component: "referral",
            basis: "Item",
            bands: [{ from: 0, rateBps: 0, fixed: 0, rounding: "Ceil" }],
          });
          save();
        }}
      >
        Add applicable fee
      </button>
    </section>
  );
}
