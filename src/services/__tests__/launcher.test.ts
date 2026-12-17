import { openURL } from 'expo-linking';
import { NativeModules } from 'react-native';
import { launch } from '../launcher';

jest.mock('expo-linking', () => ({ openURL: jest.fn() }));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: { ShieldedBrowser: { openUrl: jest.fn() } },
}));

const source = { name: 'Local', searchUrlTemplate: 'https://example.org/search?q={query}' };
it('opens the selected search inside GeckoView with UTF-8 encoding', async () => {
  const expected = 'https://example.org/search?q=%E7%8C%AB%20%26%20Me';
  await expect(launch(source, '猫 & Me')).resolves.toBe(expected);
  expect(NativeModules.ShieldedBrowser.openUrl).toHaveBeenCalledWith(expected);
  expect(openURL).not.toHaveBeenCalled();
});
it('keeps a browser failure from silently launching an external app', async () => {
  NativeModules.ShieldedBrowser.openUrl.mockRejectedValueOnce(new Error('Unavailable'));
  await expect(launch(source, 'Test')).rejects.toThrow('Unavailable');
  expect(openURL).not.toHaveBeenCalled();
});
