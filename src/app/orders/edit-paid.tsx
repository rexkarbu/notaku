import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FreeQuantityModal } from '@/components/FreeQuantityModal';
import { TablePickerModal } from '@/components/TablePickerModal';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { getOrderById, listProducts, updatePaidOrder } from '@/repositories';
import type {
  OrderWithItems,
  PaymentMethod,
  Product,
  UpdatePaidOrderItemInput,
} from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import {
  formatRupiah,
  formatThousands,
  parseRupiahInput,
} from '@/utils/format';
import { triggerLightHaptic } from '@/utils/haptics';

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000] as const;

interface EditableItem extends UpdatePaidOrderItemInput {
  key: string;
  restorePrice: number | null;
}

function makeLineKey(
  productId: number | null,
  productName: string,
  unitPrice: number
): string {
  return `${productId ?? 'custom'}:${productName}:${unitPrice}`;
}

export default function EditPaidOrderScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);
  const { id } = useLocalSearchParams<{ id?: string }>();

  const orderId = useMemo(() => {
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const [order, setOrder] = useState<OrderWithItems | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tableNumber, setTableNumber] = useState<number | null>(null);
  const [noteText, setNoteText] = useState('');
  const [items, setItems] = useState<EditableItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashText, setCashText] = useState('');

  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');
  const [freeModalTarget, setFreeModalTarget] = useState<{
    item: EditableItem;
    mode: 'free' | 'restore';
    priceLabel?: string;
  } | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (orderId === null) {
      setLoadError('Pesanan tidak valid.');
      setLoading(false);
      return;
    }

    setLoadError(null);
    try {
      const [loadedOrder, allProducts] = await Promise.all([
        getOrderById(db, orderId),
        listProducts(db),
      ]);

      if (!loadedOrder) {
        setLoadError('Pesanan tidak ditemukan.');
        return;
      }
      if (loadedOrder.status !== 'paid') {
        setLoadError('Hanya pesanan selesai yang dapat diedit di halaman ini.');
        return;
      }

      const catalogPriceById = new Map(
        allProducts.map((product) => [product.id, product.price])
      );

      setOrder(loadedOrder);
      setProducts(allProducts);
      setTableNumber(loadedOrder.tableNumber);
      setNoteText(loadedOrder.note ?? '');
      setItems(
        loadedOrder.items.map((item) => ({
          key: makeLineKey(item.productId, item.productName, item.unitPrice),
          productId: item.productId,
          productName: item.productName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          restorePrice:
            item.unitPrice > 0
              ? item.unitPrice
              : item.productId !== null
                ? (catalogPriceById.get(item.productId) ?? null)
                : null,
        }))
      );
      const method: PaymentMethod =
        loadedOrder.paymentMethod === 'qris' ? 'qris' : 'cash';
      setPaymentMethod(method);
      setCashText(
        formatThousands(loadedOrder.cashReceived ?? loadedOrder.total)
      );
    } catch {
      setLoadError('Gagal memuat data pesanan selesai. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db, orderId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const computedTotal = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [items]
  );

  const totalItemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const itemQtyByProductId = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of items) {
      if (item.productId !== null) {
        map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
      }
    }
    return map;
  }, [items]);

  const initialQtyByProductId = useMemo(() => {
    const map = new Map<number, number>();
    if (!order) {
      return map;
    }
    for (const item of order.items) {
      if (item.productId !== null) {
        map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
      }
    }
    return map;
  }, [order]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );

  const getRemainingStockForProduct = useCallback(
    (productId: number | null): number | null => {
      if (productId === null) {
        return null;
      }
      const catalog = productById.get(productId);
      if (!catalog) {
        return null;
      }
      const initialQty = initialQtyByProductId.get(productId) ?? 0;
      const currentQty = itemQtyByProductId.get(productId) ?? 0;
      return catalog.stock + initialQty - currentQty;
    },
    [initialQtyByProductId, itemQtyByProductId, productById]
  );

  const filteredProducts = useMemo(() => {
    const available = products.filter((product) => product.isAvailable);
    const q = menuQuery.trim().toLowerCase();
    if (!q) {
      return available;
    }
    return available.filter(
      (product) =>
        product.name.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q)
    );
  }, [menuQuery, products]);

  const cashReceived = useMemo(() => parseRupiahInput(cashText), [cashText]);

  const difference =
    cashReceived === null ? null : cashReceived - computedTotal;
  const isInsufficient =
    paymentMethod === 'cash' && difference !== null && difference < 0;
  const isSufficient =
    paymentMethod === 'cash' &&
    items.length > 0 &&
    difference !== null &&
    difference >= 0;

  const canSave =
    order !== null &&
    items.length > 0 &&
    !saving &&
    (paymentMethod === 'qris' ||
      (cashReceived !== null && cashReceived >= computedTotal));

  const handleAdjustQuantity = (lineKey: string, delta: number) => {
    setSubmitError(null);
    const targetLine = items.find((line) => line.key === lineKey);
    if (!targetLine) {
      return;
    }
    if (delta > 0) {
      const remaining = getRemainingStockForProduct(targetLine.productId);
      if (remaining !== null && remaining < delta) {
        setSubmitError(`Stok ${targetLine.productName} sudah habis.`);
        return;
      }
    }
    setItems((prev) =>
      prev.flatMap((line) => {
        if (line.key !== lineKey) {
          return [line];
        }
        const nextQty = line.quantity + delta;
        if (nextQty <= 0) {
          return [];
        }
        return [{ ...line, quantity: nextQty }];
      })
    );
  };

  const handleAddProduct = (product: Product) => {
    const remaining = getRemainingStockForProduct(product.id);
    if (remaining !== null && remaining <= 0) {
      setSubmitError(`Stok ${product.name} sudah habis.`);
      return;
    }
    setSubmitError(null);
    const key = makeLineKey(product.id, product.name, product.price);
    setItems((prev) => {
      const existing = prev.find((line) => line.key === key);
      if (existing) {
        return prev.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + 1 } : line
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          productName: product.name,
          unitPrice: product.price,
          quantity: 1,
          restorePrice: product.price,
        },
      ];
    });
  };

  const handleRepriceLine = (
    lineKey: string,
    repriceMode: 'free' | 'restore',
    moveQuantity: number
  ) => {
    setSubmitError(null);
    void triggerLightHaptic();
    setItems((prev) => {
      const source = prev.find((line) => line.key === lineKey);
      if (!source) {
        return prev;
      }
      const nextPrice =
        repriceMode === 'free' ? 0 : source.restorePrice;
      if (nextPrice === null || nextPrice === source.unitPrice) {
        return prev;
      }

      const qty = Math.min(Math.max(1, moveQuantity), source.quantity);
      const targetKey = makeLineKey(
        source.productId,
        source.productName,
        nextPrice
      );
      const savedRestorePrice =
        source.unitPrice > 0 ? source.unitPrice : source.restorePrice;

      const remaining = prev.flatMap((line) => {
        if (line.key !== lineKey) {
          return [line];
        }
        const leftQty = line.quantity - qty;
        if (leftQty <= 0) {
          return [];
        }
        return [{ ...line, quantity: leftQty }];
      });

      const existingTarget = remaining.find((line) => line.key === targetKey);
      if (existingTarget) {
        return remaining.map((line) =>
          line.key === targetKey
            ? {
                ...line,
                quantity: line.quantity + qty,
                restorePrice: line.restorePrice ?? savedRestorePrice,
              }
            : line
        );
      }

      return [
        ...remaining,
        {
          key: targetKey,
          productId: source.productId,
          productName: source.productName,
          unitPrice: nextPrice,
          quantity: qty,
          restorePrice: savedRestorePrice,
        },
      ];
    });
  };

  const handleSelectMethod = (nextMethod: PaymentMethod) => {
    setSubmitError(null);
    setPaymentMethod(nextMethod);
    if (nextMethod === 'cash' && parseRupiahInput(cashText) === null) {
      setCashText(formatThousands(computedTotal));
    }
  };

  const handleCashChange = (raw: string) => {
    setSubmitError(null);
    const parsed = parseRupiahInput(raw);
    setCashText(parsed === null ? '' : formatThousands(parsed));
  };

  const handleSave = async () => {
    if (!order || saving) {
      return;
    }
    if (items.length === 0) {
      setSubmitError('Pesanan harus memiliki minimal 1 item.');
      return;
    }
    if (
      paymentMethod === 'cash' &&
      (cashReceived === null || cashReceived < computedTotal)
    ) {
      setSubmitError('Uang diterima harus lebih besar atau sama dengan total.');
      return;
    }

    setSaving(true);
    setSubmitError(null);
    try {
      await updatePaidOrder(db, order.id, {
        tableNumber,
        note: noteText,
        paymentMethod,
        cashReceived:
          paymentMethod === 'cash' ? (cashReceived ?? computedTotal) : computedTotal,
        items: items.map(({ productId, productName, unitPrice, quantity }) => ({
          productId,
          productName,
          unitPrice,
          quantity,
        })),
      });
      await triggerLightHaptic();
      setFlashMessage('Perubahan pesanan disimpan');
      router.back();
    } catch (err) {
      setSubmitError(
        formatFriendlyError(err, 'Gagal menyimpan perubahan pesanan. Coba lagi.')
      );
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke struk"
          >
            <Ionicons
              name="arrow-back"
              size={Sizes.iconButton}
              color={colors.tintaInk}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Edit pesanan selesai</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Memuat data pesanan...</Text>
        </View>
      </View>
    );
  }

  if (loadError || !order) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke struk"
          >
            <Ionicons
              name="arrow-back"
              size={Sizes.iconButton}
              color={colors.tintaInk}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Edit pesanan selesai</Text>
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
            style={styles.retryButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Text style={styles.retryButtonText}>Kembali</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const targetLabel =
    tableNumber !== null ? `Meja ${tableNumber}` : 'Bawa Pulang';

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={() => router.back()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Kembali ke struk"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={colors.tintaInk}
          />
        </Pressable>
        <Text style={styles.headerTitle}>Edit pesanan selesai</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.infoBanner}>
          <Ionicons
            name="create-outline"
            size={Sizes.iconInline}
            color={colors.onKopi}
          />
          <Text style={styles.infoBannerText}>
            Setelah disimpan, pesanan ini akan ditandai Diedit pada struk dan
            laporan.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Tujuan pesanan</Text>
            <Pressable
              style={({ pressed }) => [
                styles.selectorButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => setTablePickerOpen(true)}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={`Ubah tujuan pesanan, saat ini ${targetLabel}`}
            >
              <View style={styles.selectorLeft}>
                <Ionicons
                  name={
                    tableNumber !== null
                      ? 'restaurant-outline'
                      : 'bag-handle-outline'
                  }
                  size={Sizes.iconInline}
                  color={colors.tintaInk}
                />
                <Text style={styles.selectorText}>{targetLabel}</Text>
              </View>
              <Text style={styles.selectorAction}>Ubah</Text>
            </Pressable>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Catatan (opsional)</Text>
            <TextInput
              style={styles.noteInput}
              value={noteText}
              onChangeText={(text) => {
                setSubmitError(null);
                setNoteText(text);
              }}
              placeholder="Contoh: Pak Joko, tidak pakai es"
              placeholderTextColor={colors.abu}
              maxLength={80}
              editable={!saving}
              accessibilityLabel="Catatan pesanan"
            />
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              Item pesanan ({totalItemCount})
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.addMenuButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => {
                setMenuQuery('');
                setAddMenuOpen(true);
              }}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Tambah menu ke pesanan"
            >
              <Ionicons
                name="add"
                size={Sizes.iconInline}
                color={colors.tintaInk}
              />
              <Text style={styles.addMenuButtonText}>Tambah Menu</Text>
            </Pressable>
          </View>

          {items.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons
                name="alert-circle-outline"
                size={Sizes.iconInline}
                color={colors.batalInk}
              />
              <Text style={styles.emptyWarningText}>
                Belum ada item. Tambahkan minimal 1 menu untuk menyimpan, atau
                kembali ke struk jika ingin menghapus pesanan.
              </Text>
            </View>
          ) : (
            <View style={styles.cardList}>
              {items.map((item) => {
                const isFree = item.unitPrice === 0;
                const canRestorePrice = isFree && item.restorePrice !== null;

                return (
                  <View key={item.key} style={styles.itemRow}>
                    <View style={styles.itemTopRow}>
                      <View style={styles.itemMain}>
                        <View style={styles.itemTitleRow}>
                          <Text style={styles.itemName}>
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
                        <Text style={styles.itemSub}>
                          {isFree
                            ? `Gratis · ${item.quantity} item = Rp 0`
                            : `${formatRupiah(item.unitPrice)} x ${item.quantity} = ${formatRupiah(item.unitPrice * item.quantity)}`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.itemActionsRow}>
                      {(!isFree || canRestorePrice) ? (
                        <Pressable
                          style={({ pressed }) => [
                            isFree
                              ? styles.restorePriceButton
                              : styles.freeActionButton,
                            pressed && styles.pressedSurface,
                          ]}
                          onPress={() => {
                            if (isFree) {
                              if (item.quantity === 1) {
                                handleRepriceLine(item.key, 'restore', 1);
                                return;
                              }
                              setFreeModalTarget({
                                item,
                                mode: 'restore',
                                priceLabel: formatRupiah(item.restorePrice ?? 0),
                              });
                              return;
                            }
                            if (item.quantity === 1) {
                              handleRepriceLine(item.key, 'free', 1);
                              return;
                            }
                            setFreeModalTarget({
                              item,
                              mode: 'free',
                              priceLabel: formatRupiah(item.unitPrice),
                            });
                          }}
                          disabled={saving}
                          accessibilityRole="button"
                          accessibilityLabel={
                            isFree
                              ? `Kembalikan harga normal ${item.productName}`
                              : `Gratis-kan ${item.productName}`
                          }
                        >
                          <Ionicons
                            name={isFree ? 'pricetag-outline' : 'gift-outline'}
                            size={Sizes.iconBadge}
                            color={isFree ? colors.tintaInk : colors.lunasInk}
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
                      ) : (
                        <View />
                      )}

                      <View style={styles.stepper}>
                        <Pressable
                          style={({ pressed }) => [
                            styles.stepperButton,
                            pressed && styles.pressedSurface,
                          ]}
                          onPress={() => handleAdjustQuantity(item.key, -1)}
                          disabled={saving}
                          hitSlop={Sizes.hitSlop}
                          accessibilityRole="button"
                          accessibilityLabel={
                            item.quantity === 1
                              ? `Hapus ${item.productName}`
                              : `Kurangi jumlah ${item.productName}`
                          }
                        >
                          <Ionicons
                            name={
                              item.quantity === 1 ? 'trash-outline' : 'remove'
                            }
                            size={Sizes.iconInline}
                            color={
                              item.quantity === 1
                                ? colors.batalInk
                                : colors.tintaInk
                            }
                          />
                        </Pressable>

                        <Text style={styles.stepperQty}>{item.quantity}</Text>

                        <Pressable
                          style={({ pressed }) => [
                            styles.stepperButton,
                            pressed && styles.pressedSurface,
                          ]}
                          onPress={() => handleAdjustQuantity(item.key, 1)}
                          disabled={saving}
                          hitSlop={Sizes.hitSlop}
                          accessibilityRole="button"
                          accessibilityLabel={`Tambah jumlah ${item.productName}`}
                        >
                          <Ionicons
                            name="add"
                            size={Sizes.iconInline}
                            color={colors.tintaInk}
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

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Total pesanan</Text>
          <Text style={styles.totalAmount}>{formatRupiah(computedTotal)}</Text>
          {computedTotal !== order.total && (
            <Text style={styles.cardHint}>
              Total sebelumnya: {formatRupiah(order.total)}
            </Text>
          )}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Metode bayar</Text>
          <View style={styles.methodRow}>
            <Pressable
              style={({ pressed }) => [
                styles.methodChip,
                paymentMethod === 'cash' && styles.methodChipActive,
                paymentMethod !== 'cash' && pressed && styles.pressedSurface,
              ]}
              onPress={() => handleSelectMethod('cash')}
              disabled={saving}
              accessibilityRole="button"
              accessibilityState={{ selected: paymentMethod === 'cash' }}
              accessibilityLabel="Metode bayar Tunai"
            >
              <Ionicons
                name="cash-outline"
                size={Sizes.iconInline}
                color={
                  paymentMethod === 'cash' ? colors.onSolid : colors.tintaInk
                }
              />
              <Text
                style={[
                  styles.methodChipText,
                  paymentMethod === 'cash' && styles.methodChipTextActive,
                ]}
              >
                Tunai
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.methodChip,
                paymentMethod === 'qris' && styles.methodChipActive,
                paymentMethod !== 'qris' && pressed && styles.pressedSurface,
              ]}
              onPress={() => handleSelectMethod('qris')}
              disabled={saving}
              accessibilityRole="button"
              accessibilityState={{ selected: paymentMethod === 'qris' }}
              accessibilityLabel="Metode bayar QRIS"
            >
              <Ionicons
                name="qr-code-outline"
                size={Sizes.iconInline}
                color={
                  paymentMethod === 'qris' ? colors.onSolid : colors.tintaInk
                }
              />
              <Text
                style={[
                  styles.methodChipText,
                  paymentMethod === 'qris' && styles.methodChipTextActive,
                ]}
              >
                QRIS
              </Text>
            </Pressable>
          </View>
        </View>

        {paymentMethod === 'cash' ? (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Uang diterima</Text>
              <View style={styles.cashInputWrap}>
                <Text style={styles.currencyPrefix}>Rp</Text>
                <TextInput
                  style={styles.cashInput}
                  value={cashText}
                  onChangeText={handleCashChange}
                  placeholder="0"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  maxLength={12}
                  editable={!saving}
                  accessibilityLabel="Nominal uang diterima dalam rupiah"
                />
                {cashText.length > 0 && (
                  <Pressable
                    style={styles.clearButton}
                    onPress={() => handleCashChange('')}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityLabel="Hapus nominal uang diterima"
                  >
                    <Ionicons
                      name="close"
                      size={Sizes.iconInline}
                      color={colors.abu}
                    />
                  </Pressable>
                )}
              </View>

              <View style={styles.quickGrid}>
                <Pressable
                  style={[
                    styles.quickChip,
                    cashReceived === computedTotal &&
                      items.length > 0 &&
                      styles.quickChipActive,
                  ]}
                  onPress={() => {
                    setSubmitError(null);
                    setCashText(formatThousands(computedTotal));
                  }}
                  disabled={saving || items.length === 0}
                  hitSlop={Sizes.hitSlop}
                  accessibilityRole="button"
                  accessibilityLabel={`Uang Pas ${formatRupiah(computedTotal)}`}
                >
                  <Text
                    style={[
                      styles.quickChipText,
                      cashReceived === computedTotal &&
                        items.length > 0 &&
                        styles.quickChipTextActive,
                    ]}
                  >
                    Uang Pas
                  </Text>
                </Pressable>

                {QUICK_AMOUNTS.map((amount) => {
                  const active =
                    cashReceived === amount && amount !== computedTotal;
                  return (
                    <Pressable
                      key={amount}
                      style={[
                        styles.quickChip,
                        active && styles.quickChipActive,
                      ]}
                      onPress={() => {
                        setSubmitError(null);
                        setCashText(formatThousands(amount));
                      }}
                      disabled={saving}
                      hitSlop={Sizes.hitSlop}
                      accessibilityRole="button"
                      accessibilityLabel={`Nominal ${formatRupiah(amount)}`}
                    >
                      <Text
                        style={[
                          styles.quickChipText,
                          active && styles.quickChipTextActive,
                        ]}
                      >
                        {`${amount / 1000}rb`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[
                styles.card,
                isInsufficient && styles.cardInsufficient,
                isSufficient && styles.cardSufficient,
              ]}
            >
              <Text style={styles.cardLabel}>
                {isInsufficient ? 'Kurang bayar' : 'Kembalian'}
              </Text>
              <Text
                style={[
                  styles.changeAmount,
                  isInsufficient && styles.changeInsufficient,
                  isSufficient && styles.changeSufficient,
                ]}
              >
                {difference === null
                  ? 'Rp 0'
                  : isInsufficient
                    ? formatRupiah(Math.abs(difference))
                    : formatRupiah(difference)}
              </Text>
              {difference === null && (
                <Text style={styles.cardHint}>
                  Masukkan atau pilih nominal uang diterima.
                </Text>
              )}
              {isInsufficient && (
                <Text style={styles.errorHint}>
                  Uang diterima masih kurang dari total pesanan.
                </Text>
              )}
            </View>
          </>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Pembayaran QRIS</Text>
            <Text style={styles.qrisAmount}>{formatRupiah(computedTotal)}</Text>
            <Text style={styles.cardHint}>
              Nominal QRIS otomatis sesuai total pesanan tanpa uang kembalian.
            </Text>
          </View>
        )}

        {submitError && (
          <View style={styles.errorBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={Sizes.iconInline}
              color={colors.batalInk}
            />
            <Text style={styles.errorBannerText}>{submitError}</Text>
          </View>
        )}
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, Spacing.md) },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            !canSave && styles.primaryButtonDisabled,
            canSave && pressed && styles.primaryButtonPressed,
          ]}
          onPress={() => void handleSave()}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
          accessibilityLabel="Simpan perubahan pesanan"
        >
          {saving ? (
            <ActivityIndicator size="small" color={colors.onSolid} />
          ) : (
            <Ionicons
              name="checkmark-circle-outline"
              size={Sizes.iconInline}
              color={colors.onSolid}
            />
          )}
          <Text style={styles.primaryButtonText}>
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </Text>
        </Pressable>
      </View>

      <TablePickerModal
        visible={tablePickerOpen}
        currentOrderId={order.id}
        selectedTable={tableNumber}
        allowOccupiedTables
        onSelect={(nextTable) => {
          setSubmitError(null);
          setTableNumber(nextTable);
        }}
        onClose={() => setTablePickerOpen(false)}
      />

      <Modal
        visible={addMenuOpen}
        transparent
        animationType="none"
        onRequestClose={() => setAddMenuOpen(false)}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setAddMenuOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Tutup daftar menu"
        >
          <Pressable
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, Spacing.lg) },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Tambah menu ke pesanan</Text>
              <Pressable
                style={({ pressed }) => [
                  styles.sheetDoneButton,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => setAddMenuOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Selesai memilih menu"
              >
                <Text style={styles.sheetDoneText}>Selesai</Text>
              </Pressable>
            </View>

            <View style={styles.searchWrap}>
              <Ionicons
                name="search-outline"
                size={Sizes.iconInline}
                color={colors.abu}
              />
              <TextInput
                style={styles.searchInput}
                value={menuQuery}
                onChangeText={setMenuQuery}
                placeholder="Cari nama menu atau kategori..."
                placeholderTextColor={colors.abu}
                accessibilityLabel="Cari menu"
              />
              {menuQuery.length > 0 && (
                <Pressable
                  style={styles.clearButton}
                  onPress={() => setMenuQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Bersihkan pencarian menu"
                >
                  <Ionicons
                    name="close"
                    size={Sizes.iconInline}
                    color={colors.abu}
                  />
                </Pressable>
              )}
            </View>

            {filteredProducts.length === 0 ? (
              <View style={styles.modalEmptyState}>
                <Text style={styles.stateText}>Menu tidak ditemukan.</Text>
              </View>
            ) : (
              <ScrollView
                style={styles.menuListScroll}
                contentContainerStyle={styles.menuListContent}
                keyboardShouldPersistTaps="handled"
              >
                {filteredProducts.map((product) => {
                  const qtyInOrder = itemQtyByProductId.get(product.id) ?? 0;
                  const remainingStock = getRemainingStockForProduct(product.id) ?? 0;
                  const outOfStock = remainingStock <= 0;

                  return (
                    <Pressable
                      key={product.id}
                      style={({ pressed }) => [
                        styles.menuPickerRow,
                        !outOfStock && pressed && styles.pressedSurface,
                      ]}
                      onPress={() => handleAddProduct(product)}
                      disabled={outOfStock}
                      accessibilityRole="button"
                      accessibilityLabel={
                        outOfStock
                          ? `${product.name}, stok habis`
                          : `Tambah ${product.name}, ${formatRupiah(product.price)}, sisa stok ${remainingStock}`
                      }
                    >
                      <View style={styles.menuPickerMain}>
                        <Text style={styles.itemName}>{product.name}</Text>
                        <Text style={styles.itemSub}>
                          {product.category} · {formatRupiah(product.price)} ·{' '}
                          {outOfStock ? 'Stok habis' : `Sisa ${remainingStock}`}
                        </Text>
                      </View>
                      <View style={styles.menuPickerRight}>
                        {qtyInOrder > 0 && (
                          <View style={styles.qtyBadge}>
                            <Text style={styles.qtyBadgeText}>
                              {qtyInOrder}x
                            </Text>
                          </View>
                        )}
                        <Ionicons
                          name="add-circle-outline"
                          size={Sizes.iconButton}
                          color={outOfStock ? colors.abu : colors.tintaInk}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <FreeQuantityModal
        visible={freeModalTarget !== null}
        mode={freeModalTarget?.mode ?? 'free'}
        productName={freeModalTarget?.item.productName ?? ''}
        maxQuantity={freeModalTarget?.item.quantity ?? 1}
        priceLabel={freeModalTarget?.priceLabel}
        onConfirm={(qty) => {
          if (freeModalTarget) {
            handleRepriceLine(
              freeModalTarget.item.key,
              freeModalTarget.mode,
              qty
            );
          }
        }}
        onClose={() => setFreeModalTarget(null)}
      />
    </KeyboardAvoidingView>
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
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.md,
      gap: Spacing.sm,
    },
    backButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: -Spacing.sm,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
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
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    retryButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    scrollContent: {
      padding: Spacing.lg,
      gap: Spacing.lg,
    },
    infoBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.kopi,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.kopiBorder,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    infoBannerText: {
      ...Typography.label,
      color: colors.onKopi,
      flex: 1,
    },
    card: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    cardInsufficient: {
      borderColor: colors.batalInk,
    },
    cardSufficient: {
      borderColor: colors.lunasInk,
    },
    fieldGroup: {
      gap: Spacing.sm,
    },
    fieldLabel: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    selectorButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    selectorLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      flex: 1,
    },
    selectorText: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    selectorAction: {
      ...Typography.labelBold,
      color: colors.tintaInk,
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
    section: {
      gap: Spacing.sm,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    sectionTitle: {
      ...Typography.sectionTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    addMenuButton: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      gap: Spacing.xs,
    },
    addMenuButtonText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    emptyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batalInk,
      padding: Spacing.lg,
      gap: Spacing.sm,
    },
    emptyWarningText: {
      ...Typography.body,
      color: colors.batalInk,
      flex: 1,
    },
    cardList: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      overflow: 'hidden',
    },
    itemRow: {
      minHeight: Sizes.cardRowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      gap: Spacing.sm,
    },
    itemTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    itemMain: {
      flex: 1,
      gap: Spacing.xs,
    },
    itemTitleRow: {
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
    itemActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    freeActionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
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
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.tintaInk,
      gap: Spacing.xs,
    },
    restorePriceText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    itemName: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    itemSub: {
      ...Typography.label,
      color: colors.abu,
    },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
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
    stepperQty: {
      ...Typography.bodyBold,
      color: colors.arang,
      minWidth: Sizes.stepperQtyMinWidth,
      textAlign: 'center',
    },
    cardLabel: {
      ...Typography.labelBold,
      color: colors.abu,
    },
    totalAmount: {
      ...Typography.totalLarge,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    qrisAmount: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    cardHint: {
      ...Typography.label,
      color: colors.abu,
    },
    methodRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    methodChip: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      gap: Spacing.sm,
      paddingHorizontal: Spacing.md,
    },
    methodChipActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    methodChipText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    methodChipTextActive: {
      color: colors.onSolid,
    },
    cashInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.rowMinHeight,
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    currencyPrefix: {
      ...Typography.screenTitle,
      color: colors.abu,
    },
    cashInput: {
      flex: 1,
      ...Typography.screenTitle,
      color: colors.arang,
      paddingVertical: Spacing.sm,
      fontVariant: ['tabular-nums'],
    },
    clearButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: -Spacing.sm,
    },
    quickGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    quickChip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    quickChipActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    quickChipText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    quickChipTextActive: {
      color: colors.onSolid,
    },
    changeAmount: {
      ...Typography.screenTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    changeInsufficient: {
      color: colors.batalInk,
    },
    changeSufficient: {
      color: colors.lunasInk,
    },
    errorHint: {
      ...Typography.label,
      color: colors.batalInk,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batalInk,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    errorBannerText: {
      ...Typography.label,
      color: colors.batalInk,
      flex: 1,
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
      gap: Spacing.sm,
      paddingHorizontal: Spacing.lg,
    },
    primaryButtonDisabled: {
      opacity: 0.45,
    },
    primaryButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    primaryButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'flex-end',
    },
    sheetCard: {
      maxHeight: '82%',
      backgroundColor: colors.putih,
      borderTopLeftRadius: Radius.card,
      borderTopRightRadius: Radius.card,
      borderTopWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.lg,
      gap: Spacing.md,
      ...shadow.floating,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    sheetTitle: {
      ...Typography.sectionTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    sheetDoneButton: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    sheetDoneText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    searchInput: {
      flex: 1,
      ...Typography.body,
      color: colors.arang,
      paddingVertical: Spacing.sm,
    },
    modalEmptyState: {
      paddingVertical: Spacing.xl,
      alignItems: 'center',
    },
    menuListScroll: {
      flexGrow: 0,
    },
    menuListContent: {
      paddingBottom: Spacing.sm,
    },
    menuPickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: Sizes.rowMinHeight,
      paddingVertical: Spacing.sm,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      gap: Spacing.sm,
    },
    menuPickerMain: {
      flex: 1,
      gap: Spacing.xs,
    },
    menuPickerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    qtyBadge: {
      backgroundColor: colors.kopi,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
    },
    qtyBadgeText: {
      ...Typography.labelBold,
      color: colors.onKopi,
    },
  });
