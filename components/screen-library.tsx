import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { readCacheJson, writeCacheJson } from '@/src/services/cache-storage';
import { getRecent } from '@/src/services/recent';
import { belongs, screenItems, screenUrl, type ScreenKind } from '@/src/services/screen-catalog';
import type { AnimeDetail } from '@/src/types/anime';

function open(item: AnimeDetail) {
  router.push({pathname: '/anime/[aid]', params: {aid: String(item.aid), item: JSON.stringify(item)}});
}
export function ScreenLibrary({kind, browse = false}: {kind: ScreenKind; browse?: boolean}) {
  const {width} = useWindowDimensions();
  const columns = width < 370 ? 2 : width >= 720 ? 5 : 3;
  const [category, select] = useState('Popular');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<AnimeDetail[]>([]);
  const [recent, setRecent] = useState<AnimeDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, refresh] = useState(0);
  const term = query.trim();
  const categories = ['Popular', 'This year', ...(kind === 'series' ? ['Cartoons', 'Comedy & sitcoms'] : ['Action', 'Comedy', 'Animation']), 'Drama', 'Thriller', 'Documentary'];
  useFocusEffect(useCallback(() => {
    let active = true;
    getRecent().then(rows => { if (active) setRecent(rows.map(r => r.item).filter(a => belongs(a,kind))); });
    return () => { active = false; };
  }, [kind]));
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setError(false);
    setLoading(true);
    setItems([]);
    const timer = setTimeout(async () => {
      const url = screenUrl(kind, category, term);
      const key = 'screen-' + url;
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        if (!term) {
          const saved = await readCacheJson<AnimeDetail[]>(key, []);
          if (!active) return;
          setItems(saved);
        }
        const response = await fetch(url, {signal: controller.signal});
        if (!response.ok) throw new Error('Catalog unavailable');
        const list = screenItems(await response.json(), kind);
        if (!active) return;
        setItems(list);
        if (!term && list.length) void writeCacheJson(key, list).catch(() => {});
      } catch {
        if (active) setError(true);
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }, term ? 400 : 0);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [category, term, kind, attempt]);
  const history = !browse && !term && category === 'Popular' ? recent : [];
  const results = items.filter(a => !history.some(r => r.aid === a.aid));
  const feature = !browse && !term ? results[0] : undefined;
  return <View style={{flex: 1}}>
    {browse && <View style={s.search}>
      <TextInput style={s.input} placeholderTextColor="#aaa8bd" value={query}
        placeholder={kind === 'movie' ? 'Search movies' : 'Search TV shows'} onChangeText={setQuery}
        autoCorrect={false} returnKeyType="search" />
      {!!query && <Pressable accessibilityLabel="Clear search" onPress={() => setQuery('')} style={s.clear}><Text style={s.title}>×</Text></Pressable>}
    </View>}
    {!term && <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
      {categories.map(c => <Pressable key={c} accessibilityRole="button" accessibilityState={{selected: category === c}}
        style={[s.chip, category === c && s.on]} onPress={() => select(c)}>
        <Text style={[s.label, category === c && {color:'#211540'}]}>{c}</Text>
      </Pressable>)}
    </ScrollView></View>}
    <FlatList key={columns + category + term} numColumns={columns} keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag" contentContainerStyle={{paddingHorizontal: 10, paddingBottom: 28}}
      refreshing={loading && items.length > 0} onRefresh={() => refresh(n => n+1)}
      data={feature ? results.slice(1) : results} keyExtractor={item => String(item.aid)}
      ListHeaderComponent={<>
        {error && <Pressable onPress={() => refresh(n => n+1)}><Text style={s.notice}>Cinemeta couldn’t refresh. Tap to retry.</Text></Pressable>}
        {feature && <Pressable style={s.hero} onPress={() => open(feature)}>
          <Image source={feature.bannerUrl || feature.pictureUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={['transparent','#090815fa']} style={StyleSheet.absoluteFill}/>
          <Text style={s.title} numberOfLines={2}>{feature.title}</Text>
          <Text style={s.meta}>{[feature.startDate?.slice(0,4), feature.rating && '★ '+feature.rating, ...feature.genres?.slice(0,2) ?? []].filter(Boolean).join('  ·  ')}</Text>
          <Text style={s.link}>Watch options  ›</Text>
        </Pressable>}
        {!!history.length && <>
          <Text style={s.heading}>Recently opened</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {history.map(item => <Poster key={item.aid} item={item} width={116}/>)}
          </ScrollView>
        </>}
        {loading && !items.length && <ActivityIndicator style={{margin: 28}} color="#c3abff"/>}
        {!loading && !error && !items.length && <Text style={s.notice}>No matches found</Text>}
      </>}
      renderItem={({item}) => <Poster item={item} width={(width - 20) / columns}/>}
      ListFooterComponent={<Text style={s.notice}>Catalog by Cinemeta</Text>}/>
  </View>;
}
function Poster({item,width}: {item: AnimeDetail; width: number}) {
  return <Pressable onPress={() => open(item)} style={{width, padding: 6, marginBottom: 8}}>
    <Image source={item.pictureUrl} style={s.poster} contentFit="cover" recyclingKey={String(item.aid)}/>
    <Text numberOfLines={2} style={s.label}>{item.title}</Text>
    <Text style={s.meta}>{[item.startDate?.slice(0,4), item.rating && '★ '+item.rating].filter(Boolean).join('  ·  ')}</Text>
  </Pressable>;
}
const s = StyleSheet.create({
  search:{marginHorizontal:16, marginTop:12, flexDirection:'row', backgroundColor:'#242235', borderRadius:14},
  input:{flex:1, minHeight:48, paddingHorizontal:16, fontSize:16, color:'white'},
  clear:{width:48,alignItems:'center',justifyContent:'center'},
  filters:{padding:12,gap:8}, chip:{borderRadius:24,backgroundColor:'#252237',paddingHorizontal:16,minHeight:44,justifyContent:'center'},
  on:{backgroundColor:'#ded5ff'}, label:{fontWeight:'700',color:'#f5f2ff',fontSize:14,lineHeight:18},
  hero:{minHeight:245,marginHorizontal:6,marginBottom:12,borderRadius:20,overflow:'hidden',padding:18,justifyContent:'flex-end',backgroundColor:'#201d33'},
  title:{fontSize:26,lineHeight:31,fontWeight:'800',color:'white'}, meta:{color:'#c8c3da',fontSize:12,marginTop:5},
  link:{color:'#d1bcff',fontSize:15,fontWeight:'700',marginTop:12}, heading:{color:'white',fontSize:18,fontWeight:'700',margin:6},
  poster:{width:'100%',aspectRatio:2/3,borderRadius:12,backgroundColor:'#262339',marginBottom:8},
  notice:{textAlign:'center',padding:16,color:'#bcb4d6'},
});
