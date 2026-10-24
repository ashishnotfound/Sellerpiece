import { useEffect, useState } from "react";
import { request } from "../api";
import type { AutomationPage } from "../domain/automation-v3";
import type { Execution } from "../domain/automation-types";
import { DataTable } from "./Shared";

export function AutomationHistory({ entity }: { entity?: string }) {
  const [rows, setRows] = useState<Execution[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setBusy(true);
    setError("");
    setRows([]);
    setCursor(null);
    const query = new URLSearchParams({
      kind: "executions",
      limit: "50",
      ...(entity ? { entity } : {}),
    });
    void request<AutomationPage>(`/api/live/automation/v3/history?${query}`)
      .then((page) => {
        if (current) {
          setRows(page.items.map((r) => r.data as Execution));
          setCursor(page.nextCursor);
        }
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [entity, attempt]);
  async function more() {
    if (busy || !cursor) return;
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({
        kind: "executions",
        limit: "50",
        before: cursor,
        ...(entity ? { entity } : {}),
      });
      const page = await request<AutomationPage>(
        `/api/live/automation/v3/history?${query}`,
      );
      setRows((old) => [
        ...old,
        ...page.items
          .map((r) => r.data as Execution)
          .filter((r) => !old.some((o) => o.id === r.id)),
      ]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Decision history" aria-busy={busy}>
      <p>
        Recorded decisions and historical prices. Current prices appear in
        Products.
      </p>
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => setAttempt((n) => n + 1)}>
            Retry history
          </button>
        </p>
      )}
      {busy && <p role="status">Loading history…</p>}
      {!busy && !error && !rows.length && <p>No recorded decisions.</p>}
      <DataTable
        ariaLabel="Recorded decision rows"
        rows={rows}
        rowKey={(r) => r.id}
        columns={[
          { key: "time", label: "Time", render: (r) => r.createdAt },
          { key: "entity", label: "Listing", render: (r) => r.entityId },
          {
            key: "before",
            label: "Previous price / value",
            render: (r) => r.before ?? "—",
          },
          {
            key: "after",
            label: "Proposed price / value",
            render: (r) => r.after ?? "—",
          },
          { key: "status", label: "Status", render: (r) => r.status },
          { key: "reason", label: "Reason", render: (r) => r.reason },
        ]}
      />
      {cursor && (
        <button disabled={busy} onClick={() => void more()}>
          Load older decisions
        </button>
      )}
    </section>
  );
}
