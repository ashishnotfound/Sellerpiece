import { z } from "zod";
import { safeMoney } from "./cashflow";

const money = z.number().int().min(0).max(100000000000);
const text = z.string().trim().min(1).max(200);
export const bindingSchema = z
  .object({
    tenantId: text,
    sellerId: text,
    accountRevision: text,
    productId: text,
    sku: text,
    asin: text,
    marketplaceId: z.enum(["A21TJRUUN4KGV", "ATVPDKIKX0DER"]),
    currency: z.enum(["INR", "USD"]),
    fulfillment: z.enum(["FBA", "FBM", "Easy Ship", "FBM Prime"]),
    inputRevision: z.number().int().positive(),
  })
  .strict();
export type ListingBinding = z.infer<typeof bindingSchema>;
const bandSchema = z
  .object({
    from: money,
    to: money.optional(),
    rateBps: z.number().int().min(0).max(9900),
    fixed: money,
    min: money.optional(),
    max: money.optional(),
    rounding: z.enum(["Ceil", "Floor", "Nearest"]),
  })
  .strict();
export const financialSchema = z
  .object({
    version: z.literal(1),
    revision: z.number().int().positive(),
    feeVersion: text,
    identity: bindingSchema,
    source: z.enum(["Seller reviewed", "Validated source", "Simulation"]),
    reference: text,
    effectiveDate: z.iso.date(),
    verifiedAt: z.iso.datetime({ offset: true }),
    validUntil: z.iso.datetime({ offset: true }),
    maxAgeDays: z.number().int().min(1).max(365),
    required: z.array(text).min(1).max(30),
    components: z
      .array(
        z
          .object({
            id: text,
            state: z.enum(["Known", "Unknown", "Not applicable"]),
            amount: money.optional(),
            effectiveDate: z.iso.date(),
            verifiedAt: z.iso.datetime({ offset: true }),
            reference: text,
            includedIn: text.optional(),
          })
          .strict(),
      )
      .max(40),
    tax: z
      .object({
        treatment: z.enum(["None", "Inclusive", "Exclusive pass-through"]),
        rateBps: z.number().int().min(0).max(9900),
        inputCredit: money,
      })
      .strict(),
    fees: z
      .array(
        z
          .object({
            id: text,
            component: z.enum(["referral", "fixed", "fulfillment", "otherFee"]),
            basis: z.enum(["Item", "Revenue"]),
            bands: z.array(bandSchema).min(1).max(30),
          })
          .strict(),
      )
      .max(12),
  })
  .strict();
export type FinancialModel = z.infer<typeof financialSchema>;
export const requiredComponents = [
  "cogs",
  "packaging",
  "referral",
  "fixed",
  "fulfillment",
  "shipping",
  "tax",
  "returns",
  "advertising",
  "discount",
  "customerShipping",
] as const;
const feeKinds = new Set([
  "referral",
  "fixed",
  "fulfillment",
  "otherFee",
  "tax",
]);
const ordinaryKinds = new Set<string>([...requiredComponents, "otherFee"]);
const ceil = (n: bigint, d: bigint) => (n + d - 1n) / d;

