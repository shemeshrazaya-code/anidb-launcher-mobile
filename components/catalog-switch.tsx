import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSettings } from '@/src/services/app-settings';
import { readJson, writeJson } from '@/src/services/storage';
import type { Catalog } from '@/src/services/screen-catalog';

const Context = createContext<{catalog: Catalog; choose: (value: Catalog) => void; adult: boolean}>({
  catalog: 'anime', choose: () => {}, adult: false,
});
export const useCatalog = () => useContext(Context);
export function CatalogProvider({children}: {children: ReactNode}) {
  const {settings} = useAppSettings();
  const [selected, set] = useState<Catalog | null>(null);
  useEffect(() => {
    readJson<string>('active-catalog', 'anime').then(v =>
      set(old => old ?? (v === 'movie' || v === 'series' ? v : 'anime')));
  }, []);
  useEffect(() => {
    if (!settings.hentaiEnabled && selected === 'adult') set('anime');
  }, [settings.hentaiEnabled, selected]);
  const choose = (value: Catalog) => {
    set(value);
    void writeJson('active-catalog', value === 'adult' ? 'anime' : value).catch(() => {});
  };
  if (!selected) return null;
  const catalog = selected === 'adult' && !settings.hentaiEnabled ? 'anime' : selected;
  return <Context.Provider value={{catalog, choose, adult: settings.hentaiEnabled}}>{children}</Context.Provider>;
}
export const labels = {anime: 'Anime', movie: 'Movies', series: 'TV Shows', adult: 'Hentai 18+'};
export function CatalogSwitch() {
  const {catalog, choose, adult} = useCatalog();
  const insets = useSafeAreaInsets();
  return <View style={{paddingTop: insets.top + 4}}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bar}>
      {(Object.keys(labels) as Catalog[]).filter(k => k !== 'adult' || adult).map(k =>
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{selected: k === catalog}}
          onPress={() => choose(k)} style={[styles.tab, catalog === k && styles.active]}>
          <Text style={[styles.label, catalog === k && styles.selected]}>{labels[k]}</Text>
        </Pressable>)}
    </ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  bar: {paddingHorizontal: 12, flexGrow: 1, justifyContent: 'space-around'},
  tab: {minHeight: 48, paddingHorizontal: 10, justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent'},
  active: {borderColor: '#b9a0ff'}, label: {color: '#b7b4c7', fontWeight: '600', fontSize: 15},
  selected: {color: '#fff', fontWeight: '800'},
});
