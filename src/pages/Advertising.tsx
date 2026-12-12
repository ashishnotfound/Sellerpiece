import { useState } from "react";
import { useWorkspace } from "../context";
import { money, percent, ratio } from "../domain/finance";
import { formatRoas } from "../domain/ppc";
import { ChartInvestigation } from "../ui/ChartInvestigation";
import { formatDate } from "../ui/frontend";
import { DesignChoice } from "../ui/DesignChoice";
import "./advertising-insights.css";
import {
  DataTable,
  Empty,
  exportCsv,
  ExportButton,
  Modal,
} from "../components/Shared";
export function Advertising({ embedded = false }: { embedded?: boolean }) {
  const { workspace, filter } = useWorkspace();
  const [selected, setSelected] = useState<string | null>(null);
  const [inspection, setInspection] = useState("");
  const [status, setStatus] = useState("all");
  const rows = workspace.campaigns
    .filter(
      (c) =>
        (status === "all" || c.status === status) &&
        c.currency === filter.currency &&
        (filter.marketplace === "all" ||
          filter.marketplace === c.marketplace) &&
        (!filter.search ||
          c.name.toLowerCase().includes(filter.search.toLowerCase())),
    )
    .map((c) => {
      const days = c.daily.filter(
        (d) => d.date >= filter.start && d.date <= filter.end,
      );
      const totals = days.reduce(
        (s, d) => ({
          spend: s.spend + d.spend,
          sales: s.sales + d.sales,
          clicks: s.clicks + d.clicks,
          impressions: s.impressions + d.impressions,
          orders: s.orders + d.orders,
        }),
        { spend: 0, sales: 0, clicks: 0, impressions: 0, orders: 0 },
      );
      return {
        ...c,
        ...totals,
        days,
        acos: ratio(totals.spend, totals.sales),
        roas: totals.spend === 0 ? null : totals.sales / totals.spend,
      };
    });
  const total = rows.reduce(
    (s, c) => ({
      spend: s.spend + c.spend,
      sales: s.sales + c.sales,
      clicks: s.clicks + c.clicks,
      orders: s.orders + c.orders,
    }),
    { spend: 0, sales: 0, clicks: 0, orders: 0 },
  );
  const campaign = rows.find((r) => r.id === selected);
  const recordedDays = new Map<string, { spend: number; sales: number }>();
  for (const row of rows)
    for (const day of row.days) {
      const recorded = recordedDays.get(day.date) ?? { spend: 0, sales: 0 };
      recorded.spend += day.spend;
      recorded.sales += day.sales;
      recordedDays.set(day.date, recorded);
    }
  const trend = [...recordedDays].sort(([a], [b]) => a.localeCompare(b));
  const { low, high } = trend.reduce(
    (bounds, [, day]) => ({
      low: Math.min(bounds.low, day.spend, day.sales),
      high: Math.max(bounds.high, day.spend, day.sales),
    }),
    { low: 0, high: 0 },
  );
  const spread = high - low || 1;
  const selectedDay =
    trend.find(([date]) => date === inspection) ?? trend.at(-1);
  return (
    <>
      <section
        className="sp-paid-headline"
        aria-labelledby="paid-performance-heading"
      >
        <div>
          <h2 id="paid-performance-heading">Campaign performance</h2>
          <p>
            Ad attribution can differ from order dates. Order revenue is tracked
            separately.
          </p>
        </div>
        <DesignChoice
          label="Campaign status"
          value={status}
          options={[
            { value: "all", label: "All statuses" },
            { value: "Active", label: "Active" },
            { value: "Paused", label: "Paused" },
          ]}
          onChange={setStatus}
        />
        {embedded && (
          <a className="button" href="#PPC%20Manager">
            Open PPC Manager
          </a>
        )}
      </section>
      <div className="metric-cards sp-advertising-metrics sp-paid-metrics">
        {[
          [
            "Ad spend",
            trend.length ? money(total.spend, filter.currency) : "—",
          ],
          [
            "Attributed sales",
            trend.length ? money(total.sales, filter.currency) : "—",
          ],
          ["ACOS", percent(ratio(total.spend, total.sales))],
          ["ROAS", formatRoas(total.spend ? total.sales / total.spend : null)],
        ].map(([name, value]) => (
          <section key={name}>
            <span>{name}</span>
            <strong>{value}</strong>
          </section>
        ))}
      </div>
      {trend.length > 0 && (
        <section
          className="panel sp-advertising-trend"
          aria-labelledby="advertising-trend-heading"
        >
          <div>
            <h2 id="advertising-trend-heading">Attribution by recorded day</h2>
            <p>
              {trend.length.toLocaleString()} recorded days · {filter.currency}
            </p>
          </div>
          <ul className="sp-advertising-legend">
            <li>Ad spend</li>
            <li>Attributed sales</li>
          </ul>
          <div
            tabIndex={0}
            role="region"
            aria-label="Scrollable attributed advertising trend"
            className="sp-advertising-plot"
          >
            {trend.map(([date, day]) => (
              <button
                key={date}
                type="button"
                className="sp-advertising-date"
                aria-pressed={date === selectedDay?.[0]}
                onClick={() => setInspection(date)}
                aria-label={`${formatDate(date)}. Spend ${money(day.spend, filter.currency)}. Attributed sales ${money(day.sales, filter.currency)}.`}
              >
                <span className="sp-advertising-bars" aria-hidden="true">
                  {[day.spend, day.sales].map((value, index) => (
                    <i
                      key={index}
                      className="sp-chart-mark"
                      style={{
                        height: `${(Math.abs(value) / spread) * 100}%`,
                        bottom: `${((Math.min(value, 0) - low) / spread) * 100}%`,
                      }}
                    />
                  ))}
                </span>
                <span aria-hidden="true">{formatDate(date)}</span>
              </button>
            ))}
          </div>
          {selectedDay && (
            <p className="sp-advertising-inspection" aria-live="polite">
              {formatDate(selectedDay[0])} · Spend{" "}
              <strong>{money(selectedDay[1].spend, filter.currency)}</strong>
              {" · "}Attributed sales{" "}
              <strong>{money(selectedDay[1].sales, filter.currency)}</strong>
            </p>
          )}
          {embedded && selectedDay && (
            <div className="sp-advertising-inspection">
              <ChartInvestigation
                metric="Ad spend and attributed sales"
                kind="advertising"
                scope={filter}
                market={
                  filter.marketplace === "IN" || filter.marketplace === "US"
                    ? filter.marketplace
                    : "all"
                }
                currency={filter.currency}
                selection={{
                  start: selectedDay[0],
                  end: selectedDay[0],
                  value: `Spend ${money(selectedDay[1].spend, filter.currency)} · attributed sales ${money(selectedDay[1].sales, filter.currency)}`,
                }}
                coverage="Recorded campaign attribution only"
              />
            </div>
          )}
        </section>
      )}
      <section className="panel sp-campaign-ledger">
        <div className="panel-heading">
          <h2>Campaigns</h2>
          <ExportButton
            onClick={() =>
              exportCsv(
                "advertising",
                [
                  "Campaign",
                  "Currency",
                  "Spend",
                  "Attributed sales",
                  "Clicks",
                  "Orders",
                  "ACOS %",
                  "ROAS",
                ],
                rows.map((r) => [
                  r.name,
                  r.currency,
                  r.spend / 100,
                  r.sales / 100,
                  r.clicks,
                  r.orders,
                  r.acos,
                  r.roas,
                ]),
              )
            }
          />
        </div>
        {rows.length ? (
          <DataTable
            key={status}
            rows={rows}
            rowKey={(r) => r.id}
            onRow={(r) => setSelected(r.id)}
            defaultSort="spend"
            ariaLabel="Campaign performance ledger"
            stacked={embedded}
            columns={[
              {
                key: "name",
                label: "Campaign",
                value: (r) => r.name,
                render: (r) => (
                  <>
                    <strong>{r.name}</strong>
                    <small>{r.type}</small>
                  </>
                ),
              },
              {
                key: "status",
                label: "Status",
                value: (r) => r.status,
                render: (r) => (
                  <span
                    className={`badge ${r.status === "Active" ? "good" : ""}`}
                  >
                    {r.status}
                  </span>
                ),
              },
              {
                key: "spend",
                label: "Spend",
                numeric: true,
                value: (r) => r.spend,
                render: (r) => money(r.spend, filter.currency),
              },
              {
                key: "sales",
                label: "Attributed sales",
                numeric: true,
                value: (r) => r.sales,
                render: (r) => money(r.sales, filter.currency),
              },
              {
                key: "clicks",
                label: "Clicks",
                numeric: true,
                value: (r) => r.clicks,
                render: (r) => r.clicks,
              },
              {
                key: "orders",
                label: "Orders",
                numeric: true,
                value: (r) => r.orders,
                render: (r) => r.orders,
              },
              {
                key: "acos",
                label: "ACOS",
                numeric: true,
                value: (r) => r.acos ?? -Infinity,
                render: (r) => percent(r.acos),
              },
              {
                key: "roas",
                label: "ROAS",
                numeric: true,
                value: (r) => r.roas ?? -Infinity,
                render: (r) => formatRoas(r.roas),
              },
            ]}
          />
        ) : (
          <Empty
            title={
              filter.search || status !== "all"
                ? "No campaigns match these filters"
                : "No campaign data"
            }
            description={
              filter.search || status !== "all"
                ? "Try another campaign name or status."
                : workspace.mode === "fixture"
                  ? "Choose INR and the fixture period to view sample campaigns."
                  : "Choose a different filter or review your Amazon Ads connection in Settings."
            }
          />
        )}
      </section>
      {campaign && (
        <Modal title={campaign.name} onClose={() => setSelected(null)}>
          <div className="sp-campaign-inspection">
            <p>
              {campaign.status} · {campaign.type} · {campaign.marketplace}
            </p>
            <dl>
              <div>
                <dt>Ad spend</dt>
                <dd>
                  {campaign.days.length
                    ? money(campaign.spend, filter.currency)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Attributed sales</dt>
                <dd>
                  {campaign.days.length
                    ? money(campaign.sales, filter.currency)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>ROAS</dt>
                <dd>{formatRoas(campaign.roas)}</dd>
              </div>
              <div>
                <dt>ACOS</dt>
                <dd>{percent(campaign.acos)}</dd>
              </div>
            </dl>
          </div>
          <h3>Recorded days</h3>
          <DataTable
            rows={campaign.days}
            rowKey={(d) => d.date}
            columns={[
              {
                key: "date",
                label: "Date",
                render: (d) => (
                  <time title={d.date} dateTime={d.date}>
                    {formatDate(d.date)}
                  </time>
                ),
              },
              {
                key: "spend",
                label: "Spend",
                numeric: true,
                render: (d) => money(d.spend, filter.currency),
              },
              {
                key: "sales",
                label: "Attributed sales",
                numeric: true,
                render: (d) => money(d.sales, filter.currency),
              },
              {
                key: "acos",
                label: "ACOS",
                numeric: true,
                render: (d) => percent(ratio(d.spend, d.sales)),
              },
            ]}
          />
        </Modal>
      )}
    </>
  );
}
