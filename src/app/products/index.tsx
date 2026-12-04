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

import { StockAdjustModal } from '@/components/StockAdjustModal';
import {
  PRODUCT_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { listProducts, setProductStock } from '@/repositories';
import { LOW_STOCK_THRESHOLD, type Product } from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import { formatRupiah } from '@/utils/format';

export default function ProductListScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);

  const [products, setProducts] = useState<Product[]>([]);
  const [hasAnyProduct, setHasAnyProduct] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [savingStock, setSavingStock] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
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

  const loadProducts = useCallback(async () => {
    setError(null);
    try {
      const trimmedSearch = search.trim();
      const [filtered, allProducts] = await Promise.all([
        listProducts(db, {
          category: selectedCategory ?? undefined,
          lowStockOnly: lowStockOnly || undefined,
          search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
        }),
        listProducts(db),
      ]);

      setProducts(filtered);
      setHasAnyProduct(allProducts.length > 0);
      setLowStockCount(
        allProducts.filter((item) => item.stock <= LOW_STOCK_THRESHOLD).length
      );
    } catch {
      setError('Gagal memuat daftar produk. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db, lowStockOnly, search, selectedCategory]);

  useFocusEffect(
    useCallback(() => {
      void loadProducts();
      const message = consumeFlashMessage();
      if (message) {
        showToast(message);
      }
    }, [loadProducts, showToast])
  );

  const handleResetFilters = () => {
    setSearch('');
    setSelectedCategory(null);
    setLowStockOnly(false);
  };

  const handleSaveQuickStock = async (nextStock: number) => {
    if (!stockModalProduct || savingStock) {
      return;
    }
    setSavingStock(true);
    setStockError(null);
    try {
      const updated = await setProductStock(db, stockModalProduct.id, nextStock);
      setStockModalProduct(null);
      await loadProducts();
      showToast(`Stok ${updated.name}: ${updated.stock}`);
    } catch (err) {
      setStockError(
        formatFriendlyError(err, 'Gagal memperbarui stok. Coba lagi.')
      );
    } finally {
      setSavingStock(false);
    }
  };

  const openNewProductForm = () => {
    router.push('/products/form');
  };

  const openEditProductForm = (productId: number) => {
    router.push({
      pathname: '/products/form',
      params: { id: String(productId) },
    });
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const renderProduct = ({ item }: { item: Product }) => {
    const outOfStock = item.stock === 0;
    const unavailable = !item.isAvailable || outOfStock;
    const isLowStock = item.stock > 0 && item.stock <= LOW_STOCK_THRESHOLD;

    return (
      <View style={styles.productRow}>
        <Pressable
          style={({ pressed }) => [
            styles.productRowMain,
            pressed && styles.productRowPressed,
          ]}
          onPress={() => openEditProductForm(item.id)}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, kategori ${item.category}, harga ${formatRupiah(item.price)}, stok ${item.stock}, ${
            unavailable ? 'habis' : 'tersedia'
          }`}
        >
          <View style={styles.productInfo}>
            <Text style={[styles.productName, unavailable && styles.textMuted]}>
              {item.name}
            </Text>
            <View style={styles.productMetaRow}>
              <Text style={styles.productCategory}>{item.category}</Text>
              <Text
                style={[styles.productPrice, unavailable && styles.textMuted]}
              >
                {formatRupiah(item.price)}
              </Text>
              {unavailable && (
                <View style={styles.habisBadge}>
                  <Ionicons
                    name="close-circle-outline"
                    size={Sizes.iconBadge}
                    color={colors.batalInk}
                  />
                  <Text style={styles.habisText}>
                    {outOfStock ? 'Stok 0' : 'Habis'}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.stockButton,
            outOfStock && styles.stockButtonEmpty,
            isLowStock && styles.stockButtonLow,
            pressed && styles.productRowPressed,
          ]}
          onPress={() => {
            setStockError(null);
            setStockModalProduct(item);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Atur stok ${item.name}, sisa ${item.stock}`}
        >
          <Ionicons
            name={
              outOfStock
                ? 'close-circle-outline'
                : isLowStock
                  ? 'alert-circle-outline'
                  : 'cube-outline'
            }
            size={Sizes.iconBadge}
            color={
              outOfStock
                ? colors.batalInk
                : isLowStock
                  ? colors.onKopi
                  : colors.tintaInk
            }
          />
          <Text
            style={[
              styles.stockButtonText,
              outOfStock && styles.stockButtonTextEmpty,
              isLowStock && styles.stockButtonTextLow,
            ]}
          >
            {isLowStock ? `Sisa ${item.stock}` : `Stok ${item.stock}`}
          </Text>
        </Pressable>
      </View>
    );
  };

  const renderEmptyState = () => {
    if (loading) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateTitle}>Memuat katalog produk...</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateBox}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
          />
          <Text style={styles.stateTitle}>{error}</Text>
          <Pressable
            style={({ pressed }) => [
              styles.stateButton,
              pressed && styles.stateButtonPressed,
            ]}
            onPress={() => {
              setLoading(true);
              void loadProducts();
            }}
            accessibilityRole="button"
            accessibilityLabel="Coba muat ulang produk"
          >
            <Text style={styles.stateButtonText}>Coba lagi</Text>
          </Pressable>
        </View>
      );
    }

    if (!hasAnyProduct) {
      return (
        <View style={styles.stateBox}>
          <Text style={styles.stateTitle}>
            Belum ada produk. Tambah produk pertama.
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.stateButton,
              pressed && styles.stateButtonPressed,
            ]}
            onPress={openNewProductForm}
            accessibilityRole="button"
            accessibilityLabel="Tambah produk pertama"
          >
            <Text style={styles.stateButtonText}>Tambah produk</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.stateBox}>
        <Text style={styles.stateTitle}>Tidak ada produk yang cocok.</Text>
        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed && styles.secondaryButtonPressed,
          ]}
          onPress={handleResetFilters}
          accessibilityRole="button"
          accessibilityLabel="Tampilkan semua produk"
        >
          <Text style={styles.secondaryButtonText}>Tampilkan semua</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
        <View style={styles.headerTitleRow}>
          <View style={styles.headerLeftGroup}>
            <Pressable
              style={({ pressed }) => [
                styles.backButton,
                pressed && styles.backButtonPressed,
              ]}
              onPress={handleGoBack}
              accessibilityRole="button"
              accessibilityLabel="Kembali ke denah meja"
            >
              <Ionicons
                name="arrow-back"
                size={Sizes.iconButton}
                color={colors.tintaInk}
              />
            </Pressable>
            <Text style={styles.headerTitle}>Katalog produk</Text>
          </View>
          {!loading && !error && (
            <Text style={styles.headerCount}>{products.length} item</Text>
          )}
        </View>

        <View style={styles.searchContainer}>
          <Ionicons
            name="search"
            size={Sizes.iconInline}
            color={colors.abu}
          />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Cari produk..."
            placeholderTextColor={colors.abu}
            returnKeyType="search"
            clearButtonMode="never"
            accessibilityLabel="Cari produk"
          />
          {search.length > 0 && (
            <Pressable
              style={styles.clearSearchButton}
              onPress={() => setSearch('')}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
            >
              <Ionicons
                name="close"
                size={Sizes.iconInline}
                color={colors.abu}
              />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          <Pressable
            style={[
              styles.categoryChip,
              selectedCategory === null &&
                !lowStockOnly &&
                styles.categoryChipActive,
            ]}
            onPress={() => {
              setSelectedCategory(null);
              setLowStockOnly(false);
            }}
            hitSlop={Sizes.hitSlop}
            accessibilityRole="button"
            accessibilityState={{
              selected: selectedCategory === null && !lowStockOnly,
            }}
            accessibilityLabel="Semua kategori"
          >
            <Text
              style={[
                styles.categoryChipText,
                selectedCategory === null &&
                  !lowStockOnly &&
                  styles.categoryChipTextActive,
              ]}
            >
              Semua
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.categoryChip,
              styles.lowStockChip,
              lowStockOnly && styles.lowStockChipActive,
            ]}
            onPress={() => setLowStockOnly((prev) => !prev)}
            hitSlop={Sizes.hitSlop}
            accessibilityRole="button"
            accessibilityState={{ selected: lowStockOnly }}
            accessibilityLabel={`Filter stok menipis, ${lowStockCount} barang`}
          >
            <Ionicons
              name="alert-circle-outline"
              size={Sizes.iconBadge}
              color={lowStockOnly ? colors.onKopi : colors.kopiBorder}
            />
            <Text
              style={[
                styles.categoryChipText,
                lowStockOnly && styles.lowStockChipTextActive,
              ]}
            >
              Stok Menipis ({lowStockCount})
            </Text>
          </Pressable>

          {PRODUCT_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <Pressable
                key={category}
                style={[
                  styles.categoryChip,
                  active && styles.categoryChipActive,
                ]}
                onPress={() => setSelectedCategory(category)}
                hitSlop={Sizes.hitSlop}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Kategori ${category}`}
              >
                <Text
                  style={[
                    styles.categoryChipText,
                    active && styles.categoryChipTextActive,
                  ]}
                >
                  {category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={loading || error ? [] : products}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderProduct}
        ListEmptyComponent={renderEmptyState}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Sizes.fabSize + Spacing.xxl + insets.bottom },
        ]}
        ItemSeparatorComponent={() => <View style={styles.listSeparator} />}
      />

      {toastMessage && (
        <View
          style={[
            styles.toast,
            { bottom: Sizes.fabSize + Spacing.xl + insets.bottom },
          ]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <View style={styles.toastBubble}>
            <Text style={styles.toastText}>{toastMessage}</Text>
          </View>
        </View>
      )}

      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom: Spacing.lg + insets.bottom },
          pressed && styles.fabPressed,
        ]}
        onPress={openNewProductForm}
        accessibilityRole="button"
        accessibilityLabel="Tambah produk baru"
      >
        <Ionicons name="add" size={Sizes.iconFab} color={colors.onSolid} />
      </Pressable>

      <StockAdjustModal
        visible={stockModalProduct !== null}
        product={stockModalProduct}
        saving={savingStock}
        error={stockError}
        onSave={(nextStock) => void handleSaveQuickStock(nextStock)}
        onClose={() => {
          if (!savingStock) {
            setStockModalProduct(null);
            setStockError(null);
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
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.md,
      gap: Spacing.md,
    },
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    headerLeftGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      flexShrink: 1,
    },
    backButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: -Spacing.sm,
    },
    backButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    headerCount: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    searchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingLeft: Spacing.md,
      paddingRight: Spacing.xs,
      gap: Spacing.sm,
    },
    searchInput: {
      flex: 1,
      ...Typography.body,
      color: colors.arang,
      paddingVertical: Spacing.sm,
    },
    clearSearchButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      justifyContent: 'center',
      alignItems: 'center',
    },
    categoryScroll: {
      gap: Spacing.sm,
      paddingVertical: Spacing.xs,
    },
    categoryChip: {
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
    categoryChipActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    categoryChipText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    categoryChipTextActive: {
      color: colors.onSolid,
    },
    listContent: {
      padding: Spacing.lg,
      flexGrow: 1,
    },
    listSeparator: {
      height: Spacing.sm,
    },
    productRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.rowMinHeight,
      paddingRight: Spacing.md,
      overflow: 'hidden',
      gap: Spacing.sm,
    },
    productRowMain: {
      flex: 1,
      minHeight: Sizes.rowMinHeight,
      paddingLeft: Spacing.lg,
      paddingVertical: Spacing.md,
      justifyContent: 'center',
    },
    productRowPressed: {
      backgroundColor: colors.surfacePressed,
    },
    lowStockChip: {
      flexDirection: 'row',
      gap: Spacing.xs,
    },
    lowStockChipActive: {
      backgroundColor: colors.kopi,
      borderColor: colors.kopiBorder,
    },
    lowStockChipTextActive: {
      color: colors.onKopi,
    },
    stockButton: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      gap: Spacing.xs,
    },
    stockButtonLow: {
      backgroundColor: colors.kopi,
      borderColor: colors.kopiBorder,
    },
    stockButtonEmpty: {
      borderColor: colors.batalInk,
    },
    stockButtonText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    stockButtonTextLow: {
      color: colors.onKopi,
    },
    stockButtonTextEmpty: {
      color: colors.batalInk,
    },
    productInfo: {
      flex: 1,
      gap: Spacing.xs,
    },
    productName: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    productMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    productCategory: {
      ...Typography.label,
      color: colors.abu,
    },
    habisBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    habisText: {
      ...Typography.labelBold,
      color: colors.batalInk,
    },
    productPriceGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      flexShrink: 0,
    },
    productPrice: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    textMuted: {
      color: colors.abu,
    },
    stateBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: Spacing.xxl,
      paddingHorizontal: Spacing.lg,
      gap: Spacing.md,
    },
    stateTitle: {
      ...Typography.body,
      color: colors.abu,
      textAlign: 'center',
    },
    stateButton: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stateButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    stateButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    secondaryButton: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      justifyContent: 'center',
      alignItems: 'center',
    },
    secondaryButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    secondaryButtonText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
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
    fab: {
      position: 'absolute',
      right: Spacing.lg,
      width: Sizes.fabSize,
      height: Sizes.fabSize,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      ...shadow.floating,
    },
    fabPressed: {
      backgroundColor: colors.tintaPressed,
    },
  });
