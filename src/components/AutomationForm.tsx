import { useId, useState } from "react";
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
}: {
  title: string;
  fields: FormField[];
  onClose: () => void;
  onSave: (
    values: Record<string, string | number | boolean>,
  ) => Promise<boolean>;
  busy: boolean;
}) {
  const [error, setError] = useState("");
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
        <div className="form-grid">
          {fields.map((f) =>
            f.kind === "check" ? (
              <label className="check" key={f.key}>
                <input
                  type="checkbox"
                  name={f.key}
                  defaultChecked={Boolean(f.value)}
                />
                {f.label}
              </label>
            ) : (
              <label key={f.key}>
                {f.label}
                {f.kind === "select" ? (
                  <select
                    aria-label={f.label}
                    aria-describedby={f.hint ? hintId + f.key : undefined}
                    name={f.key}
                    defaultValue={String(f.value ?? "")}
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
                    aria-describedby={f.hint ? hintId + f.key : undefined}
                    name={f.key}
                    type={
                      ["money", "percent", "number"].includes(f.kind ?? "")
                        ? "number"
                        : f.kind === "date"
                          ? "date"
                          : "text"
                    }
                    required={f.required !== false}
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
                      (f.kind === "money" || f.kind === "percent" ? 0.01 : 1)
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
