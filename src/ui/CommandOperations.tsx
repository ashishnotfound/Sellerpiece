import {
  ArrowRight,
  CircleCheck,
  Clock3,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type {
  FrontendFinance,
  FrontendInventoryHealth,
  FrontendRecommendations,
  FrontendSyncStatus,
} from "../domain/frontend-contract";
import { formatDate, money } from "./frontend";
import { WidgetState } from "./CommandWidget";

export function InventoryHealth({ data }: { data: FrontendInventoryHealth }) {
  if (!data.total)
    return (
      <WidgetState
        title="No stock records in this scope"
        detail="Catalog stock appears here once inventory records are available."
      />
    );
  const segments = [
    { label: "Out of stock", value: data.out, tone: "negative" },
    { label: "Low stock", value: data.low, tone: "warning" },
    { label: "Above threshold", value: data.healthy, tone: "positive" },
    { label: "Unconfirmed", value: data.unknown, tone: "muted" },
  ];
  return (
    <>
      <div className="sp-cc-stock-bar" aria-hidden="true">
        {segments
          .filter(({ value }) => value > 0)
          .map(({ label, value, tone }) => (
            <i key={label} data-tone={tone} style={{ flexGrow: value }} />
          ))}
      </div>
      <ul className="sp-cc-stock-legend">
        {segments.map(({ label, value, tone }) => (
          <li key={label}>
            <i data-tone={tone} aria-hidden="true" />
            <span>{label}</span>
            <strong>{value.toLocaleString()}</strong>
          </li>
        ))}
      </ul>
      {data.risks.length > 0 && (
        <ul className="sp-cc-rows" aria-label="Lowest recorded stock">
          {data.risks.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <small>
                  {item.sku} · {item.marketplace}
                </small>
              </div>
              <span
                className="sp-cc-badge"
                data-tone={item.stock === 0 ? "negative" : "warning"}
              >
                {item.stock === 0 ? "Out of stock" : `${item.stock} left`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="sp-cc-note">
        {data.total.toLocaleString()} catalog records · Low stock is 1–
        {data.lowThreshold} recorded units. Channel quantities can differ.
      </p>
    </>
  );
}

const providerName = (name: string) =>
  name === "sp"
    ? "Amazon Selling Partner"
    : name === "ads"
      ? "Amazon Ads"
      : name;
const stateLabel = (state: string) =>
  ({ retry_wait: "Waiting to retry", succeeded: "Succeeded" })[state] ??
  state.replaceAll("_", " ");
const activityDate = (date: string) =>
  formatDate(date, { day: "numeric", month: "short", year: "numeric" });

type Sources = {
  finance?: FrontendFinance;
  inventory?: FrontendInventoryHealth;
  sync?: FrontendSyncStatus;
  recommendations?: FrontendRecommendations;
};

export function OperationalAlerts({ finance, inventory, sync }: Sources) {
  const missing = finance?.totals.missingCostLines ?? 0;
  const newest = new Map<string, FrontendSyncStatus["jobs"][number]>();
  for (const job of sync?.jobs ?? [])
    if (!newest.has(job.provider)) newest.set(job.provider, job);
  const failed = [...newest.values()].filter((job) => job.status === "failed");
  const alerts = [
    ...failed.map((job) => ({
      title: `${providerName(job.provider)} sync failed`,
      description: "Latest recorded attempt",
      action: "Review",
      href: "/connect-amazon",
    })),
    ...(inventory?.out
      ? [
          {
            title: `${inventory.out.toLocaleString()} ${inventory.out === 1 ? "record" : "records"} out of stock`,
            description: "Recorded quantity is zero",
            action: "Review stock",
            href: "#Stock",
          },
        ]
      : []),
    ...(missing
      ? [
          {
            title: "Manufacturing costs missing",
            description: `${missing.toLocaleString()} ${missing === 1 ? "order line needs" : "order lines need"} cost review`,
            action: "Review costs",
            href: "#Products",
          },
        ]
      : []),
  ];
  return (
    <>
      {alerts.length ? (
        <ul className="sp-cc-rows sp-cc-alerts">
          {alerts.map((item) => (
            <li key={item.title}>
              <TriangleAlert size={16} aria-hidden="true" />
              <div>
                <strong>{item.title}</strong>
                <small>{item.description}</small>
              </div>
              <a
                href={item.href}
                className="sp-cc-action"
                aria-label={`${item.action} · ${item.title}`}
              >
                {item.action}
                <ArrowRight size={13} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <WidgetState
          title={
            finance && inventory && sync
              ? "No alerts in the available checks"
              : "Alert coverage is limited"
          }
          detail="Checks cover recorded stock, missing manufacturing costs and the latest recorded sync attempts."
        />
      )}
      {!!alerts.length && !(finance && inventory && sync) && (
        <p className="sp-cc-note">Some alert sources are unavailable.</p>
      )}
    </>
  );
}

export function RecentActivity({ finance, sync, recommendations }: Sources) {
  const lastBusinessDay = finance?.daily
    .slice()
    .reverse()
    .find((day) => day.completeness !== "no_activity");
  const items = [
    ...(sync?.jobs.map((job) => ({
      key: `sync-${job.id}`,
      title: `${providerName(job.provider)} synchronization`,
      detail: stateLabel(job.status),
      date: job.finishedAt ?? job.startedAt ?? job.createdAt,
    })) ?? []),
    ...(recommendations?.jobs.map((job) => ({
      key: `rec-${job.id}`,
      title: "Recommendation batch",
      detail: stateLabel(job.state),
      date: job.updatedAt,
    })) ?? []),
    ...(lastBusinessDay && finance
      ? [
          {
            key: "finance",
            title: "Latest recorded financial day",
            detail: `${money(lastBusinessDay.netSales, finance.currency)} net sales`,
            date: lastBusinessDay.date,
          },
        ]
      : []),
  ]
    .sort(
      (a, b) =>
        Date.parse(b.date) - Date.parse(a.date) || a.key.localeCompare(b.key),
    )
    .slice(0, 4);
  if (!items.length)
    return (
      <WidgetState
        title="No activity in available sources"
        detail="Recent sync events, recommendation jobs and the latest recorded financial day appear here."
      />
    );
  return (
    <>
      <ul className="sp-cc-rows sp-cc-activity">
        {items.map((item) => (
          <li key={item.key}>
            <Clock3 size={15} aria-hidden="true" />
            <div>
              <strong>{item.title}</strong>
              <small className="sp-cc-status-label">{item.detail}</small>
            </div>
            <time dateTime={item.date}>{activityDate(item.date)}</time>
          </li>
        ))}
      </ul>
      <p className="sp-cc-note">
        {finance && sync && recommendations
          ? "Sync and recommendation jobs cover the workspace."
          : "Some activity sources are unavailable."}
      </p>
    </>
  );
}

export function Opportunities({ data }: { data: FrontendRecommendations }) {
  if (!data.enabled)
    return (
      <WidgetState
        title="Recommendations are unavailable"
        detail="Recommendation jobs are currently disabled for this deployment."
      />
    );
  const latest = [...data.jobs]
    .filter((job) => job.state === "completed")
    .sort(
      (a, b) =>
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt) ||
        a.id.localeCompare(b.id),
    )[0];
  if (!latest)
    return (
      <WidgetState
        title="No completed recommendation batch"
        detail="Review jobs in Repricer to see their progress and results."
      />
    );
  return (
    <>
      <div className="sp-cc-operational-metric">
        <Sparkles size={19} aria-hidden="true" />
        <div>
          <strong>{latest.recommended.toLocaleString()} recommendations</strong>
          <small>
            {latest.held.toLocaleString()} held ·{" "}
            {latest.processed.toLocaleString()} processed
          </small>
        </div>
      </div>
      <p className="sp-cc-note">
        Latest completed batch · {activityDate(latest.updatedAt)}. Open Repricer
        for the current review state and required approvals.
      </p>
    </>
  );
}

export function SyncStatus({ sync, recommendations }: Sources) {
  const jobs = sync?.jobs.slice(0, 2) ?? [];
  const latest = recommendations?.jobs[0];
  return (
    <>
      <div className="sp-cc-operational-metric">
        {sync?.asOfLastSuccess ? (
          <CircleCheck size={19} aria-hidden="true" />
        ) : (
          <RefreshCw size={19} aria-hidden="true" />
        )}
        <div>
          <strong>
            {sync?.asOfLastSuccess
              ? activityDate(sync.asOfLastSuccess)
              : "Unavailable"}
          </strong>
          <small>Last successful Amazon Selling Partner sync</small>
        </div>
      </div>
      <ul className="sp-cc-rows">
        {jobs.map((job) => (
          <li key={job.id}>
            <div>
              <strong>{providerName(job.provider)}</strong>
              <small>
                {job.recovery === "checkpointed"
                  ? "Checkpointed"
                  : job.recovery === "operator_review_if_interrupted"
                    ? "Review required if interrupted"
                    : formatDate(job.finishedAt ?? job.createdAt)}
              </small>
            </div>
            <span
              className="sp-cc-badge sp-cc-status-label"
              data-tone={
                job.status === "failed"
                  ? "negative"
                  : job.status === "succeeded"
                    ? "positive"
                    : "muted"
              }
            >
              {stateLabel(job.status)}
            </span>
          </li>
        ))}
        <li>
          <div>
            <strong>Recommendation automation</strong>
            <small>
              {latest
                ? stateLabel(latest.state)
                : recommendations?.enabled
                  ? "No recent jobs"
                  : "Unavailable"}
            </small>
          </div>
        </li>
      </ul>
      <p className="sp-cc-note">
        Successful sync time reflects job completion. Dataset freshness is
        unverified.
      </p>
    </>
  );
}
