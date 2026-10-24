import { useAutomationHistory } from "../useAutomationHistory";
import type { Observation } from "../domain/automation-types";
import { DataTable } from "./Shared";
import { money } from "../domain/finance";
import type { Currency } from "../domain/types";
export function ObservationHistory({
  id,
  currency,
}: {
  id: string;
  currency: Currency;
}) {
  const history = useAutomationHistory<Observation>(true, "observations", id);
  return (
    <section
      aria-label="Competitor observation history"
      aria-busy={history.busy}
    >
      <p>
        Recorded offer observations. Historical prices do not replace the
        current catalog price. Ownership share is unavailable from a partial
        history.
      </p>
      {history.busy && <p role="status">Loading observations…</p>}
      {history.error && (
        <p role="alert">
          {history.error}
          <button onClick={history.retry}>Retry observations</button>
        </p>
      )}
      {!history.busy && !history.error && !history.rows.length && (
        <p>No recorded observations.</p>
      )}
      <DataTable
        ariaLabel="Recorded offer observation rows"
        rows={history.rows}
        rowKey={(o) => o.id}
        columns={[
          { key: "time", label: "Observed at", render: (o) => o.observedAt },
          {
            key: "price",
            label: "Observed item price",
            render: (o) =>
              o.ownPrice === undefined
                ? "Unknown"
                : money(o.ownPrice, currency),
          },
          {
            key: "coverage",
            label: "Coverage",
            render: (o) => o.quality?.coverage ?? "Unknown",
          },
          {
            key: "featured",
            label: "Featured Offer",
            render: (o) =>
              o.ownFeatured === null
                ? "Unknown"
                : o.ownFeatured
                  ? "Observed winning"
                  : "Not observed winning",
          },
        ]}
      />
      {history.cursor && (
        <button disabled={history.busy} onClick={() => void history.more()}>
          Load older observations
        </button>
      )}
    </section>
  );
}
