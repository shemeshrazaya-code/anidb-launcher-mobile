import { belongs, screenItems, screenUrl } from '../screen-catalog';
import { parseSources, serializeSources } from '../sources-share';
import { supports } from '../../types/source';

const movie = {id:'tt1160419', name:'Dune', type:'movie', imdbRating:'8.0', released:'2021-10-22T00:00:00Z'};
it('separates providers, skips broken entries and duplicates, and keeps the date', () => {
  const items = screenItems({metas:[movie, movie, {...movie,id:'bad'}, {...movie,id:'tt1234567',genres:['Adult']}]},'movie');
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({aid:-2001160419, startDate:'2021-10-22',rating:8});
  expect(belongs(items[0], 'anime')).toBe(false);
  expect(belongs(items[0], 'movie')).toBe(true);
  expect(screenItems({metas:[movie]},'series')).toEqual([]);
  expect(screenItems({metas:[{...movie,type:'series'}]},'series')[0].aid).toBe(-3001160419);
});
it('encodes searches and requests TV categories', () => {
  expect(screenUrl('series','Cartoons','')).toContain('series/top/genre=Animation.json');
  expect(screenUrl('series','Comedy & sitcoms','')).toContain('genre=Comedy.json');
  expect(screenUrl('movie','Popular','A & B')).toContain('movie/top/search=A%20%26%20B.json');
});
it('preserves scope across imports and keeps legacy links in anime', () => {
  const old = {name:'Old',searchUrlTemplate:'https://example.org/search?&q={query}'};
  expect(supports(old,true)).toBe(false);
  expect(supports(old,false)).toBe(true);
  const [source] = parseSources(serializeSources([{...old,scope:'screen'}]));
  expect(supports(source,true)).toBe(true);
  expect(supports(source,false)).toBe(false);
  expect(supports({...source,scope:'all'},false)).toBe(true);
});
