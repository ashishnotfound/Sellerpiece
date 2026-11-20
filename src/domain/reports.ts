import {
  analytics,
  dailyAnalytics,
  filteredProducts,
  inventoryPlan,
  productAnalytics,
} from "./finance";
import { cashflow, integral, safeMoney, reconcileSettlement } from "./cashflow";
import type { Filter, ReportKind, Workspace } from "./types";
import {
  inventoryObservation,
  inventorySources,
} from "./inventory-observations";
export const reportMetrics = [
  { key: "sales", label: "Sales" },
  { key: "discounts", label: "Discounts" },
  { key: "refunds", label: "Refunds" },
  { key: "netSales", label: "Net sales" },
  { key: "advertising", label: "Advertising cost" },
  { key: "shipping", label: "Shipping cost" },
  { key: "fees", label: "Amazon fees" },
  { key: "cogs", label: "COGS" },
  { key: "taxes", label: "Non-recoverable taxes" },
  { key: "reimbursements", label: "Reimbursements" },
  { key: "grossProfit", label: "Gross profit" },
  { key: "expenses", label: "Operating expenses" },
  { key: "netProfit", label: "Net profit" },
  { key: "payout", label: "Estimated payout (not received cash)" },
  { key: "margin", label: "Margin %" },
  { key: "roi", label: "ROI %" },
  { key: "tacos", label: "TACOS %" },
] as const;
export const reportKinds: { key: ReportKind; label: string }[] = [
  { key: "products", label: "Product profitability" },
  { key: "daily", label: "Daily performance" },
  { key: "ledger", label: "Financial ledger" },
  { key: "orders", label: "Orders" },
  { key: "inventory", label: "Inventory forecast" },
  { key: "advertising", label: "Advertising" },
  { key: "refunds", label: "Refund orders" },
  { key: "settlements", label: "Settlements" },
  { key: "profit", label: "Profit and loss" },
  { key: "cashflow", label: "Cash entries" },
  { key: "repricing", label: "Repricing history" },
  { key: "ppc-audit", label: "PPC execution audit" },
];
export type ReportData = {
  title: string;
  headers: string[];
  rows: (string | number | null)[][];
  filter: Filter;
  mode: string;
  scope: string;
};
export function buildReport(
  workspace: Workspace,
  filter: Filter,
  kind: ReportKind,
  metrics: string[] = ["sales", "netProfit", "margin"],
): ReportData {
  const definition = reportKinds.find((r) => r.key === kind);
  if (!definition) throw new Error("Unknown report kind");
  if (metrics.some((m) => !reportMetrics.some((d) => d.key === m)))
    throw new Error("Unknown report metric");
  const report: ReportData = {
    title: definition.label,
    headers: [],
    rows: [],
    filter,
    mode: workspace.mode,
    scope: "Selected date, product, marketplace and currency filters.",
  };
  const provisionalAmazon =
    workspace.quality?.amazonReadImports ||
    workspace.products.some((p) => p.amazonObservedAt);
  const s = analytics(workspace, filter);
  if (!s.profitComplete) report.scope += ` Incomplete profit: ${s.missingCostLines} order lines have missing cost.`;
  const inMarket = (r: { currency: string; marketplace: string }) =>
    r.currency === filter.currency &&
    (filter.marketplace === "all" || r.marketplace === filter.marketplace);
  const metricValue = (summary: ReturnType<typeof analytics>, key: string) => {
    if (!summary.profitComplete && ["cogs", "grossProfit", "netProfit", "margin", "roi"].includes(key)) return null;
    const value = summary[key as (typeof reportMetrics)[number]["key"]];
    return value === null
      ? null
      : ["margin", "roi", "tacos"].includes(key)
        ? value
        : value / 100;
  };
  if (kind === "repricing" || kind === "ppc-audit") {
    const state = workspace.automation,
      module = kind === "repricing" ? "repricer" : "ppc";
    const productIds = new Set(
      filteredProducts(workspace, filter).map((p) => p.id),
    );
    const campaigns = (state?.campaigns ?? []).filter(
      (c) =>
        inMarket(c) &&
        (!filter.search ||
          productIds.has(c.productId) ||
          c.name.toLowerCase().includes(filter.search.toLowerCase())),
    );
    const campaignIds = new Set(campaigns.map((c) => c.id));
    const targetIds = new Set(
      (state?.targets ?? [])
        .filter((t) => campaignIds.has(t.campaignId))
        .map((t) => t.id),
    );
    report.headers = [
      "Time",
      "Entity",
      "Action",
      "Before (minor units or state)",
      "After (minor units or state)",
      "Currency",
      "Status",
      "Reason",
      "Actor",
    ];
    report.scope =
      "Selected dates and matched product/campaign currency; configuration-only events are excluded. Simulation changes are not sales, accounting expenses or cash.";
    report.rows = (state?.executions ?? [])
      .filter(
        (e) =>
          e.module === module &&
          e.createdAt.slice(0, 10) >= filter.start &&
          e.createdAt.slice(0, 10) <= filter.end &&
          (module === "repricer"
            ? productIds.has(e.entityId)
            : campaignIds.has(e.entityId) || targetIds.has(e.entityId)),
      )
      .map((e) => [
        e.createdAt,
        e.entityId,
        e.action,
        e.before ?? null,
        e.after ?? null,
        filter.currency,
        e.status,
        e.reason,
        e.actor,
      ]);
    return report;
  }
  if (kind === "products") {
    report.headers = [
      "SKU",
      "ASIN",
      "Currency",
      ...metrics.map((m) => reportMetrics.find((d) => d.key === m)!.label),
      "Accuracy",
    ];
    report.rows = productAnalytics(workspace, filter).map((r) => [
      r.product.sku,
      r.product.asin,
      filter.currency,
      ...metrics.map((m) => metricValue(r, m)),
      !r.profitComplete
        ? "Missing COGS"
        : r.estimated
          ? "Includes estimates"
          : "Recorded components; source completeness unverified",
    ]);
  } else if (kind === "daily") {
    report.headers = [
      "Date",
      "Currency",
      "Sales",
      "Net profit",
      "Advertising",
      "Units",
    ];
    report.rows = dailyAnalytics(workspace, filter).map((r) => [
      r.date,
      filter.currency,
      r.sales,
      r.profit,
      r.advertising,
      r.units,
    ]);
  } else if (kind === "profit") {
    report.headers = ["Metric", "Value", "Currency", "Unit", "Accuracy"];
    report.rows = reportMetrics.map((m) => [
      m.label,
      metricValue(s, m.key),
      filter.currency,
      ["margin", "roi", "tacos"].includes(m.key)
        ? "Percent"
        : "Major currency units",
      `${s.estimated ? "Includes estimates" : "Recorded components"}; unmapped: ${workspace.quality?.unmappedComponents ?? "unverified"}; missing cost lines: ${s.missingCostLines}`,
    ]);
  } else if (kind === "ledger") {
    report.headers = [
      "Event ID",
      "Date",
      "SKU",
      "Order",
      "Kind",
      "Amount (minor units)",
      "Currency",
      "Status",
      "Source",
    ];
    report.rows = s.events.map((e) => [
      e.id,
      e.date,
      workspace.products.find((p) => p.id === e.productId)?.sku ?? "",
      e.orderId ?? "",
      e.kind,
      e.amount,
      e.currency,
      e.status,
      e.source,
    ]);
  } else if (kind === "orders" || kind === "refunds") {
    report.headers = [
      "Order line",
      "Date",
      "SKU",
      "Units",
      "Sales",
      "Currency",
      "Status",
      "Fulfillment",
      "Payment",
    ];
    const ids = new Set(filteredProducts(workspace, filter).map((p) => p.id));
    report.rows = workspace.orders
      .filter(
        (o) =>
          ids.has(o.productId) &&
          o.date >= filter.start &&
          o.date <= filter.end &&
          (kind !== "refunds" || o.status === "Refunded"),
      )
      .map((o) => [
        o.id,
        o.date,
        workspace.products.find((p) => p.id === o.productId)?.sku ?? "",
        o.units,
        o.sales / 100,
        o.currency,
        o.status,
        o.fulfillment,
        o.payment,
      ]);
  } else if (kind === "inventory") {
    report.headers = [
      "SKU",
      "Available now",
      "Inbound now",
      "Trailing 30-day units per day",
      "Days remaining",
      "Reorder units",
      "Status",
    ];
    report.scope =
      "Current entered stock and inbound; sales velocity uses the 30 days ending at the selected end date. Not a historical stock snapshot.";
    report.rows = filteredProducts(workspace, filter).map((p) => {
      const plan = inventoryPlan(workspace, p, filter.end);
      return [
        p.sku,
        p.stock,
        p.inbound,
        plan.velocity,
        plan.daysLeft,
        plan.reorder,
        plan.status,
      ];
    });
    if (provisionalAmazon) {
      report.headers.splice(
        report.headers.length - 1,
        0,
        ...inventorySources.flatMap((s) => [
          s.label,
          s.title.startsWith("FBM")
            ? "FBM observed at"
            : s.title + " observed at",
          s.title + " source",
        ]),
      );
      const products = filteredProducts(workspace, filter);
      report.rows.forEach((row, index) =>
        row.splice(
          row.length - 1,
          0,
          ...inventorySources.flatMap((s) => {
            const value = inventoryObservation(
              products[index],
              s.key,
              workspace.repricerAccount,
            );
            return value
              ? [
                  value.quantity,
                  value.observedAt,
                  `${value.source} · ${value.channel} · ${value.marketplaceId} · ${value.sellerId} · request ${value.requestId ?? "unavailable"}`,
                ]
              : [null, null, null];
          }),
        ),
      );
      report.scope +=
        " FBM and FBA are separate current source observations, never a combined warehouse total. DEFAULT does not establish Easy Ship enrollment. Missing observations remain unavailable; older observations retain their own timestamps.";
    }
  } else if (kind === "advertising") {
    report.headers = [
      "Campaign",
      "Currency",
      "Spend",
      "Attributed sales",
      "Clicks",
      "Impressions",
      "Orders",
      "ACOS %",
      "ROAS",
    ];
    report.scope =
      "Selected dates, currency and marketplace; product search only includes campaigns with an identified product.";
    const ids = new Set(filteredProducts(workspace, filter).map((p) => p.id));
    report.rows = workspace.campaigns
      .filter((c) => inMarket(c) && (!filter.search || ids.has(c.productId)))
      .map((c) => {
        const d = c.daily
          .filter((d) => d.date >= filter.start && d.date <= filter.end)
          .reduce(
            (n, d) => ({
              spend: n.spend + integral(d.spend),
              sales: n.sales + integral(d.sales),
              clicks: n.clicks + d.clicks,
              impressions: n.impressions + d.impressions,
              orders: n.orders + d.orders,
            }),
            { spend: 0n, sales: 0n, clicks: 0, impressions: 0, orders: 0 },
          );
        const spend = safeMoney(d.spend),
          sales = safeMoney(d.sales);
        return [
          c.name,
          c.currency,
          spend / 100,
          sales / 100,
          d.clicks,
          d.impressions,
          d.orders,
          sales ? (spend / sales) * 100 : null,
          spend ? sales / spend : null,
        ];
      });
  } else if (kind === "settlements") {
    report.headers = [
      "Reference",
      "Start",
      "End",
      "Expected date",
      "Expected payout",
      "Received date",
      "Received cash",
      "Difference",
      "Currency",
      "Status",
    ];
    report.scope =
      "Currency and marketplace; settlement expected or receipt date must be inside the selected range. Product search does not apply.";
    report.rows = (workspace.settlements ?? [])
      .filter(
        (s) =>
          inMarket(s) &&
          ((s.expectedDate >= filter.start && s.expectedDate <= filter.end) ||
            (s.receivedDate &&
              s.receivedDate >= filter.start &&
              s.receivedDate <= filter.end)),
      )
      .map((s) => {
        const r = reconcileSettlement(s);
        return [
          s.reference,
          s.periodStart,
          s.periodEnd,
          s.expectedDate,
          s.expectedAmount / 100,
          s.receivedDate ?? "",
          s.receivedAmount === undefined ? null : s.receivedAmount / 100,
          r.difference === null ? null : r.difference / 100,
          s.currency,
          r.status,
        ];
      });
  } else {
    report.headers = [
      "Date",
      "Name",
      "Category",
      "Direction",
      "Amount",
      "Currency",
      "Settlement",
    ];
    report.scope =
      "Selected dates, currency and marketplace. Cash is independent of profit; product search does not apply.";
    report.rows = cashflow(workspace, filter).rows.map((e) => [
      e.date,
      e.name,
      e.category,
      e.direction,
      e.amount / 100,
      e.currency,
      e.settlementId ?? "",
    ]);
  }
  if (provisionalAmazon) {
    if (kind === "profit") {
      report.headers = ["Status"];
      report.rows = [
        ["Unavailable: reconcile imported Amazon sources and effective COGS"],
      ];
    }
    report.scope +=
      " Includes provisional Amazon read imports; source completeness and COGS require reconciliation. Unsupported profitability, advertising and forecasts are unavailable.";
    const unsupported = report.headers
      .map((h, i) =>
        /profit|margin|roi|tacos|payout|units\/day|units per day|days of stock|days remaining|reorder|advertising|amazon fees|shipping cost|taxes|^COGS$|discount|refund|net sales|expense|reimbursement|^stock$|^inbound$|available now|inbound now/i.test(
          h,
        )
          ? i
          : -1,
      )
      .filter((i) => i >= 0);
    for (const row of report.rows) for (const i of unsupported) row[i] = null;
    if (kind === "inventory")
      for (const row of report.rows)
        row[row.length - 1] = "Forecast unavailable";
  }
  return report;
}
