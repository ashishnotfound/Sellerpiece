import type {
  AutomationState,
  CostModel,
  PriceFormula,
  RepricingRule,
} from "./automation-types";
import type { Product, Workspace } from "./types";
import { integral, safeMoney } from "./cashflow";
import { costAt, minimumPrice, profitAt } from "./repricer";
import { contribution, financialFloor } from "./repricer-financial";
import { inputIntegrity } from "./repricer-integrity";
import { dateInSellerZone } from "./seller-calendar";
export function latestObservation(state: AutomationState, productId: string) {
  return state.observations
    .filter((o) => o.productId === productId)
    .reduce<AutomationState["observations"][number] | undefined>(
      (latest, o) => {
        const at = Date.parse(o.observedAt),
          previous = latest ? Date.parse(latest.observedAt) : NaN;
        return !latest ||
          (Number.isFinite(at) &&
            (!Number.isFinite(previous) ||
              at > previous ||
              (at === previous && o.id > latest.id)))
          ? o
          : latest;
      },
      undefined,
    );
}
export function sellerDate(workspace: Workspace, now: string) {
  return dateInSellerZone(workspace.preferences.timezone, now);
}
export function velocityAt(
  workspace: Workspace,
  product: Product,
  now: string,
  days: number,
) {
  const end = sellerDate(workspace, now),
    start = new Date(Date.parse(end + "T00:00:00Z") - (days - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
  const units = workspace.orders
    .filter(
      (o) =>
        o.productId === product.id &&
        o.marketplace === product.marketplace &&
        o.currency === product.currency &&
        o.status === "Shipped" &&
        o.date >= start &&
        o.date <= end,
    )
    .reduce((sum, o) => sum + integral(o.units), 0n);
  return safeMoney(units) / days;
}
export function formulaPrice(
  formula: PriceFormula | undefined,
  cost: number,
  model: CostModel,
  manual: number,
) {
  if (!formula || formula.kind === "Manual") return manual;
  if (formula.kind === "Margin")
    return model.financial
      ? financialFloor(model.financial, 0, formula.value)
      : minimumPrice(cost, model, 0, formula.value);
  if (formula.kind === "ROI")
    return model.financial
      ? financialFloor(
          model.financial,
          safeMoney(
            (integral(cost) * integral(formula.value) + 9999n) / 10000n,
          ),
          0,
        )
      : minimumPrice(
          cost,
          model,
          safeMoney(
            (integral(cost) * integral(formula.value) + 9999n) / 10000n,
          ),
          0,
        );
  return safeMoney(
    (integral(cost) * (10000n + integral(formula.value)) + 9999n) / 10000n,
  );
}
export function effectiveBounds(
  workspace: Workspace,
  product: Product,
  rule: RepricingRule,
  now: string,
) {
  const state = workspace.automation!,
    a = state.assignments.find((a) => a.productId === product.id),
    model = state.models.find(
      (m) => m.productId === product.id && m.currency === product.currency,
    );
  if (!model) throw new Error("Missing cost/fee assumptions");
  const cost = costAt(workspace, product, now);
  if (cost <= 0) throw new Error("Missing COGS");
  const integrity = inputIntegrity(
    workspace,
    product,
    model,
    latestObservation(state, product.id),
    now,
  );
  if (integrity) throw new Error(integrity.reasons.join("; "));
  const profitFloor = financialFloor(
    model.financial!,
    rule.minProfit,
    rule.marginBps,
  );
  const profileMin =
      a?.minPrice ?? formulaPrice(rule.minFormula, cost, model, rule.minPrice),
    profileMax =
      a?.maxPrice ?? formulaPrice(rule.maxFormula, cost, model, rule.maxPrice);
  const limits: { label: string; min?: number; max?: number }[] = [
    { label: "Supported monetary range", max: 100000000000 },
    {
      label:
        a?.minPrice !== undefined
          ? "Product minimum override"
          : "Profile minimum",
      min: a?.minPrice ?? profileMin,
    },
    { label: "Profit / margin safeguard", min: profitFloor },
    {
      label:
        a?.maxPrice !== undefined
          ? "Product maximum override"
          : "Profile maximum",
      max: a?.maxPrice ?? profileMax,
    },
  ];
  if (rule.respectSellerCentral !== false && a)
    limits.push({
      label: "Configured Seller Central bounds",
      min: a.sellerCentralMin,
      max: a.sellerCentralMax,
    });
  if (a?.initialPrice)
    limits.push({
      label: "Initial price ±50% envelope",
      min: Math.ceil(a.initialPrice * 0.5),
      max: Math.floor(a.initialPrice * 1.5),
    });
  const o = latestObservation(state, product.id);
  const shipping = o ? o.ownLanded - (o.ownPrice ?? product.price) : 0;
  if (shipping < 0) throw new Error("Invalid own landed price");
  if (o?.competitiveThreshold !== undefined)
    limits.push({
      label: "Amazon competitive threshold",
      max: o.competitiveThreshold - shipping,
    });
  // Official articles disagree (25% vs 50%). Use the stricter published cap.
  if (o?.medianPrice90d !== undefined)
    limits.push({
      label: "90-day median +25% ceiling",
      max: safeMoney((integral(o.medianPrice90d) * 125n) / 100n),
    });
  let min = Math.max(...limits.map((l) => l.min ?? 0));
  const max = Math.min(...limits.map((l) => l.max ?? Number.MAX_SAFE_INTEGER));
  if (min > max) {
    const floorSource = limits
      .filter((l) => l.min === min)
      .map((l) => l.label)
      .join(" / ");
    const ceilingSource = limits
      .filter((l) => l.max === max)
      .map((l) => l.label)
      .join(" / ");
    throw new Error(
      `No safe price: minimum floor ${(min / 100).toFixed(2)} ${product.currency} from ${floorSource} exceeds maximum ${(max / 100).toFixed(2)} ${product.currency} from ${ceilingSource}`,
    );
  }
  const atMinimum = contribution(min, model.financial!);
  const minimumSafe =
    atMinimum.profit >= rule.minProfit &&
    integral(atMinimum.profit) * 10000n >=
      integral(atMinimum.revenue) * integral(rule.marginBps);
  const tierFloor = minimumSafe
    ? min
    : financialFloor(
        model.financial!,
        rule.minProfit,
        rule.marginBps,
        max,
        min,
      );
  if (tierFloor > min)
    limits.push({
      label: "Applicable fee tier contribution safeguard",
      min: tierFloor,
    });
  min = tierFloor;
  return {
    min,
    max,
    cost,
    model,
    profitFloor,
    profileMin,
    profileMax,
    limits,
    profit: model.financial
      ? contribution(min, model.financial).profit
      : profitAt(min, cost, model),
  };
}
export function ownership24h(
  state: AutomationState,
  productId: string,
  now: string,
  staleMinutes: number,
) {
  const end = Date.parse(now),
    start = end - 86400000;
  const rows = state.observations
    .filter((o) => o.productId === productId && Date.parse(o.observedAt) <= end)
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  let covered = 0,
    won = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.ownFeatured === null) continue;
    const from = Math.max(start, Date.parse(row.observedAt)),
      to = Math.min(
        end,
        i + 1 < rows.length ? Date.parse(rows[i + 1].observedAt) : end,
        Date.parse(row.observedAt) + staleMinutes * 60000,
      );
    const duration = Math.max(0, to - from);
    covered += duration;
    if (row.ownFeatured) won += duration;
  }
  return {
    coverage: covered / 86400000,
    share: covered >= 86400000 * 0.8 ? (won / covered) * 100 : null,
  };
}
