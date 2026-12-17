import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { CatalogSwitch, useCatalog } from '@/components/catalog-switch';
import { belongs } from '@/src/services/screen-catalog';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { excludeAdult } from '@/src/services/adult-filter';
import { useAppSettings } from '@/src/services/app-settings';
import { loadFavoriteItems } from '@/src/services/favorites';
import { AnimeDetail } from '@/src/types/anime';

export default function FavoritesScreen() {
  const {catalog} = useCatalog();
  const [items, setItems] = useState<AnimeDetail[]>([]);
  const { settings } = useAppSettings();
  const visible = excludeAdult(items, settings.hentaiEnabled).filter(item => belongs(item, catalog));
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      loadFavoriteItems().then((list) => {
        if (cancelled) return;
        setItems(list);
        setLoaded(true);
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  return (
    <ThemedView style={[styles.screen, { paddingTop: 0 }]}>
      <CatalogSwitch />
      <View style={styles.appHeader}>
        <ThemedText style={styles.appTitle}>Favorites</ThemedText>
      </View>
      {!loaded ? (
        <ThemedView style={styles.center}>
          <ThemedText style={styles.note}>Loading favorites…</ThemedText>
        </ThemedView>
      ) : visible.length === 0 ? (
        <ThemedView style={styles.center}>
          <ThemedText type="subtitle">No favorites yet</ThemedText>
          <ThemedText style={styles.note}>
            Open a title and tap ☆ Favorite.
          </ThemedText>
        </ThemedView>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => String(item.aid)}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => <FavoriteRow item={item} />}
          ItemSeparatorComponent={() => <ThemedView style={styles.separator} />}
        />
      )}
    </ThemedView>
  );
}

function FavoriteRow({ item }: { item: AnimeDetail }) {
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: '/anime/[aid]',
          params: { aid: String(item.aid), item: JSON.stringify(item) },
        })
      }
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      {item.pictureUrl && (
        <Image source={{ uri: item.pictureUrl }} style={styles.poster} contentFit="cover" />
      )}
      <ThemedView style={styles.rowText}>
        <ThemedText type="defaultSemiBold" numberOfLines={2}>
          {item.title}
        </ThemedText>
        <ThemedText style={styles.meta} numberOfLines={1}>
          {[item.season, item.type].filter(Boolean).join(' · ')}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  appHeader: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  appTitle: { fontSize: 26, fontWeight: '800', letterSpacing: 0.5 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  note: { opacity: 0.7, textAlign: 'center' },
  listContent: { paddingVertical: 8 },
  separator: { height: 1, opacity: 0.08, backgroundColor: '#888' },
  row: { flexDirection: 'row', padding: 12, gap: 12, alignItems: 'center' },
  rowPressed: { opacity: 0.6 },
  poster: { width: 56, height: 80, borderRadius: 6, backgroundColor: '#222' },
  rowText: { flex: 1, gap: 4 },
  meta: { opacity: 0.7, fontSize: 13 },
});
