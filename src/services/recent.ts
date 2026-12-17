import type { AnimeDetail } from '@/src/types/anime';
import { readJson, writeJson } from './storage';

const COUNTS = 'episode-counts-v1';
const KEY = 'recent-titles-v1';
export type Recent = { item: AnimeDetail; watched: number };
export async function getRecent(): Promise<Recent[]> {
  const rows = await readJson<Recent[]>(KEY, []);
  return Array.isArray(rows) ? rows.filter(r => r?.item?.aid && Number.isInteger(r.watched)) : [];
}

// Serialize rapid taps and browser launches. Never store source URLs or browsing history here.
let queue = Promise.resolve();
type Counts = Record<string, number>;
export async function getWatched(aid: number) {
  const counts = await readJson<Counts>(COUNTS, {});
  return counts[aid] ?? null;
}
function change(fn: (rows: Recent[], counts: Counts) => Recent[]) {
  const job = queue.then(async () => {
    const counts = await readJson<Counts>(COUNTS, {});
    const next = fn(await getRecent(), counts);
    await writeJson(COUNTS, counts);
    await writeJson(KEY, next.slice(0, 30));
  });
  queue = job.catch(() => {});
  return job;
}
export function remember(item: AnimeDetail, count?: number) {
  return change((rows, counts) => {
    const prior = counts[item.aid] ?? 0;
    const watched = Math.max(0, Math.min(item.episodeCount || 9999, count ?? prior));
    counts[item.aid] = watched;
    return [{ item, watched }, ...rows.filter(r => r.item.aid !== item.aid)];
  });
}
export function forget(aid: number) {
  return change((rows, counts) => {
    delete counts[aid];
    return rows.filter(r => r.item.aid !== aid);
  });
}
