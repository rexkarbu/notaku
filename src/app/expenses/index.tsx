import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { listExpenses } from '@/repositories';
import type { DateRangeFilter, Expense, ExpenseSource } from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import {
  formatDateTimeId,
  formatRupiah,
  getLastNDaysLocalRange,
  getLocalDayUtcRange,
  getOperationalShift,
  getShiftUtcRange,
  getTodayLocalDate,
} from '@/utils/format';

type PeriodKey = 'shift' | 'today' | 'week' | 'all';
type SourceKey = 'all' | ExpenseSource;

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'shift', label: 'Shift Ini' },
  { key: 'today', label: 'Hari Ini' },
  { key: 'week', label: '7 Hari' },
  { key: 'all', label: 'Semua' },
];

const SOURCES: { key: SourceKey; label: string }[] = [
  { key: 'all', label: 'Semua Sumber' },
  { key: 'cash', label: 'Laci Tunai' },
  { key: 'qris', label: 'QRIS' },
];

function resolvePeriodRange(period: PeriodKey): DateRangeFilter | undefined {
  if (period === 'shift') {
    const activeShift = getOperationalShift();
    return getShiftUtcRange(activeShift.date, activeShift.shift);
  }
  const today = getTodayLocalDate();
  if (period === 'today') {
    return getLocalDayUtcRange(today);
  }
  if (period === 'week') {
    return getLastNDaysLocalRange(today, 7).range;
  }
  return undefined;
}

