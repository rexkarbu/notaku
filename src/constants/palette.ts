export type ThemeMode = 'light' | 'dark';

export type ThemePreference = 'system' | ThemeMode;

export interface ThemeColors {
  tinta: string;
  tintaPressed: string;
  tintaInk: string;
  kopi: string;
  kopiPressed: string;
  kopiBorder: string;
  onKopi: string;
  kertas: string;
  putih: string;
  surfacePressed: string;
  arang: string;
  abu: string;
  garis: string;
  controlBorder: string;
  lunas: string;
  lunasPressed: string;
  lunasInk: string;
  batal: string;
  batalPressed: string;
  batalInk: string;
  onSolid: string;
  toastBg: string;
  toastText: string;
  scrim: string;
  shadow: string;
  receiptPaper: string;
  receiptInk: string;
  receiptMuted: string;
  receiptBorder: string;
}

export const LIGHT_COLORS: ThemeColors = {
  tinta: '#1B3A5C',
  tintaPressed: '#142C47',
  tintaInk: '#1B3A5C',
  kopi: '#E8A91D',
  kopiPressed: '#D49914',
  kopiBorder: '#8C6106',
  onKopi: '#17222D',
  kertas: '#F3F5F6',
  putih: '#FFFFFF',
  surfacePressed: '#F3F5F6',
  arang: '#17222D',
  abu: '#5F6B76',
  garis: '#D5DBE0',
  controlBorder: '#D5DBE0',
  lunas: '#1F7A4D',
  lunasPressed: '#17613D',
  lunasInk: '#1F7A4D',
  batal: '#B3392F',
  batalPressed: '#8F2D25',
  batalInk: '#B3392F',
  onSolid: '#FFFFFF',
  toastBg: '#17222D',
  toastText: '#FFFFFF',
  scrim: 'rgba(23, 34, 45, 0.45)',
  shadow: '#17222D',
  receiptPaper: '#FFFFFF',
  receiptInk: '#17222D',
  receiptMuted: '#5F6B76',
  receiptBorder: '#D5DBE0',
};

// Follows docs/DESIGN.md Section 8 while keeping WCAG AA contrast across surfaces and interactive controls.
export const DARK_COLORS: ThemeColors = {
  tinta: '#245787',
  tintaPressed: '#1D466E',
  tintaInk: '#7AB3E8',
  kopi: '#E8A91D',
  kopiPressed: '#D49914',
  kopiBorder: '#E8A91D',
  onKopi: '#17222D',
  kertas: '#10171E',
  putih: '#1A242E',
  surfacePressed: '#23303D',
  arang: '#E8EDF1',
  abu: '#9FB0BF',
  garis: '#2D3B49',
  controlBorder: '#5B7085',
  lunas: '#218252',
  lunasPressed: '#1A6942',
  lunasInk: '#52CF8E',
  batal: '#C43D32',
  batalPressed: '#A13128',
  batalInk: '#F47C72',
  onSolid: '#FFFFFF',
  toastBg: '#E8EDF1',
  toastText: '#10171E',
  scrim: 'rgba(5, 8, 12, 0.72)',
  shadow: '#000000',
  receiptPaper: '#FFFFFF',
  receiptInk: '#17222D',
  receiptMuted: '#5F6B76',
  receiptBorder: '#D5DBE0',
};

export function resolveThemeMode(
  preference: ThemePreference,
  systemScheme: string | null | undefined
): ThemeMode {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}
