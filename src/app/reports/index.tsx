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
import { Colors, Radius, Sizes, Spacing, Typography } from '@/constants/theme';
import { getDailyReport } from '@/repositories';
import type { DailyReport } from '@/types/database';
import {
  type LocalDateParts,
  formatLocalDateShort,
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
            color={Colors.tinta}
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
              color={isCustomDate ? Colors.putih : Colors.arang}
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
          <ActivityIndicator size="large" color={Colors.tinta} />
          <Text style={styles.stateText}>Memuat laporan...</Text>
        </View>
      ) : error || !report ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={Colors.batal}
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
                        color={Colors.abu}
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
                  color={Colors.putih}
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
                    }, ${formatRupiah(order.total)}`}
                  >
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle}>
                        {order.tableNumber !== null
                          ? `Meja ${order.tableNumber}`
                          : `Bawa Pulang #${order.id}`}
                      </Text>
                      <Text style={styles.rowSub}>
                        {formatTimeHHmm(order.paidAt ?? order.createdAt)}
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
                        color={Colors.abu}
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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.kertas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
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
    backgroundColor: Colors.kertas,
  },
  headerTitle: {
    ...Typography.screenTitle,
    color: Colors.tinta,
    flex: 1,
  },
  headerDate: {
    ...Typography.labelBold,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  filterBar: {
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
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
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    justifyContent: 'center',
    alignItems: 'center',
  },
  customDateChip: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  chipActive: {
    backgroundColor: Colors.tinta,
    borderColor: Colors.tinta,
  },
  chipText: {
    ...Typography.labelBold,
    color: Colors.arang,
  },
  chipTextActive: {
    color: Colors.putih,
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
    color: Colors.abu,
    textAlign: 'center',
  },
  retryButton: {
    minHeight: Sizes.primaryButtonHeight,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryButtonPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  retryButtonText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  heroCard: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  metricLabel: {
    ...Typography.labelBold,
    color: Colors.abu,
  },
  heroValue: {
    ...Typography.totalLarge,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  metricsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  metricCardUnpaid: {
    borderColor: Colors.kopiBorder,
    borderWidth: Sizes.secondaryBorderWidth,
  },
  metricCount: {
    ...Typography.screenTitle,
    color: Colors.lunas,
    fontVariant: ['tabular-nums'],
  },
  metricUnpaidAmount: {
    ...Typography.sectionTitle,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  metricSub: {
    ...Typography.label,
    color: Colors.abu,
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
    color: Colors.arang,
  },
  sectionNote: {
    ...Typography.label,
    color: Colors.abu,
  },
  activeBadge: {
    backgroundColor: Colors.kopi,
    borderRadius: Radius.chip,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  activeBadgeText: {
    ...Typography.labelBold,
    color: Colors.arang,
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.lunas,
    borderRadius: Radius.chip,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    gap: Spacing.xs,
  },
  paidBadgeText: {
    ...Typography.labelBold,
    color: Colors.putih,
  },
  emptyCard: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    padding: Spacing.lg,
  },
  emptyText: {
    ...Typography.body,
    color: Colors.abu,
  },
  cardList: {
    gap: Spacing.sm,
  },
  topProductRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    minHeight: Sizes.rowMinHeight,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  rankText: {
    ...Typography.bodyBold,
    color: Colors.tinta,
    minWidth: Sizes.rankMinWidth,
    fontVariant: ['tabular-nums'],
  },
  unpaidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.putih,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.kopiBorder,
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
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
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
    color: Colors.arang,
  },
  rowSub: {
    ...Typography.label,
    color: Colors.abu,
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
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
});
