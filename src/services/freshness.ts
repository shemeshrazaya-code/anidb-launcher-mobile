import { fuzzyDateOffset } from './fuzzy-date';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/** Trending and airing move within a few hours. */
export const FAST_ROW_MAX_AGE_MS = 3 * HOUR_MS;
/** The rest of Home is refreshed at least once a day. */
export const DAILY_ROW_MAX_AGE_MS = DAY_MS;

export const HOME_ROW_PAGE_SIZE = 20;
export const HOME_HERO_COUNT = 8;

export interface HomeRowPolicy {
  id: string;
  title: string;
  seeAllCategory?: string;
  provider?: 'Kitsu' | 'MyAnimeList' | 'schedule';
  maxAgeMs: number;
  adult: boolean;
}

export const HOME_ROW_POLICIES: HomeRowPolicy[] = [
  {
    id: 'trending',
    title: 'Trending Now',
    seeAllCategory: 'trending',
    maxAgeMs: FAST_ROW_MAX_AGE_MS,
    adult: false,
  },
  {
    id: 'airing',
    title: 'Airing This Season',
    seeAllCategory: 'currently-airing',
    maxAgeMs: FAST_ROW_MAX_AGE_MS,
    adult: false,
  },
  {
    id: 'new',
    title: 'New This Week',
    seeAllCategory: 'newest',
    maxAgeMs: DAILY_ROW_MAX_AGE_MS,
    adult: false,
  },
  {
    id: 'upcoming',
    title: 'Upcoming',
    seeAllCategory: 'upcoming',
    maxAgeMs: DAILY_ROW_MAX_AGE_MS,
    adult: false,
  },
  {
    id: 'popular',
    title: 'All-Time Popular',
    seeAllCategory: 'top',
    maxAgeMs: DAILY_ROW_MAX_AGE_MS,
    adult: false,
  },
];

/** Supplemental rows are independently cached and visibly attributed. */
export const DISCOVERY_ROW_POLICIES: HomeRowPolicy[] = [
  {id: 'next-episodes', title: 'Next episodes', provider: 'schedule', maxAgeMs: HOUR_MS, adult: false},
  {id: 'premieres', title: 'Premiering soon', maxAgeMs: FAST_ROW_MAX_AGE_MS, adult: false},
  {id: 'kitsu-upcoming', title: 'Upcoming · Kitsu', provider: 'Kitsu', maxAgeMs: FAST_ROW_MAX_AGE_MS, adult: false},
  {id: 'kitsu-current', title: 'Recent premieres · Kitsu', provider: 'Kitsu', maxAgeMs: FAST_ROW_MAX_AGE_MS, adult: false},
  {id: 'mal-upcoming', title: 'Upcoming · MyAnimeList', provider: 'MyAnimeList', maxAgeMs: FAST_ROW_MAX_AGE_MS, adult: false},
  {id: 'mal-current', title: 'This season · MyAnimeList', provider: 'MyAnimeList', maxAgeMs: FAST_ROW_MAX_AGE_MS, adult: false},
];
export const DISCOVERY_POLICIES = [HOME_ROW_POLICIES[0], ...DISCOVERY_ROW_POLICIES.slice(0,2),
  ...HOME_ROW_POLICIES.slice(1,4), ...DISCOVERY_ROW_POLICIES.slice(2), HOME_ROW_POLICIES[4]];

export const ADULT_HOME_ROW_POLICIES: HomeRowPolicy[] = [
  {
    id: 'adult-trending',
    title: 'Trending',
    seeAllCategory: 'hentai',
    maxAgeMs: FAST_ROW_MAX_AGE_MS,
    adult: true,
  },
  {
    id: 'adult-new',
    title: 'New',
    seeAllCategory: 'hentai',
    maxAgeMs: DAILY_ROW_MAX_AGE_MS,
    adult: true,
  },
  {
    id: 'adult-top',
    title: 'Top Rated',
    seeAllCategory: 'hentai',
    maxAgeMs: DAILY_ROW_MAX_AGE_MS,
    adult: true,
  },
];

export function homePolicies(showAdult: boolean): HomeRowPolicy[] {
  return showAdult ? [...HOME_ROW_POLICIES, ...ADULT_HOME_ROW_POLICIES] : [...HOME_ROW_POLICIES];
}

export type AnimeSeason = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';

/** AniList season buckets: Winter Jan–Mar, Spring Apr–Jun, Summer Jul–Sep, Fall Oct–Dec. */
export function currentAnimeSeason(nowMs = Date.now()): { season: AnimeSeason; seasonYear: number } {
  const date = new Date(nowMs);
  const month = date.getMonth();
  const seasonYear = date.getFullYear();
  if (month <= 2) return { season: 'WINTER', seasonYear };
  if (month <= 5) return { season: 'SPRING', seasonYear };
  if (month <= 8) return { season: 'SUMMER', seasonYear };
  return { season: 'FALL', seasonYear };
}

