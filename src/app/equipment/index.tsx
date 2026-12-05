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

import { EquipmentAdjustModal } from '@/components/EquipmentAdjustModal';
import {
  EQUIPMENT_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  adjustEquipmentStock,
  createEquipmentItem,
  listEquipmentItems,
} from '@/repositories';
import { type EquipmentItem, isEquipmentLowStock } from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import { formatThousands } from '@/utils/format';

const SAMPLE_EQUIPMENT = [
  { name: 'Gelas kopi', category: 'Alat Minum', unit: 'pcs', quantity: 12 },
  { name: 'Sendok', category: 'Alat Minum', unit: 'pcs', quantity: 12 },
  { name: 'Kompor', category: 'Alat Dapur', unit: 'buah', quantity: 1 },
  { name: 'Tabung gas', category: 'Alat Dapur', unit: 'tabung', quantity: 2 },
] as const;

interface UndoAction {
  itemId: number;
  delta: number;
}

export default function EquipmentListScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);

  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [hasAnyItem, setHasAnyItem] = useState(true);
  const [totalUnits, setTotalUnits] = useState(0);
  const [totalTypes, setTotalTypes] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [adjustingItem, setAdjustingItem] = useState<EquipmentItem | null>(null);
  const [savingAdjust, setSavingAdjust] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const [seeding, setSeeding] = useState(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, undo?: UndoAction) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    setUndoAction(undo ?? null);
    toastTimerRef.current = setTimeout(
      () => {
        setToastMessage(null);
        setUndoAction(null);
        toastTimerRef.current = null;
      },
      undo ? 4000 : 2000
    );
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadItems = useCallback(async () => {
    setError(null);
    try {
      const trimmedSearch = search.trim();
      const [filtered, allItems] = await Promise.all([
        listEquipmentItems(db, {
          category: selectedCategory ?? undefined,
          lowStockOnly,
          search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
        }),
        listEquipmentItems(db),
      ]);
      setItems(filtered);
      setHasAnyItem(allItems.length > 0);
      setTotalTypes(allItems.length);
      setLowStockCount(allItems.filter(isEquipmentLowStock).length);
      setTotalUnits(allItems.reduce((sum, entry) => sum + entry.quantity, 0));
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat daftar barang/alat.'));
    } finally {
      setLoading(false);
    }
  }, [db, search, selectedCategory, lowStockOnly]);

  useFocusEffect(
    useCallback(() => {
      const flash = consumeFlashMessage();
      if (flash) {
        showToast(flash);
      }
      void loadItems();
    }, [loadItems, showToast])
  );

  const handleQuickAdjust = async (item: EquipmentItem, delta: number) => {
    if (quickBusyId !== null) {
      return;
    }
    if (delta < 0 && item.quantity + delta < 0) {
      return;
    }
    setQuickBusyId(item.id);
    setError(null);
    try {
      const updated = await adjustEquipmentStock(db, item.id, {
        delta,
        note: delta > 0 ? 'Tambah cepat (+1)' : 'Kurang cepat (-1)',
      });
      await loadItems();
      showToast(
        `${updated.name}: ${formatThousands(updated.quantity)} ${updated.unit}`,
        { itemId: item.id, delta }
      );
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal mengubah stok barang/alat.'));
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleUndo = async () => {
    if (!undoAction || quickBusyId !== null) {
      return;
    }
    const action = undoAction;
    setQuickBusyId(action.itemId);
    try {
      const reverted = await adjustEquipmentStock(db, action.itemId, {
        delta: -action.delta,
        note: 'Urungkan perubahan cepat',
      });
      await loadItems();
      showToast(
        `Dibatalkan. ${reverted.name}: ${formatThousands(reverted.quantity)} ${reverted.unit}`
      );
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal mengurungkan perubahan.'));
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleSeedSamples = async () => {
    if (seeding) {
      return;
    }
    setSeeding(true);
    setError(null);
    try {
      for (const sample of SAMPLE_EQUIPMENT) {
        await createEquipmentItem(db, { ...sample, note: 'Contoh awal, silakan ubah' });
      }
      await loadItems();
      showToast('Contoh alat ditambahkan. Ubah jumlahnya sesuai warkop.');
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal menambahkan contoh alat.'));
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveModalAdjust = async (delta: number, note: string | null) => {
    if (!adjustingItem || savingAdjust) {
      return;
    }
    setSavingAdjust(true);
    setAdjustError(null);
    try {
      const updated = await adjustEquipmentStock(db, adjustingItem.id, {
        delta,
        note,
      });
      setAdjustingItem(null);
      await loadItems();
      const actionLabel = delta > 0 ? `+${delta}` : String(delta);
      showToast(
        `${updated.name} (${actionLabel}) menjadi ${formatThousands(updated.quantity)} ${updated.unit}`
      );
    } catch (err) {
      setAdjustError(formatFriendlyError(err, 'Gagal menyimpan penyesuaian stok.'));
    } finally {
      setSavingAdjust(false);
    }
  };

  const renderItem = ({ item }: { item: EquipmentItem }) => {
    const isEmpty = item.quantity === 0;
    const isLow = !isEmpty && isEquipmentLowStock(item);
    const isQuickBusy = quickBusyId === item.id;

    return (
      <View style={styles.rowCard}>
        <Pressable
          style={({ pressed }) => [
            styles.rowInfoPressable,
            pressed && styles.rowPressed,
          ]}
          onPress={() =>
            router.push({
              pathname: '/equipment/form',
              params: { id: String(item.id) },
            })
          }
          accessibilityRole="button"
          accessibilityLabel={`Edit ${item.name}, sisa ${item.quantity} ${item.unit}`}
        >
          <View style={styles.rowHeader}>
            <Text style={styles.itemName} numberOfLines={2}>
              {item.name}
            </Text>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>{item.category}</Text>
            </View>
          </View>

          {item.note && (
            <Text style={styles.itemNote} numberOfLines={1}>
              {item.note}
            </Text>
          )}

          {isEmpty && (
            <View style={styles.emptyStockTag}>
              <Ionicons
                name="alert-circle"
                size={Sizes.iconBadge}
                color={colors.batalInk}
              />
              <Text style={styles.emptyStockText}>Stok habis</Text>
            </View>
          )}

          {isLow && (
            <View style={styles.emptyStockTag}>
              <Ionicons
                name="warning"
                size={Sizes.iconBadge}
                color={colors.kopiBorder}
              />
              <Text style={styles.lowStockText}>
                Hampir habis (batas {formatThousands(item.minQuantity)} {item.unit})
              </Text>
            </View>
          )}
        </Pressable>

        <View style={styles.stepperBar}>
          <Pressable
            style={({ pressed }) => [
              styles.stepButton,
              styles.reduceButton,
              pressed && !isEmpty && styles.stepPressed,
              (isEmpty || isQuickBusy) && styles.disabledControl,
            ]}
            onPress={() => void handleQuickAdjust(item, -1)}
            disabled={isEmpty || isQuickBusy}
            accessibilityRole="button"
            accessibilityLabel={`Kurangi 1 ${item.name}`}
          >
            <Ionicons
              name="remove"
              size={Sizes.iconInline}
              color={isEmpty ? colors.abu : colors.batalInk}
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.quantityPill,
              isEmpty && styles.quantityPillEmpty,
              pressed && styles.stepPressed,
            ]}
            onPress={() => {
              setAdjustError(null);
              setAdjustingItem(item);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Sesuaikan jumlah ${item.name}, saat ini ${item.quantity} ${item.unit}`}
          >
            <Text
              style={[
                styles.quantityValue,
                isEmpty && styles.quantityValueEmpty,
              ]}
            >
              {formatThousands(item.quantity)} {item.unit}
            </Text>
            <Ionicons
              name="create-outline"
              size={Sizes.iconBadge}
              color={isEmpty ? colors.batalInk : colors.tintaInk}
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.stepButton,
              styles.addButton,
              pressed && styles.stepPressed,
              isQuickBusy && styles.disabledControl,
            ]}
            onPress={() => void handleQuickAdjust(item, 1)}
            disabled={isQuickBusy}
            accessibilityRole="button"
            accessibilityLabel={`Tambah 1 ${item.name}`}
          >
            <Ionicons name="add" size={Sizes.iconInline} color={colors.lunasInk} />
          </Pressable>
        </View>
      </View>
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
            pressed && styles.backButtonPressed,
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
          Inventaris Alat
        </Text>
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.backButtonPressed,
          ]}
          onPress={() => router.push('/equipment/history')}
          accessibilityRole="button"
          accessibilityLabel="Buka riwayat semua perubahan alat"
        >
          <Ionicons name="time-outline" size={Sizes.iconButton} color={colors.arang} />
        </Pressable>
      </View>

      <View style={styles.summaryBanner}>
        <View style={styles.summaryRow}>
          <View style={styles.summaryMetric}>
            <Text style={styles.summaryLabel}>Jenis barang</Text>
            <Text style={styles.summaryValue}>{formatThousands(totalTypes)}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryMetric}>
            <Text style={styles.summaryLabel}>Total jumlah</Text>
            <Text style={styles.summaryValue}>{formatThousands(totalUnits)}</Text>
          </View>
        </View>
        <View style={styles.isolationRow}>
          <Ionicons
            name="shield-checkmark-outline"
            size={Sizes.iconBadge}
            color={colors.tintaInk}
          />
          <Text style={styles.isolationText}>
            Terpisah dari kasir. Stok tidak berkurang otomatis oleh transaksi.
          </Text>
        </View>
      </View>

      <View style={styles.controls}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={Sizes.iconInline} color={colors.abu} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari alat atau barang pakai..."
            placeholderTextColor={colors.abu}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Cari alat atau barang pakai"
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsContent}
        >
          <Pressable
            style={[
              styles.chip,
              selectedCategory === null && styles.chipActive,
            ]}
            onPress={() => setSelectedCategory(null)}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedCategory === null }}
          >
            <Text
              style={[
                styles.chipText,
                selectedCategory === null && styles.chipTextActive,
              ]}
            >
              Semua
            </Text>
          </Pressable>

          <Pressable
            style={[styles.chip, lowStockOnly && styles.chipActive]}
            onPress={() => setLowStockOnly((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ selected: lowStockOnly }}
            accessibilityLabel={`Filter hampir habis, ${lowStockCount} barang`}
          >
            <Text style={[styles.chipText, lowStockOnly && styles.chipTextActive]}>
              Hampir habis ({lowStockCount})
            </Text>
          </Pressable>

          {EQUIPMENT_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <Pressable
                key={category}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCategory(active ? null : category)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
          <Pressable
            onPress={() => void loadItems()}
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
          <Text style={styles.stateText}>Memuat daftar barang...</Text>
        </View>
      ) : !hasAnyItem ? (
        <View style={styles.centerState}>
          <Ionicons
            name="construct-outline"
            size={Sizes.iconLarge}
            color={colors.abu}
          />
          <Text style={styles.emptyTitle}>Belum ada barang atau alat</Text>
          <Text style={styles.stateText}>
            Catat gelas, sendok, kompor, tabung gas, atau perlengkapan warkop di sini.
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.primaryCta,
              pressed && styles.primaryCtaPressed,
            ]}
            onPress={() => router.push('/equipment/form')}
            accessibilityRole="button"
            accessibilityLabel="Tambah barang atau alat pertama"
          >
            <Text style={styles.primaryCtaText}>Tambah Barang / Alat</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.secondaryCta,
              pressed && styles.stepPressed,
              seeding && styles.disabledControl,
            ]}
            onPress={() => void handleSeedSamples()}
            disabled={seeding}
            accessibilityRole="button"
            accessibilityLabel="Isi contoh gelas, sendok, kompor, dan tabung gas"
          >
            <Text style={styles.secondaryCtaText}>
              {seeding
                ? 'Mengisi contoh...'
                : 'Isi contoh: gelas, sendok, kompor, tabung gas'}
            </Text>
          </Pressable>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyTitle}>Tidak ada barang yang cocok</Text>
          <Text style={styles.stateText}>
            Coba kata kunci lain atau pilih kategori Semua.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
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
        onPress={() => router.push('/equipment/form')}
        accessibilityRole="button"
        accessibilityLabel="Tambah barang atau alat"
      >
        <Ionicons name="add" size={Sizes.iconFab} color={colors.onSolid} />
      </Pressable>

      {toastMessage && (
        <View
          style={[
            styles.toast,
            { bottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xxl + Spacing.lg },
          ]}
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.toastText}>{toastMessage}</Text>
          {undoAction && (
            <Pressable
              style={({ pressed }) => [
                styles.undoButton,
                pressed && styles.undoButtonPressed,
              ]}
              onPress={() => void handleUndo()}
              accessibilityRole="button"
              accessibilityLabel="Urungkan perubahan jumlah"
            >
              <Text style={styles.undoText}>Urungkan</Text>
            </Pressable>
          )}
        </View>
      )}

      <EquipmentAdjustModal
        visible={adjustingItem !== null}
        item={adjustingItem}
        saving={savingAdjust}
        error={adjustError}
        onSave={(delta, note) => void handleSaveModalAdjust(delta, note)}
        onClose={() => {
          if (!savingAdjust) {
            setAdjustingItem(null);
          }
        }}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, shadow: ThemeShadow) =>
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
    backButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
    },
    summaryBanner: {
      backgroundColor: colors.putih,
      marginHorizontal: Spacing.lg,
      marginTop: Spacing.md,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    summaryMetric: {
      flex: 1,
      alignItems: 'center',
      gap: Spacing.xs,
    },
    summaryDivider: {
      width: Sizes.borderWidth,
      alignSelf: 'stretch',
      backgroundColor: colors.garis,
    },
    summaryLabel: {
      ...Typography.caption,
      color: colors.abu,
    },
    summaryValue: {
      ...Typography.sectionTitle,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    isolationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
    },
    isolationText: {
      ...Typography.caption,
      color: colors.tintaInk,
      flex: 1,
    },
    controls: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      paddingBottom: Spacing.sm,
      gap: Spacing.sm,
    },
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
    chipsContent: {
      gap: Spacing.sm,
    },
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
    chipActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    chipText: {
      ...Typography.label,
      color: colors.arang,
    },
    chipTextActive: {
      ...Typography.labelBold,
      color: colors.onSolid,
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
    errorBannerText: {
      ...Typography.label,
      color: colors.batalInk,
      flex: 1,
    },
    retryText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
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
    stateText: {
      ...Typography.body,
      color: colors.abu,
      textAlign: 'center',
    },
    primaryCta: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    primaryCtaPressed: {
      backgroundColor: colors.tintaPressed,
    },
    primaryCtaText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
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
      gap: Spacing.md,
    },
    rowInfoPressable: {
      borderRadius: Radius.input,
      gap: Spacing.xs,
    },
    rowPressed: {
      backgroundColor: colors.surfacePressed,
    },
    rowHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    itemName: {
      ...Typography.bodyBold,
      color: colors.arang,
      flex: 1,
    },
    categoryBadge: {
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
    },
    categoryBadgeText: {
      ...Typography.caption,
      color: colors.tintaInk,
    },
    itemNote: {
      ...Typography.label,
      color: colors.abu,
    },
    emptyStockTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    emptyStockText: {
      ...Typography.caption,
      color: colors.batalInk,
    },
    lowStockText: {
      ...Typography.caption,
      color: colors.kopiBorder,
    },
    stepperBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
    },
    stepButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      justifyContent: 'center',
      alignItems: 'center',
    },
    reduceButton: {
      borderColor: colors.batal,
    },
    addButton: {
      borderColor: colors.lunas,
    },
    stepPressed: {
      backgroundColor: colors.surfacePressed,
    },
    disabledControl: {
      borderColor: colors.garis,
      opacity: 0.5,
    },
    quantityPill: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      paddingHorizontal: Spacing.md,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    quantityPillEmpty: {
      borderColor: colors.batal,
    },
    quantityValue: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    quantityValueEmpty: {
      color: colors.batalInk,
    },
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
    fabPressed: {
      backgroundColor: colors.tintaPressed,
    },
    toast: {
      position: 'absolute',
      left: Spacing.lg,
      right: Spacing.lg,
      backgroundColor: colors.toastBg,
      borderRadius: Radius.button,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
      ...shadow.floating,
    },
    toastText: {
      ...Typography.label,
      color: colors.toastText,
      flex: 1,
    },
    undoButton: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    undoButtonPressed: {
      backgroundColor: colors.scrim,
    },
    undoText: {
      ...Typography.labelBold,
      color: colors.kopi,
    },
    secondaryCta: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.lg,
      borderRadius: Radius.button,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      backgroundColor: colors.putih,
      justifyContent: 'center',
      alignItems: 'center',
    },
    secondaryCtaText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
      textAlign: 'center',
    },
  });