/** Explicit configuration, never a claim that a seller's estimate is an Amazon fee quote. */
export function validateFinancial(
  input: FinancialModel | undefined,
  now: string,
  effectiveToday = now.slice(0, 10),
): string[] {
  if (!input)
    return [
      "Legacy financial model: review required components and provenance",
    ];
  const parsed = financialSchema.safeParse(input);
  if (!parsed.success)
    return [
      "Malformed financial configuration: " + parsed.error.issues[0]?.message,
    ];
  const m = parsed.data,
    issues: string[] = [],
    today = effectiveToday,
    nowMs = Date.parse(now);
  if (!Number.isFinite(nowMs)) return ["Invalid evaluation timestamp"];
  const stale = (effective: string, verified: string) =>
    effective > today ||
    Date.parse(verified) > nowMs ||
    Date.parse(today + "T00:00:00Z") - Date.parse(effective + "T00:00:00Z") >
      m.maxAgeDays * 86400000 ||
    nowMs - Date.parse(verified) > m.maxAgeDays * 86400000;
  if (
    stale(m.effectiveDate, m.verifiedAt) ||
    Date.parse(m.validUntil) <= nowMs ||
    Date.parse(m.validUntil) <= Date.parse(m.verifiedAt)
  )
    issues.push(
      "Stale financial model: verify underlying effective dates and expiry",
    );
  const ids = new Set<string>();
  for (const c of m.components) {
    if (ids.has(c.id)) issues.push("Duplicate cost component: " + c.id);
    ids.add(c.id);
    if (!ordinaryKinds.has(c.id) && !c.id.startsWith("other:"))
      issues.push("Unsupported component: " + c.id);
    if (
      c.state === "Unknown" ||
      (c.state === "Known" && c.amount === undefined)
    )
      issues.push("Missing cost: " + c.id);
    if (
      c.state === "Not applicable" &&
      c.amount !== undefined &&
      c.amount !== 0
    )
      issues.push("Not applicable component has a charge: " + c.id);
    if (stale(c.effectiveDate, c.verifiedAt))
      issues.push("Stale financial input: " + c.id);
    if (
      c.includedIn &&
      (c.includedIn === c.id ||
        !m.components.some(
          (x) => x.id === c.includedIn && x.state === "Known" && !x.includedIn,
        ) ||
        (c.amount ?? 0) !== 0 ||
        c.state !== "Not applicable")
    )
      issues.push("Ambiguous double-counted component: " + c.id);
    if (feeKinds.has(c.id) && (c.amount ?? 0) !== 0)
      issues.push(
        "Fee/tax amounts belong only in the fee schedule or tax model: " + c.id,
      );
  }
  for (const id of new Set([...requiredComponents, ...m.required]))
    if (!ids.has(id)) issues.push("Missing required cost: " + id);
  if (
    m.components.find((c) => c.id === "cogs")?.state !== "Known" ||
    !m.components.find((c) => c.id === "cogs")?.amount
  )
    issues.push("Missing positive verified COGS");
  if ((m.tax.treatment === "None" && m.tax.rateBps) || m.tax.inputCredit > 0)
    issues.push(
      "Unsupported or ambiguous tax/credit treatment: input credit attribution requires separate verification",
    );
  const taxState = m.components.find((c) => c.id === "tax")?.state;
  if ((m.tax.rateBps > 0 || m.tax.inputCredit > 0) && taxState !== "Known")
    issues.push("Tax must be known when tax or credits apply");
  const feeIds = new Set<string>();
  for (const fee of m.fees) {
    if (feeIds.has(fee.id)) issues.push("Duplicate fee: " + fee.id);
    feeIds.add(fee.id);
    if (m.components.find((c) => c.id === fee.component)?.state !== "Known")
      issues.push("Fee component must be known: " + fee.component);
    const bands = fee.bands;
    if (
      bands[0].from !== 0 ||
      bands.at(-1)!.to !== undefined ||
      bands.some(
        (b, i) =>
          (b.to !== undefined && b.to <= b.from) ||
          (b.min ?? 0) > (b.max ?? 100000000000) ||
          (i > 0 && bands[i - 1].to !== b.from),
      )
    )
      issues.push(
        "Fee bands must be ordered, contiguous and cover all prices: " + fee.id,
      );
  }
  for (const c of m.components) {
    if (
      feeKinds.has(c.id) &&
      c.id !== "tax" &&
      c.state === "Known" &&
      !m.fees.some((f) => f.component === c.id)
    )
      issues.push("Missing reviewed fee schedule: " + c.id);
  }
  return [...new Set(issues)];
}

const amount = (m: FinancialModel, id: string) =>
  BigInt(
    m.components.find(
      (c) => c.id === id && c.state === "Known" && !c.includedIn,
    )?.amount ?? 0,
  );
function revenueAt(price: bigint, m: FinancialModel) {
  return price + amount(m, "customerShipping") - amount(m, "discount");
}
function baseCost(m: FinancialModel) {
  return m.components
    .filter(
      (c) =>
        c.state === "Known" &&
        !c.includedIn &&
        !feeKinds.has(c.id) &&
        c.id !== "customerShipping" &&
        c.id !== "discount",
    )
    .reduce((n, c) => n + BigInt(c.amount ?? 0), 0n);
}
function applicable(
  fee: FinancialModel["fees"][number],
  price: bigint,
  revenue: bigint,
) {
  const basis = fee.basis === "Item" ? price : revenue;
  const band = fee.bands.find(
    (b) =>
      basis >= BigInt(b.from) && (b.to === undefined || basis < BigInt(b.to)),
  );
  if (!band) throw new Error("Fee schedule does not cover candidate revenue");
  return { band, basis };
}
function clampFee(
  value: bigint,
  band: FinancialModel["fees"][number]["bands"][number],
  scale = 1n,
) {
  return value < BigInt(band.min ?? 0) * scale
    ? BigInt(band.min ?? 0) * scale
    : band.max !== undefined && value > BigInt(band.max) * scale
      ? BigInt(band.max) * scale
      : value;
}

