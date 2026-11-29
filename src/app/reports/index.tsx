import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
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

import { DatePickerModal } from '@/components/DatePickerModal';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { getDailyReport } from '@/repositories';
import type {
  DailyReport,
  DailyRevenueBucket,
  ReportPeriodMode,
} from '@/types/database';
import { consumeFlashMessage } from '@/utils/feedback';
import {
  type LocalDateParts,
  formatDateRangeShort,
  formatLocalDateShort,
  formatLocalDateWithWeekday,
  formatMonthYearId,
  formatPaymentMethodLabel,
  formatRupiah,
  formatTimeHHmm,
  getLastNDaysLocalRange,
  getLocalDayUtcRange,
  getLocalMonthUtcRange,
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

  const [todayDate, setTodayDate] = useState<LocalDateParts>(() =>
    getTodayLocalDate()
  );
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('daily');
  const [selectedDate, setSelectedDate] = useState<LocalDateParts>(() =>
    getTodayLocalDate()
  );
  const [selectedMonth, setSelectedMonth] = useState<{
    year: number;
    month: number;
  }>(() => {
    const today = getTodayLocalDate();
    return { year: today.year, month: today.month };
  });
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flashMessage, setFlashMessageState] = useState<string | null>(null);

  const yesterdayDate = useMemo(
    () => shiftLocalDate(todayDate, -1),
    [todayDate]
  );

  const isToday = isSameLocalDate(selectedDate, todayDate);
  const isYesterday = isSameLocalDate(selectedDate, yesterdayDate);
  const isCustomDate = !isToday && !isYesterday;

  const weeklyRangeInfo = useMemo(
    () => getLastNDaysLocalRange(todayDate, 7),
    [todayDate]
  );
  const monthlyRangeInfo = useMemo(
    () => getLocalMonthUtcRange(selectedMonth.year, selectedMonth.month),
    [selectedMonth.year, selectedMonth.month]
  );

  const canGoNextMonth =
    selectedMonth.year < todayDate.year ||
    (selectedMonth.year === todayDate.year &&
      selectedMonth.month < todayDate.month);

  const activeRange = useMemo(() => {
    if (periodMode === 'weekly') {
      return weeklyRangeInfo.range;
    }
    if (periodMode === 'monthly') {
      return monthlyRangeInfo.range;
    }
    return getLocalDayUtcRange(selectedDate);
  }, [monthlyRangeInfo.range, periodMode, selectedDate, weeklyRangeInfo.range]);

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
    return formatLocalDateShort(selectedDate);
  }, [
    periodMode,
    selectedDate,
    selectedMonth.month,
    selectedMonth.year,
    weeklyRangeInfo.endDate,
    weeklyRangeInfo.startDate,
  ]);

  const loadRequestIdRef = useRef(0);

  const loadReport = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setError(null);
    try {
      const data = await getDailyReport(db, activeRange);
      if (loadRequestIdRef.current === requestId) {
        setReport(data);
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
  }, [activeRange, db]);

  useFocusEffect(
    useCallback(() => {
      const pending = consumeFlashMessage();
      if (pending) {
        setFlashMessageState(pending);
      }
      const currentToday = getTodayLocalDate();
      setTodayDate((prev) =>
        isSameLocalDate(prev, currentToday) ? prev : currentToday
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
    setLoading(true);
    setSelectedDate(nextDate);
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
    setPeriodMode('daily');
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
        const day = shiftLocalDate(todayDate, -offset);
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
  }, [periodMode, report, todayDate]);

  const maxDailyRevenue = useMemo(
    () =>
      periodDailyRows.reduce((max, item) => Math.max(max, item.revenue), 0),
    [periodDailyRows]
  );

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
            periodMode === 'daily' && styles.modeTabActive,
          ]}
          onPress={() => handleSelectMode('daily')}
          accessibilityRole="tab"
          accessibilityState={{ selected: periodMode === 'daily' }}
        >
          <Text
            style={[
              styles.modeTabText,
              periodMode === 'daily' && styles.modeTabTextActive,
            ]}
          >
            Harian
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
        {periodMode === 'daily' ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <Pressable
              style={[styles.chip, isToday && styles.chipActive]}
              onPress={() => handleSelectDate(todayDate)}
              hitSlop={Sizes.hitSlop}
              accessibilityRole="button"
              accessibilityState={{ selected: isToday }}
              accessibilityLabel="Laporan hari ini"
            >
              <Text style={[styles.chipText, isToday && styles.chipTextActive]}>
                Hari ini
              </Text>
            </Pressable>

            <Pressable
              style={[styles.chip, isYesterday && styles.chipActive]}
              onPress={() => handleSelectDate(yesterdayDate)}
              hitSlop={Sizes.hitSlop}
              accessibilityRole="button"
              accessibilityState={{ selected: isYesterday }}
              accessibilityLabel="Laporan kemarin"
            >
              <Text
                style={[styles.chipText, isYesterday && styles.chipTextActive]}
              >
                Kemarin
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
              accessibilityLabel="Pilih tanggal laporan"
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
          </View>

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

          {periodMode !== 'daily' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Rincian per hari</Text>
              <Text style={styles.sectionNote}>
                Tap tanggal untuk melihat daftar struk pada hari tersebut.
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
                  {periodMode === 'daily'
                    ? 'Belum ada produk terjual di tanggal ini.'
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

          {(periodMode === 'daily' || report.unpaidOrders.length > 0) && (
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
                    Tidak ada pesanan aktif belum dibayar pada tanggal ini.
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

          {periodMode === 'daily' && (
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
                    Belum ada penjualan di tanggal ini.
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
        maxDate={todayDate}
        onSelect={handleSelectDate}
        onClose={() => setDatePickerOpen(false)}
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
  });
