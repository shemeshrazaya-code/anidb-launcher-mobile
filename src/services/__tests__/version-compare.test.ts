import {
  UPDATE_CHECK_INTERVAL_MS,
  compareVersions,
  isNewerVersion,
  selectUpdate,
  shouldRunUpdateCheck,
} from '../version-compare';

describe('compareVersions', () => {
  it('orders dotted versions and ignores a leading v', () => {
    expect(compareVersions('0.4.0', '0.5.0')).toBe(-1);
    expect(compareVersions('v0.5.0', '0.5.0')).toBe(0);
    expect(compareVersions('0.5', '0.5.0')).toBe(0);
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
    expect(compareVersions('0.5.0', '0.4.9')).toBe(1);
    expect(isNewerVersion('v0.5.0', '0.4.0')).toBe(true);
    expect(isNewerVersion('0.4.0', '0.5.0')).toBe(false);
  });
});

describe('selectUpdate', () => {
  const releases = [
    {
      tag_name: 'v0.6.0-rc.1',
      html_url: 'https://example.com/rc',
      prerelease: true,
      assets: [{ name: 'app.apk', browser_download_url: 'https://example.com/rc.apk' }],
    },
    {
      tag_name: 'v0.4.0',
      html_url: 'https://example.com/040',
      draft: false,
      prerelease: false,
      assets: [],
    },
    {
      tag_name: 'v0.5.0',
      html_url: 'https://example.com/050',
      draft: false,
      prerelease: false,
      assets: [
        { name: 'notes.txt', browser_download_url: 'https://example.com/notes' },
        { name: 'AnimeDB-0.5.0.apk', browser_download_url: 'https://example.com/050.apk' },
      ],
    },
    {
      tag_name: 'v0.5.1',
      html_url: 'https://example.com/051',
      draft: true,
      prerelease: false,
      assets: [{ name: 'app.apk', browser_download_url: 'https://example.com/draft.apk' }],
    },
  ];

  it('picks the newest stable release and prefers its APK', () => {
    expect(selectUpdate(releases, '0.4.0')).toEqual({
      version: '0.5.0',
      url: 'https://example.com/050.apk',
      releaseUrl: 'https://example.com/050',
    });
  });

  it('falls back to the release page when there is no APK', () => {
    const pageOnly = [
      {
        tag_name: 'v0.5.0',
        html_url: 'https://example.com/050',
        assets: [{ name: 'checksum.txt', browser_download_url: 'https://example.com/sum' }],
      },
    ];
    expect(selectUpdate(pageOnly, '0.4.0')?.url).toBe('https://example.com/050');
  });

  it('returns null when installed is current, or the payload is not a list', () => {
    expect(selectUpdate(releases, '0.5.0')).toBeNull();
    expect(selectUpdate(releases, '0.9.0')).toBeNull();
    expect(selectUpdate({ message: 'Not Found' }, '0.1.0')).toBeNull();
  });
});

describe('shouldRunUpdateCheck', () => {
  const now = 1_700_000_000_000;

  it('runs on first launch and again after about a day', () => {
    expect(shouldRunUpdateCheck(null, now)).toBe(true);
    expect(shouldRunUpdateCheck(now - (UPDATE_CHECK_INTERVAL_MS - 1000), now)).toBe(false);
    expect(shouldRunUpdateCheck(now - UPDATE_CHECK_INTERVAL_MS, now)).toBe(true);
    expect(UPDATE_CHECK_INTERVAL_MS).toBeGreaterThanOrEqual(18 * 60 * 60 * 1000);
    expect(UPDATE_CHECK_INTERVAL_MS).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });
});
