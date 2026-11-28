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
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Radius, Sizes, Spacing, Typography } from '@/constants/theme';
import { MAX_TABLE_NUMBER, MIN_TABLE_NUMBER } from '@/db';
import { listActiveOrders } from '@/repositories';
import type { ActiveOrderSummary } from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import { formatRupiah } from '@/utils/format';

const TABLE_NUMBERS = Array.from(
  { length: MAX_TABLE_NUMBER - MIN_TABLE_NUMBER + 1 },
  (_, index) => MIN_TABLE_NUMBER + index
);

function chunkRows<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

export default function TableFloorPlanScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [activeOrders, setActiveOrders] = useState<ActiveOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const openingRef = useRef(false);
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

  const loadActiveOrders = useCallback(async () => {
    setError(null);
    try {
      const items = await listActiveOrders(db);
      setActiveOrders(items);
    } catch {
      setError('Gagal memuat denah meja. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      openingRef.current = false;
      setActionError(null);
      void loadActiveOrders();
      const message = consumeFlashMessage();
      if (message) {
        showToast(message);
      }
    }, [loadActiveOrders, showToast])
  );

  const activeByTable = useMemo(() => {
    const map = new Map<number, ActiveOrderSummary>();
    for (const order of activeOrders) {
      if (order.tableNumber !== null) {
        map.set(order.tableNumber, order);
      }
    }
    return map;
  }, [activeOrders]);

  const takeawayOrders = useMemo(
    () => activeOrders.filter((order) => order.tableNumber === null),
    [activeOrders]
  );

  const summary = useMemo(() => {
    let activeTables = 0;
    let totalUnpaid = 0;
    for (const order of activeOrders) {
      totalUnpaid += order.total;
      if (order.tableNumber !== null) {
        activeTables += 1;
      }
    }
    return {
      activeTables,
      takeawayCount: takeawayOrders.length,
      totalUnpaid,
    };
  }, [activeOrders, takeawayOrders.length]);

  const columns = width >= 600 ? 6 : 3;
  const tableRows = useMemo(() => chunkRows(TABLE_NUMBERS, columns), [columns]);

  const navigateToOrder = (orderId: number) => {
    router.push({
      pathname: '/orders/[id]',
      params: { id: String(orderId) },
    });
  };

  const handleTablePress = (tableNumber: number) => {
    if (openingRef.current) {
      return;
    }
    openingRef.current = true;
    setActionError(null);

    const active = activeByTable.get(tableNumber);
    if (active) {
      navigateToOrder(active.orderId);
      return;
    }

    router.push({
      pathname: '/orders/[id]',
      params: { id: 'new', table: String(tableNumber) },
    });
  };

  const handleOpenNewOrder = () => {
    if (openingRef.current) {
      return;
    }
    openingRef.current = true;
    setActionError(null);
    router.push({
      pathname: '/orders/[id]',
      params: { id: 'new' },
    });
  };

  const handleTakeawayPress = () => {
    if (openingRef.current) {
      return;
    }
    openingRef.current = true;
    setActionError(null);
    router.push('/orders/takeaway');
  };

  const takeawayTotal = useMemo(
    () => takeawayOrders.reduce((sum, item) => sum + item.total, 0),
    [takeawayOrders]
  );

  const renderSummaryText = () => {
    if (summary.activeTables === 0 && summary.takeawayCount === 0) {
      return 'Belum ada pesanan. Tap Pesanan Baru atau meja.';
    }
    if (summary.takeawayCount > 0 && summary.activeTables > 0) {
      return `Aktif: ${summary.activeTables} meja, ${summary.takeawayCount} tanpa meja`;
    }
    if (summary.activeTables > 0) {
      return `Aktif: ${summary.activeTables} meja`;
    }
    return `Aktif: ${summary.takeawayCount} tanpa meja`;
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
        <Text style={styles.brandTitle}>NotaKu</Text>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [
              styles.menuButton,
              pressed && styles.menuButtonPressed,
            ]}
            onPress={() => router.push('/reports')}
            accessibilityRole="button"
            accessibilityLabel="Buka laporan penjualan"
          >
            <Ionicons
              name="bar-chart-outline"
              size={Sizes.iconInline}
              color={Colors.tinta}
            />
            <Text style={styles.menuButtonText}>Laporan</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.menuButton,
              pressed && styles.menuButtonPressed,
            ]}
            onPress={() => router.push('/products')}
            accessibilityRole="button"
            accessibilityLabel="Buka katalog menu produk"
          >
            <Ionicons
              name="restaurant-outline"
              size={Sizes.iconInline}
              color={Colors.tinta}
            />
            <Text style={styles.menuButtonText}>Menu</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.summaryBar}>
        <Text style={styles.summaryLabel}>{renderSummaryText()}</Text>
        <Text style={styles.summaryTotal}>
          {formatRupiah(summary.totalUnpaid)}
        </Text>
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={Colors.tinta} />
          <Text style={styles.stateText}>Memuat denah meja...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={Colors.batal}
          />
          <Text style={styles.stateText}>{error}</Text>
          <Pressable
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.retryButtonPressed,
            ]}
            onPress={() => {
              setLoading(true);
              void loadActiveOrders();
            }}
            accessibilityRole="button"
            accessibilityLabel="Coba muat ulang denah meja"
          >
            <Text style={styles.retryButtonText}>Coba lagi</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {actionError && (
            <View style={styles.errorBanner}>
              <Ionicons
                name="alert-circle-outline"
                size={Sizes.iconInline}
                color={Colors.batal}
              />
              <Text style={styles.errorBannerText}>{actionError}</Text>
            </View>
          )}

          <View style={styles.grid}>
            {tableRows.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.gridRow}>
                {row.map((tableNumber) => {
                  const activeOrder = activeByTable.get(tableNumber);
                  const isActive = activeOrder !== undefined;

                  return (
                    <Pressable
                      key={tableNumber}
                      style={({ pressed }) => [
                        styles.tableTile,
                        isActive ? styles.tableTileActive : styles.tableTileEmpty,
                        pressed &&
                          (isActive
                            ? styles.tableTileActivePressed
                            : styles.tableTileEmptyPressed),
                      ]}
                      onPress={() => handleTablePress(tableNumber)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isActive
                          ? `Meja ${tableNumber}, aktif, ${activeOrder.itemCount} item, ${formatRupiah(activeOrder.total)}`
                          : `Meja ${tableNumber}, kosong, tap untuk pesanan baru`
                      }
                    >
                      <Text style={styles.tableNumber}>{tableNumber}</Text>
                      {isActive ? (
                        <View style={styles.tileDetails}>
                          <Text style={styles.tileTotal}>
                            {formatRupiah(activeOrder.total)}
                          </Text>
                          <Text style={styles.tileMeta}>
                            {activeOrder.itemCount} item
                          </Text>
                        </View>
                      ) : (
                        <Text style={styles.tileEmptyLabel}>Kosong</Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.takeawayCard,
              takeawayOrders.length > 0
                ? styles.takeawayCardActive
                : styles.takeawayCardEmpty,
              pressed &&
                (takeawayOrders.length > 0
                  ? styles.tableTileActivePressed
                  : styles.tableTileEmptyPressed),
            ]}
            onPress={handleTakeawayPress}
            accessibilityRole="button"
            accessibilityLabel={
              takeawayOrders.length > 0
                ? `Tanpa Meja atau Bawa Pulang, ${takeawayOrders.length} pesanan aktif, total ${formatRupiah(takeawayTotal)}`
                : 'Tanpa Meja atau Bawa Pulang, tap untuk lihat daftar pesanan'
            }
          >
            <View style={styles.takeawayInfo}>
              <View style={styles.takeawayTitleRow}>
                <Ionicons
                  name="bag-handle-outline"
                  size={Sizes.iconInline}
                  color={Colors.arang}
                />
                <Text style={styles.takeawayTitle}>Tanpa Meja / Bawa Pulang</Text>
              </View>
              <Text
                style={
                  takeawayOrders.length > 0
                    ? styles.takeawaySubActive
                    : styles.takeawaySubEmpty
                }
              >
                {takeawayOrders.length > 0
                  ? `${takeawayOrders.length} pesanan · ${formatRupiah(takeawayTotal)}`
                  : 'Untuk pesan sebelum duduk atau bawa pulang'}
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={Sizes.iconButton}
              color={Colors.arang}
            />
          </Pressable>
        </ScrollView>
      )}

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, Spacing.md) },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
          ]}
          onPress={handleOpenNewOrder}
          accessibilityRole="button"
          accessibilityLabel="Buat pesanan baru tanpa harus pilih meja dulu"
        >
          <Ionicons name="add" size={Sizes.iconButton} color={Colors.putih} />
          <Text style={styles.primaryButtonText}>Pesanan Baru</Text>
        </Pressable>
      </View>

      {toastMessage && (
        <View
          style={[
            styles.toast,
            { bottom: Sizes.primaryButtonHeight + Spacing.xl + Spacing.lg + insets.bottom },
          ]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <View style={styles.toastBubble}>
            <Text style={styles.toastText}>{toastMessage}</Text>
          </View>
        </View>
      )}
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
    justifyContent: 'space-between',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: Spacing.md,
  },
  brandTitle: {
    ...Typography.screenTitle,
    color: Colors.tinta,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  menuButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Sizes.touchMin,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.tinta,
    backgroundColor: Colors.putih,
    gap: Spacing.xs,
  },
  menuButtonPressed: {
    backgroundColor: Colors.kertas,
  },
  menuButtonText: {
    ...Typography.labelBold,
    color: Colors.tinta,
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  summaryLabel: {
    ...Typography.labelBold,
    color: Colors.abu,
  },
  summaryTotal: {
    ...Typography.sectionTitle,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.batal,
    borderRadius: Radius.card,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  errorBannerText: {
    ...Typography.label,
    color: Colors.batal,
    flex: 1,
  },
  grid: {
    gap: Spacing.sm,
  },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  tableTile: {
    flex: 1,
    minHeight: Sizes.tableTileMinHeight,
    borderRadius: Radius.card,
    padding: Spacing.sm,
    justifyContent: 'space-between',
  },
  tableTileEmpty: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
  },
  tableTileEmptyPressed: {
    backgroundColor: Colors.kertas,
  },
  tableTileActive: {
    backgroundColor: Colors.kopi,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.kopiBorder,
  },
  tableTileActivePressed: {
    backgroundColor: Colors.kopiPressed,
  },
  tableNumber: {
    ...Typography.sectionTitle,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  tileEmptyLabel: {
    ...Typography.caption,
    color: Colors.abu,
  },
  tileDetails: {
    gap: Spacing.xs,
  },
  tileTotal: {
    ...Typography.labelBold,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  tileMeta: {
    ...Typography.caption,
    color: Colors.arang,
  },
  takeawayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: Sizes.cardRowMinHeight,
    borderRadius: Radius.card,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  takeawayCardEmpty: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
  },
  takeawayCardActive: {
    backgroundColor: Colors.kopi,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.kopiBorder,
  },
  takeawayInfo: {
    flex: 1,
    gap: Spacing.xs,
  },
  takeawayTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  takeawayTitle: {
    ...Typography.sectionTitle,
    color: Colors.arang,
  },
  takeawaySubEmpty: {
    ...Typography.label,
    color: Colors.abu,
  },
  takeawaySubActive: {
    ...Typography.labelBold,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  bottomBar: {
    backgroundColor: Colors.putih,
    borderTopWidth: Sizes.borderWidth,
    borderTopColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  primaryButton: {
    flexDirection: 'row',
    minHeight: Sizes.primaryButtonHeight,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  primaryButtonPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  primaryButtonText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
  toast: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    alignItems: 'center',
  },
  toastBubble: {
    backgroundColor: Colors.arang,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  toastText: {
    ...Typography.labelBold,
    color: Colors.putih,
  },
});
