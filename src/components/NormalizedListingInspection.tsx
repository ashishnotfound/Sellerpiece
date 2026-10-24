import { useEffect, useState } from "react";
import { request } from "../api";
import type { Product } from "../domain/types";
import type { Decision } from "../domain/repricer";
import { RepricerDecisionExplanation } from "./RepricerDecisionExplanation";

export function NormalizedListingInspection({
  id,
  approvalRequired,
}: {
  id: string;
  approvalRequired: boolean;
}) {
  const [data, setData] = useState<{
    product: Product;
    decision: Decision;
    generation: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setData(null);
    setError("");
    void request<NonNullable<typeof data>>(
      `/api/live/automation/v3/listings/${encodeURIComponent(id)}`,
    )
      .then((result) => {
        if (current) setData(result);
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [id, attempt]);
  return (
    <section aria-label="Current listing inspection">
      {error ? (
        <p role="alert">
          {error}{" "}
          <button onClick={() => setAttempt((n) => n + 1)}>
            Retry inspection
          </button>
        </p>
      ) : data ? (
        <>
          <p>
            Current listing · {data.product.sku} · revision {data.generation}
          </p>
          <RepricerDecisionExplanation
            decision={data.decision}
            currency={data.product.currency}
            approvalRequired={approvalRequired}
          />
        </>
      ) : (
        <p role="status">Checking current listing and safety evidence…</p>
      )}
    </section>
  );
}