export default function ExpensesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);

  const [period, setPeriod] = useState<PeriodKey>('shift');
  const [sourceFilter, setSourceFilter] = useState<SourceKey>('all');
  const [search, setSearch] = useState('');
  const [allPeriodExpenses, setAllPeriodExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadExpenses = useCallback(async () => {
    setError(null);
    try {
      const range = resolvePeriodRange(period);
      const trimmedSearch = search.trim();
      const rows = await listExpenses(db, {
        range,
        search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
      });
      setAllPeriodExpenses(rows);
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat catatan kas keluar.'));
    } finally {
      setLoading(false);
    }
  }, [db, period, search]);

  useFocusEffect(
    useCallback(() => {
      const flash = consumeFlashMessage();
      if (flash) {
        showToast(flash);
      }
      void loadExpenses();
    }, [loadExpenses, showToast])
  );

  const visibleExpenses = useMemo(() => {
    if (sourceFilter === 'all') {
      return allPeriodExpenses;
    }
    return allPeriodExpenses.filter((item) => item.source === sourceFilter);
  }, [allPeriodExpenses, sourceFilter]);

  const summary = useMemo(() => {
    let total = 0;
    let cash = 0;
    let qris = 0;
    for (const item of allPeriodExpenses) {
      total += item.amount;
      if (item.source === 'qris') {
        qris += item.amount;
      } else {
        cash += item.amount;
      }
    }
    return { total, cash, qris };
  }, [allPeriodExpenses]);

  const renderExpense = ({ item }: { item: Expense }) => {
    const isCash = item.source === 'cash';
    return (
      <Pressable
        style={({ pressed }) => [styles.rowCard, pressed && styles.rowPressed]}
        onPress={() =>
          router.push({
            pathname: '/expenses/form',
            params: { id: String(item.id) },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${formatRupiah(item.amount)}, dari ${isCash ? 'Laci Tunai' : 'QRIS'}`}
      >
        <View style={styles.rowTop}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.rowAmount}>-{formatRupiah(item.amount)}</Text>
        </View>

        <View style={styles.badgeRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{item.category}</Text>
          </View>
          <View style={styles.badge}>
            <Ionicons
              name={isCash ? 'cash-outline' : 'qr-code-outline'}
              size={Sizes.iconBadge}
              color={isCash ? colors.lunasInk : colors.tintaInk}
            />
            <Text style={styles.badgeText}>
              {isCash ? 'Laci Tunai' : 'QRIS'}
            </Text>
          </View>
          <Text style={styles.rowTime}>{formatDateTimeId(item.createdAt)}</Text>
        </View>

        {item.note && (
          <Text style={styles.rowNote} numberOfLines={2}>
            {item.note}
          </Text>
        )}
      </Pressable>
    );
  };

  return (
    <View style={styles.screen}>
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top, Spacing.md) },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={colors.arang}
          />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Kas Keluar & Belanja
        </Text>
      </View>

      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>Total pengeluaran</Text>
        <Text style={styles.summaryHero}>-{formatRupiah(summary.total)}</Text>
        <View style={styles.summarySplit}>
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Dari laci tunai</Text>
            <Text style={styles.summarySubValue}>
              {formatRupiah(summary.cash)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Dari QRIS / rekening</Text>
            <Text style={styles.summarySubValue}>
              {formatRupiah(summary.qris)}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.controls}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsContent}
        >
          {PERIODS.map((option) => {
            const active = period === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setLoading(true);
                  setPeriod(option.key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsContent}
        >
          {SOURCES.map((option) => {
            const active = sourceFilter === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSourceFilter(option.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={Sizes.iconInline} color={colors.abu} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari belanja (misal: kopi, es batu, gas)..."
            placeholderTextColor={colors.abu}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Cari catatan kas keluar"
          />
          {search.length > 0 && (
            <Pressable
              onPress={() => setSearch('')}
              hitSlop={Sizes.hitSlop}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
            >
              <Ionicons
                name="close-circle"
                size={Sizes.iconInline}
                color={colors.abu}
              />
            </Pressable>
          )}
        </View>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            onPress={() => void loadExpenses()}
            accessibilityRole="button"
            accessibilityLabel="Coba lagi"
          >
            <Text style={styles.retryText}>Coba lagi</Text>
          </Pressable>
        </View>
      )}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tinta} />
          <Text style={styles.stateText}>Memuat catatan kas keluar...</Text>
        </View>
      ) : visibleExpenses.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons
            name="wallet-outline"
            size={Sizes.iconLarge}
            color={colors.abu}
          />
          <Text style={styles.emptyTitle}>Belum ada catatan kas keluar</Text>
          <Text style={styles.stateText}>
            Catat pembelian bahan atau belanja operasional (es batu, gas, galon, kopi) agar sisa tunai di laci sesuai saat tutup shift.
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.primaryCta,
              pressed && styles.primaryCtaPressed,
            ]}
            onPress={() => router.push('/expenses/form')}
            accessibilityRole="button"
            accessibilityLabel="Catat kas keluar baru"
          >
            <Text style={styles.primaryCtaText}>Catat Kas Keluar</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={visibleExpenses}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderExpense}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom:
                Sizes.fabSize + Spacing.xl + Math.max(insets.bottom, Spacing.md),
            },
          ]}
        />
      )}

      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom: Math.max(insets.bottom, Spacing.lg) },
          pressed && styles.fabPressed,
        ]}
        onPress={() => router.push('/expenses/form')}
        accessibilityRole="button"
        accessibilityLabel="Tambah catatan kas keluar"
      >
        <Ionicons name="add" size={Sizes.iconFab} color={colors.onSolid} />
      </Pressable>

      {toastMessage && (
        <View
          style={[
            styles.toast,
            {
              bottom:
                Math.max(insets.bottom, Spacing.lg) + Spacing.xxl + Spacing.lg,
            },
          ]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors, shadow: ThemeShadow) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.kertas },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.sm,
      paddingBottom: Spacing.sm,
      gap: Spacing.xs,
    },
    backButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    pressedSurface: { backgroundColor: colors.surfacePressed },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
    },
    summaryCard: {
      backgroundColor: colors.putih,
      marginHorizontal: Spacing.lg,
      marginTop: Spacing.md,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    summaryLabel: { ...Typography.caption, color: colors.abu },
    summaryHero: {
      ...Typography.screenTitle,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
    },
    summarySplit: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      marginTop: Spacing.xs,
      paddingTop: Spacing.sm,
    },
    summaryCol: { flex: 1, gap: Spacing.xs },
    summaryDivider: {
      width: Sizes.borderWidth,
      alignSelf: 'stretch',
      backgroundColor: colors.garis,
      marginHorizontal: Spacing.md,
    },
    summarySubLabel: { ...Typography.caption, color: colors.abu },
    summarySubValue: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    controls: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      paddingBottom: Spacing.sm,
      gap: Spacing.sm,
    },
    chipsContent: { gap: Spacing.sm },
    chip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    chipActive: { backgroundColor: colors.tinta, borderColor: colors.tinta },
    chipText: { ...Typography.label, color: colors.arang },
    chipTextActive: { ...Typography.labelBold, color: colors.onSolid },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      minHeight: Sizes.touchMin,
      gap: Spacing.sm,
    },
    searchInput: {
      flex: 1,
      ...Typography.body,
      color: colors.arang,
      paddingVertical: Spacing.sm,
    },
    errorBanner: {
      marginHorizontal: Spacing.lg,
      marginBottom: Spacing.sm,
      padding: Spacing.md,
      borderRadius: Radius.card,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batal,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    errorText: { ...Typography.label, color: colors.batalInk, flex: 1 },
    retryText: { ...Typography.labelBold, color: colors.tintaInk },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.xl,
      gap: Spacing.md,
    },
    emptyTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
      textAlign: 'center',
    },
    stateText: { ...Typography.body, color: colors.abu, textAlign: 'center' },
    primaryCta: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    primaryCtaPressed: { backgroundColor: colors.tintaPressed },
    primaryCtaText: { ...Typography.bodyBold, color: colors.onSolid },
    listContent: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.xs,
      gap: Spacing.sm,
    },
    rowCard: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    rowPressed: { backgroundColor: colors.surfacePressed },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    rowTitle: { ...Typography.bodyBold, color: colors.arang, flex: 1 },
    rowAmount: {
      ...Typography.bodyBold,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
    },
    badgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: Spacing.xs,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
    },
    badgeText: { ...Typography.caption, color: colors.tintaInk },
    rowTime: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    rowNote: { ...Typography.label, color: colors.abu },
    fab: {
      position: 'absolute',
      right: Spacing.lg,
      width: Sizes.fabSize,
      height: Sizes.fabSize,
      borderRadius: Radius.chip,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      ...shadow.floating,
    },
    fabPressed: { backgroundColor: colors.tintaPressed },
    toast: {
      position: 'absolute',
      left: Spacing.lg,
      right: Spacing.lg,
      backgroundColor: colors.toastBg,
      borderRadius: Radius.button,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      alignItems: 'center',
      ...shadow.floating,
    },
    toastText: {
      ...Typography.label,
      color: colors.toastText,
      textAlign: 'center',
    },
  });
