import { ScreenLibrary } from '@/components/screen-library';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Linking from 'expo-linking';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { CatalogSwitch, useCatalog } from '@/components/catalog-switch';
import { belongs } from '@/src/services/screen-catalog';

import { BrandWordmark } from '@/components/brand-wordmark';
import { CategorySheet } from '@/components/category-sheet';
import { GenreFilterSheet } from '@/components/genre-filter-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Brand, Colors } from '@/constants/theme';
import { useThemeColor } from '@/hooks/use-theme-color';
import {
  CategoryId,
  DEFAULT_CATEGORY,
  FetchProgress,
  getCachedCategory,
  getCachedCategoryMeta,
  getCategory,
  getCategoryDef,
  searchAnime,
} from '@/src/services/anilist';


import { formatUpdatedAgo } from '@/src/services/freshness';
import { loadFavorites } from '@/src/services/favorites';
import { supports } from '@/src/types/source';
import { loadSources } from '@/src/services/sources';
import { AnimeDetail } from '@/src/types/anime';

const SPONSOR_URL = 'https://github.com/sponsors/shemeshrazaya-code';
const LIVE_SEARCH_MIN_CHARS = 2;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function BrowseScreen() {
  const {catalog} = useCatalog();
  return <View style={{flex: 1}}>
    <CatalogSwitch />
    {catalog === 'movie' || catalog === 'series'
      ? <ScreenLibrary key={catalog} kind={catalog} browse />
      : <AnimeBrowse key={catalog} />}
  </View>;
}