/**
 * GraphQL variables for one Home row. Adult rows set `isAdult: true` so AniList
 * actually returns them (the API hides adult media unless asked). Safe rows
 * set `isAdult: false`.
 */
export function buildHomeRowVariables(
  rowId: string,
  nowMs = Date.now(),
): Record<string, unknown> | null {
  const season = currentAnimeSeason(nowMs);
  switch (rowId) {
    case 'trending':
      return { sort: ['TRENDING_DESC'], isAdult: false };
    case 'airing':
      return {
        sort: ['POPULARITY_DESC'],
        status: 'RELEASING',
        season: season.season,
        seasonYear: season.seasonYear,
        isAdult: false,
      };
    case 'new':
      return {
        sort: ['START_DATE_DESC'],
        statusIn: ['RELEASING', 'FINISHED'],
        startDateGreater: fuzzyDateOffset(-7, nowMs),
        startDateLesser: fuzzyDateOffset(1, nowMs),
        isAdult: false,
      };
    case 'premieres':
      return { sort: ['START_DATE'], status: 'NOT_YET_RELEASED', startDateGreater: fuzzyDateOffset(-1, nowMs),
        startDateLesser: fuzzyDateOffset(31, nowMs), isAdult: false };
    case 'upcoming':
      return { sort: ['POPULARITY_DESC'], status: 'NOT_YET_RELEASED', isAdult: false };
    case 'popular':
      return { sort: ['POPULARITY_DESC'], isAdult: false };
    case 'adult-trending':
      return { sort: ['TRENDING_DESC'], isAdult: true };
    case 'adult-new':
      return {
        sort: ['START_DATE_DESC'],
        statusIn: ['RELEASING', 'FINISHED'],
        // Same null-date guard as Newest Releases: AniList sorts missing
        // start dates first unless startDate_greater is set.
        startDateGreater: 19000101,
        startDateLesser: fuzzyDateOffset(1, nowMs),
        isAdult: true,
      };
    case 'adult-top':
      return { sort: ['SCORE_DESC'], isAdult: true };
    default:
      return null;
  }
}

export interface TimedRow<T> {
  fetchedAt: number;
  items: T[];
}

export interface HomeCache<T = unknown> {
  rows: Record<string, TimedRow<T>>;
}

/** Row ids whose cache is missing or older than their policy. `force` marks every row. */
export function rowsDueForRefresh(
  cache: { rows: Record<string, { fetchedAt: number }> } | null,
  policies: { id: string; maxAgeMs: number }[],
  now: number,
  force = false,
): string[] {
  if (force) return policies.map((policy) => policy.id);
  const due: string[] = [];
  for (const policy of policies) {
    const row = cache?.rows[policy.id];
    if (!row || now - row.fetchedAt >= policy.maxAgeMs) due.push(policy.id);
  }
  return due;
}

/**
 * Replace each updated row outright. Stale ids are not kept and nothing is appended.
 * Rows absent from `updates` stay as they were.
 */
export function applyFreshRows<T>(
  cache: HomeCache<T> | null,
  updates: { id: string; fetchedAt: number; items: T[] }[],
): HomeCache<T> {
  const rows: Record<string, TimedRow<T>> = { ...(cache?.rows ?? {}) };
  for (const update of updates) {
    rows[update.id] = { fetchedAt: update.fetchedAt, items: update.items.slice() };
  }
  return { rows };
}

export function oldestFetchedAt(
  cache: { rows: Record<string, { fetchedAt: number }> } | null,
  ids: string[],
): number | null {
  let oldest: number | null = null;
  for (const id of ids) {
    const fetchedAt = cache?.rows[id]?.fetchedAt;
    if (fetchedAt == null) continue;
    if (oldest == null || fetchedAt < oldest) oldest = fetchedAt;
  }
  return oldest;
}

export function formatUpdatedAgo(fetchedAt: number, now = Date.now()): string {
  const mins = Math.floor((now - fetchedAt) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Short countdown for AniList `nextAiringEpisode.airingAt` (unix seconds). */
export function formatAiringCountdown(airingAtSec: number, nowMs = Date.now()): string | null {
  if (!Number.isFinite(airingAtSec)) return null;
  const delta = airingAtSec * 1000 - nowMs;
  if (delta <= 0) return 'now';
  const minutes = Math.round(delta / 60000);
  if (minutes < 60) return `in ${Math.max(1, minutes)}m`;
  const hours = Math.round(delta / 3_600_000);
  if (hours < 36) return `in ${hours}h`;
  const days = Math.round(delta / 86_400_000);
  return `in ${days}d`;
}
