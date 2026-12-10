import type { ReactNode } from "react";

export function InsightSurface({
  title,
  value,
  detail,
  children,
}: {
  title: string;
  value: ReactNode;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="sp-insight-surface">
      <span>{title}</span>
      <strong>{value}</strong>
      <p>{detail}</p>
      {children}
    </div>
  );
}
