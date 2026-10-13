import { useState } from "react";
import { useWorkspace } from "../context";
import { money, percent, ratio } from "../domain/finance";
import {
  DataTable,
  Empty,
  exportCsv,
  ExportButton,
  Modal,
} from "../components/Shared";
export function Advertising() {
  const { workspace, filter } = useWorkspace();
  const [selected, setSelected] = useState<string | null>(null);
  const rows = workspace.campaigns
    .filter(
      (c) =>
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
  return (
    <>
      <p className="data-caption">
        Sponsored ad attribution can differ from order dates. Ad sales are used
        for ACOS and ROAS; they are not added to total sales.
      </p>
      <div className="metric-cards">
        {[
          ["Ad spend", money(total.spend, filter.currency)],
          ["Attributed sales", money(total.sales, filter.currency)],
          ["ACOS", percent(ratio(total.spend, total.sales))],
          [
            "ROAS",
            total.spend ? (total.sales / total.spend).toFixed(2) + "x" : "—",
          ],
        ].map(([name, value]) => (
          <section key={name}>
            <span>{name}</span>
            <strong>{value}</strong>
          </section>
        ))}
      </div>
      <section className="panel">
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
            rows={rows}
            rowKey={(r) => r.id}
            onRow={(r) => setSelected(r.id)}
            defaultSort="spend"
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
                render: (r) => <span className="badge good">{r.status}</span>,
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
                label: "Ad sales",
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
                value: (r) => r.acos ?? 0,
                render: (r) => percent(r.acos),
              },
              {
                key: "roas",
                label: "ROAS",
                numeric: true,
                value: (r) => r.roas ?? 0,
                render: (r) => r.roas?.toFixed(2) + "x",
              },
            ]}
          />
        ) : (
          <Empty
            title="No campaign data"
            description="Select INR to inspect the fixture campaigns, or authorize Amazon Ads in live mode."
          />
        )}
      </section>
      {campaign && (
        <Modal title={campaign.name} onClose={() => setSelected(null)}>
          <DataTable
            rows={campaign.days}
            rowKey={(d) => d.date}
            columns={[
              { key: "date", label: "Date", render: (d) => d.date },
              {
                key: "spend",
                label: "Spend",
                numeric: true,
                render: (d) => money(d.spend, filter.currency),
              },
              {
                key: "sales",
                label: "Ad sales",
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
