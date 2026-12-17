import type { AnimeDetail } from '@/src/types/anime';
import { discover, type ViewName } from '../discovery';

const show = (aid: number, data: Partial<AnimeDetail> = {}) => ({
  aid, title: 'Show ' + aid, startDate: '2025-04-01', type: 'TV', ...data,
} as AnimeDetail);
const row = (...items: AnimeDetail[]) => ({fetchedAt: 0, items});
const now = Date.UTC(2026, 1, 1);
function choose(view: ViewName, rows: Record<string, ReturnType<typeof row>>, old: AnimeDetail[] = []) {
  const result = discover({rows}, view, [show(50)], [show(51)], now, 97, old);
  return [...result.hero, ...result.shelves.flatMap(s => s.items)];
}
it('deduplicates across recent, hero, MAL mappings and same-year provider titles', () => {
  const picks = choose('Explore', {
    trending: row(show(50), show(1, {malId: 11})),
    airing: row(show(1), show(2)), 'mal-current': row(show(-11, {malId: 11})),
    'kitsu-current': row(show(-2, {title: 'Show: 2'}), show(-3, {title: 'Show 2', startDate: '2009'})),
  });
  expect(picks.map(a => a.aid)).toEqual([1, 2, -3]);
});
it('separates upcoming titles and expires past broadcasts', () => {
  const rows = {upcoming: row(show(2)), new: row(show(1)), 'next-episodes': row(show(3,{nextAiringAt: 12}))};
  expect(choose('New', rows)).toEqual([show(1)]);
  expect(choose('Upcoming', rows)).toEqual([show(2)]);
});
it('mix skips familiar, adult and future entries and prioritizes an entirely new batch', () => {
  const rows = {popular: row(...Array.from({length: 30}, (_, i) => show(i+1)), show(50), show(51),
    show(52, {isAdult: true}), show(53, {startDate: '2027'}))};
  const first = choose('Mix', rows);
  const next = choose('Mix', rows, first);
  expect(new Set([...first, ...next].map(a => a.aid)).size).toBe(26);
  expect([...first,...next].every(a => a.aid <= 30)).toBe(true);
});
it('changes the featured pick even with a tiny pool', () => {
  const rows = {popular: row(show(1), show(2))};
  const first = choose('Mix', rows);
  expect(choose('Mix', rows, first)[0]).not.toEqual(first[0]);
});
