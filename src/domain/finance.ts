import type {
  Currency,
  Expense,
  FinancialEvent,
  Filter,
  Product,
  Workspace,
} from "./types";

export function ratio(numerator: number, denominator: number) {
  return denominator === 0 ? null : (numerator / denominator) * 100;
}
export function effectiveLedger(
  events: FinancialEvent[],
  tenantId: string,
  currency: Currency,
) {
  const unique = new Map<string, FinancialEvent>();
  for (const e of events.filter(
    (e) => e.tenantId === tenantId && e.currency === currency,
  )) {
    if (!Number.isSafeInteger(e.amount))
      throw new Error("Amounts must be safe integer minor units");
    const key = `${e.marketplace}:${e.source}:${e.id}`;
    const existing = unique.get(key);
    if (existing && JSON.stringify(existing) !== JSON.stringify(e))
      throw new Error("Conflicting duplicate financial record");
    unique.set(key, e);
  }
  const values = [...unique.values()];
  const actual = new Set(
    values
      .filter((e) => e.status === "actual")
      .map((e) => `${e.marketplace}:${e.componentKey}`),
  );
  const actualOrderTotals = new Set(
    values
      .filter((e) => e.status === "actual" && e.orderId && !e.productId)
      .map((e) => `${e.marketplace}:${e.orderId}:${e.kind}`),
  );
  const effective = values.filter(
    (e) =>
      e.status === "actual" ||
      (!actual.has(`${e.marketplace}:${e.componentKey}`) &&
        !actualOrderTotals.has(`${e.marketplace}:${e.orderId}:${e.kind}`)),
  );
  return effective;
}
export function summarize(
  events: FinancialEvent[],
  tenantId: string,
  currency: Currency,
) {
  const effective = effectiveLedger(events, tenantId, currency);
  const totals = {
    sale: 0,
    discount: 0,
    refund: 0,
    fees: 0,
    cogs: 0,
    advertising: 0,
    shipping: 0,
    tax: 0,
    expense: 0,
    reimbursement: 0,
  };
  for (const e of effective) {
    totals[e.kind] += e.amount;
    if (!Number.isSafeInteger(totals[e.kind]))
      throw new Error("Amount overflow");
  }
  const asNumber = (amount: bigint) => {
    const value = Number(amount);
    if (!Number.isSafeInteger(value)) throw new Error("Amount overflow");
    return value;
  };
  const n =
    BigInt(totals.sale) - BigInt(totals.discount) - BigInt(totals.refund);
  const g =
    n -
    BigInt(totals.fees) -
    BigInt(totals.cogs) -
    BigInt(totals.shipping) -
    BigInt(totals.tax) +
    BigInt(totals.reimbursement);
  const netSales = asNumber(n),
    grossProfit = asNumber(g),
    netProfit = asNumber(
      g - BigInt(totals.advertising) - BigInt(totals.expense),
    );
  const payout = asNumber(
    n -
      BigInt(totals.fees) -
      BigInt(totals.shipping) -
      BigInt(totals.tax) +
      BigInt(totals.reimbursement),
  );
  return {
    sales: totals.sale,
    discounts: totals.discount,
    refunds: totals.refund,
    fees: totals.fees,
    cogs: totals.cogs,
    advertising: totals.advertising,
    shipping: totals.shipping,
    taxes: totals.tax,
    expenses: totals.expense,
    reimbursements: totals.reimbursement,
    netSales,
    grossProfit,
    netProfit,
    payout,
    margin: ratio(netProfit, netSales),
    roi: ratio(netProfit, totals.cogs),
    tacos: ratio(totals.advertising, netSales),
    estimated: effective.some((e) => e.status === "estimated"),
  };
}
export type Summary = ReturnType<typeof summarize>;
export function forecast(
  stock: number,
  inbound: number,
  velocity: number,
  leadDays: number,
  safetyDays: number,
): { daysLeft: number | null; reorder: number; status: string } {
  if (velocity <= 0)
    return { daysLeft: null, reorder: 0, status: "No sales history" };
  const daysLeft = Math.floor(stock / velocity);
  const reorder = Math.max(
    0,
    Math.ceil(velocity * (leadDays + safetyDays) - stock - inbound),
  );
  return {
    daysLeft,
    reorder,
    status:
      daysLeft <= leadDays
        ? "Reorder now"
        : daysLeft <= leadDays + safetyDays
          ? "Low stock"
          : "Healthy",
  };
}
export function previousPeriod(start: string, end: string) {
  const a = new Date(start + "T00:00:00Z"),
    b = new Date(end + "T00:00:00Z");
  if (!Number.isFinite(+a) || !Number.isFinite(+b) || a > b)
    throw new Error("Invalid date range");
  const days = Math.round((+b - +a) / 86400000) + 1;
  return {
    start: new Date(+a - days * 86400000).toISOString().slice(0, 10),
    end: new Date(+a - 86400000).toISOString().slice(0, 10),
  };
}
export function expenseEvents(
  expenses: Expense[],
  tenantId: string,
  end: string,
): FinancialEvent[] {
  return expenses.flatMap((e) => {
    const dates: string[] = [];
    const original = new Date(e.date + "T00:00:00Z");
    if (e.date > end) return [];
    let allocationDays = 1;
    if (e.endDate) {
      allocationDays =
        Math.round(
          (+new Date(e.endDate + "T00:00:00Z") - +original) / 86400000,
        ) + 1;
      if (
        allocationDays < 1 ||
        allocationDays > 3650 ||
        e.recurrence !== "Once"
      )
        throw new Error("Invalid expense amortization period");
      for (let day = 0; day < allocationDays; day++) {
        const date = new Date(+original + day * 86400000)
          .toISOString()
          .slice(0, 10);
        if (date > end) break;
        dates.push(date);
      }
    } else if (e.recurrence === "Once") dates.push(e.date);
    else
      for (let m = 0; m < 1200; m++) {
        const first = new Date(
          Date.UTC(original.getUTCFullYear(), original.getUTCMonth() + m, 1),
        );
        const last = new Date(
          Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
        );
        const date = new Date(
          Date.UTC(
            first.getUTCFullYear(),
            first.getUTCMonth(),
            Math.min(original.getUTCDate(), last.getUTCDate()),
          ),
        )
          .toISOString()
          .slice(0, 10);
        if (date > end) break;
        dates.push(date);
      }
    return dates.map((date, index) => ({
      id: `${e.id}:${date}`,
      tenantId,
      marketplace: e.marketplace,
      currency: e.currency,
      date,
      kind: "expense" as const,
      amount: e.endDate
        ? Math.floor(e.amount / allocationDays) +
          (index < e.amount % allocationDays ? 1 : 0)
        : e.amount,
      productId: e.productId,
      status: "actual" as const,
      componentKey: `expense:${e.id}:${date}`,
      source: "manual",
    }));
  });
}
export function filteredProducts(workspace: Workspace, filter: Filter) {
  const query = filter.search.trim().toLowerCase();
  return workspace.products.filter(
    (p) =>
      p.currency === filter.currency &&
      (filter.marketplace === "all" || p.marketplace === filter.marketplace) &&
      (!query ||
        [p.name, p.sku, p.asin, p.group, ...p.tags].some((x) =>
          x.toLowerCase().includes(query),
        )),
  );
}
export function analytics(
  workspace: Workspace,
  filter: Filter,
  productId?: string,
) {
  const products = filteredProducts(workspace, filter).filter(
    (p) => !productId || p.id === productId,
  );
  const ids = new Set(products.map((p) => p.id));
  const events = effectiveLedger(
    [
      ...repriceCosts(workspace),
      ...expenseEvents(workspace.expenses, workspace.tenantId, filter.end),
    ],
    workspace.tenantId,
    filter.currency,
  ).filter(
    (e) =>
      e.date >= filter.start &&
      e.date <= filter.end &&
      e.currency === filter.currency &&
      (filter.marketplace === "all" || e.marketplace === filter.marketplace) &&
      (e.productId ? ids.has(e.productId) : !productId && !filter.search),
  );
  const orders = workspace.orders.filter(
    (o) =>
      ids.has(o.productId) &&
      o.date >= filter.start &&
      o.date <= filter.end &&
      o.status !== "Cancelled",
  );
  return analyticsResult(workspace, filter, products, events, orders);
}
function analyticsResult(
  workspace: Workspace,
  filter: Filter,
  products: Product[],
  events: FinancialEvent[],
  orders: Workspace["orders"],
) {
  return {
    ...summarize(events, workspace.tenantId, filter.currency),
    products,
    events,
    orders,
    orderCount: new Set(orders.map((o) => o.id.split(":")[0])).size,
    units: orders.reduce((n, o) => n + o.units, 0),
    refundCount: new Set(
      orders
        .filter((o) => o.status === "Refunded")
        .map((o) => o.id.split(":")[0]),
    ).size,
  };
}
export function productAnalytics(workspace: Workspace, filter: Filter) {
  const products = filteredProducts(workspace, filter);
  if (!products.length) return [];
  const productIds = new Set(products.map((product) => product.id));
  const eventsByProduct = new Map<string, FinancialEvent[]>();
  const ordersByProduct = new Map<string, Workspace["orders"]>();
  const events = effectiveLedger(
    [
      ...repriceCosts(workspace),
      ...expenseEvents(workspace.expenses, workspace.tenantId, filter.end),
    ],
    workspace.tenantId,
    filter.currency,
  );
  for (const event of events) {
    if (
      !event.productId ||
      !productIds.has(event.productId) ||
      event.date < filter.start ||
      event.date > filter.end ||
      (filter.marketplace !== "all" && event.marketplace !== filter.marketplace)
    )
      continue;
    const group = eventsByProduct.get(event.productId) ?? [];
    group.push(event);
    eventsByProduct.set(event.productId, group);
  }
  for (const order of workspace.orders) {
    if (
      !productIds.has(order.productId) ||
      order.date < filter.start ||
      order.date > filter.end ||
      order.status === "Cancelled"
    )
      continue;
    const group = ordersByProduct.get(order.productId) ?? [];
    group.push(order);
    ordersByProduct.set(order.productId, group);
  }
  return products.map((product) => ({
    product,
    ...analyticsResult(
      workspace,
      filter,
      [product],
      eventsByProduct.get(product.id) ?? [],
      ordersByProduct.get(product.id) ?? [],
    ),
  }));
}
export function dailyAnalytics(workspace: Workspace, filter: Filter) {
  const start = new Date(filter.start + "T00:00:00Z"),
    end = new Date(filter.end + "T00:00:00Z");
  const count = Math.round((+end - +start) / 86400000) + 1;
  if (!Number.isFinite(count) || count < 1 || count > 3650)
    throw new Error("Chart date range must be between 1 day and 10 years");
  const all = analytics(workspace, filter);
  const eventsByDate = new Map<string, FinancialEvent[]>();
  for (const event of all.events) {
    const events = eventsByDate.get(event.date) ?? [];
    events.push(event);
    eventsByDate.set(event.date, events);
  }
  const unitsByDate = new Map<string, number>();
  for (const order of all.orders)
    unitsByDate.set(
      order.date,
      (unitsByDate.get(order.date) ?? 0) + order.units,
    );
  const days = [];
  for (
    let date = new Date(filter.start + "T00:00:00Z");
    date.toISOString().slice(0, 10) <= filter.end;
    date = new Date(+date + 86400000)
  ) {
    const iso = date.toISOString().slice(0, 10);
    const s = summarize(
      eventsByDate.get(iso) ?? [],
      workspace.tenantId,
      filter.currency,
    );
    days.push({
      date: iso,
      label: new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(date),
      sales: s.sales / 100,
      profit: s.netProfit / 100,
      advertising: s.advertising / 100,
      units: unitsByDate.get(iso) ?? 0,
    });
  }
  return days;
}
export function toCsv(headers: string[], rows: (string | number | null)[][]) {
  const escape = (value: string | number | null) => {
    let str = String(value ?? "");
    if (typeof value === "string" && /^[\s]*[=+@-]/.test(str)) str = "'" + str;
    return /[",\r\n]/.test(str) ? '"' + str.replaceAll('"', '""') + '"' : str;
  };
  return [headers, ...rows]
    .map((row) => row.map(escape).join(","))
    .join("\r\n");
}
export function money(amount: number, currency: Currency, decimals = 2) {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount / 100);
}
export function percent(value: number | null) {
  return value === null ? "—" : value.toFixed(2) + "%";
}
export function repriceCosts(workspace: Workspace) {
  if (!workspace.costPeriods?.length) return workspace.events;
  const periods = [...workspace.costPeriods].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const orders = new Map(workspace.orders.map((o) => [o.id, o]));
  return workspace.events.map((event) => {
    if (
      event.kind !== "cogs" ||
      !["fixture", "configured-cogs"].includes(event.source)
    )
      return event;
    const cost = periods.find(
      (c) =>
        c.productId === event.productId &&
        c.currency === event.currency &&
        c.date <= event.date,
    );
    if (!cost) return event;
    const order =
      orders.get(event.orderId ?? "") ??
      workspace.orders.find((o) => o.id + ":cogs" === event.id);
    if (!order) return event;
    return {
      ...event,
      amount:
        (event.amount < 0 || event.id.endsWith("cogs-return") ? -1 : 1) *
        cost.cost *
        order.units,
    };
  });
}
export function inventoryPlan(
  workspace: Workspace,
  product: Product,
  end: string,
) {
  const start = new Date(new Date(end + "T00:00:00Z").getTime() - 29 * 86400000)
    .toISOString()
    .slice(0, 10);
  const units = workspace.orders
    .filter(
      (o) =>
        o.productId === product.id &&
        o.date >= start &&
        o.date <= end &&
        ["Shipped", "Refunded"].includes(o.status),
    )
    .reduce((n, o) => n + o.units, 0);
  return {
    velocity: units / 30,
    ...forecast(
      product.stock,
      product.inbound,
      units / 30,
      product.leadDays,
      product.safetyDays,
    ),
  };
}
