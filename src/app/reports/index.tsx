import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CashDepositModal,
  type CashDepositFormPayload,
} from '@/components/CashDepositModal';
import { DatePickerModal } from '@/components/DatePickerModal';
import { KasTransaksiTable } from '@/components/KasTransaksiTable';
import { type BackupReminderState, getBackupReminderState } from '@/db';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createCashDeposit,
  deleteCashDeposit,
  getDailyReport,
  getLatestShiftClosingBefore,
  getShiftClosing,
  updateCashDeposit,
} from '@/repositories';
import type {
  CashDeposit,
  CashDepositDirection,
  DailyReport,
  DailyRevenueBucket,
  ReportPeriodMode,
  ReportShift,
  ShiftClosing,
} from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import {
  buildReportExportFilename,
  formatReportCsv,
  formatReportPdfHtml,
} from '@/utils/reportExport';
import { getLastBackupAt, getWarkopName } from '@/utils/settings';
import {
  calculateExpectedClosingCash,
  calculateShiftSalesWithNonCash,
} from '@/utils/shiftClosing';
import {
  type LocalDateParts,
  SHIFT_MORNING_START_HOUR,
  formatDateRangeShort,
  formatDateTimeId,
  formatLocalDateShort,
  formatLocalDateWithWeekday,
  formatMonthYearId,
  formatPaymentMethodLabel,
  formatRupiah,
  formatShiftLabel,
  formatShiftWindow,
  formatTimeHHmm,
  getLastNDaysLocalRange,
  getLocalMonthUtcRange,
  getOperationalShift,
  getPreviousShift,
  getShiftUtcRange,
  getTodayLocalDate,
  isSameLocalDate,
  shiftLocalDate,
  toLocalDateKey,
} from '@/utils/format';

