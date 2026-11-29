import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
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
import type { DailyReport } from '@/types/database';
import {
  type LocalDateParts,
  formatLocalDateShort,
  formatPaymentMethodLabel,
  formatRupiah,
  formatTimeHHmm,
  getLocalDayUtcRange,
  getTodayLocalDate,
  isSameLocalDate,
  shiftLocalDate,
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
  const [selectedDate, setSelectedDate] = useState<LocalDateParts>(() =>
    getTodayLocalDate()
  );
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const yesterdayDate = useMemo(
    () => shiftLocalDate(todayDate, -1),
    [todayDate]
  );

  const isToday = isSameLocalDate(selectedDate, todayDate);
  const isYesterday = isSameLocalDate(selectedDate, yesterdayDate);
  const isCustomDate = !isToday && !isYesterday;

  const loadReport = useCallback(async () => {
    setError(null);
    try {
      const range = getLocalDayUtcRange(selectedDate);
      const data = await getDailyReport(db, range);
      setReport(data);
    } catch {
      setError('Gagal memuat laporan penjualan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db, selectedDate]);

  useFocusEffect(
    useCallback(() => {
      const currentToday = getTodayLocalDate();
      setTodayDate(currentToday);
      void loadReport();
    }, [loadReport])
  );

  const handleSelectDate = (nextDate: LocalDateParts) => {
    setLoading(true);
    setSelectedDate(nextDate);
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
        <Text style={styles.headerDate}>{formatLocalDateShort(selectedDate)}</Text>
      </View>

      <View style={styles.filterBar}>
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

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Produk terlaris</Text>
            {report.topProducts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  Belum ada produk terjual di tanggal ini.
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
                    }, ${formatPaymentMethodLabel(order.paymentMethod)}, ${formatRupiah(order.total)}`}
                  >
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle}>
                        {order.tableNumber !== null
                          ? `Meja ${order.tableNumber}`
                          : `Bawa Pulang #${order.id}`}
                      </Text>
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
  });
