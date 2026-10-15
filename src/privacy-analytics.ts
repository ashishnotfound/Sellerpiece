let enabled = false;
export function configureAnalytics(value: boolean) {
  enabled = value;
}
export function analyticsVisitor() {
  if (!enabled) return null;
  if (
    typeof navigator === "undefined" ||
    navigator.doNotTrack === "1" ||
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl
  )
    return null;
  try {
    if (localStorage.getItem("sellerpiece-analytics-consent") !== "yes")
      return null;
    const stored = JSON.parse(
      localStorage.getItem("sellerpiece-analytics-browser") ?? "null",
    ) as { id: string; createdAt: number } | null;
    if (stored && Date.now() - stored.createdAt < 30 * 86400000)
      return stored.id;
    const id = crypto.randomUUID();
    localStorage.setItem(
      "sellerpiece-analytics-browser",
      JSON.stringify({ id, createdAt: Date.now() }),
    );
    return id;
  } catch {
    return null;
  }
}
export function analyticsSession() {
  if (!analyticsVisitor()) return null;
  try {
    const saved = JSON.parse(
      sessionStorage.getItem("sellerpiece-analytics-session") ?? "null",
    ) as { id: string; last: number } | null;
    const id =
      saved && Date.now() - saved.last < 1800000
        ? saved.id
        : crypto.randomUUID();
    sessionStorage.setItem(
      "sellerpiece-analytics-session",
      JSON.stringify({ id, last: Date.now() }),
    );
    return id;
  } catch {
    return null;
  }
}
