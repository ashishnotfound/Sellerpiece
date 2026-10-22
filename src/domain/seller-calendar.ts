// Cache immutable formatters, never seller data. Bound the cache for user-selected zones.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function dateInSellerZone(timezone: string, now: string) {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone });
    if (formatters.size >= 16)
      formatters.delete(formatters.keys().next().value!);
    formatters.set(timezone, formatter);
  }
  return formatter.format(new Date(now));
}
