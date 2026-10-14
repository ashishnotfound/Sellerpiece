import { useId, useState, type ReactNode } from "react";
import { Modal } from "./Shared";
export type FormField = {
  key: string;
  label: string;
  kind?: "money" | "percent" | "number" | "check" | "select" | "text" | "date";
  required?: boolean;
  hint?: string;
  value?: string | number | boolean;
  options?: { value: string; label: string; disabled?: boolean }[];
  min?: number;
  max?: number;
  step?: number;
};
export function AutomationForm({
  title,
  fields,
  onClose,
  onSave,
  busy,
  profile = false,
  children,
}: {
  title: string;
  fields: FormField[];
  onClose: () => void;
  onSave: (
    values: Record<string, string | number | boolean>,
  ) => Promise<boolean>;
  busy: boolean;
  profile?: boolean;
  children?: ReactNode;
}) {
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const choice = (key: string) =>
    choices[key] ?? String(fields.find((f) => f.key === key)?.value ?? "");
  const strategy = choice("strategy");
  const essential = new Set([
    "name",
    "strategy",
    "minFormulaKind",
    "maxFormulaKind",
    "minPrice",
    "maxPrice",
    "minFormulaValue",
    "maxFormulaValue",
    "minProfit",
  ]);
  const relevant = (f: FormField) =>
    !profile ||
    ((!["liquidationDate", "targetStock"].includes(f.key) ||
      strategy === "Liquidation") &&
      (f.key !== "increaseIntervalMinutes" || strategy === "Maximize profit") &&
      (!["minPrice", "maxPrice"].includes(f.key) ||
        choice(
          f.key.startsWith("min") ? "minFormulaKind" : "maxFormulaKind",
        ) === "Manual") &&
      (!["minFormulaValue", "maxFormulaValue"].includes(f.key) ||
        choice(
          f.key.startsWith("min") ? "minFormulaKind" : "maxFormulaKind",
        ) !== "Manual"));
  const hintId = useId();
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const data = new FormData(e.currentTarget),
            values: Record<string, string | number | boolean> = {};
          for (const f of fields) {
            const raw = data.get(f.key);
            values[f.key] =
              raw === "" && f.required === false
                ? ""
                : f.kind === "check"
                  ? raw === "on"
                  : ["money", "percent", "number"].includes(f.kind ?? "")
                    ? Math.round(
                        Number(raw) *
                          (f.kind === "money" || f.kind === "percent"
                            ? 100
                            : 1),
                      )
                    : String(raw ?? "");
          }
          if (await onSave(values)) onClose();
          else
            setError(
              "Changes were not saved. Review the notification and correct the inputs.",
            );
        }}
      >
        {profile && (
          <p className="profile-intro">
            Set your strategy and price limits. Saving never activates the
            automation engine. Selected products are assigned while paused.
          </p>
        )}
        {profile && (
          <p className="strategy-explanation" role="status">
            {strategy === "Maximize profit"
              ? "Attempt to improve unit profit while maintaining competitive Featured Offer performance."
              : strategy === "Maximize sales"
                ? "Prioritize sales competitiveness inside your permitted price boundaries."
                : strategy === "Liquidation"
                  ? "Use stock and sales velocity to guide clearance toward a defined goal. Set the target date in Advanced Settings."
                  : "Existing strategy: its behavior and safeguards are preserved."}
          </p>
        )}
        {[false, true]
          .filter((advanced) => profile || !advanced)
          .map((advanced) => {
            const content = (
              <div className="form-grid">
                {fields
                  .filter((f) => !profile || essential.has(f.key) !== advanced)
                  .sort((a, b) => {
                    if (!profile || advanced) return 0;
                    const order = [
                      "name",
                      "strategy",
                      "minFormulaKind",
                      "minPrice",
                      "minFormulaValue",
                      "maxFormulaKind",
                      "maxPrice",
                      "maxFormulaValue",
                      "minProfit",
                    ];
                    return order.indexOf(a.key) - order.indexOf(b.key);
                  })
                  .map((f) =>
                    f.kind === "check" ? (
                      <label
                        className="check"
                        key={f.key}
                        hidden={!relevant(f)}
                        title={f.hint}
                      >
                        <input
                          type="checkbox"
                          required={f.required === true}
                          name={f.key}
                          defaultChecked={Boolean(f.value)}
                        />
                        {f.label}
                      </label>
                    ) : (
                      <label key={f.key} hidden={!relevant(f)} title={f.hint}>
                        {f.label}
                        {f.kind === "select" ? (
                          <select
                            aria-label={f.label}
                            aria-describedby={
                              f.hint ? hintId + f.key : undefined
                            }
                            name={f.key}
                            defaultValue={String(f.value ?? "")}
                            onChange={(e) =>
                              setChoices((old) => ({
                                ...old,
                                [f.key]: e.target.value,
                              }))
                            }
                          >
                            {f.options?.map((o) => (
                              <option
                                key={o.value}
                                value={o.value}
                                disabled={o.disabled}
                              >
                                {o.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            aria-label={f.label}
                            aria-describedby={
                              f.hint ? hintId + f.key : undefined
                            }
                            name={f.key}
                            type={
                              ["money", "percent", "number"].includes(
                                f.kind ?? "",
                              )
                                ? "number"
                                : f.kind === "date"
                                  ? "date"
                                  : "text"
                            }
                            required={relevant(f) && f.required !== false}
                            maxLength={200}
                            min={
                              f.min ??
                              (f.kind === "money" ||
                              f.kind === "percent" ||
                              f.kind === "number"
                                ? 0
                                : undefined)
                            }
                            max={f.max}
                            step={
                              f.step ??
                              (f.kind === "money" || f.kind === "percent"
                                ? 0.01
                                : 1)
                            }
                            defaultValue={
                              typeof f.value === "number" &&
                              (f.kind === "money" || f.kind === "percent")
                                ? f.value / 100
                                : String(f.value ?? "")
                            }
                          />
                        )}
                        {f.hint && <small id={hintId + f.key}>{f.hint}</small>}
                      </label>
                    ),
                  )}
              </div>
            );
            return advanced ? (
              <details className="profile-advanced" key="advanced">
                <summary>Advanced Settings</summary>
                <p>
                  Defaults remain in force. Change these only when your selling
                  strategy needs them.
                </p>
                {content}
              </details>
            ) : (
              <div key="essentials">{content}</div>
            );
          })}
        {children}
        {error && <p role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>
          Save configuration
        </button>
      </form>
    </Modal>
  );
}
export const options = (values: string[]) =>
  values.map((value) => ({ value, label: value }));
