import {
  ADULT_HOME_ROW_POLICIES,
  DAILY_ROW_MAX_AGE_MS,
  DAY_MS,
  FAST_ROW_MAX_AGE_MS,
  HOME_ROW_POLICIES,
  HOUR_MS,
  applyFreshRows,
  buildHomeRowVariables,
  currentAnimeSeason,
  formatAiringCountdown,
  formatUpdatedAgo,
  homePolicies,
  oldestFetchedAt,
  rowsDueForRefresh,
} from '../freshness';

const NOW = Date.UTC(2026, 11, 14, 18, 0, 0);

describe('home row freshness', () => {
  it('refreshes trending and airing every few hours, and other rows at least daily', () => {
    expect(FAST_ROW_MAX_AGE_MS).toBeGreaterThanOrEqual(2 * HOUR_MS);
    expect(FAST_ROW_MAX_AGE_MS).toBeLessThanOrEqual(6 * HOUR_MS);
    expect(DAILY_ROW_MAX_AGE_MS).toBeLessThanOrEqual(DAY_MS);

    for (const row of [...HOME_ROW_POLICIES, ...ADULT_HOME_ROW_POLICIES]) {
      if (row.id === 'trending' || row.id === 'airing' || row.id === 'adult-trending') {
        expect(row.maxAgeMs).toBe(FAST_ROW_MAX_AGE_MS);
      } else {
        expect(row.maxAgeMs).toBeLessThanOrEqual(DAILY_ROW_MAX_AGE_MS);
      }
    }
  });

  it('leaves a fresh row alone and marks missing or expired rows', () => {
    const policies = HOME_ROW_POLICIES;
    const cache = {
      rows: {
        trending: { fetchedAt: NOW - (FAST_ROW_MAX_AGE_MS - 1000) },
        airing: { fetchedAt: NOW - FAST_ROW_MAX_AGE_MS },
        new: { fetchedAt: NOW - 60_000 },
      },
    };

    expect(rowsDueForRefresh(cache, policies, NOW)).toEqual(['airing', 'upcoming', 'popular']);
    expect(rowsDueForRefresh(cache, policies, NOW, true)).toEqual(policies.map((row) => row.id));
  });

  it('replaces a stale row instead of appending to it', () => {
    const cache = applyFreshRows(
      {
        rows: {
          trending: { fetchedAt: NOW - DAY_MS, items: [{ aid: 1 }, { aid: 2 }] },
          popular: { fetchedAt: NOW, items: [{ aid: 9 }] },
        },
      },
      [{ id: 'trending', fetchedAt: NOW, items: [{ aid: 3 }] }],
    );

    expect(cache.rows.trending.items.map((item) => item.aid)).toEqual([3]);
    expect(cache.rows.trending.fetchedAt).toBe(NOW);
    expect(cache.rows.popular.items.map((item) => item.aid)).toEqual([9]);
    expect(cache.rows.trending.items).not.toBe(
      applyFreshRows(cache, [{ id: 'trending', fetchedAt: NOW, items: [{ aid: 3 }] }]).rows.trending
        .items,
    );
  });

  it('reports the oldest visible row and a readable age', () => {
    const cache = {
      rows: {
        trending: { fetchedAt: NOW - 2 * HOUR_MS },
        popular: { fetchedAt: NOW - 20 * HOUR_MS },
      },
    };
    expect(oldestFetchedAt(cache, ['trending', 'popular'])).toBe(NOW - 20 * HOUR_MS);
    expect(formatUpdatedAgo(NOW - 5 * 60_000, NOW)).toBe('5m ago');
    expect(formatUpdatedAgo(NOW - 3 * HOUR_MS, NOW)).toBe('3h ago');
    expect(formatUpdatedAgo(NOW - 3 * DAY_MS, NOW)).toBe('3d ago');
  });

  it('hides adult rows until 18+ is on', () => {
    expect(homePolicies(false).map((row) => row.id)).toEqual(HOME_ROW_POLICIES.map((row) => row.id));
    expect(homePolicies(true).some((row) => row.adult)).toBe(true);
    expect(homePolicies(false).some((row) => row.adult)).toBe(false);
  });
});

describe('home row queries', () => {
  it('asks AniList for this season and keeps adult titles out of safe rows', () => {
    expect(currentAnimeSeason(NOW)).toEqual({ season: 'FALL', seasonYear: 2026 });

    const airing = buildHomeRowVariables('airing', NOW);
    expect(airing).toMatchObject({
      status: 'RELEASING',
      season: 'FALL',
      seasonYear: 2026,
      isAdult: false,
    });

    const fresh = buildHomeRowVariables('new', NOW);
    expect(fresh).toMatchObject({
      sort: ['START_DATE_DESC'],
      statusIn: ['RELEASING', 'FINISHED'],
      startDateGreater: 20261207,
      startDateLesser: 20261215,
      isAdult: false,
    });

    for (const row of HOME_ROW_POLICIES) {
      expect(buildHomeRowVariables(row.id, NOW)?.isAdult).toBe(false);
    }
  });

  it('requests isAdult titles for the 18+ rows', () => {
    for (const row of ADULT_HOME_ROW_POLICIES) {
      expect(buildHomeRowVariables(row.id, NOW)?.isAdult).toBe(true);
    }
    expect(buildHomeRowVariables('adult-top', NOW)?.sort).toEqual(['SCORE_DESC']);
    expect(buildHomeRowVariables('adult-new', NOW)?.startDateGreater).toBe(19000101);
    expect(buildHomeRowVariables('nope', NOW)).toBeNull();
  });
});

describe('airing countdown', () => {
  it('formats the wait until the next episode', () => {
    expect(formatAiringCountdown(NOW / 1000 - 10, NOW)).toBe('now');
    expect(formatAiringCountdown(NOW / 1000 + 20 * 60, NOW)).toBe('in 20m');
    expect(formatAiringCountdown(NOW / 1000 + 5 * 3600, NOW)).toBe('in 5h');
    expect(formatAiringCountdown(NOW / 1000 + 3 * 86400, NOW)).toBe('in 3d');
    expect(formatAiringCountdown(Number.NaN, NOW)).toBeNull();
  });
});

it('limits premiere discovery to the next month', () => {
  expect(buildHomeRowVariables('premieres', NOW)).toMatchObject({
    sort: ['START_DATE'], status: 'NOT_YET_RELEASED', isAdult: false,
    startDateGreater: 20261213, startDateLesser: 20270114,
  });
});