export default function ReportsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [currentShift, setCurrentShift] = useState<{
    date: LocalDateParts;
    shift: ReportShift;
  }>(() => getOperationalShift());
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('shift');
  const [selectedDate, setSelectedDate] = useState<LocalDateParts>(
    () => currentShift.date
  );
  const [selectedShift, setSelectedShift] = useState<ReportShift>(
    () => currentShift.shift
  );
  const [selectedMonth, setSelectedMonth] = useState<{
    year: number;
    month: number;
  }>(() => ({
    year: currentShift.date.year,
    month: currentShift.date.month,
  }));
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flashMessage, setFlashMessageState] = useState<string | null>(null);
  const [backupReminder, setBackupReminder] = useState<BackupReminderState>({
    needed: false,
    daysSince: null,
  });
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [depositDirection, setDepositDirection] =
    useState<CashDepositDirection>('in');
  const [editingDeposit, setEditingDeposit] = useState<CashDeposit | null>(null);
  const [savingDeposit, setSavingDeposit] = useState(false);
  const [deletingDeposit, setDeletingDeposit] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shiftClosing, setShiftClosing] = useState<ShiftClosing | null>(null);
  const [prevShiftClosing, setPrevShiftClosing] = useState<ShiftClosing | null>(
    null
  );

  const calendarToday = getTodayLocalDate();

  const previousShiftInfo = useMemo(
    () => getPreviousShift(currentShift.date, currentShift.shift),
    [currentShift.date, currentShift.shift]
  );

  const isCurrentShift =
    isSameLocalDate(selectedDate, currentShift.date) &&
    selectedShift === currentShift.shift;
  const isPreviousShift =
    isSameLocalDate(selectedDate, previousShiftInfo.date) &&
    selectedShift === previousShiftInfo.shift;
  const isCustomDate = !isCurrentShift && !isPreviousShift;

  const weeklyRangeInfo = useMemo(
    () =>
      getLastNDaysLocalRange(currentShift.date, 7, SHIFT_MORNING_START_HOUR),
    [currentShift.date]
  );
  const monthlyRangeInfo = useMemo(
    () =>
      getLocalMonthUtcRange(
        selectedMonth.year,
        selectedMonth.month,
        SHIFT_MORNING_START_HOUR
      ),
    [selectedMonth.year, selectedMonth.month]
  );

  const canGoNextMonth =
    selectedMonth.year < calendarToday.year ||
    (selectedMonth.year === calendarToday.year &&
      selectedMonth.month < calendarToday.month);

  const activeRange = useMemo(() => {
    if (periodMode === 'weekly') {
      return weeklyRangeInfo.range;
    }
    if (periodMode === 'monthly') {
      return monthlyRangeInfo.range;
    }
    return getShiftUtcRange(selectedDate, selectedShift);
  }, [
    monthlyRangeInfo.range,
    periodMode,
    selectedDate,
    selectedShift,
    weeklyRangeInfo.range,
  ]);

  const headerPeriodLabel = useMemo(() => {
    if (periodMode === 'weekly') {
      return formatDateRangeShort(
        weeklyRangeInfo.startDate,
        weeklyRangeInfo.endDate
      );
    }
    if (periodMode === 'monthly') {
      return formatMonthYearId(selectedMonth.year, selectedMonth.month);
    }
    return `${formatLocalDateShort(selectedDate)} · ${
      selectedShift === 'morning' ? 'Pagi' : 'Malam'
    }`;
  }, [
    periodMode,
    selectedDate,
    selectedMonth.month,
    selectedMonth.year,
    selectedShift,
    weeklyRangeInfo.endDate,
    weeklyRangeInfo.startDate,
  ]);

  const shiftWindowSubtitle = useMemo(
    () =>
      `${formatShiftLabel(selectedShift)} · ${formatShiftWindow(
        selectedDate,
        selectedShift
      )}`,
    [selectedDate, selectedShift]
  );

  const loadRequestIdRef = useRef(0);

  const loadReport = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setError(null);
    try {
      const shiftDateKey = toLocalDateKey(selectedDate);
      const [data, lastBackupAt, closingRecord, previousClosingRecord] =
        await Promise.all([
          getDailyReport(db, activeRange, {
            useOperationalDay: true,
          }),
          getLastBackupAt(),
          periodMode === 'shift'
            ? getShiftClosing(db, shiftDateKey, selectedShift)
            : Promise.resolve(null),
          periodMode === 'shift'
            ? getLatestShiftClosingBefore(db, shiftDateKey, selectedShift)
            : Promise.resolve(null),
        ]);
      if (loadRequestIdRef.current === requestId) {
        setReport(data);
        setShiftClosing(closingRecord);
        setPrevShiftClosing(previousClosingRecord);
        const hasActivity =
          data.paidTransactionCount > 0 ||
          data.unpaidOrders.length > 0 ||
          data.expenses.length > 0;
        setBackupReminder(
          getBackupReminderState(lastBackupAt, { hasData: hasActivity })
        );
      }
    } catch {
      if (loadRequestIdRef.current === requestId) {
        setError('Gagal memuat laporan penjualan. Coba lagi.');
      }
    } finally {
      if (loadRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [activeRange, db, periodMode, selectedDate, selectedShift]);

  useFocusEffect(
    useCallback(() => {
      const pending = consumeFlashMessage();
      if (pending) {
        setFlashMessageState(pending);
      }
      const nextShift = getOperationalShift();
      setCurrentShift((prev) =>
        prev.shift === nextShift.shift &&
        isSameLocalDate(prev.date, nextShift.date)
          ? prev
          : nextShift
      );
      void loadReport();
    }, [loadReport])
  );

  useEffect(() => {
    if (!flashMessage) {
      return;
    }
    const timer = setTimeout(() => setFlashMessageState(null), 2500);
    return () => clearTimeout(timer);
  }, [flashMessage]);

  const handleSelectMode = (nextMode: ReportPeriodMode) => {
    if (nextMode === periodMode) {
      return;
    }
    setLoading(true);
    setPeriodMode(nextMode);
  };

  const handleSelectDate = (nextDate: LocalDateParts) => {
    if (isSameLocalDate(nextDate, selectedDate)) {
      return;
    }
    setLoading(true);
    setSelectedDate(nextDate);
  };

  const handleSelectShiftTarget = (
    nextDate: LocalDateParts,
    nextShift: ReportShift
  ) => {
    if (isSameLocalDate(nextDate, selectedDate) && nextShift === selectedShift) {
      return;
    }
    setLoading(true);
    setSelectedDate(nextDate);
    setSelectedShift(nextShift);
  };

  const handleSelectShiftOnly = (nextShift: ReportShift) => {
    if (nextShift === selectedShift) {
      return;
    }
    setLoading(true);
    setSelectedShift(nextShift);
  };

  const handleShiftMonth = (delta: number) => {
    const next = new Date(
      selectedMonth.year,
      selectedMonth.month - 1 + delta,
      1
    );
    setLoading(true);
    setSelectedMonth({
      year: next.getFullYear(),
      month: next.getMonth() + 1,
    });
  };

  const handleInspectDay = (bucket: DailyRevenueBucket) => {
    setLoading(true);
    setSelectedDate({
      year: bucket.year,
      month: bucket.month,
      day: bucket.day,
    });
    setSelectedShift('morning');
    setPeriodMode('shift');
  };

  const periodDailyRows = useMemo((): DailyRevenueBucket[] => {
    if (!report) {
      return [];
    }
    if (periodMode === 'weekly') {
      const byKey = new Map(
        report.dailyBreakdown.map((item) => [item.dateKey, item])
      );
      const rows: DailyRevenueBucket[] = [];
      for (let offset = 0; offset < 7; offset += 1) {
        const day = shiftLocalDate(currentShift.date, -offset);
        const key = toLocalDateKey(day);
        rows.push(
          byKey.get(key) ?? {
            year: day.year,
            month: day.month,
            day: day.day,
            dateKey: key,
            revenue: 0,
            cashRevenue: 0,
            qrisRevenue: 0,
            transactionCount: 0,
          }
        );
      }
      return rows;
    }
    return report.dailyBreakdown;
  }, [currentShift.date, periodMode, report]);

  const maxDailyRevenue = useMemo(
    () =>
      periodDailyRows.reduce((max, item) => Math.max(max, item.revenue), 0),
    [periodDailyRows]
  );

  const shiftKasSummary = useMemo(() => {
    if (periodMode !== 'shift' || !report) {
      return null;
    }
    const prevCarryover =
      prevShiftClosing !== null
        ? Math.max(0, prevShiftClosing.physicalCash - prevShiftClosing.depositAmount)
        : 0;
    const openingCash = shiftClosing
      ? shiftClosing.openingCash
      : Math.max(0, prevCarryover + report.cashDepositsTotal);
    const closingCash = shiftClosing ? shiftClosing.physicalCash : null;
    const depositAmount = shiftClosing ? shiftClosing.depositAmount : 0;
    const { nonCashSales, shiftSales } = calculateShiftSalesWithNonCash(
      report,
      shiftClosing?.nonCashAmount ?? null
    );
    const expectedCash = shiftClosing
      ? shiftClosing.expectedCash
      : calculateExpectedClosingCash({
          openingCash,
          cashRevenue: report.cashRevenue,
          kasbonCashPaid: report.kasbonCashPaid,
          cashExpenses: report.cashExpenses,
        });
    return {
      openingCash,
      closingCash,
      nonCashSales,
      shiftSales,
      depositAmount,
      expectedCash,
    };
  }, [periodMode, prevShiftClosing, report, shiftClosing]);

  const handleSaveDeposit = async (data: CashDepositFormPayload) => {
    if (savingDeposit || deletingDeposit) {
      return;
    }
    setSavingDeposit(true);
    setDepositError(null);
    try {
      if (editingDeposit) {
        await updateCashDeposit(db, editingDeposit.id, data);
        setFlashMessageState('Saldo kasir diperbarui.');
      } else {
        const nowIso = new Date().toISOString();
        const createdAt =
          nowIso >= activeRange.startIso && nowIso < activeRange.endIso
            ? nowIso
            : activeRange.startIso;
        await createCashDeposit(db, { ...data, createdAt });
        setFlashMessageState(
          data.direction === 'out'
            ? 'Pengurangan saldo dicatat.'
            : 'Penambahan saldo dicatat.'
        );
      }
      setDepositModalOpen(false);
      setEditingDeposit(null);
      await loadReport();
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
      setFlashMessageState('Catatan uang laci dihapus.');
      await loadReport();
    } catch (err) {
      setDepositError(
        formatFriendlyError(err, 'Gagal menghapus catatan uang laci.')
      );
    } finally {
      setDeletingDeposit(false);
    }
  };

  const handleExportPdf = async () => {
    if (!report || exporting) {
      return;
    }
    setExporting('pdf');
    setExportError(null);
    try {
      const warkopName = await getWarkopName();
      const html = formatReportPdfHtml(report, {
        warkopName,
        periodLabel: headerPeriodLabel,
        subtitle: periodMode === 'shift' ? shiftWindowSubtitle : undefined,
        dailyRows: periodMode !== 'shift' ? periodDailyRows : [],
        shiftKasSummary,
      });
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: 'Bagikan laporan PDF',
        });
      } else {
        setExportError('Fitur bagikan file tidak tersedia di perangkat ini.');
      }
    } catch (err) {
      setExportError(formatFriendlyError(err, 'Gagal mengekspor laporan PDF.'));
    } finally {
      setExporting(null);
    }
  };

  const handleExportCsv = async () => {
    if (!report || exporting) {
      return;
    }
    setExporting('csv');
    setExportError(null);
    try {
      const warkopName = await getWarkopName();
      const csv = formatReportCsv(report, {
        warkopName,
        periodLabel: headerPeriodLabel,
        subtitle: periodMode === 'shift' ? shiftWindowSubtitle : undefined,
        dailyRows: periodMode !== 'shift' ? periodDailyRows : [],
        shiftKasSummary,
      });
      const file = new File(
        Paths.cache,
        buildReportExportFilename(headerPeriodLabel, 'csv')
      );
      file.create({ overwrite: true });
      await file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: 'Bagikan laporan CSV',
        });
      } else {
        setExportError('Fitur bagikan file tidak tersedia di perangkat ini.');
      }
    } catch (err) {
      setExportError(formatFriendlyError(err, 'Gagal mengekspor laporan CSV.'));
    } finally {
      setExporting(null);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Kembali ke denah meja"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={colors.tintaInk}
          />
        </Pressable>
        <Text style={styles.headerTitle}>Laporan</Text>
        <Text style={styles.headerDate}>{headerPeriodLabel}</Text>
      </View>

      {flashMessage && (
        <View style={styles.toastBanner}>
          <Ionicons
            name="checkmark-circle-outline"
            size={Sizes.iconInline}
            color={colors.toastText}
          />
          <Text style={styles.toastText}>{flashMessage}</Text>
        </View>
      )}

      <View style={styles.modeTabs}>
        <Pressable
          style={[
            styles.modeTab,
            periodMode === 'shift' && styles.modeTabActive,
          ]}
          onPress={() => handleSelectMode('shift')}
          accessibilityRole="tab"
          accessibilityState={{ selected: periodMode === 'shift' }}
        >
          <Text
            style={[
              styles.modeTabText,
              periodMode === 'shift' && styles.modeTabTextActive,
            ]}
          >
            Per Shift
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.modeTab,
            periodMode === 'weekly' && styles.modeTabActive,
          ]}
          onPress={() => handleSelectMode('weekly')}
          accessibilityRole="tab"
          accessibilityState={{ selected: periodMode === 'weekly' }}
        >
          <Text
            style={[
              styles.modeTabText,
              periodMode === 'weekly' && styles.modeTabTextActive,
            ]}
          >
            7 Hari
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.modeTab,
            periodMode === 'monthly' && styles.modeTabActive,
          ]}
          onPress={() => handleSelectMode('monthly')}
          accessibilityRole="tab"
          accessibilityState={{ selected: periodMode === 'monthly' }}
        >
          <Text
            style={[
              styles.modeTabText,
              periodMode === 'monthly' && styles.modeTabTextActive,
            ]}
          >
            Bulanan
          </Text>
        </Pressable>
      </View>

      <View style={styles.filterBar}>
        {periodMode === 'shift' ? (
          <View style={styles.shiftFilterGroup}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              <Pressable
                style={[styles.chip, isCurrentShift && styles.chipActive]}
                onPress={() =>
                  handleSelectShiftTarget(currentShift.date, currentShift.shift)
                }
                hitSlop={Sizes.hitSlop}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrentShift }}
                accessibilityLabel="Laporan shift sekarang"
              >
                <Text
                  style={[
                    styles.chipText,
                    isCurrentShift && styles.chipTextActive,
                  ]}
                >
                  Shift Sekarang
                </Text>
              </Pressable>

              <Pressable
                style={[styles.chip, isPreviousShift && styles.chipActive]}
                onPress={() =>
                  handleSelectShiftTarget(
                    previousShiftInfo.date,
                    previousShiftInfo.shift
                  )
                }
                hitSlop={Sizes.hitSlop}
                accessibilityRole="button"
                accessibilityState={{ selected: isPreviousShift }}
                accessibilityLabel="Laporan shift sebelumnya"
              >
                <Text
                  style={[
                    styles.chipText,
                    isPreviousShift && styles.chipTextActive,
                  ]}
                >
                  Shift Lalu
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.chip,
                  styles.customDateChip,
                  isCustomDate && styles.chipActive,
                ]}
                onPress={() => setDatePickerOpen(true)}
                hitSlop={Sizes.hitSlop}
                accessibilityRole="button"
                accessibilityState={{ selected: isCustomDate }}
                accessibilityLabel="Pilih tanggal shift"
              >
                <Ionicons
                  name="calendar-outline"
                  size={Sizes.iconInline}
                  color={isCustomDate ? colors.onSolid : colors.arang}
                />
                <Text
                  style={[styles.chipText, isCustomDate && styles.chipTextActive]}
                >
                  {isCustomDate
                    ? formatLocalDateShort(selectedDate)
                    : 'Pilih tanggal'}
                </Text>
              </Pressable>
            </ScrollView>

            <View style={styles.shiftToggleRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.shiftButton,
                  selectedShift === 'morning' && styles.shiftButtonActive,
                  selectedShift !== 'morning' &&
                    pressed &&
                    styles.pressedSurface,
                ]}
                onPress={() => handleSelectShiftOnly('morning')}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedShift === 'morning' }}
                accessibilityLabel="Shift Pagi jam 07:00 sampai 19:00"
              >
                <Ionicons
                  name="sunny-outline"
                  size={Sizes.iconInline}
                  color={
                    selectedShift === 'morning'
                      ? colors.onSolid
                      : colors.tintaInk
                  }
                />
                <Text
                  style={[
                    styles.shiftButtonText,
                    selectedShift === 'morning' && styles.shiftButtonTextActive,
                  ]}
                >
                  Pagi (07:00 - 19:00)
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.shiftButton,
                  selectedShift === 'night' && styles.shiftButtonActive,
                  selectedShift !== 'night' && pressed && styles.pressedSurface,
                ]}
                onPress={() => handleSelectShiftOnly('night')}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedShift === 'night' }}
                accessibilityLabel="Shift Malam jam 19:00 sampai 07:00"
              >
                <Ionicons
                  name="moon-outline"
                  size={Sizes.iconInline}
                  color={
                    selectedShift === 'night'
                      ? colors.onSolid
                      : colors.tintaInk
                  }
                />
                <Text
                  style={[
                    styles.shiftButtonText,
                    selectedShift === 'night' && styles.shiftButtonTextActive,
                  ]}
                >
                  Malam (19:00 - 07:00)
                </Text>
              </Pressable>
            </View>
          </View>
        ) : periodMode === 'weekly' ? (
          <View style={styles.periodInfoBar}>
            <Text style={styles.periodInfoLabel}>7 hari terakhir</Text>
            <Text style={styles.periodInfoRange}>{headerPeriodLabel}</Text>
          </View>
        ) : (
          <View style={styles.monthSwitcherBar}>
            <Pressable
              style={({ pressed }) => [
                styles.monthNavButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => handleShiftMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Bulan sebelumnya"
            >
              <Ionicons
                name="chevron-back"
                size={Sizes.iconButton}
                color={colors.tintaInk}
              />
            </Pressable>

            <Text style={styles.monthSwitcherTitle}>{headerPeriodLabel}</Text>

            <Pressable
              style={({ pressed }) => [
                styles.monthNavButton,
                canGoNextMonth && pressed && styles.pressedSurface,
                !canGoNextMonth && styles.monthNavDisabled,
              ]}
              onPress={() => handleShiftMonth(1)}
              disabled={!canGoNextMonth}
              accessibilityRole="button"
              accessibilityLabel="Bulan berikutnya"
            >
              <Ionicons
                name="chevron-forward"
                size={Sizes.iconButton}
                color={canGoNextMonth ? colors.tintaInk : colors.abu}
              />
            </Pressable>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Memuat laporan...</Text>
        </View>
      ) : error || !report ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
          />
          <Text style={styles.stateText}>
            {error ?? 'Gagal memuat laporan penjualan.'}
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.retryButtonPressed,
            ]}
            onPress={() => {
              setLoading(true);
              void loadReport();
            }}
            accessibilityRole="button"
            accessibilityLabel="Coba muat ulang laporan"
          >
            <Text style={styles.retryButtonText}>Coba lagi</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Spacing.xxl + insets.bottom },
          ]}
        >
          <View style={styles.heroCard}>
            <Text style={styles.metricLabel}>Total penjualan (lunas)</Text>
            <Text style={styles.heroValue}>
              {formatRupiah(report.totalRevenue)}
            </Text>
            {periodMode === 'shift' && (
              <Text style={styles.shiftWindowText}>{shiftWindowSubtitle}</Text>
            )}
          </View>

          <View style={styles.exportRow}>
            <Pressable
              style={({ pressed }) => [
                styles.exportPdfBtn,
                pressed && styles.retryButtonPressed,
                exporting !== null && styles.exportDisabled,
              ]}
              onPress={() => void handleExportPdf()}
              disabled={exporting !== null}
              accessibilityRole="button"
              accessibilityLabel="Ekspor laporan ke file PDF"
            >
              <Ionicons
                name="document-text-outline"
                size={Sizes.iconInline}
                color={colors.onSolid}
              />
              <Text style={styles.exportPdfText}>
                {exporting === 'pdf' ? 'Membuat PDF...' : 'Ekspor PDF'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.exportCsvBtn,
                pressed && styles.pressedSurface,
                exporting !== null && styles.exportDisabled,
              ]}
              onPress={() => void handleExportCsv()}
              disabled={exporting !== null}
              accessibilityRole="button"
              accessibilityLabel="Ekspor laporan ke file CSV Excel"
            >
              <Ionicons
                name="download-outline"
                size={Sizes.iconInline}
                color={colors.tintaInk}
              />
              <Text style={styles.exportCsvText}>
                {exporting === 'csv' ? 'Membuat CSV...' : 'Ekspor CSV'}
              </Text>
            </Pressable>
          </View>

          {exportError && <Text style={styles.exportErrorText}>{exportError}</Text>}

          {periodMode === 'shift' && shiftKasSummary && (
            <KasTransaksiTable
              openingCash={shiftKasSummary.openingCash}
              closingCash={shiftKasSummary.closingCash}
              nonCashSales={shiftKasSummary.nonCashSales}
              shiftSales={shiftKasSummary.shiftSales}
              depositAmount={shiftKasSummary.depositAmount}
              expectedCash={shiftKasSummary.expectedCash}
              cashExpenses={report.cashExpenses}
              actionLabel={
                shiftClosing ? 'Ubah / Kirim WA' : 'Isi Kas & Tutup Shift'
              }
              onActionPress={() =>
                router.push({
                  pathname: '/reports/close-shift',
                  params: {
                    date: toLocalDateKey(selectedDate),
                    shift: selectedShift,
                  },
                })
              }
            />
          )}

          {backupReminder.needed && (
            <Pressable
              style={({ pressed }) => [
                styles.backupReminderCard,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => router.push('/backup')}
              accessibilityRole="button"
              accessibilityLabel="Cadangkan data sekarang"
            >
              <Ionicons
                name="cloud-upload-outline"
                size={Sizes.iconInline}
                color={colors.kopiBorder}
              />
              <Text style={styles.backupReminderText}>
                {backupReminder.daysSince === null
                  ? 'Data belum pernah dicadangkan. Ketuk untuk simpan ke Drive/WA.'
                  : `Sudah ${backupReminder.daysSince} hari belum cadangkan data. Ketuk untuk backup.`}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={Sizes.iconInline}
                color={colors.kopiBorder}
              />
            </Pressable>
          )}

          <View style={styles.metricsRow}>
            <View style={styles.metricCard}>
              <View style={styles.methodHeaderRow}>
                <Ionicons
                  name="cash-outline"
                  size={Sizes.iconInline}
                  color={colors.lunasInk}
                />
                <Text style={styles.metricLabel}>Tunai (laci)</Text>
              </View>
              <Text style={styles.metricCashAmount}>
                {formatRupiah(report.cashRevenue)}
              </Text>
              <Text style={styles.metricSub}>
                {report.cashTransactionCount} transaksi
              </Text>
            </View>

            <View style={styles.metricCard}>
              <View style={styles.methodHeaderRow}>
                <Ionicons
                  name="qr-code-outline"
                  size={Sizes.iconInline}
                  color={colors.tintaInk}
                />
                <Text style={styles.metricLabel}>QRIS (rekening)</Text>
              </View>
              <Text style={styles.metricQrisAmount}>
                {formatRupiah(report.qrisRevenue)}
              </Text>
              <Text style={styles.metricSub}>
                {report.qrisTransactionCount} transaksi
              </Text>
            </View>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Transaksi lunas</Text>
              <Text style={styles.metricCount}>
                {report.paidTransactionCount}
              </Text>
            </View>

            <View
              style={[
                styles.metricCard,
                report.unpaidOrders.length > 0 && styles.metricCardUnpaid,
              ]}
            >
              <Text style={styles.metricLabel}>Belum dibayar</Text>
              <Text style={styles.metricUnpaidAmount}>
                {formatRupiah(report.unpaidTotal)}
              </Text>
              <Text style={styles.metricSub}>
                {report.unpaidOrders.length} aktif
              </Text>
            </View>
          </View>

          <View style={styles.drawerCard}>
            <View style={styles.drawerHeaderRow}>
              <Text style={styles.sectionTitle}>Saldo Kasir & Kas Keluar</Text>
              <View style={styles.drawerHeaderActions}>
                <Pressable
                  style={({ pressed }) => [
                    styles.drawerAddBtn,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => {
                    setDepositError(null);
                    setEditingDeposit(null);
                    setDepositDirection('in');
                    setDepositModalOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Tambah saldo kasir"
                >
                  <Ionicons name="add" size={Sizes.iconBadge} color={colors.lunasInk} />
                  <Text style={styles.drawerAddText}>Saldo</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.drawerReduceBtn,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => {
                    setDepositError(null);
                    setEditingDeposit(null);
                    setDepositDirection('out');
                    setDepositModalOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Kurangi saldo kasir"
                >
                  <Ionicons
                    name="remove"
                    size={Sizes.iconBadge}
                    color={colors.batalInk}
                  />
                  <Text style={styles.drawerReduceText}>Saldo</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.drawerActionBtn,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => router.push('/expenses')}
                  accessibilityRole="button"
                  accessibilityLabel="Kelola saldo kasir dan belanja"
                >
                  <Text style={styles.drawerActionText}>Kelola</Text>
                  <Ionicons
                    name="chevron-forward"
                    size={Sizes.iconBadge}
                    color={colors.tintaInk}
                  />
                </Pressable>
              </View>
            </View>

            <View style={styles.drawerRow}>
              <Text style={styles.drawerLabel}>Penyesuaian saldo laci</Text>
              <Text
                style={
                  report.cashDepositsTotal < 0
                    ? styles.drawerNegative
                    : styles.drawerPositive
                }
              >
                {report.cashDepositsTotal < 0 ? '-' : '+'}
                {formatRupiah(Math.abs(report.cashDepositsTotal))}
              </Text>
            </View>

            <View style={styles.drawerRow}>
              <Text style={styles.drawerLabel}>Tunai masuk (lunas)</Text>
              <Text style={styles.drawerPositive}>
                +{formatRupiah(report.cashRevenue)}
              </Text>
            </View>

            {report.kasbonCashPaid > 0 && (
              <View style={styles.drawerRow}>
                <Text style={styles.drawerLabel}>Pelunasan kasbon (tunai)</Text>
                <Text style={styles.drawerPositive}>
                  +{formatRupiah(report.kasbonCashPaid)}
                </Text>
              </View>
            )}

            <View style={styles.drawerRow}>
              <Text style={styles.drawerLabel}>Belanja dari laci tunai</Text>
              <Text style={styles.drawerNegative}>
                -{formatRupiah(report.cashExpenses)}
              </Text>
            </View>

            <View style={styles.drawerDivider} />

            <View style={styles.drawerRow}>
              <Text style={styles.drawerNetLabel}>Saldo laci tunai</Text>
              <Text
                style={[
                  styles.drawerNetValue,
                  report.netCashInDrawer < 0 && styles.drawerNegative,
                ]}
              >
                {formatRupiah(report.netCashInDrawer)}
              </Text>
            </View>

            <View style={styles.drawerRow}>
              <Text style={styles.drawerNetLabel}>Saldo QRIS / rekening</Text>
              <Text
                style={[
                  styles.drawerQrisValue,
                  report.netQrisBalance < 0 && styles.drawerNegative,
                ]}
              >
                {formatRupiah(report.netQrisBalance)}
              </Text>
            </View>

            {report.qrisExpenses > 0 && (
              <View style={styles.drawerRow}>
                <Text style={styles.drawerLabel}>Belanja dari QRIS</Text>
                <Text style={styles.drawerNegative}>
                  -{formatRupiah(report.qrisExpenses)}
                </Text>
              </View>
            )}

            <View style={styles.drawerRow}>
              <Text style={styles.drawerLabel}>Omzet dikurangi semua belanja</Text>
              <Text style={styles.drawerSummaryValue}>
                {formatRupiah(report.netTotal)}
              </Text>
            </View>

            {report.openKasbonCount > 0 && (
              <Pressable
                style={({ pressed }) => [
                  styles.drawerExpenseRow,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => router.push('/kasbon')}
                accessibilityRole="button"
                accessibilityLabel="Lihat daftar kasbon belum lunas"
              >
                <Text style={styles.drawerLabel}>
                  Piutang kasbon aktif ({report.openKasbonCount} belum lunas)
                </Text>
                <Text style={styles.drawerSummaryValue}>
                  {formatRupiah(report.openKasbonTotal)}
                </Text>
              </Pressable>
            )}

            {(report.cashDeposits.length > 0 || report.expenses.length > 0) && (
              <View style={styles.drawerExpenseList}>
                {report.cashDeposits.map((deposit) => {
                  const isOut = deposit.direction === 'out';
                  const isQris = deposit.source === 'qris';
                  return (
                    <Pressable
                      key={`dep-${deposit.id}`}
                      style={({ pressed }) => [
                        styles.drawerExpenseRow,
                        pressed && styles.pressedSurface,
                      ]}
                      onPress={() => {
                        setDepositError(null);
                        setEditingDeposit(deposit);
                        setDepositModalOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${deposit.title}, ${isOut ? 'kurang' : 'tambah'} ${formatRupiah(deposit.amount)}`}
                    >
                      <View style={styles.drawerExpenseInfo}>
                        <Text style={styles.drawerExpenseTitle} numberOfLines={1}>
                          {deposit.title}
                        </Text>
                        <Text style={styles.drawerExpenseMeta}>
                          {isOut ? 'Kurangi' : 'Tambah'} ·{' '}
                          {isQris ? 'QRIS' : 'Laci Tunai'} ·{' '}
                          {formatDateTimeId(deposit.createdAt)}
                        </Text>
                      </View>
                      <Text
                        style={isOut ? styles.drawerNegative : styles.drawerPositive}
                      >
                        {isOut ? '-' : '+'}
                        {formatRupiah(deposit.amount)}
                      </Text>
                    </Pressable>
                  );
                })}
                {report.expenses.map((expense) => (
                  <Pressable
                    key={`exp-${expense.id}`}
                    style={({ pressed }) => [
                      styles.drawerExpenseRow,
                      pressed && styles.pressedSurface,
                    ]}
                    onPress={() =>
                      router.push({
                        pathname: '/expenses/form',
                        params: { id: String(expense.id) },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${expense.title}, ${formatRupiah(expense.amount)}`}
                  >
                    <View style={styles.drawerExpenseInfo}>
                      <Text style={styles.drawerExpenseTitle} numberOfLines={1}>
                        {expense.title}
                      </Text>
                      <Text style={styles.drawerExpenseMeta}>
                        {expense.source === 'qris' ? 'QRIS' : 'Laci Tunai'} ·{' '}
                        {formatDateTimeId(expense.createdAt)}
                      </Text>
                    </View>
                    <Text style={styles.drawerNegative}>
                      -{formatRupiah(expense.amount)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {periodMode !== 'shift' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Rincian per hari</Text>
              <Text style={styles.sectionNote}>
                Tap tanggal untuk melihat laporan shift pada hari tersebut.
              </Text>
              {periodDailyRows.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>
                    Belum ada penjualan di periode ini.
                  </Text>
                </View>
              ) : (
                <View style={styles.cardList}>
                  {periodDailyRows.map((dayRow) => {
                    const barWidthPercent =
                      maxDailyRevenue > 0 && dayRow.revenue > 0
                        ? Math.max(
                            4,
                            Math.round((dayRow.revenue / maxDailyRevenue) * 100)
                          )
                        : 0;

                    return (
                      <Pressable
                        key={dayRow.dateKey}
                        style={({ pressed }) => [
                          styles.dailyRow,
                          pressed && styles.pressedSurface,
                        ]}
                        onPress={() => handleInspectDay(dayRow)}
                        accessibilityRole="button"
                        accessibilityLabel={`${formatLocalDateWithWeekday(dayRow)}, ${dayRow.transactionCount} transaksi, total ${formatRupiah(dayRow.revenue)}`}
                      >
                        <View style={styles.dailyTopRow}>
                          <Text style={styles.rowTitle}>
                            {formatLocalDateWithWeekday(dayRow)}
                          </Text>
                          <View style={styles.rowRight}>
                            <Text style={styles.rowAmount}>
                              {formatRupiah(dayRow.revenue)}
                            </Text>
                            <Ionicons
                              name="chevron-forward"
                              size={Sizes.iconInline}
                              color={colors.abu}
                            />
                          </View>
                        </View>

                        <View style={styles.dailyBarTrack}>
                          <View
                            style={[
                              styles.dailyBarFill,
                              { width: `${barWidthPercent}%` },
                            ]}
                          />
                        </View>

                        <Text style={styles.rowSub}>
                          {dayRow.transactionCount === 0
                            ? 'Belum ada transaksi'
                            : `${dayRow.transactionCount} transaksi · Tunai ${formatRupiah(
                                dayRow.cashRevenue
                              )} · QRIS ${formatRupiah(dayRow.qrisRevenue)}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Produk terlaris</Text>
            {report.topProducts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  {periodMode === 'shift'
                    ? 'Belum ada produk terjual di shift ini.'
                    : 'Belum ada produk terjual di periode ini.'}
                </Text>
              </View>
            ) : (
              <View style={styles.cardList}>
                {report.topProducts.map((item, index) => (
                  <View key={item.productName} style={styles.topProductRow}>
                    <Text style={styles.rankText}>{index + 1}.</Text>
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle}>{item.productName}</Text>
                      <Text style={styles.rowSub}>
                        {item.quantitySold} terjual
                      </Text>
                    </View>
                    <Text style={styles.rowAmount}>
                      {formatRupiah(item.revenue)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {(periodMode === 'shift' || report.unpaidOrders.length > 0) && (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  Belum dibayar ({report.unpaidOrders.length})
                </Text>
                <View style={styles.activeBadge}>
                  <Text style={styles.activeBadgeText}>Aktif</Text>
                </View>
              </View>
              <Text style={styles.sectionNote}>
                Pesanan aktif tidak dihitung sebagai omzet sebelum dibayar.
              </Text>

              {report.unpaidOrders.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>
                    Tidak ada pesanan aktif belum dibayar pada shift ini.
                  </Text>
                </View>
              ) : (
                <View style={styles.cardList}>
                  {report.unpaidOrders.map((order) => (
                    <Pressable
                      key={order.orderId}
                      style={({ pressed }) => [
                        styles.unpaidRow,
                        pressed && styles.pressedSurface,
                      ]}
                      onPress={() =>
                        router.push({
                          pathname: '/orders/[id]',
                          params: { id: String(order.orderId) },
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Pesanan aktif ${
                        order.tableNumber !== null
                          ? `Meja ${order.tableNumber}`
                          : `Bawa Pulang ${order.orderId}`
                      }, ${formatRupiah(order.total)}`}
                    >
                      <View style={styles.rowMain}>
                        <Text style={styles.rowTitle}>
                          {order.tableNumber !== null
                            ? `Meja ${order.tableNumber}`
                            : `Bawa Pulang #${order.orderId}`}
                        </Text>
                        <Text style={styles.rowSub}>
                          {formatTimeHHmm(order.createdAt)} · {order.itemCount} item
                          {order.note ? ` · ${order.note}` : ''}
                        </Text>
                      </View>

                      <View style={styles.rowRight}>
                        <Text style={styles.rowAmount}>
                          {formatRupiah(order.total)}
                        </Text>
                        <Ionicons
                          name="chevron-forward"
                          size={Sizes.iconInline}
                          color={colors.abu}
                        />
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

          {periodMode === 'shift' && (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  Transaksi lunas ({report.paidOrders.length})
                </Text>
                <View style={styles.paidBadge}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={Sizes.iconBadge}
                    color={colors.onSolid}
                  />
                  <Text style={styles.paidBadgeText}>Lunas</Text>
                </View>
              </View>

              {report.paidOrders.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>
                    Belum ada penjualan di shift ini.
                  </Text>
                </View>
              ) : (
                <View style={styles.cardList}>
                  {report.paidOrders.map((order) => (
                    <Pressable
                      key={order.id}
                      style={({ pressed }) => [
                        styles.paidRow,
                        pressed && styles.pressedSurface,
                      ]}
                      onPress={() =>
                        router.push({
                          pathname: '/orders/receipt',
                          params: { id: String(order.id), from: 'report' },
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Lihat struk ${
                        order.tableNumber !== null
                          ? `Meja ${order.tableNumber}`
                          : `Bawa Pulang ${order.id}`
                      }, ${formatPaymentMethodLabel(order.paymentMethod)}, ${formatRupiah(order.total)}${
                        order.updatedAt ? ', pernah diedit' : ''
                      }`}
                    >
                      <View style={styles.rowMain}>
                        <View style={styles.paidTitleRow}>
                          <Text style={styles.rowTitle}>
                            {order.tableNumber !== null
                              ? `Meja ${order.tableNumber}`
                              : `Bawa Pulang #${order.id}`}
                          </Text>
                          {order.updatedAt && (
                            <View style={styles.editedBadge}>
                              <Ionicons
                                name="create-outline"
                                size={Sizes.iconBadge}
                                color={colors.onKopi}
                              />
                              <Text style={styles.editedBadgeText}>Diedit</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.rowSub}>
                          {formatTimeHHmm(order.paidAt ?? order.createdAt)} ·{' '}
                          {formatPaymentMethodLabel(order.paymentMethod)}
                          {order.note ? ` · ${order.note}` : ''}
                        </Text>
                      </View>

                      <View style={styles.rowRight}>
                        <Text style={styles.rowAmount}>
                          {formatRupiah(order.total)}
                        </Text>
                        <Ionicons
                          name="chevron-forward"
                          size={Sizes.iconInline}
                          color={colors.abu}
                        />
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>
      )}

      <DatePickerModal
        visible={datePickerOpen}
        selectedDate={selectedDate}
        maxDate={calendarToday}
        onSelect={handleSelectDate}
        onClose={() => setDatePickerOpen(false)}
      />

      <CashDepositModal
        visible={depositModalOpen}
        deposit={editingDeposit}
        initialDirection={depositDirection}
        currentCashBalance={report?.netCashInDrawer ?? 0}
        currentQrisBalance={report?.netQrisBalance ?? 0}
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.kertas,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.sm,
      paddingRight: Spacing.lg,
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
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
    },
    headerDate: {
      ...Typography.labelBold,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    filterBar: {
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingVertical: Spacing.sm,
    },
    shiftFilterGroup: {
      gap: Spacing.sm,
    },
    shiftToggleRow: {
      flexDirection: 'row',
      paddingHorizontal: Spacing.lg,
      gap: Spacing.sm,
    },
    shiftButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      paddingHorizontal: Spacing.sm,
      gap: Spacing.xs,
    },
    shiftButtonActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    shiftButtonText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    shiftButtonTextActive: {
      color: colors.onSolid,
    },
    shiftWindowText: {
      ...Typography.labelBold,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    modeTabs: {
      flexDirection: 'row',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.sm,
      gap: Spacing.sm,
    },
    modeTab: {
      flex: 1,
      minHeight: Sizes.chipMinHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.sm,
    },
    modeTabActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    modeTabText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    modeTabTextActive: {
      color: colors.onSolid,
    },
    periodInfoBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.lg,
      minHeight: Sizes.chipMinHeight,
      gap: Spacing.sm,
    },
    periodInfoLabel: {
      ...Typography.labelBold,
      color: colors.abu,
    },
    periodInfoRange: {
      ...Typography.labelBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    monthSwitcherBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.sm,
      gap: Spacing.sm,
    },
    monthNavButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    monthNavDisabled: {
      opacity: 0.45,
    },
    monthSwitcherTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
      textAlign: 'center',
      flex: 1,
    },
    chipRow: {
      paddingHorizontal: Spacing.lg,
      gap: Spacing.sm,
    },
    chip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.sm,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    customDateChip: {
      flexDirection: 'row',
      gap: Spacing.xs,
    },
    chipActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    chipText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    chipTextActive: {
      color: colors.onSolid,
    },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    stateText: {
      ...Typography.body,
      color: colors.abu,
      textAlign: 'center',
    },
    retryButton: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    retryButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    retryButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    content: {
      padding: Spacing.lg,
      gap: Spacing.lg,
    },
    heroCard: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.xs,
    },
    metricLabel: {
      ...Typography.labelBold,
      color: colors.abu,
    },
    heroValue: {
      ...Typography.totalLarge,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    metricsRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    metricCard: {
      flex: 1,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.xs,
    },
    metricCardUnpaid: {
      borderColor: colors.kopiBorder,
      borderWidth: Sizes.secondaryBorderWidth,
    },
    metricCount: {
      ...Typography.screenTitle,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    methodHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    metricCashAmount: {
      ...Typography.sectionTitle,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    metricQrisAmount: {
      ...Typography.sectionTitle,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    metricUnpaidAmount: {
      ...Typography.sectionTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    metricSub: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    section: {
      gap: Spacing.sm,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    sectionTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    sectionNote: {
      ...Typography.label,
      color: colors.abu,
    },
    activeBadge: {
      backgroundColor: colors.kopi,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.xs,
    },
    activeBadgeText: {
      ...Typography.labelBold,
      color: colors.onKopi,
    },
    paidBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.lunas,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.xs,
      gap: Spacing.xs,
    },
    paidBadgeText: {
      ...Typography.labelBold,
      color: colors.onSolid,
    },
    emptyCard: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
    },
    emptyText: {
      ...Typography.body,
      color: colors.abu,
    },
    cardList: {
      gap: Spacing.sm,
    },
    topProductRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      minHeight: Sizes.rowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.md,
    },
    dailyRow: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.cardRowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.sm,
    },
    dailyTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    dailyBarTrack: {
      height: Sizes.progressBarHeight,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
      overflow: 'hidden',
    },
    dailyBarFill: {
      height: Sizes.progressBarHeight,
      borderRadius: Radius.chip,
      backgroundColor: colors.tintaInk,
    },
    rankText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
      minWidth: Sizes.rankMinWidth,
      fontVariant: ['tabular-nums'],
    },
    unpaidRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.kopiBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.cardRowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.md,
    },
    paidRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.cardRowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.md,
    },
    rowMain: {
      flex: 1,
      gap: Spacing.xs,
    },
    rowTitle: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    rowSub: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    rowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      flexShrink: 0,
    },
    rowAmount: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    toastBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.toastBg,
      borderRadius: Radius.card,
      marginHorizontal: Spacing.lg,
      marginTop: Spacing.sm,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      gap: Spacing.sm,
    },
    toastText: {
      ...Typography.bodyBold,
      color: colors.toastText,
      flex: 1,
    },
    paidTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: Spacing.xs,
    },
    editedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.kopi,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.kopiBorder,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
      gap: Spacing.xs,
    },
    editedBadgeText: {
      ...Typography.labelBold,
      color: colors.onKopi,
    },
    drawerCard: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.sm,
    },
    drawerHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: Spacing.sm,
      marginBottom: Spacing.xs,
    },
    drawerHeaderActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    drawerAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.lunasInk,
      gap: Spacing.xs,
    },
    drawerAddText: {
      ...Typography.labelBold,
      color: colors.lunasInk,
    },
    drawerReduceBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batalInk,
      gap: Spacing.xs,
    },
    drawerReduceText: {
      ...Typography.labelBold,
      color: colors.batalInk,
    },
    drawerQrisValue: {
      ...Typography.sectionTitle,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    drawerActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      gap: Spacing.xs,
    },
    drawerActionText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    drawerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    drawerLabel: {
      ...Typography.label,
      color: colors.abu,
      flex: 1,
    },
    drawerPositive: {
      ...Typography.bodyBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    drawerNegative: {
      ...Typography.bodyBold,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
    },
    drawerDivider: {
      height: Sizes.borderWidth,
      backgroundColor: colors.garis,
    },
    drawerNetLabel: {
      ...Typography.bodyBold,
      color: colors.arang,
      flex: 1,
    },
    drawerNetValue: {
      ...Typography.sectionTitle,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    drawerSummaryValue: {
      ...Typography.labelBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    drawerExpenseList: {
      marginTop: Spacing.xs,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
      gap: Spacing.xs,
    },
    drawerExpenseRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.sm,
      borderRadius: Radius.input,
      gap: Spacing.sm,
    },
    drawerExpenseInfo: {
      flex: 1,
      gap: Spacing.xs,
    },
    drawerExpenseTitle: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    drawerExpenseMeta: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    backupReminderCard: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.kopiBorder,
      borderRadius: Radius.card,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      gap: Spacing.sm,
    },
    backupReminderText: {
      ...Typography.label,
      color: colors.arang,
      flex: 1,
    },
    exportRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    exportPdfBtn: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    exportPdfText: {
      ...Typography.labelBold,
      color: colors.onSolid,
    },
    exportCsvBtn: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    exportCsvText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    exportDisabled: {
      opacity: 0.6,
    },
    exportErrorText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    closeShiftCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: Sizes.cardRowMinHeight,
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.sm,
    },
    closeShiftCardDone: {
      borderColor: colors.lunas,
    },
    closeShiftInfo: {
      flex: 1,
      gap: Spacing.xs,
    },
    closeShiftTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    closeShiftTitle: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    closeShiftSub: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
  });
