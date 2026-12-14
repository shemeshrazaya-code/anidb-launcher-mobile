const DAY_MS = 86_400_000;

/** AniList FuzzyDateInt (YYYYMMDD) for a local calendar date. */
export function toFuzzyDate(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** FuzzyDateInt for `offsetDays` from `nowMs`, using the local calendar. */
export function fuzzyDateOffset(offsetDays: number, nowMs = Date.now()): number {
  return toFuzzyDate(new Date(nowMs + offsetDays * DAY_MS));
}
