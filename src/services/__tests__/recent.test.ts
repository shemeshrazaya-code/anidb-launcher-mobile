import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AnimeDetail } from '@/src/types/anime';
import { forget, getRecent, remember } from '../recent';

const show = (aid: number) => ({ aid, title: 'Show ' + aid, episodeCount: 12 } as AnimeDetail);
beforeEach(async () => { await AsyncStorage.clear(); });
it('keeps manual progress on relaunch and orders each series once', async () => {
  await Promise.all([remember(show(1), 5), remember(show(2)), remember(show(1))]);
  expect(await getRecent()).toEqual([{item: show(1), watched: 5}, {item: show(2), watched: 0}]);
  await forget(1);
  expect(await getRecent()).toEqual([{item: show(2), watched: 0}]);
});
it('bounds history and episode progress', async () => {
  for (let n = 1; n <= 31; n++) await remember(show(n), 40);
  expect(await getRecent()).toHaveLength(30);
  expect((await getRecent())[0].watched).toBe(12);
});
it('preserves progress even after a series drops off Home', async () => {
  await remember(show(1), 7);
  for (let id = 2; id <= 31; id++) await remember(show(id));
  await remember(show(1));
  expect((await getRecent())[0].watched).toBe(7);
});
