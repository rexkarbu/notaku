import Storage from 'expo-sqlite/kv-store';

export const DEFAULT_WARKOP_NAME = 'Warkop NotaKu';
const WARKOP_NAME_KEY = 'notaku.warkop_name';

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
