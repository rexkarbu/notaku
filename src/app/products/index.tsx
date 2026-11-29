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
  PRODUCT_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { listProducts } from '@/repositories';
import type { Product } from '@/types/database';
import { consumeFlashMessage } from '@/utils/feedback';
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
      const filtered = await listProducts(db, {
        category: selectedCategory ?? undefined,
        search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
      });

      setProducts(filtered);

      if (filtered.length > 0) {
        setHasAnyProduct(true);
      } else if (selectedCategory !== null || trimmedSearch.length > 0) {
        const all = await listProducts(db);
        setHasAnyProduct(all.length > 0);
      } else {
        setHasAnyProduct(false);
      }
    } catch {
      setError('Gagal memuat daftar produk. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db, search, selectedCategory]);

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
    const unavailable = !item.isAvailable;

    return (
      <Pressable
        style={({ pressed }) => [
          styles.productRow,
          pressed && styles.productRowPressed,
        ]}
        onPress={() => openEditProductForm(item.id)}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, kategori ${item.category}, harga ${formatRupiah(item.price)}, ${
          item.isAvailable ? 'tersedia' : 'habis'
        }`}
      >
        <View style={styles.productInfo}>
          <Text style={[styles.productName, unavailable && styles.textMuted]}>
            {item.name}
          </Text>
          <View style={styles.productMetaRow}>
            <Text style={styles.productCategory}>{item.category}</Text>
            {unavailable && (
              <View style={styles.habisBadge}>
                <Ionicons
                  name="close-circle-outline"
                  size={Sizes.iconBadge}
                  color={colors.batalInk}
                />
                <Text style={styles.habisText}>Habis</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.productPriceGroup}>
          <Text
            style={[styles.productPrice, unavailable && styles.textMuted]}
          >
            {formatRupiah(item.price)}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={Sizes.iconInline}
            color={colors.abu}
          />
        </View>
      </Pressable>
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
              selectedCategory === null && styles.categoryChipActive,
            ]}
            onPress={() => setSelectedCategory(null)}
            hitSlop={Sizes.hitSlop}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedCategory === null }}
            accessibilityLabel="Semua kategori"
          >
            <Text
              style={[
                styles.categoryChipText,
                selectedCategory === null && styles.categoryChipTextActive,
              ]}
            >
              Semua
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
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.md,
    },
    productRowPressed: {
      backgroundColor: colors.surfacePressed,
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
