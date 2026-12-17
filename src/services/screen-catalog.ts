import type { AnimeDetail } from '../types/anime';

export type ScreenKind = 'movie' | 'series';
export type Catalog = 'anime' | 'adult' | ScreenKind;
export function belongs(item: AnimeDetail, catalog: Catalog) {
  return (item.isAdult ? 'adult' : item.screenKind ?? 'anime') === catalog;
}
export function screenUrl(kind: ScreenKind, category: string, query: string) {
  const root = 'https://v3-cinemeta.strem.io/catalog/' + kind + '/';
  if (query.trim()) return root + 'top/search=' + encodeURIComponent(query.trim()) + '.json';
  if (category === 'Popular') return root + 'top.json';
  if (category === 'This year') return root + 'year/year=' + new Date().getFullYear() + '.json';
  const genre = category === 'Cartoons' ? 'Animation' : category === 'Comedy & sitcoms' ? 'Comedy' : category;
  return root + 'top/genre=' + encodeURIComponent(genre) + '.json';
}

const artwork = (v: unknown) => typeof v === 'string' && /^https:\/\//i.test(v) ? v : null;
export function screenItems(data: unknown, kind: ScreenKind): AnimeDetail[] {
  if (!data || typeof data !== 'object' || !('metas' in data) || !Array.isArray(data.metas)) {
    throw new Error('Invalid catalog response');
  }
  const seen = new Set<number>();
  const items: AnimeDetail[] = [];
  for (const m of data.metas) {
    if (!m || m.type !== kind || typeof m.name !== 'string' || !m.name.trim() ||
        typeof m.id !== 'string' || !/^tt\d{7,9}$/.test(m.id) || m.adult || m.isAdult) continue;
    const genres: string[] = Array.isArray(m.genres) ? m.genres.filter((g: unknown) => typeof g === 'string') : [];
    if (genres.some(g => /^(adult|erotica|pornography)$/i.test(g))) continue;
    const id = Number(m.id.slice(2));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const score = Number(m.imdbRating);
    items.push({
      aid: -(kind === 'movie' ? 2_000_000_000 : 3_000_000_000) - id,
      catalogProvider: 'Cinemeta', catalogId: id, screenKind: kind,
      title: m.name.trim(), type: kind === 'movie' ? 'Movie' : 'TV series',
      description: typeof m.description === 'string' ? m.description : '',
      rating: score > 0 && score <= 10 ? score : null, ratingCount: null,
      pictureUrl: artwork(m.poster), bannerUrl: artwork(m.background),
      episodeCount: null, genres, season: null, isAdult: false,
      duration: parseInt(m.runtime, 10) || null, altTitles: null,
      startDate: String(m.released ?? m.releaseInfo ?? m.year ?? '').match(/^\d{4}(-\d{2}-\d{2})?/)?.[0] ?? null,
    });
  }
  return items;
}
