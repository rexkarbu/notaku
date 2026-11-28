import { Platform } from 'react-native';

export const PRODUCT_CATEGORIES = [
  'Kopi',
  'Minuman Lain',
  'Makanan',
  'Rokok',
  'Lainnya',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const Colors = {
  tinta: '#1B3A5C',
  tintaPressed: '#142C47',
  kopi: '#E8A91D',
  kopiPressed: '#D49914',
  kopiBorder: '#8C6106',
  kertas: '#F3F5F6',
  putih: '#FFFFFF',
  arang: '#17222D',
  abu: '#5F6B76',
  garis: '#D5DBE0',
  lunas: '#1F7A4D',
  lunasPressed: '#17613D',
  batal: '#B3392F',
  batalPressed: '#8F2D25',
  scrim: 'rgba(23, 34, 45, 0.45)',
} as const;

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
  fabSize: 56,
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

export const Shadow = {
  floating: {
    elevation: 4,
    shadowColor: Colors.arang,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
  },
} as const;
