import { useState } from "react";
import {
  ArrowRight,
  CircleCheck,
  Clock3,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type {
  FrontendFinance,
  FrontendInventoryHealth,
  FrontendRecommendations,
  FrontendSyncStatus,
  InventoryBand,
  SettlementSummary,
} from "../domain/frontend-contract";
import { formatDate, money } from "./frontend";
import { WidgetState } from "./CommandWidget";

const stockBands = [
  { key: "out", label: "Out of stock", tone: "negative" },
  { key: "low", label: "Low stock", tone: "warning" },
  { key: "healthy", label: "Above threshold", tone: "positive" },
  { key: "unknown", label: "Unconfirmed", tone: "muted" },
] as const;

export function InventoryHealth({ data }: { data: FrontendInventoryHealth }) {
  const [selected, setSelected] = useState<InventoryBand>("out");
  if (!data.total)
    return (
      <WidgetState
        title="No stock records in this scope"
        detail="Catalog stock appears here once inventory records are available."
      />
    );
  const active = stockBands.find(({ key }) => key === selected)!;
  const sample =
    data.samples?.[selected] ??
    data.risks.filter((row) =>
      selected === "out"
        ? row.stock === 0
        : selected === "low" && row.stock > 0,
    );
  return (
    <>
      <div
        className="sp-cc-stock-bar"
        role="group"
        aria-label="Stock distribution"
      >
        {stockBands
          .filter(({ key }) => data[key] > 0)
          .map(({ key, tone, label }) => (
            <button
              type="button"
              key={key}
              data-tone={tone}
              aria-label={`Inspect ${label.toLowerCase()}: ${data[key]}`}
              aria-pressed={selected === key}
              onClick={() => setSelected(key)}
              style={{ flexGrow: data[key] }}
            />
          ))}
      </div>
      <div
        className="sp-cc-stock-legend"
        role="group"
        aria-label="Recorded stock categories"
      >
        {stockBands.map(({ key, label, tone }) => (
          <button
            className="sp-cc-stock-choice"
            key={key}
            type="button"
            data-tone={tone}
            aria-pressed={key === selected}
            onClick={() => setSelected(key)}
          >
            <i data-tone={tone} aria-hidden="true" />
            <span>{label}</span>
            <strong>{data[key].toLocaleString()}</strong>
          </button>
        ))}
      </div>
      <p className="sp-cc-note" role="status">
        {active.label} · {sample.length} of {data[selected].toLocaleString()}{" "}
        records shown
      </p>
      {sample.length > 0 ? (
        <ul className="sp-cc-rows" aria-label={active.label + " records"}>
          {sample.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <small>
                  {item.sku} · {item.marketplace}
                </small>
              </div>
              <span className="sp-cc-badge" data-tone={active.tone}>
                {selected === "unknown"
                  ? "Unconfirmed"
                  : `${item.stock} recorded`}
              </span>
            </li>
          ))}
        </ul>
      ) : data[selected] > 0 ? (
        <p className="sp-cc-note">Open Stock to inspect these records.</p>
      ) : null}
      <p className="sp-cc-note">
        Low stock is 1–{data.lowThreshold} recorded units. Channel quantities
        can differ.
      </p>
      <p className="sp-cc-note">
        Days remaining, overstock and stockout forecasts require verified demand
        and replenishment data.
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
  settlement?: SettlementSummary;
  priorFinance?: FrontendFinance;
};

type ActionItem = {
  title: string;
  detail: string;
  kind: "Recorded issue" | "Review" | "Recommendation" | "In progress";
  action: string;
  href: string;
  time?: string;
};

