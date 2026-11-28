import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  Colors,
  PRODUCT_CATEGORIES,
  Radius,
  Shadow,
  Sizes,
  Spacing,
  Typography,
} from '@/constants/theme';
import { listProducts } from '@/repositories';
import type { Product } from '@/types/database';
import { consumeFlashMessage } from '@/utils/feedback';
import { formatRupiah } from '@/utils/format';

export default function ProductListScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();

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
                  color={Colors.batal}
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
            color={Colors.abu}
          />
        </View>
      </Pressable>
    );
  };

  const renderEmptyState = () => {
    if (loading) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator size="large" color={Colors.tinta} />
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
            color={Colors.batal}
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
                color={Colors.tinta}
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
            color={Colors.abu}
          />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Cari produk..."
            placeholderTextColor={Colors.abu}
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
                color={Colors.abu}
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
        <Ionicons name="add" size={Sizes.iconFab} color={Colors.putih} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.kertas,
  },
  header: {
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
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
    backgroundColor: Colors.kertas,
  },
  headerTitle: {
    ...Typography.screenTitle,
    color: Colors.tinta,
    flexShrink: 1,
  },
  headerCount: {
    ...Typography.label,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.input,
    minHeight: Sizes.touchMin,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Colors.arang,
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
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryChipActive: {
    backgroundColor: Colors.tinta,
    borderColor: Colors.tinta,
  },
  categoryChipText: {
    ...Typography.labelBold,
    color: Colors.arang,
  },
  categoryChipTextActive: {
    color: Colors.putih,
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
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    minHeight: Sizes.rowMinHeight,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  productRowPressed: {
    backgroundColor: Colors.kertas,
  },
  productInfo: {
    flex: 1,
    gap: Spacing.xs,
  },
  productName: {
    ...Typography.bodyBold,
    color: Colors.arang,
  },
  productMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  productCategory: {
    ...Typography.label,
    color: Colors.abu,
  },
  habisBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  habisText: {
    ...Typography.labelBold,
    color: Colors.batal,
  },
  productPriceGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 0,
  },
  productPrice: {
    ...Typography.bodyBold,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  textMuted: {
    color: Colors.abu,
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
    color: Colors.abu,
    textAlign: 'center',
  },
  stateButton: {
    minHeight: Sizes.primaryButtonHeight,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stateButtonPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  stateButtonText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
  secondaryButton: {
    minHeight: Sizes.touchMin,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.button,
    backgroundColor: Colors.putih,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonPressed: {
    backgroundColor: Colors.kertas,
  },
  secondaryButtonText: {
    ...Typography.bodyBold,
    color: Colors.tinta,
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
  fab: {
    position: 'absolute',
    right: Spacing.lg,
    width: Sizes.fabSize,
    height: Sizes.fabSize,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadow.floating,
  },
  fabPressed: {
    backgroundColor: Colors.tintaPressed,
  },
});
