import type { MouseEventHandler, ReactNode } from "react";
import type { FinancialMetrics } from "../domain/frontend-contract";
import type { Read } from "./frontend";
export function IconButton({
  label,
  children,
  onClick,
  expanded,
  disabled,
  className = "",
}: {
  label: string;
  children: ReactNode;
  onClick: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  expanded?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onClick}
      className={`sp-icon-button ${className}`}
    >
      {children}
    </button>
  );
}

export function ReadState({
  read,
  retry,
  label,
}: {
  read: Read<unknown>;
  retry: () => void;
  label: string;
}) {
  if (read.state === "ready") return null;
  return read.state === "loading" ? (
    <div className="sp-read-state" data-state="loading" role="status">
      <i className="sp-skeleton" aria-hidden="true" />
      Loading {label}…
    </div>
  ) : (
    <div className="sp-read-state" data-state="failed" role="alert">
      <span>{read.message}</span>
      <button type="button" className="sp-period-select" onClick={retry}>
        Retry
      </button>
    </div>
  );
}

export function completeness(data: Pick<FinancialMetrics, "completeness">) {
  if (data.completeness === "missing_cost")
    return "Incomplete · manufacturing costs missing";
  if (data.completeness === "estimated") return "Estimated";
  if (data.completeness === "no_activity") return "No activity";
  return "Complete for recorded activity";
}