export function OperationalAlerts({
  finance,
  inventory,
  sync,
  recommendations,
  settlement,
  priorFinance,
  loading,
}: Sources & { loading: boolean }) {
  const items: ActionItem[] = [];
  const missing = finance?.totals.missingCostLines ?? 0;
  const newest = new Map<string, FrontendSyncStatus["jobs"][number]>();
  for (const job of sync?.jobs ?? [])
    if (!newest.has(job.provider)) newest.set(job.provider, job);
  for (const job of newest.values()) {
    if (job.status !== "failed") continue;
    items.push({
      title: `${providerName(job.provider)} sync failed`,
      detail: "Latest recorded attempt for this provider",
      kind: "Recorded issue",
      action: "Review connection",
      href: job.provider === "sp" ? "/connect-amazon" : "#Settings",
      time: job.finishedAt ?? job.startedAt ?? job.createdAt,
    });
  }
  if (inventory && (inventory.out || inventory.low)) {
    const affected = inventory.risks
      .slice(0, 2)
      .map(({ name }) => name)
      .join(", ");
    items.push({
      title: inventory.out
        ? `${inventory.out.toLocaleString()} ${inventory.out === 1 ? "record" : "records"} out of stock`
        : `${inventory.low.toLocaleString()} low-stock records`,
      detail:
        [
          inventory.out && inventory.low
            ? `${inventory.low.toLocaleString()} additional low-stock records`
            : "",
          affected,
        ]
          .filter(Boolean)
          .join(" · ") || "Recorded stock quantities",
      kind: "Recorded issue",
      action: "Review stock",
      href: "#Stock",
    });
  }
  if (missing)
    items.push({
      title: "Manufacturing costs need review",
      detail: `${missing.toLocaleString()} ${missing === 1 ? "order line has" : "order lines have"} missing manufacturing costs. Net profit is unavailable.`,
      kind: "Recorded issue",
      action: "Review costs",
      href: "#Products",
    });
  if (settlement?.discrepancies)
    items.push({
      title: `${settlement.discrepancies.toLocaleString()} settlement ${settlement.discrepancies === 1 ? "discrepancy" : "discrepancies"}`,
      detail:
        "Recorded receipts differ from expected payouts in the selected period.",
      kind: "Recorded issue",
      action: "Reconcile payouts",
      href: "#Settlements",
    });
  if (
    finance &&
    priorFinance &&
    finance.totals.amazonFees > priorFinance.totals.amazonFees &&
    priorFinance.totals.amazonFees > 0
  ) {
    items.push({
      title: "Recorded Amazon fees increased",
      detail: `${money(finance.totals.amazonFees - priorFinance.totals.amazonFees, finance.currency)} above the previous equivalent period. Review fees alongside order volume.`,
      kind: "Review",
      action: "Inspect Amazon fees",
      href: "#Amazon%20fees",
    });
  }
  const activeJobs =
    recommendations?.jobs.filter((job) =>
      ["queued", "processing", "retry_wait"].includes(job.state),
    ) ?? [];
  if (activeJobs.length)
    items.push({
      title: `${activeJobs.length} active recommendation ${activeJobs.length === 1 ? "job" : "jobs"}`,
      detail: "Latest visible job states for this workspace.",
      kind: "In progress",
      action: "Open Repricer jobs",
      href: "#Repricer",
      time: activeJobs[0].updatedAt,
    });
  const completed = recommendations?.jobs.find(
    (job) => job.state === "completed",
  );
  if (completed?.recommended)
    items.push({
      title: "Latest repricing recommendations",
      detail: `${completed.recommended.toLocaleString()} generated in the latest completed batch. Open Repricer to check the current review status.`,
      kind: "Recommendation",
      action: "Review in Repricer",
      href: "#Repricer",
      time: completed.updatedAt,
    });
  const complete = Boolean(
    finance && inventory && sync && settlement && recommendations?.enabled,
  );
  return (
    <>
      {items.length ? (
        <ul className="sp-cc-action-items">
          {items.map((item) => {
            const tone =
              item.kind === "Recorded issue"
                ? "negative"
                : item.kind === "Review"
                  ? "warning"
                  : "muted";
            return (
              <li key={item.title}>
                <div className="sp-cc-action-evidence">
                  <span className="sp-cc-badge" data-tone={tone}>
                    {item.kind}
                  </span>
                  {item.time && (
                    <time dateTime={item.time}>{activityDate(item.time)}</time>
                  )}
                </div>
                <strong>{item.title}</strong>
                <p>{item.detail}</p>
                <a
                  href={item.href}
                  className="sp-cc-action"
                  aria-label={`${item.action} · ${item.title}`}
                >
                  {item.action}
                  <ArrowRight size={13} aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <WidgetState
          title={
            loading
              ? "Checking for actions"
              : complete
                ? "No issues in the available checks"
                : "Action coverage is limited"
          }
          detail="Checks cover stock, cost completeness, sync, settlements and recommendation jobs."
        />
      )}
      {items.length > 0 && !complete && (
        <p className="sp-cc-note">
          {loading
            ? "More sources are loading."
            : "Some action sources are unavailable."}
        </p>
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
