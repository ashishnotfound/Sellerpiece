import type { Period } from "./periods";

/**
 * Keep the overview chart readable without changing the selected date window.
 * Use the same inclusive UTC day limit as the finance charting layer.
 */
export function overviewGrouping(start: string, end: string): Period {
  const startMs = Date.parse(start + "T00:00:00Z");
  const endMs = Date.parse(end + "T00:00:00Z");
  const days = (endMs - startMs) / 86400000 + 1;
  if (!Number.isInteger(days) || days < 1 || days > 3650)
    throw new Error("Chart date range must be between 1 day and 10 years");
  if (days <= 45) return "Daily";
  if (days <= 240) return "Weekly";
  if (days <= 1080) return "Monthly";
  return "Yearly";
}
