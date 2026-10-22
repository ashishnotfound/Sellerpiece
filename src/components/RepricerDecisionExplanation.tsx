import type { Proposal } from "../domain/automation-types";
import type { Currency } from "../domain/types";
import { money } from "../domain/finance";
export function RepricerDecisionExplanation({
  decision,
  currency,
  approvalRequired,
}: {
  decision: Pick<
    Proposal,
    "before" | "after" | "decision" | "reason" | "rejection"
  >;
  currency: Currency;
  approvalRequired: boolean;
}) {
  const d = decision.decision,
    economics = d?.contribution;
  return (
    <section aria-label="Decision explanation">
      <h3>{d?.status ?? (decision.rejection ? "Held" : "Recommended")}</h3>
      <p>
        Current {money(decision.before, currency)} · Candidate{" "}
        {money(decision.after, currency)}.{" "}
        {decision.rejection ?? decision.reason}
      </p>
      <p>
        {approvalRequired
          ? "Manual approval required."
          : "Recommendations and simulations only."}{" "}
        Amazon price application remains disabled.
      </p>
      {economics && (
        <dl>
          <dt>Estimated total revenue</dt>
          <dd>{money(economics.revenue, currency)}</dd>
          <dt>Estimated deductions, including product costs</dt>
          <dd>{money(economics.deductions, currency)}</dd>
          <dt>Applicable fees / tax</dt>
          <dd>
            {money(economics.fees, currency)} / {money(economics.tax, currency)}
          </dd>
          <dt>Estimated contribution per unit</dt>
          <dd>
            {money(economics.profit, currency)} (
            {(economics.marginBps / 100).toFixed(2)}%)
          </dd>
        </dl>
      )}
      {d && (
        <>
          {d.minimum !== undefined && d.maximum !== undefined && (
            <p>
              Permitted range: {money(d.minimum, currency)} –{" "}
              {money(d.maximum, currency)}.
            </p>
          )}
          <ul>
            {d.limits
              ?.filter((l) => l.min === d.minimum || l.max === d.maximum)
              .map((l) => (
                <li key={l.label}>Binding limit: {l.label}</li>
              ))}
          </ul>
          <p>
            Model revision {d.modelRevision ?? "Unverified"} · Fee schedule{" "}
            {d.feeVersion ?? "Unverified"}. Last verified:{" "}
            {d.verifiedAt ?? "Unknown"}; expires: {d.validUntil ?? "Unknown"}.
          </p>
          <p>
            Strategy: {d.strategy ?? "Unavailable"}. Observation:{" "}
            {d.observationId ?? "Unavailable"}, timestamp{" "}
            {d.observedAt ?? "Unknown"}; coverage {d.coverage ?? "Unknown"}.
            Binding:{" "}
            {d.binding
              ? `${d.binding.sellerId} / ${d.binding.sku} / ${d.binding.asin} / ${d.binding.marketplaceId} / ${d.binding.fulfillment}`
              : "Not validated"}
            .
          </p>
          <ul>
            {d.assumptions.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
