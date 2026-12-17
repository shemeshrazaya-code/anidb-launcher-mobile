import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { getRecent, Recent, remember } from '@/src/services/recent';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { discover, views, type ViewName } from '@/src/services/discovery';
import { loadFavoriteItems } from '@/src/services/favorites';
import { BrandWordmark } from '@/components/brand-wordmark';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { excludeAdult, onlyAdult } from '@/src/services/adult-filter';
import { useAppSettings } from '@/src/services/app-settings';
import {
  ADULT_HOME_ROW_POLICIES,
  HOME_HERO_COUNT,
  DISCOVERY_POLICIES,
  HomeCache,

  formatAiringCountdown,
  formatUpdatedAgo,
  oldestFetchedAt,
} from '@/src/services/freshness';
import { loadHomeFeed, readHomeCache } from '@/src/services/home-feed';
import { launch } from '@/src/services/launcher';
import { loadSources } from '@/src/services/sources';
import { AnimeDetail } from '@/src/types/anime';

type DiscoverMode = 'discover' | 'adult';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { settings } = useAppSettings();
  const showAdult = settings.hentaiEnabled;
  const [mode, setMode] = useState<DiscoverMode>('discover');
  const [feed, setFeed] = useState<HomeCache<AnimeDetail> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroIndex, setHeroIndex] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [recent, setRecent] = useState<Recent[]>([]);
  const [view, setView] = useState<ViewName>('Explore');
  const [favorites, setFavorites] = useState<AnimeDetail[]>([]);
  const [seed, setSeed] = useState(() => Date.now());
  const [previous, setPrevious] = useState<AnimeDetail[]>([]);
  const [needsSource, setNeedsSource] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    const refresh = () => {
      loadFavoriteItems().then(items => { if (active) setFavorites(items); }).catch(() => {});
      getRecent().then(rows => { if (active) setRecent(rows); });
      loadSources().then(rows => { if (active) setNeedsSource(!rows.length); });
    };
    refresh();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { active = false; sub.remove(); };
  }, []));
  const shelf = recent.filter(({item}) => mode === 'adult' ? showAdult && item.isAdult : !item.isAdult);
  const heroRef = useRef<ScrollView>(null);
  const seq = useRef(0);
  const signalRef = useRef<{ cancelled: boolean } | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!showAdult && mode === 'adult') setMode('discover');
  }, [showAdult, mode]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const run = useCallback(async (force: boolean) => {
    if (busy.current && !force) return;
    busy.current = true;
    const token = ++seq.current;
    if (signalRef.current) signalRef.current.cancelled = true;
    const signal = { cancelled: false };
    signalRef.current = signal;
    if (force) setRefreshing(true);
    try {
      if (!force) {
        const cached = await readHomeCache();
        if (token === seq.current && cached) setFeed(cached);
      }
      const result = await loadHomeFeed({
        showAdult,
        force,
        signal,
        onUpdate: (next) => {
          if (token === seq.current && !signal.cancelled) setFeed(next);
        },
      });
      if (token !== seq.current || signal.cancelled) return;
      setFeed(result.feed);
      const failed = new Set(result.errors.map(e => e.startsWith('kitsu-') ? 'Kitsu' : e.startsWith('mal-') ? 'MyAnimeList' : 'AniList'));
      setError(failed.size ? [...failed].join(', ') + ' could not refresh. Saved results are kept.' : null);
    } catch (e) {
      if (token !== seq.current) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
    } finally {
      if (token === seq.current) {
        busy.current = false;
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [showAdult]);

  useEffect(() => {
    void run(false);
    const refreshTimer = setInterval(() => { if (AppState.currentState === 'active') void run(false); }, 15 * 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run(false);
    });
    return () => {
      seq.current += 1;
      if (signalRef.current) signalRef.current.cancelled = true;
      busy.current = false;
      clearInterval(refreshTimer);
      sub.remove();
    };
  }, [run]);

  const policies = mode === 'adult' ? ADULT_HOME_ROW_POLICIES : DISCOVERY_POLICIES;
  const selection = useMemo(() => {
    if (mode === 'adult') {
      const seen = new Set(recent.map(r => r.item.aid));
      const take = (item: AnimeDetail) => !seen.has(item.aid) && !!seen.add(item.aid);
      const hero = visibleItems(feed, 'adult-trending', mode).slice(0, HOME_HERO_COUNT).filter(take);
      const shelves = ADULT_HOME_ROW_POLICIES.map(policy => ({
        ...policy, items: visibleItems(feed, policy.id, mode).filter(take),
      }));
      return {hero, shelves, poolSize: 0};
    }
    return discover(feed, view, recent.map(r => r.item), favorites, now, seed, previous);
  }, [mode, feed, view, recent, favorites, now, seed, previous]);
  const {hero: heroItems, shelves} = selection;
  const showRecent = mode === 'adult' || view === 'Explore';
  const mixing = mode === 'discover' && view === 'Mix';
  const updatedAt = oldestFetchedAt(
    feed,
    policies.map((policy) => policy.id),
  );
  const visibleCount = heroItems.length + shelves.reduce((n, row) => n + row.items.length, 0);
  const chooseView = (next: ViewName) => {
    if (next === 'Mix' && mixing) {
      setPrevious([...heroItems, ...shelves.flatMap(row => row.items)]);
      setSeed(s => s + 1);
    }
    setView(next);
    setHeroIndex(0);
    heroRef.current?.scrollTo({ x: 0, animated: false });
  };

  const switchMode = (next: DiscoverMode) => {
    setMode(next);
    setHeroIndex(0);
    heroRef.current?.scrollTo({ x: 0, animated: false });
  };

  return (
    <ThemedView style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void run(true);
            }}
            tintColor={Brand.primaryLight}
            colors={[Brand.primary]}
          />
        }>
        <View style={styles.header}>
          <BrandWordmark style={styles.wordmark} />
          <ThemedText style={styles.updated}>
            {refreshing
              ? 'Updating…'
              : updatedAt != null
                ? `Updated ${formatUpdatedAgo(updatedAt, now)}`
                : loading
                  ? 'Loading…'
                  : ''}
          </ThemedText>
        </View>

        {showAdult ? (
          <View style={styles.segment}>
            <SegmentButton
              label="Discover"
              selected={mode === 'discover'}
              onPress={() => switchMode('discover')}
            />
            <SegmentButton
              label="18+"
              adult
              selected={mode === 'adult'}
              onPress={() => switchMode('adult')}
            />
          </View>
        ) : null}

        {mode === 'discover' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.views}>
            {views.map(option => (
              <Pressable key={option} accessibilityRole="button" accessibilityState={{selected: option === view}}
                onPress={() => chooseView(option)} style={[styles.viewButton, option === view && styles.selectedView]}>
                <ThemedText style={[styles.viewText, option === view && styles.selectedText]}>
                  {option === 'Mix' ? mixing && selection.poolSize > 1 ? '↻ Shuffle' : 'Mix' : option}
                </ThemedText>
              </Pressable>
            ))}
          </ScrollView>
        )}
        {needsSource && showRecent && (
          <Pressable accessibilityRole="button" onPress={() => router.push('/settings')}
            style={({pressed}) => [styles.setup, {opacity: pressed ? 0.72 : 1}]}>
            <View style={{flex: 1}}>
              <ThemedText style={styles.setupTitle}>Add your first source</ThemedText>
              <ThemedText style={styles.setupText}>Paste a search results link in Settings. You can browse without one.</ThemedText>
            </View>
            <ThemedText style={styles.setupArrow}>›</ThemedText>
          </Pressable>
        )}
        {showRecent && !!shelf.length && (
          <View style={styles.row}>
            <View style={styles.rowHeader}>
              <ThemedText style={styles.rowTitle}>Recently opened</ThemedText>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowScroll}>
              {shelf.map(({item, watched}) => (
                <View key={item.aid}>
                  <PosterCard item={item} now={now} onPress={() => openDetails(item)} />
                  {watched > 0 && <ThemedText style={styles.progress}>
                    {watched === item.episodeCount ? 'Completed' : 'Next · Ep ' + (watched + 1)}
                  </ThemedText>}
                </View>
              ))}
            </ScrollView>
          </View>
        )}
        {loading && visibleCount === 0 ? (
          <HomeSkeleton width={width} />
        ) : visibleCount === 0 && !(showRecent && shelf.length) ? (
          mixing && !error ? (
            <Pressable onPress={() => chooseView('Explore')} style={styles.empty}>
              <ThemedText style={styles.emptyTitle}>No fresh picks right now</ThemedText>
              <ThemedText style={styles.seeAll}>Back to Explore</ThemedText>
            </Pressable>
          ) :
          <Pressable onPress={() => void run(true)} style={styles.empty}>
            <ThemedText style={styles.emptyTitle}>
              {error ? "Couldn't load Discover" : 'Nothing here yet'}
            </ThemedText>
            <ThemedText style={styles.emptyText}>
              {error ?? 'Pull to refresh, or tap to try AniList again.'}
            </ThemedText>
          </Pressable>
        ) : (
          <>
            {error ? <ThemedText style={styles.partialError}>{error}</ThemedText> : null}
            {heroItems.length > 0 ? (
              <>
                <ScrollView
                  ref={heroRef}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onScroll={(event) => {
                    const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
                    const clamped = Math.max(0, Math.min(heroItems.length - 1, next));
                    setHeroIndex((current) => (current === clamped ? current : clamped));
                  }}
                  scrollEventThrottle={32}>
                  {heroItems.map((item) => (
                    <HeroSlide
                      key={item.aid}
                      item={item}
                      width={width}
                      now={now}
                      onSearch={() => void searchTitle(item)}
                      onDetails={() => openDetails(item)}
                    />
                  ))}
                </ScrollView>
                {heroItems.length > 1 && <View style={styles.dots}>
                  {heroItems.map((item, index) => (
                    <View
                      key={item.aid}
                      style={[styles.dot, index === heroIndex && styles.dotOn]}
                    />
                  ))}
                </View>}
              </>
            ) : null}
            {shelves.map((policy) => (
              <PosterRow
                key={mixing ? String(seed) : policy.id}
                policy={policy}
                items={policy.items}
                now={now}
                onSeeAll={policy.seeAllCategory ? () => openCategory(policy.seeAllCategory!) : undefined}
              />
            ))}
          </>
        )}
        <ThemedText style={styles.credits}>{mode === 'adult' ? 'AniList' : 'AniList  ·  Kitsu  ·  MyAnimeList via Jikan'}</ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

