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

import { CashDepositModal } from '@/components/CashDepositModal';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createCashDeposit,
  deleteCashDeposit,
  getDailyReport,
  listCashDeposits,
  listExpenses,
  updateCashDeposit,
} from '@/repositories';
import type {
  CashDeposit,
  DateRangeFilter,
  Expense,
  ExpenseSource,
} from '@/types/database';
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
type FilterKey = 'all' | 'deposit' | ExpenseSource;

type DrawerEntry =
  | { kind: 'deposit'; item: CashDeposit }
  | { kind: 'expense'; item: Expense };

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'shift', label: 'Shift Ini' },
  { key: 'today', label: 'Hari Ini' },
  { key: 'week', label: '7 Hari' },
  { key: 'all', label: 'Semua' },
];

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'deposit', label: 'Uang Laci (+)' },
  { key: 'cash', label: 'Laci Tunai (-)' },
  { key: 'qris', label: 'QRIS (-)' },
];

const ALL_TIME_RANGE: DateRangeFilter = {
  startIso: '1970-01-01T00:00:00.000Z',
  endIso: '2100-01-01T00:00:00.000Z',
};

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
  const [typeFilter, setTypeFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [deposits, setDeposits] = useState<CashDeposit[]>([]);
  const [netDrawerCash, setNetDrawerCash] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [editingDeposit, setEditingDeposit] = useState<CashDeposit | null>(null);
  const [savingDeposit, setSavingDeposit] = useState(false);
  const [deletingDeposit, setDeletingDeposit] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);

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

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const range = resolvePeriodRange(period);
      const trimmedSearch = search.trim();
      const searchOpt = trimmedSearch.length > 0 ? trimmedSearch : undefined;
      const [expenseRows, depositRows, report] = await Promise.all([
        listExpenses(db, { range, search: searchOpt }),
        listCashDeposits(db, { range, search: searchOpt }),
        getDailyReport(db, range ?? ALL_TIME_RANGE),
      ]);
      setExpenses(expenseRows);
      setDeposits(depositRows);
      setNetDrawerCash(report.netCashInDrawer);
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat data kas dan laci.'));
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
      void loadData();
    }, [loadData, showToast])
  );

  const visibleEntries = useMemo((): DrawerEntry[] => {
    const combined: DrawerEntry[] = [];
    if (typeFilter === 'all' || typeFilter === 'deposit') {
      for (const item of deposits) {
        combined.push({ kind: 'deposit', item });
      }
    }
    if (typeFilter === 'all' || typeFilter === 'cash' || typeFilter === 'qris') {
      for (const item of expenses) {
        if (typeFilter === 'all' || item.source === typeFilter) {
          combined.push({ kind: 'expense', item });
        }
      }
    }
    return combined.sort((a, b) =>
      b.item.createdAt.localeCompare(a.item.createdAt)
    );
  }, [deposits, expenses, typeFilter]);

  const summary = useMemo(() => {
    let totalExpenses = 0;
    let cashExpenses = 0;
    for (const item of expenses) {
      totalExpenses += item.amount;
      if (item.source === 'cash') {
        cashExpenses += item.amount;
      }
    }
    const totalDeposits = deposits.reduce((sum, item) => sum + item.amount, 0);
    return { totalExpenses, cashExpenses, totalDeposits };
  }, [deposits, expenses]);

  const handleSaveDeposit = async (data: {
    title: string;
    amount: number;
    note: string | null;
  }) => {
    if (savingDeposit || deletingDeposit) {
      return;
    }
    setSavingDeposit(true);
    setDepositError(null);
    try {
      if (editingDeposit) {
        await updateCashDeposit(db, editingDeposit.id, data);
        showToast('Catatan uang laci diperbarui.');
      } else {
        await createCashDeposit(db, data);
        showToast(`Uang laci +${formatRupiah(data.amount)} dicatat.`);
      }
      setDepositModalOpen(false);
      setEditingDeposit(null);
      await loadData();
    } catch (err) {
      setDepositError(
        formatFriendlyError(err, 'Gagal menyimpan catatan uang laci.')
      );
    } finally {
      setSavingDeposit(false);
    }
  };

  const handleDeleteDeposit = async (id: number) => {
    if (savingDeposit || deletingDeposit) {
      return;
    }
    setDeletingDeposit(true);
    setDepositError(null);
    try {
      await deleteCashDeposit(db, id);
      setDepositModalOpen(false);
      setEditingDeposit(null);
      showToast('Catatan uang laci dihapus.');
      await loadData();
    } catch (err) {
      setDepositError(
        formatFriendlyError(err, 'Gagal menghapus catatan uang laci.')
      );
    } finally {
      setDeletingDeposit(false);
    }
  };

  const renderEntry = ({ item: entry }: { item: DrawerEntry }) => {
    if (entry.kind === 'deposit') {
      const deposit = entry.item;
      return (
        <Pressable
          style={({ pressed }) => [styles.rowCard, pressed && styles.rowPressed]}
          onPress={() => {
            setDepositError(null);
            setEditingDeposit(deposit);
            setDepositModalOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${deposit.title}, tambah ${formatRupiah(deposit.amount)}`}
        >
          <View style={styles.rowTop}>
            <Text style={styles.rowTitle} numberOfLines={2}>
              {deposit.title}
            </Text>
            <Text style={styles.rowPositive}>+{formatRupiah(deposit.amount)}</Text>
          </View>

          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <Ionicons
                name="wallet-outline"
                size={Sizes.iconBadge}
                color={colors.lunasInk}
              />
              <Text style={styles.badgeDepositText}>Modal / Uang Laci</Text>
            </View>
            <Text style={styles.rowTime}>
              {formatDateTimeId(deposit.createdAt)}
            </Text>
          </View>

          {deposit.note && (
            <Text style={styles.rowNote} numberOfLines={2}>
              {deposit.note}
            </Text>
          )}
        </Pressable>
      );
    }

    const expense = entry.item;
    const isCash = expense.source === 'cash';
    return (
      <Pressable
        style={({ pressed }) => [styles.rowCard, pressed && styles.rowPressed]}
        onPress={() =>
          router.push({
            pathname: '/expenses/form',
            params: { id: String(expense.id) },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={`${expense.title}, ${formatRupiah(expense.amount)}, dari ${isCash ? 'Laci Tunai' : 'QRIS'}`}
      >
        <View style={styles.rowTop}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {expense.title}
          </Text>
          <Text style={styles.rowAmount}>-{formatRupiah(expense.amount)}</Text>
        </View>

        <View style={styles.badgeRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{expense.category}</Text>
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
          <Text style={styles.rowTime}>{formatDateTimeId(expense.createdAt)}</Text>
        </View>

        {expense.note && (
          <Text style={styles.rowNote} numberOfLines={2}>
            {expense.note}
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
          Kas & Laci Kasir
        </Text>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryTopRow}>
          <View style={styles.summaryHeroCol}>
            <Text style={styles.summaryLabel}>Sisa tunai di laci</Text>
            <Text
              style={[
                styles.summaryDrawerValue,
                netDrawerCash < 0 && styles.summaryHeroNegative,
              ]}
            >
              {formatRupiah(netDrawerCash)}
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.addDepositButton,
              pressed && styles.addDepositPressed,
            ]}
            onPress={() => {
              setDepositError(null);
              setEditingDeposit(null);
              setDepositModalOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Tambah uang di laci kasir"
          >
            <Ionicons name="add" size={Sizes.iconInline} color={colors.onSolid} />
            <Text style={styles.addDepositText}>Uang Laci</Text>
          </Pressable>
        </View>

        <View style={styles.summarySplit}>
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Modal / tambah laci</Text>
            <Text style={styles.summarySubPositive}>
              +{formatRupiah(summary.totalDeposits)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Total pengeluaran</Text>
            <Text style={styles.summarySubNegative}>
              -{formatRupiah(summary.totalExpenses)}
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
          {FILTERS.map((option) => {
            const active = typeFilter === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setTypeFilter(option.key)}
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
            placeholder="Cari modal laci atau belanja..."
            placeholderTextColor={colors.abu}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Cari catatan uang laci atau kas keluar"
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
            onPress={() => void loadData()}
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
          <Text style={styles.stateText}>Memuat catatan laci & kas...</Text>
        </View>
      ) : visibleEntries.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons
            name="wallet-outline"
            size={Sizes.iconLarge}
            color={colors.abu}
          />
          <Text style={styles.emptyTitle}>Belum ada catatan kas atau uang laci</Text>
          <Text style={styles.stateText}>
            Tambahkan modal uang di laci kasir atau catat belanja warkop (es batu, gas, kopi) agar hitungan laci saat tutup shift akurat.
          </Text>
          <View style={styles.emptyActions}>
            <Pressable
              style={({ pressed }) => [
                styles.secondaryCta,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => {
                setDepositError(null);
                setEditingDeposit(null);
                setDepositModalOpen(true);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryCtaText}>+ Uang Laci</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.primaryCta,
                pressed && styles.primaryCtaPressed,
              ]}
              onPress={() => router.push('/expenses/form')}
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText}>Catat Belanja</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={visibleEntries}
          keyExtractor={(entry) => `${entry.kind}-${entry.item.id}`}
          renderItem={renderEntry}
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
        accessibilityLabel="Catat kas keluar atau belanja baru"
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

      <CashDepositModal
        visible={depositModalOpen}
        deposit={editingDeposit}
        currentDrawerCash={netDrawerCash}
        saving={savingDeposit}
        deleting={deletingDeposit}
        error={depositError}
        onSave={(data) => void handleSaveDeposit(data)}
        onDelete={(id) => void handleDeleteDeposit(id)}
        onClose={() => {
          if (!savingDeposit && !deletingDeposit) {
            setDepositModalOpen(false);
            setEditingDeposit(null);
          }
        }}
      />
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
    summaryTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    summaryHeroCol: { flex: 1, gap: Spacing.xs },
    summaryLabel: { ...Typography.caption, color: colors.abu },
    summaryDrawerValue: {
      ...Typography.screenTitle,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    summaryHeroNegative: {
      color: colors.batalInk,
    },
    addDepositButton: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.lunas,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.xs,
    },
    addDepositPressed: { backgroundColor: colors.lunasPressed },
    addDepositText: { ...Typography.labelBold, color: colors.onSolid },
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
    summarySubPositive: {
      ...Typography.bodyBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    summarySubNegative: {
      ...Typography.bodyBold,
      color: colors.batalInk,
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
    emptyActions: { flexDirection: 'row', gap: Spacing.sm },
    primaryCta: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.lg,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    primaryCtaPressed: { backgroundColor: colors.tintaPressed },
    primaryCtaText: { ...Typography.bodyBold, color: colors.onSolid },
    secondaryCta: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.lg,
      borderRadius: Radius.button,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.lunasInk,
      backgroundColor: colors.putih,
      justifyContent: 'center',
      alignItems: 'center',
    },
    secondaryCtaText: { ...Typography.bodyBold, color: colors.lunasInk },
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
    rowPositive: {
      ...Typography.bodyBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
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
    badgeDepositText: { ...Typography.caption, color: colors.lunasInk },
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
