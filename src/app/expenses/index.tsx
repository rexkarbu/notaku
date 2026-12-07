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
  CashDepositModal,
  type CashDepositFormPayload,
} from '@/components/CashDepositModal';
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
  CashDepositDirection,
  DateRangeFilter,
  Expense,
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
type FilterKey = 'all' | 'in' | 'out' | 'expense';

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
  { key: 'in', label: 'Tambah Saldo (+)' },
  { key: 'out', label: 'Kurangi Saldo (-)' },
  { key: 'expense', label: 'Belanja (-)' },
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
  const [cashBalance, setCashBalance] = useState(0);
  const [qrisBalance, setQrisBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [modalDirection, setModalDirection] = useState<CashDepositDirection>('in');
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
      setCashBalance(report.netCashInDrawer);
      setQrisBalance(report.netQrisBalance);
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat saldo dan kas kasir.'));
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
    if (typeFilter === 'all' || typeFilter === 'in' || typeFilter === 'out') {
      for (const item of deposits) {
        if (typeFilter === 'all' || item.direction === typeFilter) {
          combined.push({ kind: 'deposit', item });
        }
      }
    }
    if (typeFilter === 'all' || typeFilter === 'expense') {
      for (const item of expenses) {
        combined.push({ kind: 'expense', item });
      }
    }
    return combined.sort((a, b) =>
      b.item.createdAt.localeCompare(a.item.createdAt)
    );
  }, [deposits, expenses, typeFilter]);

  const summary = useMemo(() => {
    let added = 0;
    let reduced = 0;
    for (const item of deposits) {
      if (item.direction === 'out') {
        reduced += item.amount;
      } else {
        added += item.amount;
      }
    }
    const totalExpenses = expenses.reduce((sum, item) => sum + item.amount, 0);
    return { added, reduced, totalExpenses };
  }, [deposits, expenses]);

  const openNewAdjustment = (dir: CashDepositDirection) => {
    setDepositError(null);
    setEditingDeposit(null);
    setModalDirection(dir);
    setDepositModalOpen(true);
  };

  const handleSaveDeposit = async (data: CashDepositFormPayload) => {
    if (savingDeposit || deletingDeposit) {
      return;
    }
    setSavingDeposit(true);
    setDepositError(null);
    try {
      if (editingDeposit) {
        await updateCashDeposit(db, editingDeposit.id, data);
        showToast('Catatan saldo kasir diperbarui.');
      } else {
        await createCashDeposit(db, data);
        const sign = data.direction === 'out' ? '-' : '+';
        showToast(`Saldo kasir ${sign}${formatRupiah(data.amount)} dicatat.`);
      }
      setDepositModalOpen(false);
      setEditingDeposit(null);
      await loadData();
    } catch (err) {
      setDepositError(
        formatFriendlyError(err, 'Gagal menyimpan perubahan saldo kasir.')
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
      showToast('Catatan saldo kasir dihapus.');
      await loadData();
    } catch (err) {
      setDepositError(
        formatFriendlyError(err, 'Gagal menghapus catatan saldo kasir.')
      );
    } finally {
      setDeletingDeposit(false);
    }
  };

  const renderEntry = ({ item: entry }: { item: DrawerEntry }) => {
    if (entry.kind === 'deposit') {
      const deposit = entry.item;
      const isOut = deposit.direction === 'out';
      const isQris = deposit.source === 'qris';
      return (
        <Pressable
          style={({ pressed }) => [styles.rowCard, pressed && styles.rowPressed]}
          onPress={() => {
            setDepositError(null);
            setEditingDeposit(deposit);
            setDepositModalOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${deposit.title}, ${isOut ? 'kurang' : 'tambah'} ${formatRupiah(deposit.amount)}`}
        >
          <View style={styles.rowTop}>
            <Text style={styles.rowTitle} numberOfLines={2}>
              {deposit.title}
            </Text>
            <Text style={isOut ? styles.rowAmount : styles.rowPositive}>
              {isOut ? '-' : '+'}
              {formatRupiah(deposit.amount)}
            </Text>
          </View>

          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <Ionicons
                name={isOut ? 'remove-circle-outline' : 'add-circle-outline'}
                size={Sizes.iconBadge}
                color={isOut ? colors.batalInk : colors.lunasInk}
              />
              <Text style={isOut ? styles.badgeReduceText : styles.badgeAddText}>
                {isOut ? 'Kurangi Saldo' : 'Tambah Saldo'}
              </Text>
            </View>
            <View style={styles.badge}>
              <Ionicons
                name={isQris ? 'qr-code-outline' : 'cash-outline'}
                size={Sizes.iconBadge}
                color={isQris ? colors.tintaInk : colors.lunasInk}
              />
              <Text style={styles.badgeText}>
                {isQris ? 'QRIS' : 'Laci Tunai'}
              </Text>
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
          Saldo & Kas Kasir
        </Text>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.balanceRow}>
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>Saldo laci tunai</Text>
            <Text
              style={[
                styles.balanceCashValue,
                cashBalance < 0 && styles.balanceNegative,
              ]}
            >
              {formatRupiah(cashBalance)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>Saldo QRIS / rekening</Text>
            <Text
              style={[
                styles.balanceQrisValue,
                qrisBalance < 0 && styles.balanceNegative,
              ]}
            >
              {formatRupiah(qrisBalance)}
            </Text>
          </View>
        </View>

        <View style={styles.actionButtonsRow}>
          <Pressable
            style={({ pressed }) => [
              styles.addSaldoBtn,
              pressed && styles.addSaldoPressed,
            ]}
            onPress={() => openNewAdjustment('in')}
            accessibilityRole="button"
            accessibilityLabel="Tambah saldo kasir"
          >
            <Ionicons name="add" size={Sizes.iconInline} color={colors.onSolid} />
            <Text style={styles.saldoActionText}>Tambah Saldo</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.reduceSaldoBtn,
              pressed && styles.reduceSaldoPressed,
            ]}
            onPress={() => openNewAdjustment('out')}
            accessibilityRole="button"
            accessibilityLabel="Kurangi saldo kasir"
          >
            <Ionicons
              name="remove"
              size={Sizes.iconInline}
              color={colors.onSolid}
            />
            <Text style={styles.saldoActionText}>Kurangi Saldo</Text>
          </Pressable>
        </View>

        <View style={styles.summarySplit}>
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Tambah (+)</Text>
            <Text style={styles.summarySubPositive}>
              +{formatRupiah(summary.added)}
            </Text>
          </View>
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Kurangi (-)</Text>
            <Text style={styles.summarySubNegative}>
              -{formatRupiah(summary.reduced)}
            </Text>
          </View>
          <View style={styles.summaryCol}>
            <Text style={styles.summarySubLabel}>Belanja (-)</Text>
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
            placeholder="Cari saldo kasir atau belanja..."
            placeholderTextColor={colors.abu}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Cari catatan saldo kasir atau belanja"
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
          <Text style={styles.stateText}>Memuat catatan saldo kasir...</Text>
        </View>
      ) : visibleEntries.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons
            name="wallet-outline"
            size={Sizes.iconLarge}
            color={colors.abu}
          />
          <Text style={styles.emptyTitle}>Belum ada perubahan saldo</Text>
          <Text style={styles.stateText}>
            Gunakan Tambah Saldo atau Kurangi Saldo di atas untuk modal laci, setor tunai, tarik QRIS, atau tekan + di kanan bawah untuk mencatat belanja.
          </Text>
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
        accessibilityLabel="Catat belanja atau kas keluar baru"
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
        initialDirection={modalDirection}
        currentCashBalance={cashBalance}
        currentQrisBalance={qrisBalance}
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
      gap: Spacing.sm,
    },
    balanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    summaryLabel: { ...Typography.caption, color: colors.abu },
    balanceCashValue: {
      ...Typography.sectionTitle,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    balanceQrisValue: {
      ...Typography.sectionTitle,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    balanceNegative: {
      color: colors.batalInk,
    },
    actionButtonsRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    addSaldoBtn: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.lunas,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.xs,
    },
    addSaldoPressed: { backgroundColor: colors.lunasPressed },
    reduceSaldoBtn: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.batal,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.xs,
    },
    reduceSaldoPressed: { backgroundColor: colors.batalPressed },
    saldoActionText: { ...Typography.labelBold, color: colors.onSolid },
    summarySplit: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
      gap: Spacing.sm,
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
      ...Typography.labelBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    summarySubNegative: {
      ...Typography.labelBold,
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
    badgeAddText: { ...Typography.caption, color: colors.lunasInk },
    badgeReduceText: { ...Typography.caption, color: colors.batalInk },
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