function visibleItems(
  feed: HomeCache<AnimeDetail> | null,
  rowId: string,
  mode: DiscoverMode,
): AnimeDetail[] {
  const all = feed?.rows[rowId]?.items ?? [];
  const items = rowId === 'next-episodes' ? all.filter(a => (a.nextAiringAt ?? 0) * 1000 > Date.now()) : all;
  return mode === 'adult' ? onlyAdult(items) : excludeAdult(items, false);
}

function openCategory(category: string) {
  router.navigate({
    pathname: '/browse',
    params: { category, nonce: String(Date.now()) },
  });
}

function openDetails(item: AnimeDetail) {
  router.push({
    pathname: '/anime/[aid]',
    params: { aid: String(item.aid), item: JSON.stringify(item) },
  });
}

async function searchTitle(item: AnimeDetail) {
  try {
    const sources = await loadSources();
    if (sources.length === 0) {
      Alert.alert(
        'Add a source',
        'Add a search URL in Settings and Anime DB will open this title in the shielded browser.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Add source', onPress: () => router.push('/settings') },
        ],
      );
      return;
    }
    if (sources.length > 1) return openDetails(item);
    await launch(sources[0], item.title);
    await remember(item).catch(() => {});
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    Alert.alert('Could not open URL', msg);
  }
}

