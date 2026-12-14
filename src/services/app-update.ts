import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';

import { readJson, writeJson } from './storage';
import {
  UpdateOffer,
  isNewerVersion,
  selectUpdate,
  shouldRunUpdateCheck,
} from './version-compare';

const RELEASES_URL =
  'https://api.github.com/repos/shemeshrazaya-code/anidb-launcher-mobile/releases?per_page=15';

const LAST_CHECK_KEY = 'update-check-at-v1';
const OFFER_KEY = 'update-offer-v1';
const DISMISS_KEY = 'update-dismissed-version-v1';

export type UpdateCheckResult =
  | { status: 'update'; offer: UpdateOffer }
  | { status: 'current' }
  | { status: 'offline' };

export function installedVersion(): string {
  return Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? '0.0.0';
}

function offerIfNewer(value: UpdateOffer | null, installed: string): UpdateOffer | null {
  if (!value || typeof value.version !== 'string' || typeof value.url !== 'string') return null;
  return isNewerVersion(value.version, installed) ? value : null;
}

let offer: UpdateOffer | null = null;
let dismissed: string | null = null;
let bootstrapped: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

async function runUpdateCheck(force: boolean): Promise<UpdateCheckResult> {
  const now = Date.now();
  const installed = installedVersion();
  if (!force) {
    const last = await readJson<number | null>(LAST_CHECK_KEY, null);
    if (!shouldRunUpdateCheck(last, now)) {
      const cached = offerIfNewer(await readJson<UpdateOffer | null>(OFFER_KEY, null), installed);
      offer = cached;
      emit();
      return cached ? { status: 'update', offer: cached } : { status: 'current' };
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(RELEASES_URL, {
      signal: ctrl.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'AnimeDB',
      },
    });
    if (!res.ok) return { status: 'offline' };
    const json: unknown = await res.json();
    await writeJson(LAST_CHECK_KEY, Date.now());
    const next = selectUpdate(json, installed);
    offer = next;
    await writeJson(OFFER_KEY, next);
    emit();
    return next ? { status: 'update', offer: next } : { status: 'current' };
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

function bootstrap(): Promise<void> {
  if (!bootstrapped) {
    bootstrapped = (async () => {
      const [storedOffer, storedDismissed] = await Promise.all([
        readJson<UpdateOffer | null>(OFFER_KEY, null),
        readJson<string | null>(DISMISS_KEY, null),
      ]);
      offer = offerIfNewer(storedOffer, installedVersion());
      dismissed = typeof storedDismissed === 'string' ? storedDismissed : null;
      emit();
      await runUpdateCheck(false);
    })().catch(() => {
      // A failed boot check stays silent. The next launch or Settings retry.
    });
  }
  return bootstrapped;
}

export function useAppUpdate(): {
  offer: UpdateOffer | null;
  bannerVisible: boolean;
  checking: boolean;
  dismiss: () => Promise<void>;
  check: (opts?: { force?: boolean }) => Promise<UpdateCheckResult>;
} {
  const [, setTick] = useState(0);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const listener = () => setTick((n) => n + 1);
    listeners.add(listener);
    bootstrap().catch(() => {});
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const dismiss = useCallback(async () => {
    if (!offer) return;
    dismissed = offer.version;
    await writeJson(DISMISS_KEY, dismissed);
    emit();
  }, []);

  const check = useCallback(async (opts?: { force?: boolean }) => {
    setChecking(true);
    try {
      return await runUpdateCheck(!!opts?.force);
    } finally {
      setChecking(false);
    }
  }, []);

  const bannerVisible =
    offer != null && (dismissed == null || isNewerVersion(offer.version, dismissed));

  return { offer, bannerVisible, dismiss, check, checking };
}
