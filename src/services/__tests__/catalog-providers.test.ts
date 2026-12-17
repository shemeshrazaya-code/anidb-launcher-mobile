import {fromJikan, fromKitsu, uniqueCatalog} from '../catalog-providers';
const kitsu = {
  id:'42', attributes:{canonicalTitle:'Example',nsfw:false,averageRating:'86.0',startDate:'2027-01-04',subtype:'TV',
    titles:{en:'Example',ja_jp:'別'}, posterImage:{large:'https://example.org/cover.jpg'}},
  relationships:{mappings:{data:[{id:'a',type:'mappings'}]}},
};
it('uses exact Kitsu-to-AniList relation and preserves provider metadata', () => {
  expect(fromKitsu(kitsu,[{id:'a',type:'mappings',attributes:{externalSite:'anilist/anime',externalId:'20001'}}]))
    .toMatchObject({aid:20001,catalogProvider:'Kitsu',rating:8.6,startDate:'2027-01-04',altTitles:['別']});
});
it('does not apply mappings from another title or collide across catalogs', () => {
  const item=fromKitsu(kitsu,[{id:'other',type:'mappings',attributes:{externalSite:'anilist/anime',externalId:'20001'}}])!;
  const mal=fromJikan({mal_id:42,title:'Example',rating:'PG-13'})!;
  expect(item.aid).toBe(-42);
  expect(mal.aid).not.toBe(item.aid);
  expect(uniqueCatalog([item,item,mal,null])).toHaveLength(2);
});
it('filters explicit or unknown Kitsu safety classifications and explicit MAL entries', () => {
  expect(fromKitsu({...kitsu,attributes:{...kitsu.attributes,nsfw:true}},[])).toBeNull();
  expect(fromKitsu({...kitsu,attributes:{...kitsu.attributes,nsfw:undefined}},[])).toBeNull();
  expect(fromJikan({mal_id:42,title:'Example',rating:'Rx - Hentai'})).toBeNull();
  expect(fromJikan({mal_id:42,title:'Example',explicit_genres:[{name:'Erotica'}]})).toBeNull();
});
it('does not estimate episode times from incomplete provider metadata', () => {
  const item=fromJikan({mal_id:42,title:'Example',aired:{from:'2027-01-06T00:00:00+00:00'},score:7})!;
  expect(item.startDate).toBe('2027-01-06');
  expect(item.nextAiringAt).toBeUndefined();
});
