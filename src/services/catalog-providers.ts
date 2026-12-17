import type { AnimeDetail } from '@/src/types/anime';

type Json = Record<string, any>;
type Provider = 'Kitsu' | 'MyAnimeList';
const RANGE = 1_000_000_000;
const cooldown = new Map<Provider, number>();

function positiveId(v: unknown): number | null {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 && n < RANGE ? n : null;
}
function url(v: unknown): string | null {
  return typeof v === 'string' && /^https:\/\//i.test(v) ? v : null;
}
function num(v: unknown): number | null {
  return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}
function date(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
}
function titles(primary: string, values: unknown[]): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === 'string' && !!v.trim()).map(v => v.trim()))].filter(v => v !== primary);
}
function image(v: Json | null | undefined): string | null {
  return url(v?.large) ?? url(v?.medium) ?? url(v?.small) ?? url(v?.original);
}
function desc(v: unknown): string {
  return typeof v === 'string' ? v.replace(/<[^>]+>/g, '').trim() : '';
}
export function externalId(provider: Provider, id: number): number {
  return provider === 'Kitsu' ? -id : -RANGE - id;
}
async function get(provider: Provider, path: string): Promise<Json> {
  if ((cooldown.get(provider) ?? 0) > Date.now()) throw new Error(provider + ' temporarily unavailable');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 9000);
  try {
    const res = await fetch((provider === 'Kitsu' ? 'https://kitsu.io/api/edge' : 'https://api.jikan.moe/v4') + path, {
      signal: abort.signal, headers: {Accept: provider === 'Kitsu' ? 'application/vnd.api+json' : 'application/json'},
    });
    if (!res.ok) {
      const retry = Number(res.headers.get('Retry-After'));
      cooldown.set(provider, Date.now() + Math.max(60_000, Number.isFinite(retry) ? retry * 1000 : 0));
      throw new Error(provider + ' HTTP ' + res.status);
    }
    return await res.json() as Json;
  } finally { clearTimeout(timer); }
}

/** Follow only explicit provider mappings, never fuzzy title matches. */
export function fromKitsu(record: Json, included: Json[]): AnimeDetail | null {
  const id = positiveId(record.id), a = record.attributes;
  if (!id || !a || !a.canonicalTitle || a.nsfw !== false || a.ageRating === 'R18') return null;
  const mappingIds = new Set((record.relationships?.mappings?.data ?? []).map((m: Json) => m.id));
  const mappings = included.filter(m => m.type === 'mappings' && mappingIds.has(m.id));
  const mapped = (site: string) => positiveId(mappings.find(m => m.attributes?.externalSite === site)?.attributes?.externalId);
  const title = String(a.titles?.en || a.canonicalTitle);
  const score = num(a.averageRating);
  return {
    aid: mapped('anilist/anime') ?? externalId('Kitsu', id), catalogProvider: 'Kitsu', catalogId: id,
    malId: mapped('myanimelist/anime'), title, description: desc(a.synopsis || a.description),
    rating: score == null ? null : score / 10, ratingCount: num(a.userCount),
    pictureUrl: image(a.posterImage), bannerUrl: image(a.coverImage),
    type: typeof a.subtype === 'string' ? a.subtype.toUpperCase() : null,
    episodeCount: num(a.episodeCount), duration: num(a.episodeLength),
    genres: null, season: null, startDate: date(a.startDate), isAdult: false,
    altTitles: titles(title, [a.canonicalTitle, ...Object.values(a.titles ?? {}), ...(a.abbreviatedTitles ?? [])]),
  };
}
export function fromJikan(a: Json): AnimeDetail | null {
  const id = positiveId(a.mal_id);
  if (!id || !(a.title_english || a.title) || /^Rx\b/i.test(a.rating ?? '') ||
    [...(a.genres ?? []), ...(a.explicit_genres ?? [])].some((g: Json) => ['hentai', 'erotica'].includes(String(g.name).toLowerCase()))) return null;
  const title = String(a.title_english || a.title);
  return {
    aid: externalId('MyAnimeList', id), catalogProvider: 'MyAnimeList', catalogId: id, malId: id,
    title, description: desc(a.synopsis), rating: num(a.score), ratingCount: num(a.scored_by),
    pictureUrl: url(a.images?.webp?.large_image_url) ?? url(a.images?.jpg?.large_image_url),
    type: typeof a.type === 'string' ? a.type.toUpperCase() : null, episodeCount: num(a.episodes),
    genres: (a.genres ?? []).map((g: Json) => String(g.name)), season: a.season && a.year ? a.season + ' ' + a.year : null,
    startDate: date(a.aired?.from), isAdult: false, altTitles: titles(title, [a.title, a.title_japanese, ...(a.title_synonyms ?? [])]),
  };
}
export function uniqueCatalog(items: (AnimeDetail | null)[]): AnimeDetail[] {
  const seen = new Set<number>();
  return items.filter((a): a is AnimeDetail => !!a && !seen.has(a.aid) && !!seen.add(a.aid));
}
export async function providerRow(id: string): Promise<AnimeDetail[]> {
  const upcoming = id.endsWith('upcoming');
  if (id.startsWith('kitsu-')) {
    const data = await get('Kitsu', '/anime?filter%5Bstatus%5D=' + (upcoming ? 'upcoming' : 'current') +
      '&sort=' + (upcoming ? 'startDate' : '-startDate') + '&page%5Blimit%5D=20&include=mappings');
    if (!Array.isArray(data.data)) throw new Error('Invalid Kitsu response');
    return uniqueCatalog(data.data.map((a: Json) => fromKitsu(a, data.included ?? [])));
  }
  const data = await get('MyAnimeList', '/seasons/' + (upcoming ? 'upcoming' : 'now') + '?sfw&limit=25');
  if (!Array.isArray(data.data)) throw new Error('Invalid MyAnimeList response');
  return uniqueCatalog(data.data.map(fromJikan)).sort((a,b) => upcoming
    ? (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999')
    : (b.startDate ?? '').localeCompare(a.startDate ?? ''));
}
export async function getExternalDetail(aid: number): Promise<AnimeDetail | null> {
  if (aid <= -2 * RANGE) return null;
  if (aid <= -RANGE) {
    const data = await get('MyAnimeList', '/anime/' + (-aid - RANGE));
    return data.data ? fromJikan(data.data) : null;
  }
  const data = await get('Kitsu', '/anime/' + (-aid) + '?include=mappings');
  const converted = data.data ? fromKitsu(data.data, data.included ?? []) : null;
  return converted ? {...converted, aid} : null;
}
