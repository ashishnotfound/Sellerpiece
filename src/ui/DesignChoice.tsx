import { Check, ChevronDown } from "lucide-react";
import { useRef } from "react";

export function DesignChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  function close() {
    if (ref.current) ref.current.open = false;
    summary.current?.focus();
  }
  return (
    <details
      className="sp-choice-popup"
      ref={ref}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && ref.current?.open) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <summary ref={summary}>
        {label}: {options.find((option) => option.value === value)?.label}
        <ChevronDown size={13} aria-hidden="true" />
      </summary>
      <div className="sp-choice-options" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            aria-pressed={value === option.value}
            onClick={() => {
              onChange(option.value);
              close();
            }}
          >
            {option.label}
            {value === option.value && <Check size={13} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </details>
  );
}
