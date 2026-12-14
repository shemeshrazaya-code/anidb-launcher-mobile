import { useCallback, useEffect, useState } from 'react';

import { ADULT_CONTENT_DEFAULT } from './adult-filter';
import { readJson, writeJson } from './storage';

export interface AppSettings {
  /**
   * Opt-in 18+ content: Home's 18+ section, the Hentai category, and adult
   * titles in search. Off until the user turns it on.
   */
  hentaiEnabled: boolean;
}

const STORAGE_KEY = 'app-settings-v1';
const DEFAULTS: AppSettings = { hentaiEnabled: ADULT_CONTENT_DEFAULT };

export async function loadAppSettings(): Promise<AppSettings> {
  const stored = await readJson<AppSettings | null>(STORAGE_KEY, null);
  return { ...DEFAULTS, ...(stored ?? {}) };
}

export async function saveAppSettings(s: AppSettings): Promise<void> {
  await writeJson(STORAGE_KEY, s);
}

const subscribers = new Set<(s: AppSettings) => void>();

export function subscribeAppSettings(cb: (s: AppSettings) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

function notify(s: AppSettings): void {
  for (const cb of subscribers) cb(s);
}

export function useAppSettings(): {
  settings: AppSettings;
  setHentaiEnabled: (v: boolean) => Promise<void>;
} {
  const [settings, setSettings] = useState<AppSettings>(DEFAULTS);

  useEffect(() => {
    let cancelled = false;
    loadAppSettings().then((s) => {
      if (!cancelled) setSettings(s);
    });
    const unsub = subscribeAppSettings((s) => {
      if (!cancelled) setSettings(s);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const setHentaiEnabled = useCallback(async (v: boolean) => {
    const next: AppSettings = { ...settings, hentaiEnabled: v };
    await saveAppSettings(next);
    setSettings(next);
    notify(next);
  }, [settings]);

  return { settings, setHentaiEnabled };
}
