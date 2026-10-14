import type {
  AutomationState,
  CostModel,
  Proposal,
  Scope,
} from "./automation-types";
import type { Product, Workspace } from "./types";
import { integral, safeMoney } from "./cashflow";
const ceil = (n: bigint, d: bigint) => (n + d - 1n) / d;
export function profitAt(price: number, cost: number, model: CostModel) {
  const p = integral(price);
  return safeMoney(
    p -
      integral(cost) -
      integral(model.fixedFee) -
      integral(model.shipping) -
      integral(model.packaging) -
      integral(model.returns) -
      integral(model.advertising) -
      ceil(p * integral(model.feeBps + model.taxBps), 10000n) -
      (model.feeBps > 0 && model.taxBps > 0 ? 1n : 0n),
  );
}
export function costAt(workspace: Workspace, product: Product, now: string) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: workspace.preferences.timezone }).format(new Date(now));
  return [...(workspace.costPeriods ?? [])].filter(c => c.productId === product.id && c.currency === product.currency && c.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0]?.cost ?? product.cost;
}
export function minimumPrice(
  cost: number,
  model: CostModel,
  minProfit: number,
  marginBps: number,
) {
  if (model.feeBps + model.taxBps + marginBps >= 10000)
    throw new Error("Profit floor is impossible with these percentage costs");
  const rate = integral(model.feeBps + model.taxBps);
  // Cover percentage rounding conservatively so every price above the floor
  // remains safe, including points where rounded fees jump by one minor unit.
  const fixed =
    integral(cost) +
    integral(model.fixedFee) +
    integral(model.shipping) +
    integral(model.packaging) +
    integral(model.returns) +
    integral(model.advertising) +
    (rate > 0n ? 1n : 0n) +
    (model.feeBps > 0 && model.taxBps > 0 ? 1n : 0n);
  const rupeeFloor = ceil(
    (fixed + integral(minProfit)) * 10000n,
    10000n - rate,
  );
  const marginFloor = ceil(fixed * 10000n, 10000n - rate - integral(marginBps));
  const floor = safeMoney(rupeeFloor > marginFloor ? rupeeFloor : marginFloor);
  if (floor > 100000000000)
    throw new Error("Profit floor exceeds supported price");
  return floor;
}
export function matchesScope(product: Product, scope: Scope) {
  return (
    scope.kind === "All" ||
    {
      SKU: product.sku,
      ASIN: product.asin,
      Group: product.group,
      Category: product.category,
    }[scope.kind] === scope.value
  );
}
export function isProtected(product: Product, state: AutomationState) {
  return Boolean(
    state.assignments.find((a) => a.productId === product.id)?.protected ||
    state.protections.some((scope) => matchesScope(product, scope)),
  );
}
export function selectRule(product: Product, state: AutomationState) {
  const assignment = state.assignments.find((a) => a.productId === product.id);
  if (!assignment?.enabled) return undefined;
  const specificity = { All: 0, Category: 1, Group: 2, ASIN: 3, SKU: 4 };
  return state.rules
    .filter(
      (r) =>
        r.enabled &&
        (r.currency ?? "INR") === product.currency &&
        assignment.ruleIds.includes(r.id) &&
        matchesScope(product, r.scope),
    )
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        specificity[b.scope.kind] - specificity[a.scope.kind] ||
        a.id.localeCompare(b.id),
    )[0];
}
export function fresh(timestamp: string, now: string, minutes: number) {
  const age = +new Date(now) - +new Date(timestamp);
  return Number.isFinite(age) && age >= 0 && age <= minutes * 60000;
}
export function changeGate(
  state: AutomationState,
  module: "repricer" | "ppc",
  entityId: string,
  now: string,
  cooldown: number,
  limit: number,
) {
  const successful = state.executions.filter(
    (e) =>
      e.module === module &&
      e.entityId === entityId &&
      e.status === "Applied (simulation)",
  );
  const today = successful.filter(
    (e) => e.createdAt.slice(0, 10) === now.slice(0, 10),
  );
  if (today.length >= limit) return "Daily change limit reached";
  if (
    successful.some(
      (e) => +new Date(now) - +new Date(e.createdAt) < cooldown * 60000,
    )
  )
    return "Cooldown is active";
  if (
    state.executions.filter(
      (e) =>
        e.module === module &&
        e.status === "Applied (simulation)" &&
        e.createdAt.slice(0, 10) === now.slice(0, 10),
    ).length >= state[module].maxDailyChanges
  )
    return "Global daily change limit reached";
  return undefined;
}
export type Decision = Omit<
  Proposal,
  "id" | "createdAt" | "revision" | "status"
