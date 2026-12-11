import {
  ArrowUpRight,
  ChevronDown,
  CircleAlert,
  Inbox,
  RefreshCw,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { formatDate, type Read } from "./frontend";
import type { WidgetEntry } from "./command-layout";

export function Widget({
  entry,
  icon,
  action,
  title = entry.name,
  onToggle,
  children,
}: {
  entry: WidgetEntry;
  icon: ReactNode;
  action?: { label: string; href: string };
  title?: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  const contentId = useId();
  return (
    <section className={`sp-cc-widget sp-cc-${entry.size.toLowerCase()}`}>
      <header className="sp-cc-widget-heading">
        <span className="sp-cc-icon" aria-hidden="true">
          {icon}
        </span>
        <h3>{title}</h3>
        {action && (
          <a className="sp-cc-action" href={action.href}>
            {action.label}
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          className="sp-cc-control sp-cc-collapse"
          aria-label={`${entry.collapsed ? "Expand" : "Collapse"} ${title}`}
          aria-expanded={!entry.collapsed}
          aria-controls={contentId}
          onClick={onToggle}
        >
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      </header>
      <div id={contentId} hidden={entry.collapsed}>
        {entry.collapsed ? null : children}
      </div>
    </section>
  );
}

export function WidgetState({
  title,
  detail,
  retry,
}: {
  title: string;
  detail?: string;
  retry?: () => void;
}) {
  return (
    <div className="sp-cc-state" role="status">
      {retry ? (
        <CircleAlert size={16} aria-hidden="true" />
      ) : (
        <Inbox size={16} aria-hidden="true" />
      )}
      <div>
        <strong>{title}</strong>
        {detail && <p>{detail}</p>}
      </div>
      {retry && (
        <button type="button" className="sp-cc-control" onClick={retry}>
          <RefreshCw size={13} aria-hidden="true" /> Retry
        </button>
      )}
    </div>
  );
}

export function WidgetSkeleton({ label }: { label: string }) {
  return (
    <div
      className="sp-cc-skeleton"
      role="status"
      aria-label={`Loading ${label}`}
    >
      <i />
      <i />
      <i />
    </div>
  );
}

export function WidgetRead<T>({
  result,
  label,
  tooLarge,
  children,
}: {
  result: { read: Read<T>; retry: () => void };
  label: string;
  tooLarge?: string;
  children: (data: T) => ReactNode;
}) {
  const { read, retry } = result;
  if (read.state === "loading") return <WidgetSkeleton label={label} />;
  if (read.state === "error")
    return (
      <WidgetState
        title={`${label} unavailable`}
        detail={
          tooLarge && read.message.includes("10,000") ? tooLarge : read.message
        }
        retry={retry}
      />
    );
  return children(read.data);
}

export function Spark({
  values,
  label,
  dates,
  format,
}: {
  values: (number | null)[];
  label: string;
  dates: string[];
  format: (value: number) => string;
}) {
  const [inspected, setInspected] = useState<number | null>(null);
  const index = Math.min(inspected ?? values.length - 1, values.length - 1);
  if (index < 0) return null;
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  const min = Math.min(0, ...values.map((v) => v ?? 0));
  const span = max - min || 1;
  const baseline = max / span;
  return (
    <div className="sp-cc-chart">
      <div
        className="sp-cc-spark"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={values.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${formatDate(dates[index])}: ${values[index] === null ? "Unavailable" : format(values[index])}`}
        onKeyDown={(event) => {
          const next = {
            ArrowLeft: index - 1,
            ArrowDown: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            Home: 0,
            End: values.length - 1,
          }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          setInspected(Math.max(0, Math.min(values.length - 1, next)));
        }}
      >
        {values.map((value, column) => (
          <span
            key={dates[column]}
            aria-hidden="true"
            data-inspected={column === index || undefined}
            data-missing={value === null || undefined}
            onPointerEnter={() => setInspected(column)}
            onPointerDown={() => setInspected(column)}
          >
            {value !== null && value !== 0 && (
              <i
                data-negative={value < 0 || undefined}
                style={{
                  top: `${(value > 0 ? baseline - value / span : baseline) * 100}%`,
                  height: `${(Math.abs(value) / span) * 100}%`,
                }}
              />
            )}
          </span>
        ))}
      </div>
      <small className="sp-cc-chart-reading" aria-hidden="true">
        {formatDate(dates[index])} ·{" "}
        {values[index] === null ? "Unavailable" : format(values[index])}
      </small>
    </div>
  );
}