export function contribution(price: number, m: FinancialModel) {
  if (!Number.isSafeInteger(price) || price < 0)
    throw new Error("Candidate must be integer minor units");
  const p = BigInt(price),
    revenue = revenueAt(p, m);
  if (revenue < 0n) throw new Error("Discount exceeds candidate revenue");
  const feeDetails = m.fees.map((fee) => {
    const { band, basis } = applicable(fee, p, revenue),
      n = basis * BigInt(band.rateBps);
    const variable =
      band.rounding === "Ceil"
        ? ceil(n, 10000n)
        : band.rounding === "Nearest"
          ? (n + 5000n) / 10000n
          : n / 10000n;
    return {
      id: fee.id,
      amount: safeMoney(clampFee(variable + BigInt(band.fixed), band)),
    };
  });
  const fees = feeDetails.reduce((n, f) => n + BigInt(f.amount), 0n);
  const tax =
    m.tax.treatment === "None"
      ? 0n
      : ceil(
          revenue * BigInt(m.tax.rateBps),
          BigInt(
            m.tax.treatment === "Inclusive" ? 10000 + m.tax.rateBps : 10000,
          ),
        );
  const grossRevenue =
    revenue + (m.tax.treatment === "Exclusive pass-through" ? tax : 0n);
  const costs = baseCost(m),
    deductions = costs + fees + tax,
    profit = grossRevenue - deductions;
  return {
    revenue: safeMoney(grossRevenue),
    fees: safeMoney(fees),
    tax: safeMoney(tax),
    costs: safeMoney(costs),
    deductions: safeMoney(deductions),
    profit: safeMoney(profit),
    marginBps:
      grossRevenue > 0n ? safeMoney((profit * 10000n) / grossRevenue) : 0,
    feeDetails,
  };
}

/** Search fixed-band segments with a conservative rational upper bound on rounded fees.
 * Fee jumps can leave unsafe gaps above the first floor: every final target is evaluated again. */
export function financialFloor(
  m: FinancialModel,
  minProfit: number,
  marginBps: number,
  upper = 100000000000,
  minimum = 1,
): number {
  const offset = amount(m, "customerShipping") - amount(m, "discount"),
    lower = Math.max(minimum, 1, safeMoney(-offset) + 1),
    points = new Set<number>([lower, upper + 1]);
  for (const f of m.fees)
    for (const b of f.bands) {
      const boundary = BigInt(b.from) - (f.basis === "Revenue" ? offset : 0n);
      if (boundary > 0n && boundary <= BigInt(upper))
        points.add(safeMoney(boundary));
    }
  const edges = [...points]
    .filter((p) => p >= lower && p <= upper + 1)
    .sort((a, b) => a - b);
  const scale = 10000n * BigInt(10000 + m.tax.rateBps),
    costs = baseCost(m);
  function safe(price: number) {
    const p = BigInt(price),
      rev = revenueAt(p, m);
    if (rev <= 0n) return false;
    let fees = 0n;
    for (const f of m.fees) {
      const { band, basis } = applicable(f, p, rev);
      let bound =
        basis * BigInt(band.rateBps) * (scale / 10000n) +
        BigInt(band.fixed) * scale;
      if (band.rateBps)
        bound +=
          band.rounding === "Ceil"
            ? scale
            : band.rounding === "Nearest"
              ? scale / 2n
              : 0n;
      fees += clampFee(bound, band, scale);
    }
    const tax =
      m.tax.treatment === "None"
        ? 0n
        : rev *
            BigInt(m.tax.rateBps) *
            (scale /
              BigInt(
                m.tax.treatment === "Inclusive" ? 10000 + m.tax.rateBps : 10000,
              )) +
          (m.tax.rateBps ? scale : 0n);
    const profit =
      (rev - costs) * scale -
      fees -
      (m.tax.treatment === "Exclusive pass-through" ? 0n : tax);
    const grossRevenue =
      rev * scale + (m.tax.treatment === "Exclusive pass-through" ? tax : 0n);
    return (
      profit >= BigInt(minProfit) * scale &&
      profit * 10000n >= grossRevenue * BigInt(marginBps)
    );
  }
  for (let i = 0; i < edges.length - 1; i++) {
    let lo = edges[i],
      hi = edges[i + 1] - 1;
    if (lo > hi) continue;
    const rev = revenueAt(BigInt(lo), m);
    const rate = m.fees.reduce(
      (n, f) => n + applicable(f, BigInt(lo), rev).band.rateBps,
      0,
    );
    const taxRate =
      m.tax.treatment === "None"
        ? 0
        : m.tax.treatment === "Inclusive"
          ? safeMoney(
              ceil(
                BigInt(m.tax.rateBps) * 10000n,
                BigInt(10000 + m.tax.rateBps),
              ),
            )
          : m.tax.rateBps;
    if (rate + taxRate + marginBps >= 10000 || !safe(hi)) continue;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (safe(mid)) hi = mid;
      else lo = mid + 1;
    }
    const exact = contribution(lo, m);
    if (
      exact.profit >= minProfit &&
      BigInt(exact.profit) * 10000n >= BigInt(exact.revenue) * BigInt(marginBps)
    )
      return lo;
  }
  throw new Error(
    "No safe price satisfies contribution profit and margin within the configured bounds",
  );
}
