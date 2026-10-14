import { useState } from "react";
import { useWorkspace } from "../context";
export function RecordImport() {
  const { save, busy } = useWorkspace();
  const [records, setRecords] = useState<unknown>(null),
    [error, setError] = useState(""),
    [name, setName] = useState("");
  return (
    <section className="panel settings-panel">
      <h2>Import your records</h2>
      <p>
        Import your own products, orders, financial events and campaign reports
        as JSON. Amounts use integer minor units (paise or cents). Up to 1,000
        records per batch. Matching record IDs are updated.
      </p>
      <p>
        No Amazon connection or live external action is created by an import.
      </p>
      <details>
        <summary>File format</summary>
        <p>
          Use the existing product, order and campaign fields. Financial events
          omit tenantId and source; the server assigns your workspace and the
          source “manual”.
        </p>
        <pre>
          {'{ "products": [], "orders": [], "events": [], "campaigns": [] }'}
        </pre>
        <p>
          Product fields: id, sku, asin, name, category, color (#RRGGBB),
          marketplace (IN/US), currency (INR/USD), price, cost, stock, inbound,
          leadDays, safetyDays, tags, group. Order fields: id, productId, date
          (YYYY-MM-DD), marketplace, currency, units, sales, status,
          fulfillment, payment. Event fields: id, marketplace, currency, date,
          kind, amount, status, componentKey; productId and orderId are
          optional.
        </p>
      </details>
      <label>
        Records file
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            setError("");
            setRecords(null);
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 250000) {
              setError("Choose a file smaller than 250 KB.");
              return;
            }
            try {
              setRecords(JSON.parse(await file.text()));
              setName(file.name);
            } catch {
              setError("This file is not valid JSON.");
            }
          }}
        />
      </label>
      {records !== null && (
        <p>
          {name} is ready for validation. The entire batch is saved together or
          rejected.
        </p>
      )}
      <button
        className="button primary"
        disabled={busy || records === null}
        onClick={async () => {
          if (await save("imports", records)) {
            setRecords(null);
            setName("");
          }
        }}
      >
        Validate and import records
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