function AnimeBrowse() {
  const {catalog} = useCatalog();
  const params = useLocalSearchParams<{ category?: string; nonce?: string }>();
  const categoryParam = firstParam(params.category);
  const nonce = firstParam(params.nonce);
  const surfaceColor = useThemeColor({}, 'surface');
  const borderColor = useThemeColor({}, 'border');
  const textColor = useThemeColor({}, 'text');
  const mutedColor = useThemeColor({}, 'muted');
  const adult = catalog === 'adult';
  const [category, setCategory] = useState<CategoryId>(() => {
    if (adult) return 'hentai';
    const def = categoryParam ? getCategoryDef(categoryParam) : undefined;
    if (!def || def.adult) return DEFAULT_CATEGORY;
    return def.id;
  });
  const appliedCategoryToken = useRef<string | null>(null);
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);
  const currentCategoryDef = getCategoryDef(category);
  const currentCategoryIsAdult = !!currentCategoryDef?.adult;

  // Safety: if the user disables 18+ while an adult category is open, reset.
  useEffect(() => {
    if (!adult && currentCategoryIsAdult) {
      setCategory(DEFAULT_CATEGORY);
    }
  }, [adult, currentCategoryIsAdult]);

  // "See all" on Home opens this tab with a category. Apply each navigation
  // once so a later picker change is not overwritten when settings reload.
  useEffect(() => {
    if (!categoryParam) return;
    const token = nonce ?? categoryParam;
    if (appliedCategoryToken.current === token) return;
    const def = getCategoryDef(categoryParam);
    if (!def) return;
    if (!!def.adult !== adult) return;
    appliedCategoryToken.current = token;
    setCategory(def.id);
  }, [categoryParam, nonce, adult]);
  const [items, setItems] = useState<AnimeDetail[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [activeGenres, setActiveGenres] = useState<Set<string>>(new Set());
  const [genreSheetOpen, setGenreSheetOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<AnimeDetail[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [searching, setSearching] = useState(false);
  const [hasSources, setHasSources] = useState(true);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [starredOnly, setStarredOnly] = useState(false);
  const searchSeq = useRef(0);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [progress, setProgress] = useState<FetchProgress | null>(null);
  const fetchSignal = useRef<{ cancelled: boolean } | null>(null);
  const deferredFilter = useDeferredValue(filter);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([loadSources(), loadFavorites()])
        .then(([sources, favorites]) => {
          if (!active) return;
          setHasSources(sources.some(s => supports(s, false)));
          setFavoriteIds(favorites);
        })
        .catch(() => {
          if (!active) return;
          setHasSources(true);
          setFavoriteIds(new Set());
        });
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    setActiveGenres(new Set());
    setItems(null);
    setError(null);
    setProgress(null);
    setLastUpdated(null);
    if (fetchSignal.current) fetchSignal.current.cancelled = true;
    const signal = { cancelled: false };
    fetchSignal.current = signal;

    (async () => {
      const [cached, meta] = await Promise.all([
        getCachedCategory(category),
        getCachedCategoryMeta(category),
      ]);
      if (signal.cancelled) return;
      if (cached && cached.length > 0) setItems(cached);
      if (meta) setLastUpdated(meta.fetchedAt);

      try {
        const fresh = await getCategory(category, {
          onProgress: (p) => {
            if (signal.cancelled) return;
            setProgress(p);
            setItems(p.items);
          },
          signal,
        });
        if (signal.cancelled) return;
        setItems(fresh);
        setProgress(null);
        const freshMeta = await getCachedCategoryMeta(category);
        if (!signal.cancelled && freshMeta) setLastUpdated(freshMeta.fetchedAt);
      } catch (e: unknown) {
        if (signal.cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        setProgress(null);
      }
    })();

    return () => {
      signal.cancelled = true;
    };
  }, [category]);

  useEffect(() => {
    const q = deferredFilter.trim();
    if (q.length < LIVE_SEARCH_MIN_CHARS) {
      searchSeq.current += 1;
      setSearchResults(null);
      setSearchError(null);
      setSearching(false);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    const timer = setTimeout(async () => {
      try {
        const results = await searchAnime(q, { includeAdult: adult });
        if (seq === searchSeq.current) {
          setSearchResults(results);
          setSearchError(null);
          setSearching(false);
        }
      } catch {
        if (seq === searchSeq.current) {
          setSearchResults(null);
          setSearchError('AniList search failed');
          setSearching(false);
        }
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [deferredFilter, adult, searchAttempt]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    if (fetchSignal.current) fetchSignal.current.cancelled = true;
    const signal = { cancelled: false };
    fetchSignal.current = signal;
    try {
      const fresh = await getCategory(category, {
        forceRefresh: true,
        onProgress: (p) => {
          if (signal.cancelled) return;
          setProgress(p);
          setItems(p.items);
        },
        signal,
      });
      if (!signal.cancelled) {
        setItems(fresh);
        setProgress(null);
        setLastUpdated(Date.now());
      }
    } catch (e) {
      if (!signal.cancelled) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        setProgress(null);
      }
    } finally {
      setRefreshing(false);
    }
  }, [category]);

  const inSearchMode = filter.trim().length > 0;
  const searchQuery = deferredFilter.trim();

  const genres = useMemo(() => {
    if (!items) return [];
    const counts = new Map<string, number>();
    for (const a of items) {
      for (const g of a.genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [items]);

  const localSearchResults = useMemo(() => {
    if (!items || !searchQuery) return [];
    return items.filter((item) => matchesLocalSearch(item, searchQuery));
  }, [items, searchQuery]);

  const visible = useMemo(() => {
    let filtered: AnimeDetail[];
    if (inSearchMode) {
      filtered = mergeSearchResults(localSearchResults, searchResults ?? []);
    } else if (!items) {
      filtered = [];
    } else if (activeGenres.size === 0) {
      filtered = items;
    } else {
      filtered = items.filter((a) => {
        const itemGenres = a.genres ?? [];
        for (const g of itemGenres) {
          if (activeGenres.has(g)) return true;
        }
        return false;
      });
    }
    if (starredOnly) filtered = filtered.filter((a) => favoriteIds.has(a.aid));
    return filtered.filter(item => belongs(item, catalog));
  }, [
    items,
    searchResults,
    inSearchMode,
    activeGenres,
    localSearchResults,
    starredOnly,
    favoriteIds,
    catalog,
  ]);

  const statusFilterText = statusFilterLabel(activeGenres, starredOnly);

  const renderItem = useCallback(
    ({ item }: { item: AnimeDetail }) => (
      <AnimeCard item={item} isFavorite={favoriteIds.has(item.aid)} />
    ),
    [favoriteIds],
  );

  if (items == null && !error && !inSearchMode) {
    return <SkeletonBrowse label={currentCategoryDef?.name ?? category} />;
  }

  return (
    <ThemedView style={[styles.container, { paddingTop: 0 }]}>
      <View style={styles.appHeader}>
        <BrandWordmark style={styles.wordmark} />
      </View>
      {!adult && <View style={styles.categoryButtonRow}>
        <Pressable
          onPress={() => setCategorySheetOpen(true)}
          style={({ pressed }) => [
            styles.categoryButton,
            { backgroundColor: surfaceColor, borderColor },
            pressed && styles.categoryButtonPressed,
          ]}>
          <View style={styles.categoryButtonText}>
            <ThemedText style={styles.categoryButtonLabel}>Category</ThemedText>
            <ThemedText style={styles.categoryButtonValue} numberOfLines={1}>
              {currentCategoryDef?.name ?? 'Choose…'}
            </ThemedText>
          </View>
          <ThemedText style={styles.categoryButtonChevron}>▾</ThemedText>
        </Pressable>
      </View>}
      <CategorySheet
        visible={categorySheetOpen}
        selectedId={category}
        onSelect={setCategory}
        onClose={() => setCategorySheetOpen(false)}
        showAdult={false}
      />
      <ThemedView style={styles.searchBar}>
        <TextInput
          placeholder="Search anime…"
          accessibilityLabel="Search anime" returnKeyType="search"
          placeholderTextColor={mutedColor}
          value={filter}
          onChangeText={setFilter}
          style={[
            styles.searchInput,
            { backgroundColor: surfaceColor, borderColor, color: textColor },
          ]}
          autoCapitalize="none"
          autoCorrect={false}

        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={filter ? 'Clear search' : 'Refresh catalog'}
          onPress={filter ? () => setFilter('') : onRefresh}
          disabled={!filter && (refreshing || progress != null)}
          style={({ pressed }) => [
            styles.refreshBtn,
            { backgroundColor: surfaceColor, borderColor },
            pressed && styles.refreshBtnPressed,
            (refreshing || progress != null) && styles.refreshBtnDisabled,
          ]}>
          <ThemedText
            style={[
              styles.refreshBtnText,
              (refreshing || progress != null) && styles.refreshBtnTextActive,
            ]}>
            {filter ? "×" : "↻"}
          </ThemedText>
        </Pressable>
      </ThemedView>
      <View style={styles.filterButtonRow}>
        {!inSearchMode ? (
          <Pressable
            onPress={() => setGenreSheetOpen(true)}
            style={({ pressed }) => [
              styles.genreButton,
              { backgroundColor: surfaceColor, borderColor },
              activeGenres.size > 0 && styles.genreButtonActive,
              pressed && styles.genreButtonPressed,
            ]}>
            <ThemedText style={styles.genreButtonLabel}>Genres</ThemedText>
            <ThemedText
              style={[
                styles.genreButtonValue,
                activeGenres.size === 0 && styles.genreButtonValueAll,
              ]}
              numberOfLines={1}>
              {activeGenres.size === 0
                ? 'All'
                : activeGenres.size === 1
                  ? Array.from(activeGenres)[0]
                  : `${activeGenres.size} selected`}
            </ThemedText>
            {activeGenres.size > 0 ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  setActiveGenres(new Set());
                }}
                hitSlop={8}
                style={styles.genreClearInline}>
                <ThemedText style={styles.genreClearInlineText}>×</ThemedText>
              </Pressable>
            ) : (
              <ThemedText style={styles.genreButtonChevron}>▾</ThemedText>
            )}
          </Pressable>
        ) : null}
        <Pressable
          accessibilityLabel={starredOnly ? 'Show all anime' : 'Show only starred anime'}
          accessibilityRole="button"
          accessibilityState={{ selected: starredOnly }}
          onPress={() => setStarredOnly((current) => !current)}
          style={({ pressed }) => [
            styles.starFilterButton,
            inSearchMode && styles.starFilterButtonWide,
            { backgroundColor: surfaceColor, borderColor },
            starredOnly && styles.starFilterButtonActive,
            pressed && styles.starFilterButtonPressed,
          ]}>
          <IconSymbol
            size={18}
            name="star.fill"
            color={starredOnly ? '#fbbf24' : mutedColor}
          />
          <ThemedText style={[styles.starFilterText, starredOnly && styles.starFilterTextActive]}>
            Starred
          </ThemedText>
          {favoriteIds.size > 0 ? (
            <ThemedText style={styles.starFilterCount}>{favoriteIds.size}</ThemedText>
          ) : null}
        </Pressable>
      </View>
      <GenreFilterSheet
        visible={genreSheetOpen}
        available={genres}
        selected={activeGenres}
        onChange={setActiveGenres}
        onClose={() => setGenreSheetOpen(false)}
      />
      {progress && !inSearchMode ? (
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.min(100, (progress.pageDone / progress.totalPages) * 100)}%` },
            ]}
          />
        </View>
      ) : (
        <View style={styles.progressTrackEmpty} />
      )}
      <ThemedView style={styles.statusRow}>
        {progress && !inSearchMode ? (
          <ThemedText style={styles.resultCount}>
            Loading {progress.phase} · {progress.itemCount} entries
          </ThemedText>
        ) : (
          <ThemedText style={styles.resultCount}>
            {visible.length} {visible.length === 1 ? 'result' : 'results'}
            {inSearchMode
              ? ` for "${filter.trim()}"${searching ? ' · checking AniList' : ''}${
                  starredOnly ? ' · starred' : ''
                }`
              : `${statusFilterText}${lastUpdated != null ? ` · updated ${formatUpdatedAgo(lastUpdated)}` : ''}`}
          </ThemedText>
        )}
      </ThemedView>
      {error && !inSearchMode ? (
        <Pressable onPress={onRefresh} style={styles.errorBanner}>
          <ThemedText style={styles.errorText}>{error} — tap to retry</ThemedText>
        </Pressable>
      ) : null}
      {inSearchMode && searchError && visible.length > 0 ? (
        <Pressable onPress={() => setSearchAttempt((n) => n + 1)} style={styles.errorBanner}>
          <ThemedText style={styles.errorText}>
            AniList search failed. Showing matches already on this list — tap to retry.
          </ThemedText>
        </Pressable>
      ) : null}
      {hasSources === false && !inSearchMode ? <SourceSetupPrompt /> : null}
      <FlatList keyboardDismissMode="on-drag"
        data={visible}
        keyExtractor={(item) => String(item.aid)}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={styles.gridRow}
        numColumns={2}
        renderItem={renderItem}
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        windowSize={9}
        ListEmptyComponent={
          searching ? null : (
            <Pressable
              disabled={!(inSearchMode && searchError)}
              onPress={() => setSearchAttempt((n) => n + 1)}
              style={styles.empty}>
              <ThemedText style={styles.note}>
                {inSearchMode && searchError
                  ? 'Search failed. Check your connection and tap to retry.'
                  : starredOnly
                    ? 'No starred matches.'
                    : error
                      ? "Couldn't load this list."
                      : 'No matches.'}
              </ThemedText>
            </Pressable>
          )
        }
        ListFooterComponent={
          visible.length > 0 ? (
            <Pressable
              onPress={() => Linking.openURL(SPONSOR_URL)}
              style={({ pressed }) => [styles.sponsorFooter, pressed && styles.sponsorFooterPressed]}>
              <ThemedText style={styles.sponsorFooterText}>
                Like this? Sponsor on GitHub ♥
              </ThemedText>
            </Pressable>
          ) : null
        }
        keyboardShouldPersistTaps="handled"
      />
    </ThemedView>
  );
}

function statusFilterLabel(activeGenres: Set<string>, starredOnly: boolean): string {
  const parts: string[] = [];
  if (starredOnly) parts.push('starred');
  if (activeGenres.size === 1) {
    parts.push(Array.from(activeGenres)[0]);
  } else if (activeGenres.size > 1) {
    parts.push(`${activeGenres.size} genres`);
  }
  return parts.length > 0 ? ` · ${parts.join(' · ')}` : '';
}

function matchesLocalSearch(item: AnimeDetail, query: string): boolean {
  const needle = query.toLowerCase();
  const haystack = [
    item.title,
    item.season,
    item.type,
    ...(item.altTitles ?? []),
    ...(item.genres ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

function mergeSearchResults(local: AnimeDetail[], live: AnimeDetail[]): AnimeDetail[] {
  const seen = new Set<number>();
  const out: AnimeDetail[] = [];
  for (const item of [...local, ...live]) {
    if (seen.has(item.aid)) continue;
    seen.add(item.aid);
    out.push(item);
  }
  return out;
}

function SourceSetupPrompt() {
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      style={({ pressed }) => [styles.sourceSetupPrompt, pressed && styles.sourceSetupPromptPressed]}>
      <ThemedText style={styles.sourceSetupTitle}>Add your first search source</ThemedText>
      <ThemedText style={styles.sourceSetupText}>
        Paste a search results URL in Settings; Anime DB will turn it into a reusable source.
      </ThemedText>
    </Pressable>
  );
}

function yearOf(item: AnimeDetail): string | null {
  if (item.startDate) {
    const m = item.startDate.match(/^(\d{4})/);
    if (m) return m[1];
  }
  if (item.season) {
    const m = item.season.match(/(\d{4})/);
    if (m) return m[1];
  }
  return null;
}

const AnimeCard = memo(function AnimeCard({
  item,
  isFavorite,
}: {
  item: AnimeDetail;
  isFavorite: boolean;
}) {
  const year = yearOf(item);
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: '/anime/[aid]',
          params: { aid: String(item.aid), item: JSON.stringify(item) },
        })
      }
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <View style={styles.posterWrap}>
        {item.pictureUrl ? (
          <Image source={{ uri: item.pictureUrl }} style={styles.cardPoster} contentFit="cover" />
        ) : (
          <View style={styles.cardPosterFallback} />
        )}
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.92)']}
          locations={[0.45, 1]}
          style={styles.posterGradient}
          pointerEvents="none"
        />
        {isFavorite ? (
          <View style={styles.favoriteCardBadge}>
            <IconSymbol size={15} name="star.fill" color="#fbbf24" />
          </View>
        ) : null}
        {item.rating != null && (
          <View style={styles.ratingBadge}>
            <ThemedText style={styles.ratingBadgeText}>★ {item.rating.toFixed(1)}</ThemedText>
          </View>
        )}
        <View style={styles.cardOverlay} pointerEvents="none">
          <ThemedText
            type="defaultSemiBold"
            numberOfLines={2}
            lightColor="#fff"
            darkColor="#fff"
            style={styles.cardTitle}>
            {item.title}
          </ThemedText>
          {year && (
            <ThemedText lightColor="#fff" darkColor="#fff" style={styles.cardYear}>
              {year}
            </ThemedText>
          )}
        </View>
      </View>
    </Pressable>
  );
});

function SkeletonBrowse({ label }: { label: string }) {
  return (
    <ThemedView style={styles.container}>
      <View style={styles.progressTrackEmpty} />
      <ThemedView style={styles.statusRow}>
        <ThemedText style={styles.resultCount}>Loading {label}…</ThemedText>
      </ThemedView>
      <View style={styles.skeletonGrid}>
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </View>
    </ThemedView>
  );
}

function SkeletonCard() {
  const opacity = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.7, duration: 850, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.35, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View style={[styles.skeletonCard, { opacity }]}>
      <View style={styles.skeletonPoster} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  note: { opacity: 0.7 },
  appHeader: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 0,
  },
  wordmark: { width: 184, height: 44 },
  categoryButtonRow: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
  categoryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  categoryButtonPressed: { opacity: 0.85 },
  categoryButtonText: { flex: 1, gap: 1 },
  categoryButtonLabel: { fontSize: 11, opacity: 0.55, textTransform: 'uppercase', letterSpacing: 0.6 },
  categoryButtonValue: { fontSize: 15, fontWeight: '700', color: Brand.primaryLight },
  categoryButtonChevron: { fontSize: 16, opacity: 0.6 },
  searchBar: { paddingHorizontal: 12, paddingTop: 8, flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  refreshBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnPressed: { opacity: 0.6 },
  refreshBtnDisabled: { opacity: 0.4 },
  refreshBtnText: { fontSize: 18, fontWeight: '600' },
  refreshBtnTextActive: { color: Brand.primaryLight },
  filterButtonRow: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, flexDirection: 'row', gap: 8 },
  genreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
  },
  genreButtonActive: { borderColor: Brand.primary },
  genreButtonPressed: { opacity: 0.85 },
  genreButtonLabel: { fontSize: 12, opacity: 0.55, textTransform: 'uppercase', letterSpacing: 0.5 },
  genreButtonValue: { fontSize: 14, fontWeight: '600', flex: 1, color: Brand.primaryLight },
  genreButtonValueAll: { color: Colors.dark.text, opacity: 0.7, fontWeight: '500' },
  genreButtonChevron: { fontSize: 14, opacity: 0.55 },
  genreClearInline: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  genreClearInlineText: { fontSize: 16, lineHeight: 18, fontWeight: '700' },
  starFilterButton: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 40,
    minWidth: 112,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  starFilterButtonWide: { flex: 1 },
  starFilterButtonActive: {
    backgroundColor: 'rgba(251,191,36,0.12)',
    borderColor: 'rgba(251,191,36,0.48)',
  },
  starFilterButtonPressed: { opacity: 0.78 },
  starFilterText: { fontSize: 13, fontWeight: '700', opacity: 0.72 },
  starFilterTextActive: { color: '#fbbf24', opacity: 1 },
  starFilterCount: {
    minWidth: 20,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.11)',
    color: Colors.dark.text,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  progressTrack: {
    height: 2,
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(139,92,246,0.15)',
    overflow: 'hidden',
  },
  progressTrackEmpty: { height: 2, marginHorizontal: 12, marginTop: 8 },
  progressFill: { height: '100%', backgroundColor: Brand.primary, borderRadius: 999 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 6, paddingBottom: 6 },
  resultCount: { fontSize: 12, opacity: 0.55 },
  errorBanner: { marginHorizontal: 12, padding: 10, borderRadius: 8, backgroundColor: 'rgba(220,80,80,0.15)' },
  errorText: { color: '#e57373', fontSize: 13 },
  sourceSetupPrompt: {
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.45)',
    backgroundColor: 'rgba(139,92,246,0.12)',
    gap: 3,
  },
  sourceSetupPromptPressed: { opacity: 0.75 },
  sourceSetupTitle: { color: Brand.primaryLight, fontWeight: '800', fontSize: 14 },
  sourceSetupText: { fontSize: 12, opacity: 0.72, lineHeight: 16 },
  listContent: { paddingHorizontal: 8, paddingBottom: 16 },
  gridRow: { gap: 8, paddingHorizontal: 4 },
  card: { flex: 1, marginBottom: 12 },
  cardPressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  posterWrap: { position: 'relative', borderRadius: 10, overflow: 'hidden' },
  cardPoster: { width: '100%', aspectRatio: 2 / 3, backgroundColor: '#1a1a1c' },
  cardPosterFallback: { width: '100%', aspectRatio: 2 / 3, backgroundColor: '#1a1a1c' },
  posterGradient: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 0 },
  ratingBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  favoriteCardBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.42)',
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  ratingBadgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  cardOverlay: { position: 'absolute', left: 8, right: 8, bottom: 8 },
  cardTitle: { fontSize: 13, lineHeight: 16, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  cardYear: { fontSize: 11, opacity: 0.85, marginTop: 2 },
  empty: { padding: 32, alignItems: 'center', flex: 1 },
  sponsorFooter: {
    paddingVertical: 18,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  sponsorFooterPressed: { opacity: 0.5 },
  sponsorFooterText: { fontSize: 12, opacity: 0.45 },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 },
  skeletonCard: { width: '50%', padding: 4 },
  skeletonPoster: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 10,
    backgroundColor: 'rgba(127,127,127,0.18)',
  },
});
