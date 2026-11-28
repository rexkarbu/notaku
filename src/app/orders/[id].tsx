import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  Colors,
  PRODUCT_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  Typography,
} from '@/constants/theme';
import {
  addOrderItem,
  cancelOrder,
  getOrderById,
  listProducts,
  removeOrderItem,
  updateOrderItemQuantity,
  updateOrderNote,
} from '@/repositories';
import type { OrderItem, OrderStatus, OrderWithItems, Product } from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import { formatRupiah } from '@/utils/format';
import { triggerLightHaptic } from '@/utils/haptics';

type OrderViewMode = 'catalog' | 'detail';

export default function OrderScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const orderId = useMemo(() => {
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const [order, setOrder] = useState<OrderWithItems | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [mode, setMode] = useState<OrderViewMode>('catalog');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);

  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedNoteRef = useRef<string>('');
  const latestNoteRef = useRef<string>('');
  const orderStatusRef = useRef<OrderStatus | null>(null);

  const enqueueMutation = useCallback((task: () => Promise<void>) => {
    const next = mutationQueueRef.current.then(task, task);
    mutationQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const loadOrderData = useCallback(async () => {
    if (orderId === null) {
      setLoadError('Pesanan tidak valid.');
      setLoading(false);
      return;
    }

    setLoadError(null);
    try {
      const [loadedOrder, loadedProducts] = await Promise.all([
        getOrderById(db, orderId),
        listProducts(db),
      ]);

      if (!loadedOrder) {
        setLoadError('Pesanan tidak ditemukan.');
        return;
      }

      setOrder(loadedOrder);
      orderStatusRef.current = loadedOrder.status;
      const initialNote = loadedOrder.note ?? '';
      setNoteInput(initialNote);
      lastSavedNoteRef.current = initialNote;
      latestNoteRef.current = initialNote;
      setProducts(loadedProducts);
    } catch (err) {
      setLoadError(
        formatFriendlyError(err, 'Gagal memuat data pesanan. Coba lagi.')
      );
    } finally {
      setLoading(false);
    }
  }, [db, orderId]);

  const flushNoteSave = useCallback(async () => {
    if (orderId === null || orderStatusRef.current !== 'active') {
      return;
    }
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
      noteTimerRef.current = null;
    }

    const currentText = latestNoteRef.current;
    if (currentText.trim() === lastSavedNoteRef.current.trim()) {
      return;
    }

    await enqueueMutation(async () => {
      if (orderStatusRef.current !== 'active') {
        return;
      }
      const updated = await updateOrderNote(db, orderId, currentText);
      lastSavedNoteRef.current = updated.note ?? '';
      setOrder((prev) => (prev ? { ...prev, note: updated.note } : prev));
    });
  }, [db, enqueueMutation, orderId]);

  useFocusEffect(
    useCallback(() => {
      void loadOrderData();
    }, [loadOrderData])
  );

  // Persist unsaved note immediately if app moves to background or screen unmounts.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        void flushNoteSave();
      }
    });

    return () => {
      subscription.remove();
      void flushNoteSave();
    };
  }, [flushNoteSave]);

  const handleNoteChange = (text: string) => {
    setNoteInput(text);
    latestNoteRef.current = text;
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
    }
    noteTimerRef.current = setTimeout(() => {
      void flushNoteSave().catch((err) => {
        setActionError(
          formatFriendlyError(err, 'Catatan belum tersimpan. Coba lagi.')
        );
      });
    }, 150);
  };

  const handleAddProduct = (product: Product) => {
    if (!product.isAvailable || orderId === null || order?.status !== 'active') {
      return;
    }
    setActionError(null);
    void triggerLightHaptic();

    void enqueueMutation(async () => {
      const updated = await addOrderItem(db, orderId, product.id, 1);
      setOrder(updated);
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Item belum ditambahkan. Coba lagi.')
      );
    });
  };

  const handleUpdateItemQty = (orderItemId: number, nextQuantity: number) => {
    if (orderId === null || order?.status !== 'active') {
      return;
    }
    setActionError(null);
    void triggerLightHaptic();

    void enqueueMutation(async () => {
      const updated = await updateOrderItemQuantity(
        db,
        orderId,
        orderItemId,
        Math.max(0, nextQuantity)
      );
      setOrder(updated);
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Jumlah item belum berubah. Coba lagi.')
      );
    });
  };

  const handleRemoveItem = (orderItemId: number) => {
    if (orderId === null || order?.status !== 'active') {
      return;
    }
    setActionError(null);

    void enqueueMutation(async () => {
      const updated = await removeOrderItem(db, orderId, orderItemId);
      setOrder(updated);
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Item belum terhapus. Coba lagi.')
      );
    });
  };

  const handleGoBack = async () => {
    if (order?.status === 'active') {
      try {
        await flushNoteSave();
      } catch {
        // Still allow leaving; existing items are already committed in SQLite.
      }
    }
    router.back();
  };

  const handleSaveOrder = async () => {
    if (order?.status !== 'active') {
      router.back();
      return;
    }

    setSavingOrder(true);
    setActionError(null);
    try {
      await flushNoteSave();
      setFlashMessage('Pesanan disimpan');
      router.back();
    } catch {
      setActionError('Pesanan belum tersimpan. Coba lagi.');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleOpenPay = async () => {
    if (!order || order.status !== 'active' || order.items.length === 0) {
      return;
    }
    setActionError(null);
    try {
      await flushNoteSave();
    } catch {
      // Continue to payment even if optional note update fails transiently.
    }
    router.push({
      pathname: '/orders/pay',
      params: { id: String(order.id) },
    });
  };

  const handleCancelOrder = async () => {
    if (orderId === null) {
      return;
    }
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
      noteTimerRef.current = null;
    }

    setCancelling(true);
    setActionError(null);
    try {
      await enqueueMutation(async () => {
        await cancelOrder(db, orderId);
        orderStatusRef.current = 'cancelled';
      });
      setConfirmCancelOpen(false);
      setFlashMessage('Pesanan dibatalkan');
      router.back();
    } catch (err) {
      setConfirmCancelOpen(false);
      setActionError(
        formatFriendlyError(err, 'Pesanan belum dibatalkan. Coba lagi.')
      );
    } finally {
      setCancelling(false);
    }
  };

  const itemSummaryByProductId = useMemo(() => {
    const map = new Map<number, { totalQty: number; latestItem: OrderItem }>();
    if (!order) {
      return map;
    }
    for (const item of order.items) {
      if (item.productId === null) {
        continue;
      }
      const existing = map.get(item.productId);
      if (existing) {
        existing.totalQty += item.quantity;
        existing.latestItem = item;
      } else {
        map.set(item.productId, { totalQty: item.quantity, latestItem: item });
      }
    }
    return map;
  }, [order]);

  const totalItemCount = useMemo(
    () => (order ? order.items.reduce((sum, item) => sum + item.quantity, 0) : 0),
    [order]
  );

  const filteredProducts = useMemo(() => {
    const trimmedSearch = search.trim().toLowerCase();
    return products.filter((product) => {
      if (selectedCategory !== null && product.category !== selectedCategory) {
        return false;
      }
      if (trimmedSearch.length > 0) {
        return product.name.toLowerCase().includes(trimmedSearch);
      }
      return true;
    });
  }, [products, search, selectedCategory]);

  const orderTitle = order
    ? order.tableNumber !== null
      ? `Meja ${order.tableNumber}`
      : `Bawa Pulang #${order.id}`
    : 'Pesanan';

  const cancelDialogMessage =
    order && order.tableNumber !== null
      ? `Batalkan pesanan Meja ${order.tableNumber}? Pesanan tidak masuk laporan.`
      : 'Batalkan pesanan Bawa Pulang? Pesanan tidak masuk laporan.';

  if (loading) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Ionicons
              name="arrow-back"
              size={Sizes.iconButton}
              color={Colors.tinta}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Pesanan</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={Colors.tinta} />
          <Text style={styles.stateText}>Memuat pesanan...</Text>
        </View>
      </View>
    );
  }

  if (loadError || !order) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Ionicons
              name="arrow-back"
              size={Sizes.iconButton}
              color={Colors.tinta}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Pesanan</Text>
        </View>
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={Colors.batal}
          />
          <Text style={styles.stateText}>
            {loadError ?? 'Pesanan tidak ditemukan.'}
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              styles.compactButton,
              pressed && styles.primaryButtonPressed,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Text style={styles.primaryButtonText}>Kembali</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (order.status !== 'active') {
    const statusLabel = order.status === 'paid' ? 'Lunas' : 'Dibatalkan';
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Ionicons
              name="arrow-back"
              size={Sizes.iconButton}
              color={Colors.tinta}
            />
          </Pressable>
          <Text style={styles.headerTitle}>{orderTitle}</Text>
        </View>
        <View style={styles.centerState}>
          <Text style={styles.stateText}>
            Pesanan ini sudah ditutup ({statusLabel}).
          </Text>
          {order.status === 'paid' && (
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                styles.compactButton,
                pressed && styles.primaryButtonPressed,
              ]}
              onPress={() =>
                router.replace({
                  pathname: '/orders/receipt',
                  params: { id: String(order.id) },
                })
              }
              accessibilityRole="button"
              accessibilityLabel="Lihat struk pembayaran"
            >
              <Text style={styles.primaryButtonText}>Lihat Struk</Text>
            </Pressable>
          )}
          <Pressable
            style={({ pressed }) => [
              order.status === 'paid' ? styles.secondaryButton : styles.primaryButton,
              styles.compactButton,
              pressed &&
                (order.status === 'paid'
                  ? styles.pressedSurface
                  : styles.primaryButtonPressed),
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Text
              style={
                order.status === 'paid'
                  ? styles.secondaryButtonText
                  : styles.primaryButtonText
              }
            >
              Kembali
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const renderCatalogProduct = ({ item }: { item: Product }) => {
    const entry = itemSummaryByProductId.get(item.id);
    const qtyInOrder = entry?.totalQty ?? 0;
    const disabled = !item.isAvailable;

    return (
      <View style={[styles.productRow, qtyInOrder > 0 && styles.productRowSelected]}>
        <Pressable
          style={({ pressed }) => [
            styles.productTapArea,
            pressed && !disabled && styles.pressedSurface,
          ]}
          onPress={() => handleAddProduct(item)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={
            disabled
              ? `${item.name}, habis`
              : `Tambah ${item.name}, ${formatRupiah(item.price)}`
          }
        >
          <Text
            style={[styles.productName, disabled && styles.textMuted]}
          >
            {item.name}
          </Text>
          <View style={styles.productSubRow}>
            <Text style={[styles.productPrice, disabled && styles.textMuted]}>
              {formatRupiah(item.price)}
            </Text>
            {disabled && (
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
        </Pressable>

        {qtyInOrder > 0 && entry && (
          <View style={styles.stepper}>
            <Pressable
              style={({ pressed }) => [
                styles.stepperButton,
                pressed && styles.stepperButtonPressed,
              ]}
              onPress={() =>
                handleUpdateItemQty(
                  entry.latestItem.id,
                  entry.latestItem.quantity - 1
                )
              }
              accessibilityRole="button"
              accessibilityLabel={`Kurangi ${item.name}`}
            >
              <Ionicons name="remove" size={Sizes.iconInline} color={Colors.tinta} />
            </Pressable>

            <Text style={styles.stepperQty}>{qtyInOrder}</Text>

            <Pressable
              style={({ pressed }) => [
                styles.stepperButton,
                pressed && styles.stepperButtonPressed,
              ]}
              onPress={() => handleAddProduct(item)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`Tambah ${item.name}`}
            >
              <Ionicons
                name="add"
                size={Sizes.iconInline}
                color={disabled ? Colors.abu : Colors.tinta}
              />
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={() => void handleGoBack()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={Colors.tinta}
          />
        </Pressable>

        <View style={styles.headerTitleGroup}>
          <Text style={styles.headerTitle}>{orderTitle}</Text>
          {noteInput.trim().length > 0 && (
            <Text style={styles.headerSubtitle}>
              {noteInput.trim()}
            </Text>
          )}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.cancelHeaderButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={() => setConfirmCancelOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Batalkan pesanan"
        >
          <Text style={styles.cancelHeaderText}>Batalkan</Text>
        </Pressable>
      </View>

      <View style={styles.modeTabs}>
        <Pressable
          style={[
            styles.modeTab,
            mode === 'catalog' && styles.modeTabActive,
          ]}
          onPress={() => setMode('catalog')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'catalog' }}
        >
          <Text
            style={[
              styles.modeTabText,
              mode === 'catalog' && styles.modeTabTextActive,
            ]}
          >
            Menu
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.modeTab,
            mode === 'detail' && styles.modeTabActive,
          ]}
          onPress={() => setMode('detail')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'detail' }}
        >
          <Text
            style={[
              styles.modeTabText,
              mode === 'detail' && styles.modeTabTextActive,
            ]}
          >
            Rincian ({totalItemCount})
          </Text>
        </Pressable>
      </View>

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

      {mode === 'catalog' ? (
        <>
          <View style={styles.filterBar}>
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
            data={filteredProducts}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderCatalogProduct}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListEmptyComponent={
              <View style={styles.emptyCatalog}>
                <Text style={styles.stateText}>
                  {products.length === 0
                    ? 'Belum ada produk di katalog.'
                    : 'Menu tidak ditemukan.'}
                </Text>
                {(search.length > 0 || selectedCategory !== null) && (
                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      pressed && styles.pressedSurface,
                    ]}
                    onPress={() => {
                      setSearch('');
                      setSelectedCategory(null);
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.secondaryButtonText}>
                      Tampilkan semua
                    </Text>
                  </Pressable>
                )}
              </View>
            }
          />

          <View
            style={[
              styles.bottomBar,
              { paddingBottom: Math.max(insets.bottom, Spacing.md) },
            ]}
          >
            <View style={styles.bottomTotalRow}>
              <Text style={styles.bottomItemCount}>{totalItemCount} item</Text>
              <Text style={styles.bottomTotalValue}>
                {formatRupiah(order.total)}
              </Text>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
              ]}
              onPress={() => setMode('detail')}
              accessibilityRole="button"
              accessibilityLabel={`Lihat pesanan, ${totalItemCount} item, total ${formatRupiah(order.total)}`}
            >
              <Text style={styles.primaryButtonText}>Lihat Pesanan</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            style={styles.flex}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.detailContent}
          >
            <View style={styles.noteCard}>
              <Text style={styles.noteLabel}>Catatan / nama pelanggan</Text>
              <TextInput
                style={styles.noteInput}
                value={noteInput}
                onChangeText={handleNoteChange}
                onBlur={() => {
                  void flushNoteSave().catch(() => {
                    setActionError('Catatan belum tersimpan. Coba lagi.');
                  });
                }}
                placeholder="Contoh: Pak Budi, kopi tanpa gula"
                placeholderTextColor={Colors.abu}
                maxLength={120}
                accessibilityLabel="Catatan atau nama pelanggan"
              />
            </View>

            <View style={styles.detailItemsSection}>
              <View style={styles.detailHeaderRow}>
                <Text style={styles.detailSectionTitle}>
                  Daftar item ({totalItemCount})
                </Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.addMoreLink,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => setMode('catalog')}
                  accessibilityRole="button"
                  accessibilityLabel="Tambah menu lagi"
                >
                  <Ionicons name="add" size={Sizes.iconInline} color={Colors.tinta} />
                  <Text style={styles.addMoreLinkText}>Tambah Menu</Text>
                </Pressable>
              </View>

              {order.items.length === 0 ? (
                <View style={styles.emptyOrderCard}>
                  <Text style={styles.stateText}>
                    Belum ada item di pesanan ini.
                  </Text>
                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      pressed && styles.pressedSurface,
                    ]}
                    onPress={() => setMode('catalog')}
                    accessibilityRole="button"
                    accessibilityLabel="Pilih produk dari menu"
                  >
                    <Text style={styles.secondaryButtonText}>Pilih Menu</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.detailItemsList}>
                  {order.items.map((item) => (
                    <View key={item.id} style={styles.detailItemRow}>
                      <View style={styles.detailItemInfo}>
                        <Text style={styles.productName}>{item.productName}</Text>
                        <Text style={styles.detailItemPrice}>
                          {formatRupiah(item.unitPrice)} x {item.quantity} ={' '}
                          <Text style={styles.detailItemSubtotal}>
                            {formatRupiah(item.unitPrice * item.quantity)}
                          </Text>
                        </Text>
                      </View>

                      <View style={styles.detailControls}>
                        <View style={styles.stepper}>
                          <Pressable
                            style={({ pressed }) => [
                              styles.stepperButton,
                              pressed && styles.stepperButtonPressed,
                            ]}
                            onPress={() =>
                              handleUpdateItemQty(item.id, item.quantity - 1)
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Kurangi ${item.productName}`}
                          >
                            <Ionicons
                              name="remove"
                              size={Sizes.iconInline}
                              color={Colors.tinta}
                            />
                          </Pressable>

                          <Text style={styles.stepperQty}>{item.quantity}</Text>

                          <Pressable
                            style={({ pressed }) => [
                              styles.stepperButton,
                              pressed && styles.stepperButtonPressed,
                            ]}
                            onPress={() =>
                              handleUpdateItemQty(item.id, item.quantity + 1)
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Tambah ${item.productName}`}
                          >
                            <Ionicons
                              name="add"
                              size={Sizes.iconInline}
                              color={Colors.tinta}
                            />
                          </Pressable>
                        </View>

                        <Pressable
                          style={({ pressed }) => [
                            styles.removeItemButton,
                            pressed && styles.pressedSurface,
                          ]}
                          onPress={() => handleRemoveItem(item.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Hapus ${item.productName}`}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={Sizes.iconInline}
                            color={Colors.batal}
                          />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>

          <View
            style={[
              styles.bottomBar,
              { paddingBottom: Math.max(insets.bottom, Spacing.md) },
            ]}
          >
            <View style={styles.bottomTotalRow}>
              <Text style={styles.detailTotalLabel}>Total</Text>
              <Text style={styles.detailTotalValue}>
                {formatRupiah(order.total)}
              </Text>
            </View>

            <View style={styles.detailActionButtons}>
              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  order.items.length === 0 && styles.payDisabledButton,
                  order.items.length > 0 && pressed && styles.primaryButtonPressed,
                ]}
                onPress={() => void handleOpenPay()}
                disabled={order.items.length === 0 || savingOrder}
                accessibilityRole="button"
                accessibilityState={{ disabled: order.items.length === 0 || savingOrder }}
                accessibilityLabel="Bayar pesanan"
              >
                <Text
                  style={[
                    styles.primaryButtonText,
                    order.items.length === 0 && styles.payDisabledText,
                  ]}
                >
                  Bayar
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.pressedSurface,
                  savingOrder && styles.disabledButton,
                ]}
                onPress={() => void handleSaveOrder()}
                disabled={savingOrder}
                accessibilityRole="button"
                accessibilityLabel="Simpan Pesanan"
              >
                <Text style={styles.secondaryButtonText}>
                  {savingOrder ? 'Menyimpan...' : 'Simpan Pesanan'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}

      <ConfirmDialog
        visible={confirmCancelOpen}
        title="Batalkan pesanan?"
        message={cancelDialogMessage}
        confirmLabel="Batalkan Pesanan"
        cancelLabel="Tutup"
        destructive
        loading={cancelling}
        onCancel={() => setConfirmCancelOpen(false)}
        onConfirm={() => void handleCancelOrder()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.kertas,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
    paddingHorizontal: Spacing.sm,
    paddingRight: Spacing.md,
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
  headerTitleGroup: {
    flex: 1,
    gap: Spacing.xs,
  },
  headerTitle: {
    ...Typography.screenTitle,
    color: Colors.tinta,
  },
  headerSubtitle: {
    ...Typography.label,
    color: Colors.abu,
  },
  cancelHeaderButton: {
    minHeight: Sizes.touchMin,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelHeaderText: {
    ...Typography.labelBold,
    color: Colors.batal,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  modeTab: {
    flex: 1,
    minHeight: Sizes.chipMinHeight,
    borderRadius: Radius.button,
    backgroundColor: Colors.kertas,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
  },
  modeTabActive: {
    backgroundColor: Colors.tinta,
    borderColor: Colors.tinta,
  },
  modeTabText: {
    ...Typography.labelBold,
    color: Colors.arang,
  },
  modeTabTextActive: {
    color: Colors.putih,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.batal,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  errorBannerText: {
    ...Typography.label,
    color: Colors.batal,
    flex: 1,
  },
  filterBar: {
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
    gap: Spacing.sm,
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
  separator: {
    height: Spacing.sm,
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    minHeight: Sizes.rowMinHeight,
    overflow: 'hidden',
  },
  productRowSelected: {
    borderColor: Colors.kopiBorder,
    borderWidth: Sizes.secondaryBorderWidth,
  },
  productTapArea: {
    flex: 1,
    minHeight: Sizes.rowMinHeight,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  productName: {
    ...Typography.bodyBold,
    color: Colors.arang,
  },
  productSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  productPrice: {
    ...Typography.labelBold,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  textMuted: {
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
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: Spacing.xs,
    gap: Spacing.xs,
  },
  stepperButton: {
    width: Sizes.touchMin,
    height: Sizes.touchMin,
    borderRadius: Radius.button,
    backgroundColor: Colors.kertas,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperButtonPressed: {
    backgroundColor: Colors.garis,
  },
  stepperQty: {
    ...Typography.bodyBold,
    color: Colors.arang,
    minWidth: Sizes.stepperQtyMinWidth,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  emptyCatalog: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
    gap: Spacing.md,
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
  detailContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  noteCard: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  noteLabel: {
    ...Typography.labelBold,
    color: Colors.arang,
  },
  noteInput: {
    backgroundColor: Colors.kertas,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.input,
    minHeight: Sizes.touchMin,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    ...Typography.body,
    color: Colors.arang,
  },
  detailItemsSection: {
    gap: Spacing.md,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  detailSectionTitle: {
    ...Typography.sectionTitle,
    color: Colors.arang,
  },
  addMoreLink: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Sizes.touchMin,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    gap: Spacing.xs,
  },
  addMoreLinkText: {
    ...Typography.labelBold,
    color: Colors.tinta,
  },
  emptyOrderCard: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  detailItemsList: {
    gap: Spacing.sm,
  },
  detailItemRow: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    padding: Spacing.md,
    paddingLeft: Spacing.lg,
    gap: Spacing.md,
  },
  detailItemInfo: {
    gap: Spacing.xs,
  },
  detailItemPrice: {
    ...Typography.label,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  detailItemSubtotal: {
    ...Typography.labelBold,
    color: Colors.arang,
  },
  detailControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  removeItemButton: {
    width: Sizes.touchMin,
    height: Sizes.touchMin,
    borderRadius: Radius.button,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomBar: {
    backgroundColor: Colors.putih,
    borderTopWidth: Sizes.borderWidth,
    borderTopColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: Spacing.md,
  },
  bottomTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  bottomItemCount: {
    ...Typography.bodyBold,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  bottomTotalValue: {
    ...Typography.screenTitle,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  detailTotalLabel: {
    ...Typography.sectionTitle,
    color: Colors.abu,
  },
  detailTotalValue: {
    ...Typography.totalLarge,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  primaryButton: {
    minHeight: Sizes.primaryButtonHeight,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  compactButton: {
    alignSelf: 'center',
  },
  primaryButtonPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  primaryButtonText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
  secondaryButton: {
    minHeight: Sizes.primaryButtonHeight,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.button,
    backgroundColor: Colors.putih,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    ...Typography.bodyBold,
    color: Colors.tinta,
  },
  detailActionButtons: {
    gap: Spacing.sm,
  },
  payDisabledButton: {
    backgroundColor: Colors.kertas,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
  },
  payDisabledText: {
    color: Colors.abu,
  },
  disabledButton: {
    opacity: 0.6,
  },
});
