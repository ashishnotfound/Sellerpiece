import { useEffect, useState } from "react";
import { request } from "./api";
import type { AutomationPage } from "./domain/automation-v3";

export function useAutomationHistory<T>(
  enabled: boolean,
  kind: string,
  entity?: string,
) {
  const [items, setItems] = useState<{ id: string; data: T }[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setItems([]);
    setCursor(null);
    setError("");
    if (!enabled) return;
    setBusy(true);
    const query = new URLSearchParams({
      kind,
      limit: "50",
      ...(entity ? { entity } : {}),
    });
    void request<AutomationPage>(`/api/live/automation/v3/history?${query}`)
      .then((page) => {
        if (current) {
          setItems(page.items.map((r) => ({ id: r.id, data: r.data as T })));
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
  }, [enabled, kind, entity, attempt]);
  async function more() {
    if (!cursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({
        kind,
        limit: "50",
        before: cursor,
        ...(entity ? { entity } : {}),
      });
      const page = await request<AutomationPage>(
        `/api/live/automation/v3/history?${query}`,
      );
      setItems((old) => [
        ...old,
        ...page.items
          .filter((r) => !old.some((o) => o.id === r.id))
          .map((r) => ({ id: r.id, data: r.data as T })),
      ]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return {
    rows: items.map((r) => r.data),
    busy,
    error,
    cursor,
    more,
    retry: () => setAttempt((n) => n + 1),
  };
}
