import { AnimeDetail } from '@/src/types/anime';

import { providerRow, uniqueCatalog } from './catalog-providers';
import { fetchUpcomingEpisodes, fetchMediaPage } from './anilist';
import { readCacheJson, writeCacheJson } from './cache-storage';
import {
  HOME_ROW_PAGE_SIZE,
  HomeCache,
  applyFreshRows,
  buildHomeRowVariables,
  homePolicies, DISCOVERY_ROW_POLICIES,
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
  const policies = [...homePolicies(opts.showAdult), ...DISCOVERY_ROW_POLICIES];
  let feed = (await readHomeCache()) ?? { rows: {} };
  const due = rowsDueForRefresh(feed, policies, now, !!opts.force);
  if (due.length === 0) {
    opts.onUpdate?.(feed);
    return { feed, errors: [] };
  }

  const errors: string[] = [];
  let writes = Promise.resolve();
  const previous = feed;
  async function refresh(id: string) {
    if (opts.signal?.cancelled) return;
    const policy = policies.find(p => p.id === id)!;
    try {
      let items: AnimeDetail[];
      if (policy.provider === 'schedule') items = await fetchUpcomingEpisodes(now);
      else if (policy.provider) items = await providerRow(id);
      else {
        const vars = buildHomeRowVariables(id, now);
        if (!vars) throw new Error('Unknown home row');
        items = await fetchMediaPage(vars, HOME_ROW_PAGE_SIZE);
      }
      if (opts.signal?.cancelled) return;
      // Preserve identities from prior provider rows and explicit MAL matches.
      if (policy.provider === 'Kitsu' || policy.provider === 'MyAnimeList') {
        const known = Object.values(feed.rows).flatMap(r => r.items);
        const old = previous.rows[id]?.items ?? [];
        items = uniqueCatalog(items.map(item => {
          const prior = old.find(a => a.catalogId === item.catalogId && a.catalogProvider === item.catalogProvider);
          const linked = item.malId && known.find(a => a.malId === item.malId && a.aid > 0);
          return {...item, aid: prior?.aid ?? (linked ? linked.aid : item.aid)};
        }));
      }
      feed = applyFreshRows(feed, [{id, fetchedAt: Date.now(), items}]);
      opts.onUpdate?.(feed);
      const snapshot = feed;
      writes = writes.then(async () => {
        if (!opts.signal?.cancelled) await writeCacheJson(CACHE_KEY, snapshot);
      }).catch(() => {});
    } catch (e) {
      errors.push(id + ': ' + (e instanceof Error ? e.message : String(e)));
    }
  }
  const groups = [
    due.filter(id => id.startsWith('kitsu-')),
    due.filter(id => id.startsWith('mal-')),
    due.filter(id => !id.startsWith('kitsu-') && !id.startsWith('mal-')),
  ];
  // A slow provider must never prevent another provider from updating.
  await Promise.all(groups.map(async group => {
    for (const id of group) await refresh(id);
  }));
  await writes;
  return {feed, errors};
}
