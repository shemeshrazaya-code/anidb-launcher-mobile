import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { getAnimeById, getCachedAnyCategory } from '@/src/services/anilist';
import { loadFavorites, recordFavoriteSnapshot, toggleFavorite } from '@/src/services/favorites';
import { forget, getWatched, remember } from '@/src/services/recent';
import { launch } from '@/src/services/launcher';
import { loadSources } from '@/src/services/sources';
import { AnimeDetail } from '@/src/types/anime';
import { Source, supports } from '@/src/types/source';

export default function AnimeDetailScreen() {
  const { aid: aidParam, item: itemParam } = useLocalSearchParams<{ aid: string; item?: string }>();
  const aid = Number(aidParam);
  const [anime, setAnime] = useState<AnimeDetail | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [watched, setWatched] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let active = true;
    setQuery('');
    setWatched(null);
    getWatched(aid).then(count => {
      if (active) setWatched(count);
    });
    return () => { active = false; };
  }, [aid]);
  const [sources, setSources] = useState<Source[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadSources()
        .then((srcs) => {
          if (active) setSources(srcs);
        })
        .catch(() => {
          if (active) setSources([]);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    (async () => {
      const favs = await loadFavorites();
      if (cancelled) return;
      setIsFavorite(favs.has(aid));

      // Fastest path: the opening screen passed the item along. Fall back to
      // the category caches, then to a by-id AniList fetch (live-search
      // results are often in no cache at all).
      let found: AnimeDetail | null = null;
      if (itemParam) {
        try {
          const parsed = JSON.parse(itemParam) as AnimeDetail;
          if (parsed && parsed.aid === aid) found = parsed;
        } catch {
          // fall through to cache/network
        }
      }
      if (!found && aid <= -2000000000) { setLoadFailed(true); return; }
      if (!found) found = await getCachedAnyCategory(aid);
      if (!found) {
        try {
          found = await getAnimeById(aid);
        } catch {
          // offline or AniList error — surface the not-found state
        }
      }
      if (cancelled) return;
      if (found) {
        setAnime(found);
        if (favs.has(aid)) recordFavoriteSnapshot(found).catch(() => {});
      } else {
        setLoadFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [aid, itemParam]);

  const onLaunch = useCallback(
    async (source: Source) => {
      if (!anime) return;
      try {
        await launch(source, query || anime.title);
        await remember(anime).then(() => setWatched(n => n ?? 0)).catch(() => {});
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        Alert.alert('Could not open URL', msg);
      }
    },
    [anime, query],
  );

  const onToggleFavorite = useCallback(async () => {
    if (!anime) return;
    const next = await toggleFavorite(anime);
    setIsFavorite(next);
  }, [anime]);

  if (!anime) {
    return (
      <ThemedView style={styles.center}>
        {loadFailed ? (
          <>
            <ThemedText type="subtitle">Anime not found</ThemedText>
            <ThemedText style={styles.note}>
              Not in the local cache and the catalog provider didn&apos;t return it. Check your connection and
              try again.
            </ThemedText>
          </>
        ) : (
          <ActivityIndicator color={Brand.primary} size="large" />
        )}
      </ThemedView>
    );
  }

  const options = sources.filter(s => supports(s, !!anime.screenKind));
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ThemedView style={styles.header}>
        {anime.pictureUrl && (
          <Image source={{ uri: anime.pictureUrl }} style={styles.poster} contentFit="cover" />
        )}
        <View style={styles.headerText}>
          <ThemedText type="title" style={{fontSize: 23, lineHeight: 28}}>
            {anime.title}
          </ThemedText>
          <ThemedText style={styles.meta}>
            {[anime.catalogProvider ?? 'AniList', anime.startDate, anime.season, anime.type, anime.episodeCount ? `${anime.episodeCount} ep` : null]
              .filter(Boolean)
              .join(' · ')}
          </ThemedText>
          {anime.rating != null && (
            <ThemedText style={styles.rating}>★ {anime.rating.toFixed(1)}</ThemedText>
          )}
          <Pressable
            onPress={onToggleFavorite}
            style={({ pressed }) => [
              styles.favBtn,
              isFavorite && styles.favBtnActive,
              pressed && styles.favBtnPressed,
            ]}>
            <ThemedText
              type="defaultSemiBold"
              lightColor={isFavorite ? '#fff' : undefined}
              darkColor={isFavorite ? '#fff' : undefined}>
              {isFavorite ? '★ Saved' : '☆ Favorite'}
            </ThemedText>
          </Pressable>
        </View>
      </ThemedView>

      {anime.genres && anime.genres.length > 0 && (
        <ThemedView style={styles.genreRow}>
          {anime.genres.slice(0, 8).map((g) => (
            <ThemedView key={g} style={styles.genrePill}>
              <ThemedText style={styles.genreText}>{g}</ThemedText>
            </ThemedView>
          ))}
        </ThemedView>
      )}

      <ThemedView style={styles.searchSection}>
        <ThemedText type="subtitle">Watch options</ThemedText>
        {options.length > 0 && !!anime.altTitles?.length && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap: 8}}>
            {Array.from(new Set([anime.title, ...anime.altTitles.slice(0, 6)])).map(t => (
              <Pressable accessibilityRole="button" key={t} onPress={() => setQuery(t)}
                style={[styles.chip, (query || anime.title) === t && styles.favBtnActive]}>
                <ThemedText style={{fontSize: 13}}>{t}</ThemedText>
              </Pressable>
            ))}
          </ScrollView>
        )}
        {options.length === 0 ? (
          <Pressable onPress={() => router.push('/settings')} style={styles.emptyHint}>
            <ThemedText style={styles.emptyHintText}>
              Add a source in Settings →
            </ThemedText>
          </Pressable>
        ) : (
          options.map((s) => (
            <Pressable
              accessibilityRole="button" accessibilityLabel={`Search ${s.name} for ${query || anime.title}`}
              key={s.name}
              onPress={() => onLaunch(s)}
              style={({ pressed }) => [styles.sourceBtn, pressed && styles.sourceBtnPressed]}>
              <View style={{flex: 1}}>
              <ThemedText type="defaultSemiBold">Search {s.name}</ThemedText>
              <ThemedText style={styles.sourceUrl} numberOfLines={1}>
                {new URL(s.searchUrlTemplate).hostname}
              </ThemedText>
              </View>
              <ThemedText style={{fontSize: 22, color: Brand.primaryLight}}>›</ThemedText>
            </Pressable>
          ))
        )}
      </ThemedView>
      <View style={styles.tracker}>
        {anime.screenKind === 'movie' ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{checked: watched === 1}}
            style={{minHeight:48, justifyContent:'center'}} onPress={async () => {
              const next = watched === 1 ? 0 : 1;
              try { await remember(anime, next); setWatched(next); }
              catch { Alert.alert('Could not save progress'); }
            }}>
            <ThemedText type="defaultSemiBold">{watched === 1 ? '✓ Watched' : 'Mark as watched'}</ThemedText>
          </Pressable>
        ) : <>
        <ThemedText type="defaultSemiBold">Episodes watched</ThemedText>
        {!!anime.episodeCount && <View style={{height: 5, backgroundColor: '#38354a', borderRadius: 3}}>
          <View style={{height: 5, borderRadius: 3, backgroundColor: Brand.primaryLight,
            width: `${Math.min(100, 100 * (watched ?? 0) / anime.episodeCount)}%`}} />
        </View>}
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 14}}>
          {[-1, 1].map(delta => {
            const n = (watched ?? 0) + delta;
            const disabled = n < 0 || n > (anime.episodeCount || 9999);
            return (
              <View key={delta} style={{flexDirection: 'row', alignItems: 'center', gap: 14}}>
                {delta > 0 && <ThemedText>{watched ?? 0}{anime.episodeCount ? ' / ' + anime.episodeCount : ''}</ThemedText>}
                <Pressable accessibilityRole="button" accessibilityLabel={delta > 0 ? 'Mark episode watched' : 'Undo episode'}
                  disabled={disabled} style={[styles.step, {opacity: disabled ? 0.35 : 1}]}
                  onPress={() => {
                    setWatched(n);
                    remember(anime, n).catch(() => Alert.alert('Could not save progress'));
                  }}>
                  <ThemedText style={{fontSize: 22}}>{delta > 0 ? '+' : '−'}</ThemedText>
                </Pressable>
              </View>
            );
          })}
        </View>
        </>}
        {watched !== null && <Pressable hitSlop={6} onPress={() => Alert.alert('Remove from recently opened?', 'This clears your episode count for this title.', [
          {text: 'Cancel'}, {text: 'Remove', style: 'destructive', onPress: () => forget(aid).then(() => setWatched(null)).catch(() => Alert.alert('Could not remove title'))},
        ])}><ThemedText style={styles.meta}>Clear progress and remove from recent</ThemedText></Pressable>}
      </View>
      {anime.description ? (
        <ThemedText style={styles.description}>{anime.description}</ThemedText>
      ) : null}



      {anime.altTitles && anime.altTitles.length > 0 && (
        <ThemedView style={styles.altSection}>
          <ThemedText type="defaultSemiBold">Also known as</ThemedText>
          {anime.altTitles.slice(0, 6).map((t) => (
            <ThemedText key={t} style={styles.altTitle} numberOfLines={1}>
              · {t}
            </ThemedText>
          ))}
        </ThemedView>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tracker: { padding: 16, borderRadius: 16, gap: 12, backgroundColor: '#19182a' },
  step: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#473477', alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#282637', borderRadius: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  scroll: { padding: 16, gap: 16, paddingBottom: 48 },
  header: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  poster: { width: 110, height: 158, borderRadius: 8, backgroundColor: '#222' },
  headerText: { flex: 1, gap: 6 },
  meta: { opacity: 0.7, fontSize: 14 },
  rating: { fontSize: 16, opacity: 0.9 },
  favBtn: { marginTop: 8, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: 'rgba(127,127,127,0.15)', alignSelf: 'flex-start' },
  favBtnActive: { backgroundColor: Brand.primary },
  favBtnPressed: { opacity: 0.85 },
  genreRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  genrePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(127,127,127,0.18)' },
  genreText: { fontSize: 12, opacity: 0.85 },
  description: { lineHeight: 20, opacity: 0.9 },
  searchSection: { gap: 8 },
  sourceBtn: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 14, backgroundColor: 'rgba(127,127,127,0.12)', gap: 4 },
  sourceBtnPressed: { opacity: 0.6 },
  sourceUrl: { fontSize: 12, opacity: 0.6 },
  emptyHint: { padding: 16, borderRadius: 8, backgroundColor: 'rgba(127,127,127,0.1)', alignItems: 'center' },
  emptyHintText: { textAlign: 'center', opacity: 0.85 },
  note: { textAlign: 'center', opacity: 0.7 },
  altSection: { gap: 4 },
  altTitle: { opacity: 0.7, fontSize: 13 },
});
