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

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  type BackupReminderState,
  MAX_TABLE_NUMBER,
  MIN_TABLE_NUMBER,
  getBackupReminderState,
} from '@/db';
import { getOpenKasbonSummary, listActiveOrders } from '@/repositories';
import type { ActiveOrderSummary } from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import { formatRupiah } from '@/utils/format';
import { getLastBackupAt } from '@/utils/settings';

const TABLE_NUMBERS = Array.from(
  { length: MAX_TABLE_NUMBER - MIN_TABLE_NUMBER + 1 },
  (_, index) => MIN_TABLE_NUMBER + index
);

const NAV_ITEMS = [
  {
    route: '/reports',
    title: 'Laporan',
    label: 'Buka laporan penjualan',
    icon: 'bar-chart-outline',
  },
  {
    route: '/products',
    title: 'Menu',
    label: 'Buka katalog menu produk',
    icon: 'restaurant-outline',
  },
  {
    route: '/equipment',
    title: 'Alat',
    label: 'Buka inventaris alat dan barang pakai, terpisah dari kasir',
    icon: 'construct-outline',
  },
  {
    route: '/expenses',
    title: 'Saldo',
    label: 'Buka saldo kasir, tambah atau kurangi saldo, dan catatan belanja',
    icon: 'wallet-outline',
  },
] as const;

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
  const { colors, isDark, toggleMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [activeOrders, setActiveOrders] = useState<ActiveOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [backupReminder, setBackupReminder] = useState<BackupReminderState>({
    needed: false,
    daysSince: null,
  });
  const [openKasbon, setOpenKasbon] = useState({ count: 0, totalRemaining: 0 });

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
      const [items, lastBackupAt, orderCountRow, kasbonSummary] =
        await Promise.all([
          listActiveOrders(db),
          getLastBackupAt(),
          db.getFirstAsync<{ count: number }>(
            'SELECT COUNT(*) AS count FROM orders'
          ),
          getOpenKasbonSummary(db),
        ]);
      setActiveOrders(items);
      setOpenKasbon(kasbonSummary);
      setBackupReminder(
        getBackupReminderState(lastBackupAt, {
          hasData: (orderCountRow?.count ?? 0) > 0,
        })
      );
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
              styles.themeButton,
              backupReminder.needed && styles.backupAlertButton,
              pressed && styles.menuButtonPressed,
            ]}
            onPress={() => router.push('/backup')}
            accessibilityRole="button"
            accessibilityLabel={
              backupReminder.needed
                ? 'Pengingat cadangan data, tap untuk membuka Cadangan Data'
                : 'Buka cadangan dan pemulihan data'
            }
          >
            <Ionicons
              name="cloud-upload-outline"
              size={Sizes.iconButton}
              color={backupReminder.needed ? colors.kopiBorder : colors.tintaInk}
            />
            {backupReminder.needed && <View style={styles.reminderDot} />}
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.themeButton,
              pressed && styles.menuButtonPressed,
            ]}
            onPress={toggleMode}
            accessibilityRole="button"
            accessibilityLabel={
              isDark ? 'Ganti ke mode terang' : 'Aktifkan mode malam'
            }
          >
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={Sizes.iconButton}
              color={isDark ? colors.kopi : colors.tintaInk}
            />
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
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Memuat denah meja...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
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
                color={colors.batalInk}
              />
              <Text style={styles.errorBannerText}>{actionError}</Text>
            </View>
          )}

          {backupReminder.needed && (
            <Pressable
              style={({ pressed }) => [
                styles.backupBanner,
                pressed && styles.menuButtonPressed,
              ]}
              onPress={() => router.push('/backup')}
              accessibilityRole="button"
              accessibilityLabel="Buka halaman Cadangan Data"
            >
              <Ionicons
                name="cloud-upload-outline"
                size={Sizes.iconInline}
                color={colors.kopiBorder}
              />
              <Text style={styles.backupBannerText} numberOfLines={1}>
                {backupReminder.daysSince === null
                  ? 'Data belum dicadangkan · Simpan ke Drive/WA'
                  : `Sudah ${backupReminder.daysSince} hari belum cadangkan data · Ketuk`}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={Sizes.iconInline}
                color={colors.kopiBorder}
              />
            </Pressable>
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
                      <Text
                        style={
                          isActive
                            ? styles.tableNumberActive
                            : styles.tableNumberEmpty
                        }
                      >
                        {tableNumber}
                      </Text>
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
                  color={takeawayOrders.length > 0 ? colors.onKopi : colors.arang}
                />
                <Text
                  style={
                    takeawayOrders.length > 0
                      ? styles.takeawayTitleActive
                      : styles.takeawayTitleEmpty
                  }
                >
                  Tanpa Meja / Bawa Pulang
                </Text>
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
              color={takeawayOrders.length > 0 ? colors.onKopi : colors.arang}
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.takeawayCard,
              styles.takeawayCardEmpty,
              openKasbon.count > 0 && styles.kasbonCardOpen,
              pressed && styles.tableTileEmptyPressed,
            ]}
            onPress={() => router.push('/kasbon')}
            accessibilityRole="button"
            accessibilityLabel={
              openKasbon.count > 0
                ? `Kasbon Pelanggan, ${openKasbon.count} belum lunas, total ${formatRupiah(openKasbon.totalRemaining)}`
                : 'Kasbon Pelanggan, catat dan lunasi utang langganan'
            }
          >
            <View style={styles.takeawayInfo}>
              <View style={styles.takeawayTitleRow}>
                <Ionicons
                  name="book-outline"
                  size={Sizes.iconInline}
                  color={openKasbon.count > 0 ? colors.kopiBorder : colors.tintaInk}
                />
                <Text style={styles.takeawayTitleEmpty}>Kasbon Pelanggan</Text>
              </View>
              <Text style={styles.takeawaySubEmpty}>
                {openKasbon.count > 0
                  ? `${openKasbon.count} belum lunas · ${formatRupiah(openKasbon.totalRemaining)}`
                  : 'Catat & cicil utang pelanggan tetap'}
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={Sizes.iconButton}
              color={colors.tintaInk}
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
        <View style={styles.navRow}>
          {NAV_ITEMS.map((item) => (
            <Pressable
              key={item.route}
              style={({ pressed }) => [
                styles.navTab,
                pressed && styles.menuButtonPressed,
              ]}
              onPress={() => router.push(item.route)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <Ionicons
                name={item.icon}
                size={Sizes.iconButton}
                color={colors.tintaInk}
              />
              <Text style={styles.navTabText}>{item.title}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
          ]}
          onPress={handleOpenNewOrder}
          accessibilityRole="button"
          accessibilityLabel="Buat pesanan baru tanpa harus pilih meja dulu"
        >
          <Ionicons name="add" size={Sizes.iconButton} color={colors.onSolid} />
          <Text style={styles.primaryButtonText}>Pesanan Baru</Text>
        </Pressable>
      </View>

      {toastMessage && (
        <View
          style={[
            styles.toast,
            {
              bottom:
                Sizes.primaryButtonHeight +
                Sizes.navTabHeight +
                Spacing.xl +
                Spacing.lg +
                insets.bottom,
            },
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.kertas,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.md,
      gap: Spacing.sm,
    },
    brandTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    themeButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      backgroundColor: colors.putih,
      justifyContent: 'center',
      alignItems: 'center',
    },
    menuButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    backupAlertButton: {
      borderColor: colors.kopiBorder,
      borderWidth: Sizes.secondaryBorderWidth,
    },
    reminderDot: {
      position: 'absolute',
      top: Spacing.xs,
      right: Spacing.xs,
      width: Spacing.sm,
      height: Spacing.sm,
      borderRadius: Radius.chip,
      backgroundColor: colors.kopi,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.kopiBorder,
    },
    backupBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.kopiBorder,
      borderRadius: Radius.card,
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    backupBannerText: {
      ...Typography.labelBold,
      color: colors.arang,
      flex: 1,
    },
    navRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginBottom: Spacing.sm,
    },
    navTab: {
      flex: 1,
      minHeight: Sizes.navTabHeight,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      backgroundColor: colors.putih,
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
      paddingVertical: Spacing.xs,
    },
    navTabText: {
      ...Typography.caption,
      color: colors.tintaInk,
    },
    summaryBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.sm,
      gap: Spacing.sm,
    },
    summaryLabel: {
      ...Typography.labelBold,
      color: colors.abu,
    },
    summaryTotal: {
      ...Typography.sectionTitle,
      color: colors.arang,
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
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batalInk,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    errorBannerText: {
      ...Typography.label,
      color: colors.batalInk,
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
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
    },
    tableTileEmptyPressed: {
      backgroundColor: colors.surfacePressed,
    },
    tableTileActive: {
      backgroundColor: colors.kopi,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.kopiBorder,
    },
    tableTileActivePressed: {
      backgroundColor: colors.kopiPressed,
    },
    tableNumberEmpty: {
      ...Typography.sectionTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    tableNumberActive: {
      ...Typography.sectionTitle,
      color: colors.onKopi,
      fontVariant: ['tabular-nums'],
    },
    tileEmptyLabel: {
      ...Typography.caption,
      color: colors.abu,
    },
    tileDetails: {
      gap: Spacing.xs,
    },
    tileTotal: {
      ...Typography.labelBold,
      color: colors.onKopi,
      fontVariant: ['tabular-nums'],
    },
    tileMeta: {
      ...Typography.caption,
      color: colors.onKopi,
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
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
    },
    takeawayCardActive: {
      backgroundColor: colors.kopi,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.kopiBorder,
    },
    kasbonCardOpen: {
      borderColor: colors.kopiBorder,
      borderWidth: Sizes.secondaryBorderWidth,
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
    takeawayTitleEmpty: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    takeawayTitleActive: {
      ...Typography.sectionTitle,
      color: colors.onKopi,
    },
    takeawaySubEmpty: {
      ...Typography.label,
      color: colors.abu,
    },
    takeawaySubActive: {
      ...Typography.labelBold,
      color: colors.onKopi,
      fontVariant: ['tabular-nums'],
    },

    bottomBar: {
      backgroundColor: colors.putih,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
    },
    primaryButton: {
      flexDirection: 'row',
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
      gap: Spacing.sm,
    },
    primaryButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    primaryButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    toast: {
      position: 'absolute',
      left: Spacing.lg,
      right: Spacing.lg,
      alignItems: 'center',
    },
    toastBubble: {
      backgroundColor: colors.toastBg,
      borderRadius: Radius.button,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    toastText: {
      ...Typography.labelBold,
      color: colors.toastText,
    },
  });
