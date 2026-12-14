import { AnimeDetail } from '@/src/types/anime';

import { fetchMediaPage } from './anilist';
import { readCacheJson, writeCacheJson } from './cache-storage';
import {
  HOME_ROW_PAGE_SIZE,
  HomeCache,
  applyFreshRows,
  buildHomeRowVariables,
  homePolicies,
  rowsDueForRefresh,
} from './freshness';

const CACHE_KEY = 'home-feed-v1';

export interface HomeLoadResult {
  feed: HomeCache<AnimeDetail>;
  errors: string[];
}

export async function readHomeCache(): Promise<HomeCache<AnimeDetail> | null> {
  return readCacheJson<HomeCache<AnimeDetail> | null>(CACHE_KEY, null);
}

/**
 * Refresh stale Home rows. Each completed row replaces the previous list
 * for that row; a failed row keeps whatever was cached.
 */
export async function loadHomeFeed(opts: {
  showAdult: boolean;
  force?: boolean;
  now?: number;
  signal?: { cancelled: boolean };
  onUpdate?: (feed: HomeCache<AnimeDetail>) => void;
}): Promise<HomeLoadResult> {
  const now = opts.now ?? Date.now();
  const policies = homePolicies(opts.showAdult);
  let feed = (await readHomeCache()) ?? { rows: {} };
  const due = rowsDueForRefresh(feed, policies, now, !!opts.force);
  if (due.length === 0) {
    opts.onUpdate?.(feed);
    return { feed, errors: [] };
  }

  const errors: string[] = [];
  for (const id of due) {
    if (opts.signal?.cancelled) break;
    const vars = buildHomeRowVariables(id, now);
    if (!vars) {
      errors.push(`Unknown home row: ${id}`);
      continue;
    }
    try {
      const items = await fetchMediaPage(vars, HOME_ROW_PAGE_SIZE);
      if (opts.signal?.cancelled) break;
      feed = applyFreshRows(feed, [{ id, fetchedAt: Date.now(), items }]);
      opts.onUpdate?.(feed);
      try {
        // A failed persist must not look like a failed fetch. The in-memory
        // row is already the replacement list.
        await writeCacheJson(CACHE_KEY, feed);
      } catch {
        // Next launch will refetch this row.
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(msg);
    }
  }
  return { feed, errors };
}