> & { rejection?: string };
export function reprice(
  workspace: Workspace,
  product: Product,
  now: string,
): Decision {
  const state = workspace.automation!;
  const rule = selectRule(product, state);
  const result: Decision = {
    module: "repricer",
    entityId: product.id,
    ruleId: rule?.id ?? "",
    field: "price",
    before: product.price,
    after: product.price,
    reason: "",
  };
  const reject = (reason: string) => ({ ...result, reason, rejection: reason });
  if (state.repricer.emergencyStop) return reject("Emergency stop is active");
  if (!state.repricer.enabled || state.repricer.mode === "Read only")
    return reject("Repricer is disabled or read-only");
  if (isProtected(product, state))
    return reject("Protected listing: price changes are prohibited");
  if (!rule) return reject("No eligible enabled rule assigned");
  const hour = new Date(now).getUTCHours();
  if (hour < rule.startHour || hour >= rule.endHour)
    return reject("Outside rule schedule (UTC)");
  const gate = changeGate(
    state,
    "repricer",
    product.id,
    now,
    rule.cooldownMinutes,
    rule.dailyLimit,
  );
  if (gate) return reject(gate);
  const model = state.models.find(
    (m) => m.productId === product.id && m.currency === product.currency,
  );
  const cost = costAt(workspace, product, now);
  if (!model || cost <= 0 || !fresh(model.confirmedAt, now, rule.staleMinutes))
    return reject("Missing or stale cost/fee assumptions");
  let floor: number;
  try {
    floor = Math.max(
      rule.minPrice,
      minimumPrice(cost, model, rule.minProfit, rule.marginBps),
    );
  } catch (error) {
    return reject((error as Error).message);
  }
  result.floor = floor;
  if (floor > rule.maxPrice)
    return reject("Profit safety floor exceeds maximum price");
  const observation = state.observations
    .filter((o) => o.productId === product.id)
    .sort(
      (a, b) =>
        b.observedAt.localeCompare(a.observedAt) || b.id.localeCompare(a.id),
    )[0];
  if (!observation || !fresh(observation.observedAt, now, rule.staleMinutes))
    return reject("Stale or missing competitor data");
  const ownShipping =
    observation.ownLanded - (observation.ownPrice ?? product.price);
  if (ownShipping < 0) return reject("Invalid own landed price");
  if (observation.source === "Amazon" && observation.ownPrice !== product.price)
    return reject(
      "Observed own price differs from current catalog price; synchronize listing data before repricing",
    );
  const offers = observation.offers.filter(
    (o) =>
      o.condition === "New" &&
      (rule.fulfillment === "Any" || o.fulfillment === rule.fulfillment),
  );
  let desired = product.price;
  if (rule.strategy === "Sales velocity") {
    const start = new Date(+new Date(now) - (rule.lookbackDays - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
    const velocity =
      workspace.orders
        .filter(
          (o) =>
            o.productId === product.id &&
            o.date >= start &&
            o.date <= now.slice(0, 10) &&
            o.status === "Shipped",
        )
        .reduce((n, o) => n + o.units, 0) / rule.lookbackDays;
    desired +=
      velocity >= rule.highVelocity
        ? rule.adjustment
        : velocity <= rule.lowVelocity
          ? -rule.adjustment
          : 0;
    result.reason = `Trailing ${rule.lookbackDays}-day shipped velocity ${velocity.toFixed(2)} units/day`;
  } else {
    const eligible =
      rule.strategy === "Featured offer"
        ? offers.filter((o) => o.featured)
        : offers;
    if (!eligible.length) {
      if (
        !rule.increaseWithoutCompetition ||
        rule.strategy === "Featured offer"
      )
        return reject("No eligible competitor offer; price paused");
      desired += rule.adjustment;
      result.reason = "Cautious increase with no eligible competitor";
    } else {
      const landed = Math.min(
        ...eligible.map((o) =>
          safeMoney(integral(o.price) + integral(o.shipping)),
        ),
      );
      desired =
        landed -
        ownShipping -
        (rule.strategy === "Undercut lowest" ? rule.adjustment : 0);
      result.reason = `${rule.strategy}; compare landed offer ${landed} minor units`;
    }
  }
  result.after = Math.min(rule.maxPrice, Math.max(floor, desired));
  result.profit = profitAt(result.after, cost, model);
  if (
    integral(Math.abs(result.after - product.price)) * 10000n >
    integral(product.price) * integral(rule.maxMoveBps)
  )
    return reject("Maximum permitted price movement exceeded");
  if (result.after === product.price) return reject("No price change needed");
  return result;
}
