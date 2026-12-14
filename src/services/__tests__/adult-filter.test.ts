import AsyncStorage from '@react-native-async-storage/async-storage';

import { CATEGORIES } from '../anilist';
import { loadAppSettings, saveAppSettings } from '../app-settings';
import {
  ADULT_CONTENT_DEFAULT,
  anilistIsAdultVariable,
  excludeAdult,
  filterCategories,
  onlyAdult,
} from '../adult-filter';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///mock/',
  getInfoAsync: jest.fn(async () => ({ exists: false })),
  makeDirectoryAsync: jest.fn(),
  readAsStringAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));

const sample = [
  { aid: 1, isAdult: false },
  { aid: 2, isAdult: true },
];

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('adult filter', () => {
  it('defaults 18+ to off and keeps an explicit opt-in', async () => {
    expect(ADULT_CONTENT_DEFAULT).toBe(false);
    expect((await loadAppSettings()).hentaiEnabled).toBe(false);

    await saveAppSettings({ hentaiEnabled: true });
    expect((await loadAppSettings()).hentaiEnabled).toBe(true);
  });

  it('drops adult titles unless the switch is on, and can select only adult titles', () => {
    expect(excludeAdult(sample, false).map((item) => item.aid)).toEqual([1]);
    expect(excludeAdult(sample, true)).toEqual(sample);
    expect(onlyAdult(sample).map((item) => item.aid)).toEqual([2]);
  });

  it('sends isAdult false for a safe search and null so an opted-in search includes both', () => {
    expect(anilistIsAdultVariable(false)).toBe(false);
    expect(anilistIsAdultVariable(true)).toBeNull();
  });

  it('hides the Hentai category until 18+ is on', () => {
    const hentai = CATEGORIES.find((category) => category.id === 'hentai');
    expect(hentai?.adult).toBe(true);

    expect(filterCategories(CATEGORIES, false).some((category) => category.adult)).toBe(false);
    expect(filterCategories(CATEGORIES, true).some((category) => category.id === 'hentai')).toBe(
      true,
    );
  });
});
