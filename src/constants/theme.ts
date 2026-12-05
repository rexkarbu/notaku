import { Platform } from 'react-native';

import {
  DARK_COLORS,
  LIGHT_COLORS,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
  getThemeColors,
  resolveThemeMode,
} from './palette';

export {
  DARK_COLORS,
  LIGHT_COLORS,
  getThemeColors,
  resolveThemeMode,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
};

export const PRODUCT_CATEGORIES = [
  'Kopi',
  'Minuman Lain',
  'Makanan',
  'Rokok',
  'Lainnya',
] as const;

export const EQUIPMENT_CATEGORIES = [
  'Alat Minum',
  'Alat Dapur',
  'Perlengkapan',
  'Lainnya',
] as const;

export const EQUIPMENT_UNITS = [
  'pcs',
  'buah',
  'tabung',
  'galon',
  'pack',
] as const;

export const EXPENSE_CATEGORIES = [
  'Bahan Baku',
  'Operasional',
  'Utilitas',
  'Lainnya',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const Colors = LIGHT_COLORS;

export const FontFamily = {
  medium: 'PlusJakartaSans_500Medium',
  bold: 'PlusJakartaSans_700Bold',
  extraBold: 'PlusJakartaSans_800ExtraBold',
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
} as const;

export const Typography = {
  totalLarge: {
    fontSize: 32,
    lineHeight: 40,
    fontFamily: FontFamily.extraBold,
  },
  screenTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FontFamily.bold,
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: FontFamily.bold,
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: FontFamily.medium,
  },
  bodyBold: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: FontFamily.bold,
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FontFamily.medium,
  },
  labelBold: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FontFamily.bold,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: FontFamily.medium,
  },
} as const;

export const ReceiptTypography = {
  storeName: {
    fontFamily: FontFamily.mono,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700' as const,
  },
  total: {
    fontFamily: FontFamily.mono,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700' as const,
  },
  itemTitle: {
    fontFamily: FontFamily.mono,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700' as const,
  },
  body: {
    fontFamily: FontFamily.mono,
    fontSize: 14,
    lineHeight: 20,
  },
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  card: 12,
  button: 12,
  input: 10,
  chip: 999,
} as const;

export const Sizes = {
  touchMin: 48,
  primaryButtonHeight: 56,
  rowMinHeight: 56,
  cardRowMinHeight: 64,
  tableTileMinHeight: 88,
  chipMinHeight: 40,
  calendarCellMinHeight: 44,
  progressBarHeight: 6,
  fabSize: 56,
  navTabHeight: 56,
  borderWidth: 1,
  secondaryBorderWidth: 1.5,
  iconButton: 24,
  iconInline: 20,
  iconBadge: 14,
  iconFab: 28,
  iconLarge: 32,
  modalMaxWidth: 360,
  receiptMaxWidth: 320,
  stepperQtyMinWidth: 28,
  rankMinWidth: 24,
  hitSlop: 4,
} as const;

export interface ThemeShadow {
  floating: {
    elevation: number;
    shadowColor: string;
    shadowOffset: { width: number; height: number };
    shadowOpacity: number;
    shadowRadius: number;
  };
}

export function createShadow(colors: ThemeColors): ThemeShadow {
  return {
    floating: {
      elevation: 4,
      shadowColor: colors.shadow,
      shadowOffset: { width: numberOrZero(0), height: numberOrZero(2) },
      shadowOpacity: 0.24,
      shadowRadius: 6,
    },
  };
}

function numberOrZero(value: number): number {
  return value;
}

export const Shadow = createShadow(LIGHT_COLORS);