function SegmentButton({
  label,
  selected,
  adult,
  onPress,
}: {
  label: string;
  selected: boolean;
  adult?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.segmentBtn,
        selected && (adult ? styles.segmentBtnAdult : styles.segmentBtnOn),
      ]}>
      <ThemedText
        style={[
          styles.segmentLabel,
          selected && (adult ? styles.segmentLabelAdult : styles.segmentLabelOn),
        ]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function HeroSlide({
  item,
  width,
  now,
  onSearch,
  onDetails,
}: {
  item: AnimeDetail;
  width: number;
  now: number;
  onSearch: () => void;
  onDetails: () => void;
}) {
  const image = item.bannerUrl || item.pictureUrl;
  const year = yearOf(item);
  const meta = [item.rating != null ? `★ ${item.rating.toFixed(1)}` : null, formatLabel(item.type), year]
    .filter(Boolean)
    .join('  ·  ');
  const airing = airingLabel(item, now);
  const synopsis = shortSynopsis(item.description);

  return (
    <View style={[styles.heroPage, { width }]}>
      <View style={styles.heroCard}>
        {image ? (
          <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.heroFallback]} />
        )}
        <LinearGradient
          colors={['rgba(0,0,0,0.15)', 'rgba(6,5,16,0.54)', 'rgba(8,8,10,0.94)']}
          locations={[0, 0.42, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={styles.heroBody}>
          {airing ? (
            <View style={styles.airingChip}>
              <ThemedText lightColor="#fff" darkColor="#fff" style={styles.airingChipText}>
                {airing}
              </ThemedText>
            </View>
          ) : null}
          <ThemedText
            lightColor="#fff"
            darkColor="#fff"
            numberOfLines={2}
            style={styles.heroTitle}>
            {item.title}
          </ThemedText>
          {meta ? (
            <ThemedText lightColor="#fff" darkColor="#fff" style={styles.heroMeta}>
              {meta}
            </ThemedText>
          ) : null}
          {synopsis ? (
            <ThemedText lightColor="#fff" darkColor="#fff" numberOfLines={2} style={styles.heroSynopsis}>
              {synopsis}
            </ThemedText>
          ) : null}
          <View style={styles.heroActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Search ${item.title}`}
              onPress={onSearch}
              style={({ pressed }) => [styles.searchBtn, pressed && styles.btnPressed]}>
              <ThemedText lightColor="#fff" darkColor="#fff" style={styles.searchBtnText}>
                Sources
              </ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Details for ${item.title}`}
              onPress={onDetails}
              style={({ pressed }) => [styles.detailsBtn, pressed && styles.btnPressed]}>
              <ThemedText lightColor="#fff" darkColor="#fff" style={styles.detailsBtnText}>
                Details
              </ThemedText>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function PosterRow({
  policy,
  items,
  now,
  onSeeAll,
}: {
  policy: {title: string};
  items: AnimeDetail[];
  now: number;
  onSeeAll?: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <ThemedText style={styles.rowTitle}>{policy.title}</ThemedText>
        {onSeeAll && <Pressable accessibilityRole="button" onPress={onSeeAll} hitSlop={8}>
          <ThemedText style={styles.seeAll}>See all</ThemedText>
        </Pressable>}
      </View>
      <FlatList horizontal data={items} initialNumToRender={4} windowSize={5}
        maxToRenderPerBatch={5} showsHorizontalScrollIndicator={false}
        keyExtractor={item => String(item.aid)} contentContainerStyle={styles.rowScroll}
        renderItem={({item}) => <PosterCard item={item} now={now} onPress={() => openDetails(item)} />}
      />
    </View>
  );
}

function PosterCard({
  item,
  now,
  onPress,
}: {
  item: AnimeDetail;
  now: number;
  onPress: () => void;
}) {
  const airing = airingLabel(item, now);
  const meta = posterMeta(item);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.title}
      onPress={onPress}
      style={({ pressed }) => [styles.poster, pressed && styles.posterPressed]}>
      <View style={styles.posterArt}>
        {item.pictureUrl ? (
          <Image source={{ uri: item.pictureUrl }} style={styles.posterImage} contentFit="cover" />
        ) : (
          <View style={styles.posterImage} />
        )}
        {item.rating != null ? (
          <View style={styles.ratingBadge}>
            <ThemedText lightColor="#fff" darkColor="#fff" style={styles.ratingBadgeText}>
              ★ {item.rating.toFixed(1)}
            </ThemedText>
          </View>
        ) : null}
        {airing ? (
          <View style={styles.posterAiring}>
            <ThemedText lightColor="#fff" darkColor="#fff" numberOfLines={1} style={styles.posterAiringText}>
              {airing}
            </ThemedText>
          </View>
        ) : null}
      </View>
      <ThemedText numberOfLines={2} style={styles.posterTitle}>
        {item.title}
      </ThemedText>
      {item.catalogProvider && item.catalogProvider !== 'AniList' && (
        <ThemedText numberOfLines={1} style={styles.posterMeta}>{item.catalogProvider}</ThemedText>
      )}
      {meta ? (
        <ThemedText numberOfLines={2} style={styles.posterMeta}>
          {meta}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

function HomeSkeleton({ width }: { width: number }) {
  return (
    <View>
      <View style={[styles.heroPage, { width }]}>
        <View style={[styles.heroCard, styles.skeletonBlock]} />
      </View>
      <View style={styles.row}>
        <View style={[styles.skeletonLine, { width: 140 }]} />
        <View style={styles.rowScroll}>
          {Array.from({ length: 4 }).map((_, index) => (
            <View key={index} style={styles.skeletonPoster} />
          ))}
        </View>
      </View>
    </View>
  );
}

function formatLabel(type: string | null): string | null {
  if (!type) return null;
  switch (type) {
    case 'TV':
      return 'TV';
    case 'TV_SHORT':
      return 'TV Short';
    case 'MOVIE':
      return 'Movie';
    case 'SPECIAL':
      return 'Special';
    case 'OVA':
      return 'OVA';
    case 'ONA':
      return 'ONA';
    case 'MUSIC':
      return 'Music';
    default:
      return type;
  }
}

function yearOf(item: AnimeDetail): string | null {
  if (item.startDate) {
    const match = item.startDate.match(/^(\d{4})/);
    if (match) return match[1];
  }
  if (item.season) {
    const match = item.season.match(/(\d{4})/);
    if (match) return match[1];
  }
  return null;
}

function shortSynopsis(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= 180) return clean;
  const sliced = clean.slice(0, 180).replace(/\s+\S*$/, '');
  return `${sliced || clean.slice(0, 180)}…`;
}

function airingLabel(item: AnimeDetail, now: number): string | null {
  if (item.nextEpisode == null || item.nextAiringAt == null) return null;
  const countdown = formatAiringCountdown(item.nextAiringAt, now);
  if (!countdown || item.nextAiringAt * 1000 < now) return null;
  return `Ep ${item.nextEpisode} · ${countdown}`;
}

function posterMeta(item: AnimeDetail): string {
  return [
    item.startDate && item.startDate.length === 10 ? item.startDate : null,
    formatLabel(item.type),
    item.episodeCount != null ? `${item.episodeCount} ep` : null,
    item.duration ? `${item.duration}m` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const styles = StyleSheet.create({
  views: { paddingHorizontal: 16, gap: 6, paddingVertical: 8 },
  viewButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, backgroundColor: '#242336' },
  selectedView: { backgroundColor: '#ded5ff' },
  viewText: { fontWeight: '700', fontSize: 14, color: '#d6d4e4' },
  selectedText: { color: '#211342' },
  credits: { color: '#aaa5bc', fontSize: 12, textAlign: 'center', marginTop: 24 },
  setup: { flexDirection: 'row', alignItems: 'center', gap: 16, marginHorizontal: 16, marginBottom: 16, padding: 16, backgroundColor: '#211c38', borderRadius: 18, borderWidth: 1, borderColor: '#514376' },
  setupTitle: { fontSize: 16, fontWeight: '700', color: '#f2eeff' },
  setupText: { fontSize: 13, lineHeight: 18, color: '#cec5e4', marginTop: 4 },
  setupArrow: { fontSize: 30, lineHeight: 36, color: '#bcabff' },
  progress: { color: '#67e8f9', fontWeight: '600', fontSize: 12 },
  container: { flex: 1 },
  scroll: { paddingBottom: 28 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  wordmark: { width: 168, height: 40 },
  updated: { fontSize: 12, opacity: 0.55, marginBottom: 6, flexShrink: 1, textAlign: 'right' },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnOn: { backgroundColor: 'rgba(103,232,249,0.16)' },
  segmentBtnAdult: { backgroundColor: 'rgba(251,113,133,0.18)' },
  segmentLabel: { fontSize: 13, fontWeight: '700', opacity: 0.6 },
  segmentLabelOn: { color: '#67e8f9', opacity: 1 },
  segmentLabelAdult: { color: '#fda4af', opacity: 1 },
  partialError: {
    marginHorizontal: 16,
    marginTop: 8,
    fontSize: 12,
    color: '#e57373',
  },
  heroPage: { paddingTop: 12 },
  heroCard: {
    marginHorizontal: 16,
    minHeight: 350,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#141416',
  },
  heroFallback: { backgroundColor: '#1a1a1c' },
  heroBody: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 106,
    gap: 6,
  },
  airingChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  airingChipText: { fontSize: 12, fontWeight: '700' },
  heroTitle: {
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 8,
  },
  heroMeta: { fontSize: 13, fontWeight: '700', opacity: 0.92 },
  heroSynopsis: { fontSize: 13, lineHeight: 18, opacity: 0.88 },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  searchBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: Brand.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: { fontSize: 15, fontWeight: '800' },
  detailsBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  detailsBtnText: { fontSize: 15, fontWeight: '700' },
  btnPressed: { opacity: 0.82 },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  dotOn: { width: 16, backgroundColor: '#fff' },
  row: { marginTop: 18 },
  rowHeader: {
    paddingHorizontal: 16,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: { flexShrink: 1, fontSize: 18, fontWeight: '800' },
  seeAll: { color: Brand.primaryLight, fontSize: 13, fontWeight: '700' },
  rowScroll: { flexDirection: 'row', paddingLeft: 16, paddingRight: 6 },
  poster: { width: 132, marginRight: 10 },
  posterPressed: { opacity: 0.8 },
  posterArt: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#1a1a1c' },
  posterImage: { width: 132, height: 198, backgroundColor: '#1a1a1c' },
  ratingBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  ratingBadgeText: { fontSize: 11, fontWeight: '700' },
  posterAiring: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  posterAiringText: { fontSize: 11, fontWeight: '700' },
  posterTitle: { marginTop: 8, fontSize: 13, lineHeight: 16, fontWeight: '700' },
  posterMeta: { marginTop: 3, fontSize: 11, lineHeight: 14, opacity: 0.62 },
  empty: { paddingHorizontal: 28, paddingVertical: 48, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '800' },
  emptyText: { fontSize: 13, opacity: 0.65, textAlign: 'center', lineHeight: 18 },
  skeletonBlock: { backgroundColor: 'rgba(127,127,127,0.16)' },
  skeletonLine: {
    height: 16,
    marginLeft: 16,
    marginBottom: 10,
    borderRadius: 6,
    backgroundColor: 'rgba(127,127,127,0.16)',
  },
  skeletonPoster: {
    width: 132,
    height: 198,
    marginRight: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(127,127,127,0.16)',
  },
});
