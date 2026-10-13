import type { CashEntry, Filter, Settlement, Workspace } from "./types";

export function integral(amount: number) {
  if (!Number.isSafeInteger(amount))
    throw new Error("Amounts must be safe integer minor units");
  return BigInt(amount);
}
export function safeMoney(amount: bigint) {
  const value = Number(amount);
  if (!Number.isSafeInteger(value)) throw new Error("Amount overflow");
  return value;
}
const addDays = (date: string, days: number) =>
  new Date(+new Date(date + "T00:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
const signed = (entry: CashEntry) =>
  integral(entry.amount) * (entry.direction === "Out" ? -1n : 1n);
export function reconcileSettlement(settlement: Settlement) {
  if (settlement.status === "Pending")
    return { difference: null, status: "Pending" as const };
  const difference = safeMoney(
    integral(settlement.receivedAmount!) - integral(settlement.expectedAmount),
  );
  return {
    difference,
    status: difference === 0 ? ("Matched" as const) : ("Review" as const),
  };
}
export function receiveSettlement(
  workspace: Workspace,
  id: string,
  date: string,
  amount: number,
) {
  integral(amount);
  const settlement = workspace.settlements?.find((s) => s.id === id);
  if (!settlement)
    throw Object.assign(new Error("Settlement not found"), { status: 404 });
  if (settlement.status === "Received") {
    if (
      settlement.receivedAmount !== amount ||
      settlement.receivedDate !== date
    )
      throw Object.assign(
        new Error("Receipt already recorded with different values"),
        { status: 409 },
      );
    return;
  }
  workspace.cashEntries ??= [];
  workspace.cashEntries.push({
    id: "settlement:" + id,
    settlementId: id,
    name: settlement.reference,
    date,
    amount: Math.abs(amount),
    direction: amount < 0 ? "Out" : "In",
    category: "Amazon payout",
    marketplace: settlement.marketplace,
    currency: settlement.currency,
  });
  Object.assign(settlement, {
    status: "Received",
    receivedDate: date,
    receivedAmount: amount,
  });
}
export function cashflow(
  workspace: Workspace,
  filter: Filter,
  grouping: "Daily" | "Monthly" = "Monthly",
) {
  const count =
    (+new Date(filter.end + "T00:00:00Z") -
      +new Date(filter.start + "T00:00:00Z")) /
      86400000 +
    1;
  if (!Number.isInteger(count) || count < 1 || count > 3650)
    throw new Error("Cash date range must be between 1 day and 10 years");
  const selected = (record: { currency: string; marketplace: string }) =>
    record.currency === filter.currency &&
    (filter.marketplace === "all" || record.marketplace === filter.marketplace);
  const entries = (workspace.cashEntries ?? []).filter(
    (e) => !e.deleted && selected(e),
  );
  const rows = entries.filter(
    (e) => e.date >= filter.start && e.date <= filter.end,
  );
  const opening = safeMoney(
    entries
      .filter((e) => e.date < filter.start)
      .reduce((n, e) => n + signed(e), 0n),
  );
  const inflows = safeMoney(
    rows
      .filter((e) => e.direction === "In")
      .reduce((n, e) => n + integral(e.amount), 0n),
  );
  const outflows = safeMoney(
    rows
      .filter((e) => e.direction === "Out")
      .reduce((n, e) => n + integral(e.amount), 0n),
  );
  const net = safeMoney(integral(inflows) - integral(outflows));
  const closing = safeMoney(integral(opening) + integral(net));
  const pendingSettlements = (workspace.settlements ?? []).filter(
    (s) => selected(s) && s.status === "Pending",
  );
  const pending = safeMoney(
    pendingSettlements.reduce((n, s) => n + integral(s.expectedAmount), 0n),
  );
  const buckets = new Map<string, { inflows: bigint; outflows: bigint }>();
  for (let date = filter.start; date <= filter.end; date = addDays(date, 1))
    buckets.set(grouping === "Daily" ? date : date.slice(0, 7), {
      inflows: 0n,
      outflows: 0n,
    });
  for (const e of rows) {
    const bucket = buckets.get(
      grouping === "Daily" ? e.date : e.date.slice(0, 7),
    )!;
    if (e.direction === "In") bucket.inflows += integral(e.amount);
    else bucket.outflows += integral(e.amount);
  }
  let balance = integral(opening);
  const timeline = [...buckets].map(([date, b]) => {
    const net = b.inflows - b.outflows;
    balance += net;
    return {
      date,
      inflows: safeMoney(b.inflows),
      outflows: safeMoney(b.outflows),
      net: safeMoney(net),
      balance: safeMoney(balance),
    };
  });
  const forecast = pendingSettlements
    .filter((s) => s.expectedDate <= addDays(filter.end, 90))
    .sort(
      (a, b) =>
        a.expectedDate.localeCompare(b.expectedDate) ||
        a.id.localeCompare(b.id),
    )
    .map((s) => {
      balance += integral(s.expectedAmount);
      return {
        id: s.id,
        reference: s.reference,
        date:
          s.expectedDate <= filter.end
            ? addDays(filter.end, 1)
            : s.expectedDate,
        overdue: s.expectedDate <= filter.end,
        amount: s.expectedAmount,
        balance: safeMoney(balance),
      };
    });
  return {
    opening,
    inflows,
    outflows,
    net,
    closing,
    pending,
    rows,
    timeline,
    forecast,
  };
}
