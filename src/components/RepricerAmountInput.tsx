/** Decimal presentation with exact conversion at the form boundary. */
export function RepricerAmountInput({
  value,
  onCommit,
  required = false,
  maximum = 100000000000,
  label,
}: {
  value?: number;
  onCommit: (value: number | undefined) => void;
  required?: boolean;
  maximum?: number;
  label?: string;
}) {
  return (
    <input
      key={value ?? "empty"}
      aria-label={label}
      type="text"
      inputMode="decimal"
      required={required}
      defaultValue={value === undefined ? "" : (value / 100).toFixed(2)}
      onInput={(e) => e.currentTarget.setCustomValidity("")}
      onBlur={(e) => {
        const raw = e.currentTarget.value.trim();
        if (!raw && !required) {
          onCommit(undefined);
          return;
        }
        if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
          e.currentTarget.setCustomValidity(
            "Enter a nonnegative amount with at most two decimal places",
          );
          return;
        }
        const [whole, fraction = ""] = raw.split("."),
          amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
        if (amount > BigInt(maximum)) {
          e.currentTarget.setCustomValidity(
            "Value exceeds the supported range",
          );
          return;
        }
        onCommit(Number(amount));
      }}
    />
  );
}
