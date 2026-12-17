import type { AnimeDetail as Anime } from '../types/anime';
import { HOME_HERO_COUNT, type HomeCache } from './freshness';

export const views = ['Explore', 'New', 'Upcoming', 'Mix'] as const;
export type ViewName = typeof views[number];
type Shelf = { id: string; title: string; items: Anime[]; seeAllCategory?: string };

function keys(item: Anime) {
  const ids = ['id:' + item.aid];
  if (item.malId) ids.push('mal:' + item.malId);
  const year = item.startDate?.slice(0, 4) || item.season?.match(/\d{4}/)?.[0];
  const title = item.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (year && title) ids.push([year, item.type?.toUpperCase(), title].join(':'));
  return ids;
}

function unique(exclude: Anime[]) {
  const seen = new Set(exclude.flatMap(keys));
  return (item: Anime) => {
    const ids = keys(item);
    const fresh = !ids.some(id => seen.has(id));
    ids.forEach(id => seen.add(id));
    return fresh;
  };
}

// Interleave providers so that small catalogs get space on the first screen.
function weave(lists: Anime[][]) {
  return Array.from({length: Math.max(0, ...lists.map(list => list.length))},
    (_, i) => lists.flatMap(list => list[i] ? [list[i]] : [])).flat();
}

export function discover(feed: HomeCache<Anime> | null, view: ViewName, recent: Anime[],
  favorites: Anime[], now: number, seed: number, previous: Anime[]) {
  const row = (id: string) => (feed?.rows[id]?.items ?? []).filter(item => !item.isAdult);
  const canonical = new Map<string, Anime>();
  for (const id of ['airing', 'new', 'popular', 'trending', 'upcoming', 'premieres', 'next-episodes']) {
    for (const item of row(id)) {
      for (const key of keys(item)) canonical.set(key, item);
    }
  }
  const resolve = (item: Anime) => keys(item).map(key => canonical.get(key)).find(Boolean) ?? item;
  const current = weave([row('airing'), row('mal-current'), row('kitsu-current')]).map(resolve);
  const upcoming = weave([row('upcoming'), row('kitsu-upcoming'), row('mal-upcoming')]).map(resolve);
  const episodes = row('next-episodes').filter(a => (a.nextAiringAt ?? 0) * 1000 > now);
  const premieres = row('premieres');
  const trending = row('trending');
  const fresh = row('new');
  const popular = row('popular');
  const shelves: Shelf[] = [];
  const take = unique(view === 'Explore' ? recent : []);
  const add = (id: string, title: string, list: Anime[], seeAllCategory?: string) => {
    const items = list.filter(take);
    if (items.length) shelves.push({id, title, items, seeAllCategory});
  };
  let hero: Anime[] = [];
  if (view === 'Mix') {
    const today = new Date(now).toISOString().slice(0, 10);
    const pool = weave([current, fresh, popular, trending, episodes])
      .filter(a => !a.startDate || a.startDate <= today)
      .filter(unique([...recent, ...favorites]));
    // Stable during timer ticks. A new shuffle puts the last batch at the back.
    let state = seed >>> 0;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const unseen = unique(previous);
    const first = new Set(pool.filter(unseen));
    const ordered = [...first, ...pool.filter(item => !first.has(item))];
    // Round-robin through genres before offering a second pick from the same one.
    const buckets = new Map<string, Anime[]>();
    for (const item of ordered) {
      const genre = item.genres?.[0] ?? item.type ?? 'Other';
      if (!buckets.has(genre)) buckets.set(genre, []);
      buckets.get(genre)!.push(item);
    }
    const picks = weave([...buckets.values()]).sort((a,b) =>
      Number(first.has(b)) - Number(first.has(a))).slice(0, 13);
    if (picks.length > 1 && picks[0].aid === previous[0]?.aid) {
      [picks[0], picks[1]] = [picks[1], picks[0]];
    }
    hero = picks.slice(0, 1);
    add('mix', 'More to try', picks.slice(1));
    return {hero, shelves, poolSize: pool.length};
  }
  if (view === 'Explore') {
    hero = trending.filter(unique(recent)).slice(0, HOME_HERO_COUNT).filter(take);
  }
  if (view !== 'Upcoming') {
    add('next-episodes', 'Next episodes', episodes);
    add('new', 'New this week', fresh, 'newest');
    add('airing', 'This season', current, 'currently-airing');
  }
  if (view !== 'New') {
    add('premieres', 'Premiering soon', premieres);
    add('upcoming', 'On the horizon', upcoming, 'upcoming');
  }
  if (view === 'Explore') {
    add('trending', 'Trending now', trending, 'trending');
    add('popular', 'All-time favorites', popular, 'top');
  }
  return {hero, shelves, poolSize: 0};
}
