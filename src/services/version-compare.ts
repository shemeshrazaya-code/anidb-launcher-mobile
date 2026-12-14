export const UPDATE_CHECK_INTERVAL_MS = 20 * 60 * 60 * 1000;

export interface ReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

export interface GithubRelease {
  tag_name?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: ReleaseAsset[];
}

export interface UpdateOffer {
  /** Bare version, without a leading v. */
  version: string;
  /** Direct APK when the release has one, otherwise the release page. */
  url: string;
  releaseUrl: string;
}

export function bareVersion(input: string): string {
  return input.trim().replace(/^v/i, '').split('-')[0].split('+')[0];
}

function versionParts(input: string): number[] {
  const cleaned = bareVersion(input);
  if (!cleaned) return [0];
  return cleaned.split('.').map((part) => {
    const value = parseInt(part, 10);
    return Number.isFinite(value) ? value : 0;
  });
}

/** 1 when `a` is newer, -1 when `b` is newer, 0 when they match. */
export function compareVersions(a: string, b: string): number {
  const av = versionParts(a);
  const bv = versionParts(b);
  const len = Math.max(av.length, bv.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (av[i] ?? 0) - (bv[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(latest: string, installed: string): boolean {
  return compareVersions(latest, installed) > 0;
}

/** Newest stable release that is ahead of `installed`, or null. */
export function selectUpdate(releases: unknown, installed: string): UpdateOffer | null {
  if (!Array.isArray(releases)) return null;
  let best: UpdateOffer | null = null;
  for (const entry of releases) {
    if (!entry || typeof entry !== 'object') continue;
    const release = entry as GithubRelease;
    if (release.draft || release.prerelease) continue;
    if (typeof release.tag_name !== 'string' || typeof release.html_url !== 'string') continue;
    if (!isNewerVersion(release.tag_name, installed)) continue;
    if (best && compareVersions(release.tag_name, best.version) <= 0) continue;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apk = assets.find(
      (asset) =>
        !!asset &&
        typeof asset.name === 'string' &&
        asset.name.toLowerCase().endsWith('.apk') &&
        typeof asset.browser_download_url === 'string',
    );
    best = {
      version: bareVersion(release.tag_name),
      url: apk?.browser_download_url ?? release.html_url,
      releaseUrl: release.html_url,
    };
  }
  return best;
}

/** True when the last successful check is missing or older than about a day. */
export function shouldRunUpdateCheck(
  lastCheckedAt: number | null,
  now: number,
  interval = UPDATE_CHECK_INTERVAL_MS,
): boolean {
  if (lastCheckedAt == null || !Number.isFinite(lastCheckedAt)) return true;
  return now - lastCheckedAt >= interval;
}
