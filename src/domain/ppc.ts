import type { Decision } from "./repricer";
import { changeGate, fresh, profitAt, costAt } from "./repricer";
import { integral, safeMoney } from "./cashflow";
import type { ManagedCampaign, PpcRule, Target } from "./automation-types";
import type { Workspace } from "./types";
export function formatRoas(roas: number | null) {
  return roas === null || !Number.isFinite(roas) ? "—" : roas.toFixed(2) + "x";
}
export function ppcMetrics(data: {
  spend: number;
  sales: number;
  clicks: number;
  impressions: number;
  orders: number;
}) {
  return {
    acos: data.sales ? (data.spend / data.sales) * 100 : null,
    roas: data.spend ? data.sales / data.spend : null,
    ctr: data.impressions ? (data.clicks / data.impressions) * 100 : null,
    cpc: data.clicks ? data.spend / data.clicks : null,
    conversion: data.clicks ? (data.orders / data.clicks) * 100 : null,
  };
}
export function sumAdMetrics(
  rows: {
    spend: number;
    sales: number;
    clicks: number;
    impressions: number;
    orders: number;
  }[],
) {
  const totals = {
    spend: 0n,
    sales: 0n,
    clicks: 0n,
    impressions: 0n,
    orders: 0n,
  };
  for (const row of rows)
    for (const key of [
      "spend",
      "sales",
      "clicks",
      "impressions",
      "orders",
    ] as const)
      totals[key] += integral(row[key]);
  return {
    spend: safeMoney(totals.spend),
    sales: safeMoney(totals.sales),
    clicks: safeMoney(totals.clicks),
    impressions: safeMoney(totals.impressions),
    orders: safeMoney(totals.orders),
  };
}
export function estimatedAdContribution(
  workspace: Workspace,
  campaignId: string,
  sales: number,
  spend: number,
  now: string,
) {
  const s = workspace.automation,
    campaign = s?.campaigns.find((c) => c.id === campaignId),
    product = workspace.products.find((p) => p.id === campaign?.productId),
    model = s?.models.find(
      (m) => m.productId === product?.id && m.currency === product?.currency,
    );
  if (
    !product ||
    product.cost <= 0 ||
    product.price <= 0 ||
    !model ||
    !fresh(model.confirmedAt, now, 60)
  )
    return null;
  const unitContribution = profitAt(
    product.price,
    costAt(workspace, product, now),
    { ...model, advertising: 0 },
  );
  return safeMoney(
    (integral(unitContribution) * integral(sales)) / integral(product.price) -
      integral(spend),
  );
}
export function selectedPpcRule(workspace: Workspace, campaignId: string) {
  return workspace
    .automation!.ppcRules.filter(
      (r) => r.enabled && (!r.campaignId || r.campaignId === campaignId),
    )
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        Number(Boolean(b.campaignId)) - Number(Boolean(a.campaignId)) ||
        a.id.localeCompare(b.id),
    )[0];
}
export function profitAcosLimit(
  workspace: Workspace,
  campaignId: string,
  rule: PpcRule,
  now: string,
) {
  const state = workspace.automation!,
    campaign = state.campaigns.find((c) => c.id === campaignId);
  const product = workspace.products.find((p) => p.id === campaign?.productId),
    model = state.models.find(
      (m) => m.productId === product?.id && m.currency === product?.currency,
    );
  if (
    !product ||
    product.cost <= 0 ||
    !model ||
    !fresh(model.confirmedAt, now, rule.staleMinutes)
  )
    throw new Error("Missing or stale product cost/fee assumptions");
  const profitBeforeAds = profitAt(
    product.price,
    costAt(workspace, product, now),
    { ...model, advertising: 0 },
  );
  if (product.price <= 0) throw new Error("Missing selling price");
  const breakEvenBps = safeMoney(
    (integral(profitBeforeAds) * 10000n) / integral(product.price),
  );
  return Math.max(
    0,
    Math.min(rule.targetAcosBps, breakEvenBps - rule.desiredMarginBps),
  );
}
export function ppcGate(
  workspace: Workspace,
  entityId: string,
  campaignId: string,
  now: string,
  rule: PpcRule,
) {
  const s = workspace.automation!,
    c = s.campaigns.find((c) => c.id === campaignId);
  if (s.ppc.emergencyStop) return "Emergency stop is active";
  if (!s.ppc.enabled || s.ppc.mode === "Read only")
    return "PPC automation is disabled or read-only";
  if (!c || c.currency !== s.ppc.currency)
    return "Campaign currency does not match configured spending limits";
  if (!fresh(c.observedAt, now, rule.staleMinutes))
    return "Stale campaign settings";
  const today = workspace.campaigns
    .filter((c) => c.currency === s.ppc.currency)
    .flatMap((c) => c.daily)
    .filter((d) => d.date === now.slice(0, 10))
    .reduce((n, d) => n + integral(d.spend), 0n);
  if (today >= integral(s.ppc.spendLimit))
    return "Configured daily spending limit reached; pause or lower budgets";
  return changeGate(
    s,
    "ppc",
    entityId,
    now,
    rule.cooldownMinutes,
    rule.dailyLimit,
  );
}
export function optimizeBid(
  workspace: Workspace,
  target: Target,
  now: string,
): Decision {
  const rule = selectedPpcRule(workspace, target.campaignId);
  const result: Decision = {
    module: "ppc",
    entityId: target.id,
    campaignId: target.campaignId,
    ruleId: rule?.id ?? "",
    field: "bid",
    before: target.bid,
    after: target.bid,
    reason: "",
  };
  const reject = (reason: string) => ({ ...result, rejection: reason, reason });
  if (!rule) return reject("No enabled PPC rule");
  const gate = ppcGate(workspace, target.id, target.campaignId, now, rule);
  if (gate) return reject(gate);
  if (target.kind === "Negative keyword" || target.state !== "Active")
    return reject("Target is paused or negative");
  const earliest = new Date(+new Date(now) - (rule.lookbackDays - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
  if (
    !fresh(target.observedAt, now, rule.staleMinutes) ||
    target.stats.start < earliest ||
    target.stats.end > now.slice(0, 10) ||
    target.stats.end <
      new Date(+new Date(now) - 2 * 86400000).toISOString().slice(0, 10)
  )
    return reject("Stale or incompatible performance window");
  const stats = target.stats;
  if (stats.clicks < rule.minClicks || stats.spend < rule.minSpend)
    return reject("Insufficient clicks or spend for a decision");
  let limit: number;
  try {
    limit = profitAcosLimit(workspace, target.campaignId, rule, now);
  } catch (error) {
    return reject((error as Error).message);
  }
  if (limit <= 0)
    return reject(
      "Product contribution cannot support the desired advertising margin",
    );
  const efficient =
    stats.sales > 0 &&
    integral(stats.spend) * 10000n <= integral(stats.sales) * integral(limit);
  if (efficient && stats.orders < rule.minOrders)
    return reject("Insufficient conversions to raise bid");
  const change = Math.min(
    rule.changeBps,
    workspace.automation!.ppc.maxBidChangeBps,
  );
  const step = Math.max(
    1,
    safeMoney((integral(target.bid) * integral(change)) / 10000n),
  );
  result.after = Math.min(
    rule.maxBid,
    Math.max(rule.minBid, target.bid + (efficient ? step : -step)),
  );
  result.reason = `${efficient ? "Profitable converting target" : stats.orders === 0 ? "Spend without orders" : "ACOS exceeds profit-aware target"}; ACOS ceiling ${(limit / 100).toFixed(2)}%; ${stats.clicks} clicks, ${stats.orders} orders`;
  if (
    integral(Math.abs(result.after - target.bid)) * 10000n >
    integral(target.bid) * integral(workspace.automation!.ppc.maxBidChangeBps)
  )
    return reject("Bid movement exceeds configured safety limit");
  if (result.after === target.bid)
    return reject("Bid already at permitted boundary");
  return result;
}
export function keywordSuggestions(workspace: Workspace) {
  const s = workspace.automation!;
  return s.searchTerms.map((term) => {
    const rule = selectedPpcRule(workspace, term.campaignId);
    const existing = s.targets.some(
      (t) =>
        t.campaignId === term.campaignId &&
        t.text.toLowerCase() === term.text.toLowerCase(),
    );
    let action = "Collect more data";
    if (existing) action = "Already targeted";
    else if (
      rule &&
      term.clicks >= rule.minClicks &&
      term.spend >= rule.minSpend &&
      term.orders === 0
    )
      action = "Consider negative keyword";
    else if (
      rule &&
      term.orders >= rule.minOrders &&
      term.sales > 0 &&
      integral(term.spend) * 10000n <=
        integral(term.sales) * integral(rule.targetAcosBps)
    )
      action = "Consider exact keyword";
    return {
      ...term,
      action,
      reason: `${term.clicks} clicks, ${term.orders} orders; spend ${term.spend} and sales ${term.sales} minor units. Attribution window ${term.start} to ${term.end}.`,
    };
  });
}
export function optimizeBudget(
  workspace: Workspace,
  campaign: ManagedCampaign,
  now: string,
): Decision {
  const r = selectedPpcRule(workspace, campaign.id);
  const decision: Decision = {
    module: "ppc",
    entityId: campaign.id,
    campaignId: campaign.id,
    ruleId: r?.id ?? "",
    field: "budget",
    before: campaign.budget,
    after: campaign.budget,
    reason: "",
  };
  const reject = (reason: string) => ({
    ...decision,
    rejection: reason,
    reason,
  });
  if (!r || r.budgetStepBps <= 0)
    return reject("No enabled budget recommendation rule");
  const gate = ppcGate(workspace, campaign.id, campaign.id, now, r);
  if (gate) return reject(gate);
  const start = new Date(+new Date(now) - (r.lookbackDays - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
  const days =
    workspace.campaigns
      .find((c) => c.id === campaign.id)
      ?.daily.filter((d) => d.date >= start && d.date <= now.slice(0, 10)) ??
    [];
  const totals = days.reduce(
    (n, d) => ({
      spend: n.spend + integral(d.spend),
      sales: n.sales + integral(d.sales),
      clicks: n.clicks + d.clicks,
      orders: n.orders + d.orders,
    }),
    { spend: 0n, sales: 0n, clicks: 0, orders: 0 },
  );
  if (
    days.length < 7 ||
    totals.clicks < r.minClicks ||
    totals.spend < integral(r.minSpend)
  )
    return reject("Insufficient campaign data for a budget change");
  let limit: number;
  try {
    limit = profitAcosLimit(workspace, campaign.id, r, now);
  } catch (error) {
    return reject((error as Error).message);
  }
  if (limit <= 0) return reject("No contribution available for advertising");
  const efficient =
    totals.sales > 0n &&
    totals.spend * 10000n <= totals.sales * integral(limit);
  if (
    efficient &&
    (totals.orders < r.minOrders ||
      totals.spend * 100n <
        integral(campaign.budget) * BigInt(days.length) * 80n)
  )
    return reject(
      "Profitable campaign has insufficient conversions or budget utilization to justify increase",
    );
  const stepBps = Math.min(
    r.budgetStepBps,
    workspace.automation!.ppc.maxBudgetChangeBps,
  );
  if (!stepBps)
    return reject("Budget changes are disabled by the movement limit");
  const step = safeMoney(
    (integral(campaign.budget) * integral(stepBps)) / 10000n,
  );
  decision.after = Math.min(
    workspace.automation!.ppc.maxDailyBudget,
    Math.max(1, campaign.budget + (efficient ? step : -step)),
  );
  decision.reason = `${efficient ? "Profitable campaign near budget capacity" : "Inefficient campaign: reduce exposure"}; ${days.length}-day evidence, profit-aware ACOS ceiling ${(limit / 100).toFixed(2)}%`;
  if (decision.after === campaign.budget)
    return reject("No permitted budget change");
  return decision;
}
