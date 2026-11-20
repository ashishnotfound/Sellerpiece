/** Rule hours are UTC. The end is exclusive, including across midnight. */
export function withinRepricerWindow(
  now: string,
  startHour: number,
  endHour: number,
) {
  const hour = new Date(now).getUTCHours();
  if (Number.isNaN(hour) || startHour === endHour) return false;
  return startHour < endHour
    ? hour >= startHour && hour < endHour
    : hour >= startHour || hour < endHour;
}
