import Storage from 'expo-sqlite/kv-store';

import type { ThemePreference } from '@/constants/palette';

export const DEFAULT_WARKOP_NAME = 'Warkop NotaKu';
const WARKOP_NAME_KEY = 'notaku.warkop_name';
const THEME_PREFERENCE_KEY = 'notaku.theme_preference';
const LAST_BACKUP_KEY = 'notaku.last_backup_at';

export async function getLastBackupAt(): Promise<string | null> {
  try {
    return (await Storage.getItemAsync(LAST_BACKUP_KEY)) ?? null;
  } catch {
    return null;
  }
}

export async function setLastBackupAt(isoString: string): Promise<void> {
  await Storage.setItemAsync(LAST_BACKUP_KEY, isoString);
}

export async function getWarkopName(): Promise<string> {
  try {
    const stored = await Storage.getItemAsync(WARKOP_NAME_KEY);
    const trimmed = stored?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_WARKOP_NAME;
  } catch {
    return DEFAULT_WARKOP_NAME;
  }
}

export async function setWarkopName(name: string): Promise<string> {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new Error('Nama warkop tidak boleh kosong.');
  }
  await Storage.setItemAsync(WARKOP_NAME_KEY, trimmed);
  return trimmed;
}

export async function getThemePreference(): Promise<ThemePreference> {
  try {
    const stored = await Storage.getItemAsync(THEME_PREFERENCE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

export async function setThemePreference(
  preference: ThemePreference
): Promise<ThemePreference> {
  await Storage.setItemAsync(THEME_PREFERENCE_KEY, preference);
  return preference;
}
