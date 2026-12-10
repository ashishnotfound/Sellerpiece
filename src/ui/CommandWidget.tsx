import { ArrowUpRight, CircleAlert, Inbox, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import type { Read } from "./frontend";
import type { WidgetEntry } from "./command-layout";

export function Widget({
  entry,
  icon,
  action,
  children,
}: {
  entry: WidgetEntry;
  icon: ReactNode;
  action: { label: string; href: string };
  children: ReactNode;
}) {
  return (
    <section className={`sp-cc-widget sp-cc-${entry.size.toLowerCase()}`}>
      <header className="sp-cc-widget-heading">
        <span className="sp-cc-icon" aria-hidden="true">
          {icon}
        </span>
        <h3>{entry.name}</h3>
        <a className="sp-cc-action" href={action.href}>
          {action.label}
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </header>
      {children}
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
}: {
  values: (number | null)[];
  label: string;
}) {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  const min = Math.min(0, ...values.map((v) => v ?? 0));
  const span = max - min || 1;
  const baseline = max / span;
  return (
    <div className="sp-cc-spark" role="img" aria-label={label}>
      {values.map((value, index) => (
        <span key={index} aria-hidden="true">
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
  );
}
