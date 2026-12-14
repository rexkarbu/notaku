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
import { FreeQuantityModal } from '@/components/FreeQuantityModal';
import { MergeOrderModal } from '@/components/MergeOrderModal';
import { TablePickerModal } from '@/components/TablePickerModal';
import {
  FontFamily,
  PRODUCT_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { MAX_TABLE_NUMBER, MIN_TABLE_NUMBER } from '@/db';
import {
  DEFAULT_FREQUENT_PRODUCTS_LIMIT,
  addOrderItem,
  cancelOrder,
  createOrder,
  getActiveOrderByTable,
  getOrderById,
  listProducts,
  listTopOrderedProducts,
  makeOrderItemFree,
  mergeOrders,
  removeOrderItem,
  restoreOrderItemPrice,
  updateOrderItemQuantity,
  updateOrderNote,
  updateOrderTable,
} from '@/repositories';
import {
  type ActiveOrderSummary,
  LOW_STOCK_THRESHOLD,
  type OrderItem,
  type OrderStatus,
  type OrderWithItems,
  type Product,
} from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import { formatRupiah } from '@/utils/format';
import { triggerLightHaptic } from '@/utils/haptics';

type OrderViewMode = 'catalog' | 'detail';

export default function OrderScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id, table } = useLocalSearchParams<{ id?: string; table?: string }>();

  const initialTableNumber = useMemo(() => {
    if (table === undefined) {
      return null;
    }
    const parsed = Number(table);
    return Number.isSafeInteger(parsed) &&
      parsed >= MIN_TABLE_NUMBER &&
      parsed <= MAX_TABLE_NUMBER
      ? parsed
      : null;
  }, [table]);

  const parsedRouteOrderId = useMemo(() => {
    if (!id || id === 'new') {
      return null;
    }
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const isInvalidRoute = useMemo(
    () => id !== 'new' && parsedRouteOrderId === null,
    [id, parsedRouteOrderId]
  );

  const [order, setOrder] = useState<OrderWithItems | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [topProductIds, setTopProductIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [mode, setMode] = useState<OrderViewMode>('catalog');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [mergePickerOpen, setMergePickerOpen] = useState(false);
  const [pendingMergeSource, setPendingMergeSource] =
    useState<ActiveOrderSummary | null>(null);
  const [merging, setMerging] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [freeModalTarget, setFreeModalTarget] = useState<{
    item: OrderItem;
    mode: 'free' | 'restore';
    priceLabel?: string;
  } | null>(null);

  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistedOrderIdRef = useRef<number | null>(parsedRouteOrderId);
  const targetTableRef = useRef<number | null>(initialTableNumber);
  const lastSavedNoteRef = useRef<string>('');
  const latestNoteRef = useRef<string>('');
  const orderStatusRef = useRef<OrderStatus | null>('active');

  const enqueueMutation = useCallback((task: () => Promise<void>) => {
    const next = mutationQueueRef.current.then(task, task);
    mutationQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const ensurePersistedOrder = useCallback(async (): Promise<number> => {
    if (persistedOrderIdRef.current !== null) {
      return persistedOrderIdRef.current;
    }

    const created = await createOrder(db, {
      tableNumber: targetTableRef.current,
      note: latestNoteRef.current,
    });
    persistedOrderIdRef.current = created.id;
    targetTableRef.current = created.tableNumber;
    orderStatusRef.current = created.status;
    lastSavedNoteRef.current = created.note ?? '';
    return created.id;
  }, [db]);

  const loadOrderData = useCallback(async () => {
    if (isInvalidRoute) {
      setLoadError('Pesanan tidak valid.');
      setLoading(false);
      return;
    }

    const activeOrderId = parsedRouteOrderId ?? persistedOrderIdRef.current;
    setLoadError(null);
    try {
      const [loadedProducts, loadedTopProducts] = await Promise.all([
        listProducts(db),
        listTopOrderedProducts(db, DEFAULT_FREQUENT_PRODUCTS_LIMIT),
      ]);
      setProducts(loadedProducts);
      setTopProductIds(loadedTopProducts.map((item) => item.id));

      if (activeOrderId !== null) {
        const loadedOrder = await getOrderById(db, activeOrderId);
        if (!loadedOrder) {
          setLoadError('Pesanan tidak ditemukan.');
          return;
        }
        persistedOrderIdRef.current = loadedOrder.id;
        targetTableRef.current = loadedOrder.tableNumber;
        orderStatusRef.current = loadedOrder.status;
        setOrder(loadedOrder);
        const initialNote = loadedOrder.note ?? '';
        setNoteInput(initialNote);
        lastSavedNoteRef.current = initialNote;
        latestNoteRef.current = initialNote;
        return;
      }

      if (initialTableNumber !== null) {
        const existing = await getActiveOrderByTable(db, initialTableNumber);
        if (existing) {
          persistedOrderIdRef.current = existing.id;
          targetTableRef.current = existing.tableNumber;
          orderStatusRef.current = existing.status;
          setOrder(existing);
          const initialNote = existing.note ?? '';
          setNoteInput(initialNote);
          lastSavedNoteRef.current = initialNote;
          latestNoteRef.current = initialNote;
          return;
        }
      }

      orderStatusRef.current = 'active';
      setOrder({
        id: 0,
        tableNumber: targetTableRef.current,
        note: latestNoteRef.current.trim() || null,
        status: 'active',
        paymentMethod: null,
        createdAt: new Date().toISOString(),
        paidAt: null,
        updatedAt: null,
        cashReceived: null,
        changeAmount: null,
        total: 0,
        items: [],
      });
    } catch (err) {
      setLoadError(
        formatFriendlyError(err, 'Gagal memuat data pesanan. Coba lagi.')
      );
    } finally {
      setLoading(false);
    }
  }, [db, initialTableNumber, isInvalidRoute, parsedRouteOrderId]);

  const flushNoteSave = useCallback(async () => {
    if (isInvalidRoute || orderStatusRef.current !== 'active') {
      return;
    }
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
      noteTimerRef.current = null;
    }

    const currentText = latestNoteRef.current;
    const trimmed = currentText.trim();
    if (trimmed === lastSavedNoteRef.current.trim()) {
      return;
    }

    if (persistedOrderIdRef.current === null && trimmed.length === 0) {
      return;
    }

    await enqueueMutation(async () => {
      if (orderStatusRef.current !== 'active') {
        return;
      }
      const nextText = latestNoteRef.current;
      const nextTrimmed = nextText.trim();
      if (persistedOrderIdRef.current === null) {
        if (nextTrimmed.length === 0) {
          return;
        }
        const createdId = await ensurePersistedOrder();
        const createdOrder = await getOrderById(db, createdId);
        if (createdOrder) {
          setOrder(createdOrder);
        }
        return;
      }

      const updated = await updateOrderNote(
        db,
        persistedOrderIdRef.current,
        nextText
      );
      lastSavedNoteRef.current = updated.note ?? '';
      setOrder((prev) => (prev ? { ...prev, note: updated.note } : prev));
    });
  }, [db, enqueueMutation, ensurePersistedOrder, isInvalidRoute]);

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

  const handleSelectTable = (nextTableNumber: number | null) => {
    if (isInvalidRoute || orderStatusRef.current !== 'active') {
      return;
    }
    setActionError(null);

    void enqueueMutation(async () => {
      const activeId = persistedOrderIdRef.current;
      if (activeId === null) {
        targetTableRef.current = nextTableNumber;
        setOrder((prev) =>
          prev ? { ...prev, tableNumber: nextTableNumber } : prev
        );
        return;
      }

      const updated = await updateOrderTable(db, activeId, nextTableNumber);
      targetTableRef.current = updated.tableNumber;
      setOrder(updated);
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Gagal mengubah meja pesanan. Coba lagi.')
      );
    });
  };

  const refreshProducts = useCallback(async () => {
    const latest = await listProducts(db);
    setProducts(latest);
  }, [db]);

  const handleAddProduct = (product: Product) => {
    if (
      !product.isAvailable ||
      product.stock <= 0 ||
      isInvalidRoute ||
      orderStatusRef.current !== 'active'
    ) {
      return;
    }
    setActionError(null);
    void triggerLightHaptic();

    void enqueueMutation(async () => {
      const targetId = await ensurePersistedOrder();
      const updated = await addOrderItem(db, targetId, product.id, 1);
      setOrder(updated);
      await refreshProducts();
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Item belum ditambahkan. Coba lagi.')
      );
      void refreshProducts();
    });
  };

  const handleUpdateItemQty = (orderItemId: number, nextQuantity: number) => {
    if (isInvalidRoute || orderStatusRef.current !== 'active') {
      return;
    }
    setActionError(null);
    void triggerLightHaptic();

    void enqueueMutation(async () => {
      const activeId = persistedOrderIdRef.current;
      if (activeId === null) {
        return;
      }
      const updated = await updateOrderItemQuantity(
        db,
        activeId,
        orderItemId,
        Math.max(0, nextQuantity)
      );
      setOrder(updated);
      await refreshProducts();
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Jumlah item belum berubah. Coba lagi.')
      );
      void refreshProducts();
    });
  };

  const handleRemoveItem = (orderItemId: number) => {
    if (isInvalidRoute || orderStatusRef.current !== 'active') {
      return;
    }
    setActionError(null);

    void enqueueMutation(async () => {
      const activeId = persistedOrderIdRef.current;
      if (activeId === null) {
        return;
      }
      const updated = await removeOrderItem(db, activeId, orderItemId);
      setOrder(updated);
      await refreshProducts();
    }).catch((err) => {
      setActionError(
        formatFriendlyError(err, 'Item belum terhapus. Coba lagi.')
      );
    });
  };

  const handleRepriceItem = (
    orderItemId: number,
    repriceMode: 'free' | 'restore',
    quantity: number
  ) => {
    if (isInvalidRoute || orderStatusRef.current !== 'active') {
      return;
    }
    setActionError(null);
    void triggerLightHaptic();

    void enqueueMutation(async () => {
      const activeId = persistedOrderIdRef.current;
      if (activeId === null) {
        return;
      }
      const updated =
        repriceMode === 'free'
          ? await makeOrderItemFree(db, activeId, orderItemId, quantity)
          : await restoreOrderItemPrice(db, activeId, orderItemId, quantity);
      setOrder(updated);
    }).catch((err) => {
      setActionError(
        formatFriendlyError(
          err,
          repriceMode === 'free'
            ? 'Gagal menggratiskan item. Coba lagi.'
            : 'Gagal mengembalikan harga normal. Coba lagi.'
        )
      );
    });
  };

  const productById = useMemo(() => {
    const map = new Map<number, Product>();
    for (const product of products) {
      map.set(product.id, product);
    }
    return map;
  }, [products]);

  const productPriceById = useMemo(() => {
    const map = new Map<number, number>();
    for (const product of products) {
      map.set(product.id, product.price);
    }
    return map;
  }, [products]);

  const handlePressFreeAction = (item: OrderItem) => {
    if (item.unitPrice > 0) {
      if (item.quantity === 1) {
        handleRepriceItem(item.id, 'free', 1);
        return;
      }
      setFreeModalTarget({
        item,
        mode: 'free',
        priceLabel: formatRupiah(item.unitPrice),
      });
      return;
    }

    const normalPrice =
      item.productId !== null ? productPriceById.get(item.productId) : undefined;
    if (normalPrice === undefined) {
      return;
    }
    if (item.quantity === 1) {
      handleRepriceItem(item.id, 'restore', 1);
      return;
    }
    setFreeModalTarget({
      item,
      mode: 'restore',
      priceLabel: formatRupiah(normalPrice),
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

    if (
      persistedOrderIdRef.current === null &&
      order.items.length === 0 &&
      latestNoteRef.current.trim().length === 0
    ) {
      setActionError('Pilih minimal 1 menu sebelum menyimpan pesanan.');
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
    const targetId = persistedOrderIdRef.current ?? order.id;
    if (targetId <= 0) {
      setActionError('Tambahkan item menu terlebih dahulu.');
      return;
    }
    router.push({
      pathname: '/orders/pay',
      params: { id: String(targetId) },
    });
  };

  const handleCancelOrder = async () => {
    const activeId = persistedOrderIdRef.current;
    if (activeId === null) {
      setConfirmCancelOpen(false);
      router.back();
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
        await cancelOrder(db, activeId);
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

  const handleConfirmMerge = async () => {
    const activeId = persistedOrderIdRef.current;
    if (activeId === null || !pendingMergeSource) {
      setPendingMergeSource(null);
      return;
    }

    setMerging(true);
    setActionError(null);
    try {
      await flushNoteSave();
      await enqueueMutation(async () => {
        const merged = await mergeOrders(
          db,
          activeId,
          pendingMergeSource.orderId
        );
        const nextNote = merged.note ?? '';
        setOrder(merged);
        setNoteInput(nextNote);
        lastSavedNoteRef.current = nextNote;
        latestNoteRef.current = nextNote;
      });
      void triggerLightHaptic();
      setPendingMergeSource(null);
    } catch (err) {
      setPendingMergeSource(null);
      setActionError(
        formatFriendlyError(err, 'Gagal menggabung pesanan. Coba lagi.')
      );
    } finally {
      setMerging(false);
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
        if (item.unitPrice > 0 || existing.latestItem.unitPrice === 0) {
          existing.latestItem = item;
        }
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

  const frequentRows = useMemo(() => {
    const frequent: Product[] = [];
    for (const productId of topProductIds) {
      const product = productById.get(productId);
      if (product) {
        frequent.push(product);
      }
    }
    const rows: Product[][] = [];
    for (let index = 0; index < frequent.length; index += 2) {
      rows.push(frequent.slice(index, index + 2));
    }
    return rows;
  }, [topProductIds, productById]);

  const showFrequentSection =
    search.trim().length === 0 &&
    selectedCategory === null &&
    frequentRows.length > 0;

  const orderTitle = order
    ? order.tableNumber !== null
      ? `Meja ${order.tableNumber}`
      : 'Tanpa Meja'
    : 'Pesanan';

  const headerSubLabel =
    noteInput.trim().length > 0
      ? noteInput.trim()
      : order && order.tableNumber === null && order.id > 0
        ? `#${order.id} · Tap pilih meja`
        : 'Tap untuk pilih meja';

  const cancelDialogMessage =
    order && order.tableNumber !== null
      ? `Batalkan pesanan Meja ${order.tableNumber}? Pesanan tidak masuk laporan.`
      : 'Batalkan pesanan Tanpa Meja / Bawa Pulang? Pesanan tidak masuk laporan.';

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
              color={colors.tintaInk}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Pesanan</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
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
              color={colors.tintaInk}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Pesanan</Text>
        </View>
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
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
              color={colors.tintaInk}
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
    const outOfStock = item.stock <= 0;
    const disabled = !item.isAvailable || outOfStock;
    const isLowStock =
      item.isAvailable && item.stock > 0 && item.stock <= LOW_STOCK_THRESHOLD;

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
              : `Tambah ${item.name}, ${formatRupiah(item.price)}, sisa stok ${item.stock}`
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
            {disabled ? (
              <View style={styles.habisBadge}>
                <Ionicons
                  name="close-circle-outline"
                  size={Sizes.iconBadge}
                  color={colors.batalInk}
                />
                <Text style={styles.habisText}>
                  {outOfStock ? 'Habis (0)' : 'Habis'}
                </Text>
              </View>
            ) : isLowStock ? (
              <View style={styles.lowStockBadge}>
                <Ionicons
                  name="alert-circle-outline"
                  size={Sizes.iconBadge}
                  color={colors.onKopi}
                />
                <Text style={styles.lowStockText}>Sisa {item.stock}</Text>
              </View>
            ) : (
              <Text style={styles.stockLabel}>Stok {item.stock}</Text>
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
              <Ionicons name="remove" size={Sizes.iconInline} color={colors.tintaInk} />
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
                color={disabled ? colors.abu : colors.tintaInk}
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
            color={colors.tintaInk}
          />
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.tableSelectorButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={() => setTablePickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Ubah meja pesanan, saat ini ${orderTitle}`}
        >
          <View style={styles.tableSelectorTopRow}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {orderTitle}
            </Text>
            <Ionicons
              name="chevron-down"
              size={Sizes.iconInline}
              color={colors.tintaInk}
            />
          </View>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {headerSubLabel}
          </Text>
        </Pressable>

        {order.id > 0 && (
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
        )}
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
            color={colors.batalInk}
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
                color={colors.abu}
              />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Cari produk..."
                placeholderTextColor={colors.abu}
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
            ListHeaderComponent={
              showFrequentSection ? (
                <View style={styles.frequentSection}>
                  <View style={styles.frequentHeaderRow}>
                    <View style={styles.frequentTitleGroup}>
                      <Ionicons
                        name="flame-outline"
                        size={Sizes.iconBadge}
                        color={colors.tintaInk}
                      />
                      <Text style={styles.frequentTitle}>Sering dipesan</Text>
                    </View>
                    <Text style={styles.frequentHint}>1 tap +1</Text>
                  </View>

                  <View style={styles.frequentGrid}>
                    {frequentRows.map((row, rowIndex) => (
                      <View
                        key={`freq-row-${rowIndex}`}
                        style={styles.frequentRow}
                      >
                        {row.map((product) => {
                          const qtyInOrder =
                            itemSummaryByProductId.get(product.id)?.totalQty ?? 0;
                          const outOfStock = product.stock <= 0;
                          const disabled = !product.isAvailable || outOfStock;
                          const isLowStock =
                            product.isAvailable &&
                            product.stock > 0 &&
                            product.stock <= LOW_STOCK_THRESHOLD;

                          return (
                            <Pressable
                              key={product.id}
                              style={({ pressed }) => [
                                styles.frequentTile,
                                qtyInOrder > 0 && styles.frequentTileSelected,
                                disabled && styles.frequentTileDisabled,
                                pressed && !disabled && styles.pressedSurface,
                              ]}
                              onPress={() => handleAddProduct(product)}
                              disabled={disabled}
                              accessibilityRole="button"
                              accessibilityLabel={
                                disabled
                                  ? `${product.name}, habis`
                                  : `Tambah cepat ${product.name}, ${formatRupiah(product.price)}, sisa stok ${product.stock}`
                              }
                            >
                              <View style={styles.frequentTileTop}>
                                <Text
                                  style={[
                                    styles.frequentTileName,
                                    disabled && styles.textMuted,
                                  ]}
                                  numberOfLines={2}
                                >
                                  {product.name}
                                </Text>
                                {qtyInOrder > 0 && (
                                  <View style={styles.frequentQtyBadge}>
                                    <Text style={styles.frequentQtyText}>
                                      {qtyInOrder}x
                                    </Text>
                                  </View>
                                )}
                              </View>
                              <View style={styles.frequentTileBottom}>
                                <Text
                                  style={[
                                    styles.frequentTilePrice,
                                    disabled && styles.textMuted,
                                  ]}
                                >
                                  {formatRupiah(product.price)}
                                </Text>
                                {disabled ? (
                                  <Text style={styles.frequentHabisText}>
                                    Habis
                                  </Text>
                                ) : isLowStock ? (
                                  <Text style={styles.frequentLowStockText}>
                                    Sisa {product.stock}
                                  </Text>
                                ) : null}
                              </View>
                            </Pressable>
                          );
                        })}
                        {row.length === 1 && (
                          <View style={styles.frequentCellSpacer} />
                        )}
                      </View>
                    ))}
                  </View>

                  <Text style={styles.allMenuLabel}>Semua menu</Text>
                </View>
              ) : undefined
            }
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
              <Text style={styles.noteLabel}>Meja / Tujuan</Text>
              <Pressable
                style={({ pressed }) => [
                  styles.tableAssignButton,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => setTablePickerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Pilih atau pindah meja pesanan"
              >
                <Text style={styles.tableAssignValue}>
                  {order.tableNumber !== null
                    ? `Meja ${order.tableNumber}`
                    : 'Belum pilih meja / Bawa Pulang'}
                </Text>
                <View style={styles.tableAssignAction}>
                  <Ionicons
                    name="swap-horizontal-outline"
                    size={Sizes.iconInline}
                    color={colors.tintaInk}
                  />
                  <Text style={styles.tableAssignActionText}>
                    {order.tableNumber !== null ? 'Pindah' : 'Pilih Meja'}
                  </Text>
                </View>
              </Pressable>

              {order.id > 0 && (
                <Pressable
                  style={({ pressed }) => [
                    styles.mergeButton,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => setMergePickerOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Gabung dengan pesanan lain"
                >
                  <Ionicons
                    name="git-merge-outline"
                    size={Sizes.iconInline}
                    color={colors.tintaInk}
                  />
                  <Text style={styles.mergeButtonText}>
                    Gabung dengan pesanan lain
                  </Text>
                </Pressable>
              )}
            </View>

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
                placeholderTextColor={colors.abu}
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
                  <Ionicons name="add" size={Sizes.iconInline} color={colors.tintaInk} />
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
                  {order.items.map((item) => {
                    const isFree = item.unitPrice === 0;
                    const catalogProduct =
                      item.productId !== null
                        ? productById.get(item.productId)
                        : undefined;
                    const canRestorePrice =
                      isFree &&
                      item.productId !== null &&
                      productPriceById.has(item.productId);
                    const addBlocked =
                      catalogProduct !== undefined &&
                      (!catalogProduct.isAvailable || catalogProduct.stock <= 0);

                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.detailItemRow,
                          isFree && styles.detailItemRowFree,
                        ]}
                      >
                        <View style={styles.detailItemInfo}>
                          <View style={styles.detailTitleRow}>
                            <Text style={styles.productName}>
                              {item.productName}
                            </Text>
                            {isFree && (
                              <View style={styles.freeBadge}>
                                <Ionicons
                                  name="gift-outline"
                                  size={Sizes.iconBadge}
                                  color={colors.onSolid}
                                />
                                <Text style={styles.freeBadgeText}>Gratis</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.detailItemPrice}>
                            {isFree
                              ? `Gratis · ${item.quantity} item = `
                              : `${formatRupiah(item.unitPrice)} x ${item.quantity} = `}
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
                                color={colors.tintaInk}
                              />
                            </Pressable>

                            <Text style={styles.stepperQty}>{item.quantity}</Text>

                            <Pressable
                              style={({ pressed }) => [
                                styles.stepperButton,
                                !addBlocked &&
                                  pressed &&
                                  styles.stepperButtonPressed,
                              ]}
                              onPress={() =>
                                handleUpdateItemQty(item.id, item.quantity + 1)
                              }
                              disabled={addBlocked}
                              accessibilityRole="button"
                              accessibilityLabel={`Tambah ${item.productName}`}
                            >
                              <Ionicons
                                name="add"
                                size={Sizes.iconInline}
                                color={addBlocked ? colors.abu : colors.tintaInk}
                              />
                            </Pressable>
                          </View>

                          <View style={styles.detailExtraActions}>
                            {(!isFree || canRestorePrice) && (
                              <Pressable
                                style={({ pressed }) => [
                                  isFree
                                    ? styles.restorePriceButton
                                    : styles.freeActionButton,
                                  pressed && styles.pressedSurface,
                                ]}
                                onPress={() => handlePressFreeAction(item)}
                                accessibilityRole="button"
                                accessibilityLabel={
                                  isFree
                                    ? `Kembalikan harga normal ${item.productName}`
                                    : `Gratis-kan ${item.productName}`
                                }
                              >
                                <Ionicons
                                  name={
                                    isFree ? 'pricetag-outline' : 'gift-outline'
                                  }
                                  size={Sizes.iconBadge}
                                  color={
                                    isFree ? colors.tintaInk : colors.lunasInk
                                  }
                                />
                                <Text
                                  style={
                                    isFree
                                      ? styles.restorePriceText
                                      : styles.freeActionText
                                  }
                                >
                                  {isFree ? 'Normal' : 'Gratis'}
                                </Text>
                              </Pressable>
                            )}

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
                                color={colors.batalInk}
                              />
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    );
                  })}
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

      <TablePickerModal
        visible={tablePickerOpen}
        currentOrderId={order.id > 0 ? order.id : null}
        selectedTable={order.tableNumber}
        onSelect={handleSelectTable}
        onClose={() => setTablePickerOpen(false)}
      />

      <MergeOrderModal
        visible={mergePickerOpen}
        currentOrderId={order.id > 0 ? order.id : null}
        currentOrderLabel={orderTitle}
        onSelectSource={(source) => setPendingMergeSource(source)}
        onClose={() => setMergePickerOpen(false)}
      />

      <ConfirmDialog
        visible={pendingMergeSource !== null}
        title="Gabung pesanan?"
        message={
          pendingMergeSource
            ? `Semua item dari ${
                pendingMergeSource.tableNumber !== null
                  ? `Meja ${pendingMergeSource.tableNumber}`
                  : `Tanpa Meja #${pendingMergeSource.orderId}`
              } (${formatRupiah(pendingMergeSource.total)}) dipindahkan ke ${orderTitle}.`
            : ''
        }
        confirmLabel="Gabung"
        cancelLabel="Batal"
        loading={merging}
        onCancel={() => setPendingMergeSource(null)}
        onConfirm={() => void handleConfirmMerge()}
      />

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

      <FreeQuantityModal
        visible={freeModalTarget !== null}
        mode={freeModalTarget?.mode ?? 'free'}
        productName={freeModalTarget?.item.productName ?? ''}
        maxQuantity={freeModalTarget?.item.quantity ?? 1}
        priceLabel={freeModalTarget?.priceLabel}
        onConfirm={(qty) => {
          if (freeModalTarget) {
            handleRepriceItem(
              freeModalTarget.item.id,
              freeModalTarget.mode,
              qty
            );
          }
        }}
        onClose={() => setFreeModalTarget(null)}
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
    flex: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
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
      backgroundColor: colors.surfacePressed,
    },
    tableSelectorButton: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      paddingHorizontal: Spacing.xs,
      justifyContent: 'center',
      gap: Spacing.xs,
    },
    tableSelectorTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    headerSubtitle: {
      ...Typography.label,
      color: colors.abu,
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
      color: colors.batalInk,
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
      paddingHorizontal: Spacing.md,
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
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.batalInk,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.sm,
      gap: Spacing.sm,
    },
    errorBannerText: {
      ...Typography.label,
      color: colors.batalInk,
      flex: 1,
    },
    filterBar: {
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.sm,
      gap: Spacing.sm,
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
    frequentSection: {
      marginBottom: Spacing.md,
      gap: Spacing.sm,
    },
    frequentHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    frequentTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    frequentTitle: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    frequentHint: {
      ...Typography.caption,
      color: colors.abu,
    },
    frequentGrid: {
      gap: Spacing.sm,
    },
    frequentRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    frequentCellSpacer: {
      flex: 1,
    },
    frequentTile: {
      flex: 1,
      minHeight: Sizes.cardRowMinHeight,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      justifyContent: 'space-between',
      gap: Spacing.xs,
    },
    frequentTileSelected: {
      borderColor: colors.kopiBorder,
      borderWidth: Sizes.secondaryBorderWidth,
    },
    frequentTileDisabled: {
      opacity: 0.6,
    },
    frequentTileTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.xs,
    },
    frequentTileName: {
      ...Typography.labelBold,
      color: colors.arang,
      flex: 1,
    },
    frequentQtyBadge: {
      backgroundColor: colors.kopi,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
      flexShrink: 0,
    },
    frequentQtyText: {
      ...Typography.caption,
      fontFamily: FontFamily.bold,
      color: colors.onKopi,
      fontVariant: ['tabular-nums'],
    },
    frequentTileBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.xs,
    },
    frequentTilePrice: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    frequentHabisText: {
      ...Typography.caption,
      fontFamily: FontFamily.bold,
      color: colors.batalInk,
    },
    frequentLowStockText: {
      ...Typography.caption,
      fontFamily: FontFamily.bold,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    allMenuLabel: {
      ...Typography.labelBold,
      color: colors.abu,
      marginTop: Spacing.xs,
    },
    separator: {
      height: Spacing.sm,
    },
    productRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.rowMinHeight,
      overflow: 'hidden',
    },
    productRowSelected: {
      borderColor: colors.kopiBorder,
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
      color: colors.arang,
    },
    productSubRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    productPrice: {
      ...Typography.labelBold,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    textMuted: {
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
    lowStockBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.kopi,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
      gap: Spacing.xs,
    },
    lowStockText: {
      ...Typography.labelBold,
      color: colors.onKopi,
      fontVariant: ['tabular-nums'],
    },
    stockLabel: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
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
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stepperButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    stepperQty: {
      ...Typography.bodyBold,
      color: colors.arang,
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
      color: colors.abu,
      textAlign: 'center',
    },
    detailContent: {
      padding: Spacing.lg,
      gap: Spacing.lg,
    },
    noteCard: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.sm,
    },
    noteLabel: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    noteInput: {
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      ...Typography.body,
      color: colors.arang,
    },
    tableAssignButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      gap: Spacing.sm,
    },
    tableAssignValue: {
      ...Typography.bodyBold,
      color: colors.arang,
      flex: 1,
    },
    tableAssignAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      flexShrink: 0,
    },
    tableAssignActionText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    mergeButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.tintaInk,
      borderRadius: Radius.button,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    mergeButtonText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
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
      color: colors.arang,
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
      color: colors.tintaInk,
    },
    emptyOrderCard: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.xl,
      alignItems: 'center',
      gap: Spacing.md,
    },
    detailItemsList: {
      gap: Spacing.sm,
    },
    detailItemRow: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.md,
      paddingLeft: Spacing.lg,
      gap: Spacing.md,
    },
    detailItemRowFree: {
      borderColor: colors.lunasInk,
    },
    detailItemInfo: {
      gap: Spacing.xs,
    },
    detailTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: Spacing.xs,
    },
    freeBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.lunas,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
      gap: Spacing.xs,
    },
    freeBadgeText: {
      ...Typography.labelBold,
      color: colors.onSolid,
    },
    detailItemPrice: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    detailItemSubtotal: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    detailControls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    detailExtraActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    freeActionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.lunasInk,
      gap: Spacing.xs,
    },
    freeActionText: {
      ...Typography.labelBold,
      color: colors.lunasInk,
    },
    restorePriceButton: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.tintaInk,
      gap: Spacing.xs,
    },
    restorePriceText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    removeItemButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    bottomBar: {
      backgroundColor: colors.putih,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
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
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    bottomTotalValue: {
      ...Typography.screenTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    detailTotalLabel: {
      ...Typography.sectionTitle,
      color: colors.abu,
    },
    detailTotalValue: {
      ...Typography.totalLarge,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    primaryButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.xl,
    },
    compactButton: {
      alignSelf: 'center',
    },
    primaryButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    primaryButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    secondaryButton: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      justifyContent: 'center',
      alignItems: 'center',
    },
    secondaryButtonText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    detailActionButtons: {
      gap: Spacing.sm,
    },
    payDisabledButton: {
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
    },
    payDisabledText: {
      color: colors.abu,
    },
    disabledButton: {
      opacity: 0.6,
    },
  });
