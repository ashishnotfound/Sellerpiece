import type {
  AutomationState,
  CostModel,
  Proposal,
  Scope,
} from "./automation-types";
import type { Product, Workspace } from "./types";
import { integral, safeMoney } from "./cashflow";
import { dateInSellerZone } from "./seller-calendar";
import { contribution } from "./repricer-financial";
import { inputIntegrity, recoveryEvidence } from "./repricer-integrity";
import {
  effectiveBounds,
  latestObservation,
  velocityAt,
  sellerDate,
} from "./repricer-profiles";
const ceil = (n: bigint, d: bigint) => (n + d - 1n) / d;
export function percentageCostBps(
  model: Pick<CostModel, "feeBps" | "taxBps" | "taxTreatment">,
) {
  return (
    model.feeBps +
    (model.taxTreatment === "GST inclusive"
      ? safeMoney(
          ceil(
            integral(model.taxBps) * 10000n,
            10000n + integral(model.taxBps),
          ),
        )
      : model.taxBps)
  );
}
export function priceDeductions(price: number, model: CostModel) {
  const p = integral(price);
  const fees = safeMoney(ceil(p * integral(model.feeBps), 10000n));
  const tax = safeMoney(
    ceil(
      p * integral(model.taxBps),
      model.taxTreatment === "GST inclusive"
        ? 10000n + integral(model.taxBps)
        : 10000n,
    ),
  );
  return { fees, tax };
}
export function profitAt(price: number, cost: number, model: CostModel) {
  const p = integral(price);
  const gst =
    model.taxTreatment === "GST inclusive"
      ? priceDeductions(price, model)
      : undefined;
  return safeMoney(
    p -
      integral(cost) -
      integral(model.fixedFee) -
      integral(model.shipping) -
      integral(model.packaging) -
      integral(model.returns) -
      integral(model.advertising) -
      (gst
        ? integral(gst.fees) + integral(gst.tax)
        : ceil(p * integral(model.feeBps + model.taxBps), 10000n) +
          (model.feeBps > 0 && model.taxBps > 0 ? 1n : 0n)),
  );
}
export function costAt(workspace: Workspace, product: Product, now: string) {
  const date = dateInSellerZone(workspace.preferences.timezone, now);
  return (
    [...(workspace.costPeriods ?? [])]
      .filter(
        (c) =>
          c.productId === product.id &&
          c.currency === product.currency &&
          c.date <= date,
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.cost ?? product.cost
  );
}
export function minimumPrice(
  cost: number,
  model: CostModel,
  minProfit: number,
  marginBps: number,
) {
  if (percentageCostBps(model) + marginBps >= 10000)
    throw new Error("Profit floor is impossible with these percentage costs");
  const rate = integral(percentageCostBps(model));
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
export function selectRule(
  product: Product,
  state: AutomationState,
  includePaused = false,
) {
  const assignment = state.assignments.find((a) => a.productId === product.id);
  if (
    !assignment ||
    ((!assignment.enabled || assignment.enrolled === false) && !includePaused)
  )
    return undefined;
  const specificity = { All: 0, Category: 1, Group: 2, ASIN: 3, SKU: 4 };
  return state.rules
    .filter(
      (r) =>
        (r.enabled || includePaused) &&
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
  const reject = (reason: string, code?: string) => {
    const key =
      code ??
      (/Protected/.test(reason)
        ? "protected"
        : /disabled|read-only|No eligible enabled|schedule|Cooldown|Daily|Global|Initial price/.test(
              reason,
            )
          ? "paused"
          : /No safe price|floor|maximum boundary/.test(reason)
            ? "bounds"
            : /cost|COGS|financial|fee/i.test(reason)
              ? "costs"
              : "evidence");
    const status = (
      {
        protected: "Protected",
        paused: "Paused",
        identity: "Held: Invalid Competitor Identity",
        costs: "Held: Missing Costs",
        staleCosts: "Held: Stale Financial Data",
        bounds: "Held: Conflicting Price Bounds",
        evidence: "Held: Insufficient Competitive Evidence",
      } as Record<string, string>
    )[key];
    return {
      ...result,
      reason,
      rejection: reason,
      decision: {
        ...result.decision,
        status,
        code: key,
        assumptions: [reason],
      },
    };
  };
  if (state.repricer.emergencyStop) return reject("Emergency stop is active");
  if (!state.repricer.enabled || state.repricer.mode === "Read only")
    return reject("Repricer is disabled or read-only");
  if (isProtected(product, state))
    return reject("Protected listing: price changes are prohibited");
  if (!rule) {
    const integrity = inputIntegrity(
      workspace,
      product,
      state.models.find((m) => m.productId === product.id),
      latestObservation(state, product.id),
      now,
    );
    if (integrity?.code === "identity")
      return reject(integrity.reasons.join("; "), "identity");
    return reject("No eligible enabled rule assigned");
  }
  if (
    ["Maximize profit", "Maximize sales", "Liquidation"].includes(
      rule.strategy,
    ) &&
    !state.assignments.find((a) => a.productId === product.id)?.initialPrice
  )
    return reject(
      "Initial price reference missing; re-enable the product to capture its safety envelope",
    );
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
  const observation = latestObservation(state, product.id);
  result.decision = {
    status: "Held",
    code: "pending",
    assumptions: [],
    observationId: observation?.id,
    modelRevision: model?.financial?.revision,
    feeVersion: model?.financial?.feeVersion,
    verifiedAt: model?.financial?.verifiedAt,
    validUntil: model?.financial?.validUntil,
  };
  const integrity = inputIntegrity(workspace, product, model, observation, now);
  if (integrity) return reject(integrity.reasons.join("; "), integrity.code);
  if (!model || cost <= 0)
    return reject("Missing or stale cost/fee assumptions");
  let floor: number, ceiling: number;
  try {
    const bounds = effectiveBounds(workspace, product, rule, now);
    floor = bounds.min;
    ceiling = bounds.max;
    result.decision = {
      status: "Recommended",
      code: "recommended",
      assumptions: ["Modeled contribution, not guaranteed realized net profit"],
      observationId: observation!.id,
      observedAt: observation!.observedAt,
      coverage: observation!.quality?.coverage,
      strategy: rule.strategy,
      binding: observation!.binding,
      modelRevision: model!.financial!.revision,
      feeVersion: model!.financial!.feeVersion,
      verifiedAt: model!.financial!.verifiedAt,
      validUntil: model!.financial!.validUntil,
      minimum: floor,
      maximum: ceiling,
      limits: bounds.limits,
    };
  } catch (error) {
    return reject((error as Error).message);
  }
  result.floor = floor;
  if (floor > ceiling)
    return reject("Profit safety floor exceeds maximum price");
  if (!observation || !fresh(observation.observedAt, now, rule.staleMinutes))
    return reject("Stale or missing competitor data");
  if (observation.pendingUpdate)
    return reject("Pending Amazon price update; pause until reconciled");
  if (observation.suppressed)
    return reject("Suppressed listing; review Amazon pricing warnings");
  if (
    ["Maximize profit", "Maximize sales", "Featured offer"].includes(
      rule.strategy,
    ) &&
    observation.quality?.eligibility !== "Eligible"
  )
    return reject(
      "Featured Offer eligibility is unknown or ineligible; refresh authorized evidence",
    );
  const ownShipping =
    observation.ownLanded - (observation.ownPrice ?? product.price);
  if (ownShipping < 0) return reject("Invalid own landed price");
  if (observation.source === "Amazon" && observation.ownPrice !== product.price)
    return reject(
      "Observed own price differs from current catalog price; synchronize listing data before repricing",
    );
  const offers = observation.offers.filter(
    (o) =>
      o.sellerId !== observation.binding?.sellerId &&
      o.condition === "New" &&
      (!["Maximize profit", "Maximize sales", "Featured offer"].includes(
        rule.strategy,
      ) ||
        o.eligible === true) &&
      (rule.fulfillment === "Any" || o.fulfillment === rule.fulfillment) &&
      (!rule.sameFulfillment ||
        (observation.ownFulfillment !== undefined &&
          o.fulfillment ===
            (observation.ownFulfillment === "FBA" ? "FBA" : "FBM"))) &&
      (!rule.minSellerRating ||
        (o.sellerRating !== undefined &&
          o.sellerRating >= rule.minSellerRating)),
  );
  let desired = product.price;
  const core = ["Maximize profit", "Maximize sales", "Liquidation"].includes(
    rule.strategy,
  );
  if (core) {
    const velocity =
      rule.strategy === "Liquidation" || !observation.offers.length
        ? velocityAt(workspace, product, now, rule.lookbackDays)
        : 0;
    const assignment = state.assignments.find(
      (a) => a.productId === product.id,
    );
    const lastIncrease = state.executions
      .filter(
        (e) =>
          e.module === "repricer" &&
          e.entityId === product.id &&
          e.status === "Applied (simulation)" &&
          e.after !== undefined &&
          e.before !== undefined &&
          e.after > e.before,
      )
      .reduce<string | undefined>(
        (last, e) => (!last || e.createdAt > last ? e.createdAt : last),
        undefined,
      );
    const progress = Math.max(
      0,
      Math.min(1, (product.price - floor) / Math.max(1, ceiling - floor)),
    );
    const increaseInterval =
      (rule.increaseIntervalMinutes ?? rule.cooldownMinutes) *
      (1 + progress * 4);
    const adjustment = rule.adjustment;
    function upwardTest() {
      if (
        lastIncrease &&
        Date.parse(now) - Date.parse(lastIncrease) < increaseInterval * 60000
      )
        return false;
      desired += Math.max(1, Math.floor(adjustment / (1 + progress * 4)));
      return true;
    }
    if (rule.strategy === "Liquidation") {
      if (
        !rule.liquidationDate ||
        rule.liquidationDate <= sellerDate(workspace, now)
      )
        return reject("Liquidation target date must be in the future");
      const remaining = product.stock - (rule.targetStock ?? 0);
      if (remaining <= 0)
        return reject("Liquidation stock target reached; hold price");
      const days = Math.max(
        1,
        Math.ceil(
          (Date.parse(rule.liquidationDate + "T00:00:00Z") -
            Date.parse(sellerDate(workspace, now) + "T00:00:00Z")) /
            86400000,
        ),
      );
      const required = remaining / days;
      if (velocity >= required)
        return reject("Liquidation sell-through is on target; hold price");
      desired -= Math.max(
        1,
        Math.min(rule.adjustment, Math.ceil((product.price - floor) / days)),
      );
      result.reason = `Liquidation: ${remaining} units in ${days} days; required ${required.toFixed(2)}/day, observed ${velocity.toFixed(2)}/day`;
    } else if (!observation.offers.length) {
      if (!recoveryEvidence(observation, now, rule.staleMinutes))
        return reject(
          "Incomplete competition coverage; independent no-competition evidence required",
        );
      const baseline = assignment?.baselineVelocity;
      if (baseline === undefined || baseline <= 0 || velocity <= 0)
        return reject(
          "Insufficient sales-velocity evidence for single-seller testing",
        );
      if (velocity >= Math.max(rule.highVelocity, baseline * 1.1)) {
        if (!rule.increaseWithoutCompetition)
          return reject(
            "Single-seller upward testing is disabled in this profile",
          );
        if (!upwardTest())
          return reject("Scheduled increase interval is active");
      } else if (velocity <= baseline * 0.8) desired -= rule.adjustment;
      else return reject("Single-seller velocity is stable; hold price");
      result.reason = `Single-seller velocity ${velocity.toFixed(2)}/day vs baseline ${baseline.toFixed(2)}/day; no competitors inferred`;
    } else {
      if (!offers.length)
        return reject("No eligible competitor offers; price paused");
      const featured = offers.filter((o) => o.featured);
      const competitive =
        Math.min(
          ...(featured.length ? featured : offers).map((o) =>
            safeMoney(integral(o.price) + integral(o.shipping)),
          ),
        ) - ownShipping;
      if (rule.strategy === "Maximize profit") {
        if (observation.ownFeatured === null)
          return reject(
            "Featured Offer ownership is unavailable; profit strategy paused",
          );
        if (observation.ownFeatured) {
          if (!upwardTest())
            return reject("Scheduled increase interval is active");
          result.reason =
            "Maximize profit: observed Featured Offer winner; cautious shrinking upward test";
        } else {
          desired = Math.max(
            product.price - rule.adjustment,
            Math.min(product.price - 1, competitive - rule.adjustment),
          );
          result.reason =
            "Maximize profit: Featured Offer lost; competitive downward step";
        }
      } else {
        if (!featured.length && !observation.ownFeatured)
          return reject(
            "Featured Offer price is unavailable; sales strategy paused",
          );
        desired =
          observation.ownFeatured && !featured.length
            ? product.price
            : competitive;
        result.reason =
          "Maximize sales: follow the observed Featured Offer, without ceiling testing";
      }
    }
  } else if (rule.strategy === "Sales velocity") {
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
        observation.offers.length ||
        !recoveryEvidence(observation, now, rule.staleMinutes)
      )
        return reject(
          "No eligible offers: filtered or incomplete evidence is not proof of no competition",
        );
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
  result.after = Math.min(ceiling, Math.max(floor, desired));
  if (
    core &&
    result.after >= floor &&
    result.after <= ceiling &&
    product.price >= floor &&
    product.price <= ceiling &&
    integral(Math.abs(result.after - product.price)) * 10000n <=
      integral(product.price) * integral(rule.deadbandBps ?? 0)
  )
    return reject("Competitive price is within deadband; hold price");
  const economics = contribution(result.after, model.financial!);
  result.decision!.contribution = economics;
  result.profit = economics.profit;
  if (
    economics.profit < rule.minProfit ||
    integral(economics.profit) * 10000n <
      integral(economics.revenue) * integral(rule.marginBps)
  )
    return reject(
      "Candidate fee tier violates contribution profit or margin; review price bounds",
      "bounds",
    );
  if (
    integral(Math.abs(result.after - product.price)) * 10000n >
    integral(product.price) * integral(rule.maxMoveBps)
  )
    return reject("Maximum permitted price movement exceeded");
  if (result.after === product.price) return reject("No price change needed");
  return result;
}
