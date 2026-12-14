import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createKasbonFromOrder,
  getOrderById,
  payOrder,
  payPartialOrder,
} from '@/repositories';
import type {
  OrderWithItems,
  PaymentMethod,
  SplitBillSelection,
} from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import {
  formatRupiah,
  formatThousands,
  parseRupiahInput,
} from '@/utils/format';
import { triggerLightHaptic } from '@/utils/haptics';

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000] as const;
type PayOption = PaymentMethod | 'kasbon';

export default function PayOrderScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id?: string }>();

  const orderId = useMemo(() => {
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const [order, setOrder] = useState<OrderWithItems | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payMode, setPayMode] = useState<'full' | 'split'>('full');
  const [splitQuantities, setSplitQuantities] = useState<Record<number, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<PayOption>('cash');
  const [cashText, setCashText] = useState('');
  const [kasbonCustomer, setKasbonCustomer] = useState('');
  const [kasbonNote, setKasbonNote] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadOrder = useCallback(async () => {
    if (orderId === null) {
      setLoadError('Pesanan tidak valid.');
      setLoading(false);
      return;
    }

    setLoadError(null);
    try {
      const loaded = await getOrderById(db, orderId);
      if (!loaded) {
        setLoadError('Pesanan tidak ditemukan.');
        return;
      }
      if (loaded.status === 'paid') {
        router.replace({
          pathname: '/orders/receipt',
          params: { id: String(loaded.id) },
        });
        return;
      }
      setOrder(loaded);
    } catch {
      setLoadError('Gagal memuat tagihan pesanan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db, orderId, router]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const cashReceived = useMemo(() => parseRupiahInput(cashText), [cashText]);

  const totalOrderItemCount = useMemo(
    () => (order ? order.items.reduce((sum, item) => sum + item.quantity, 0) : 0),
    [order]
  );

  const canSplit = totalOrderItemCount > 1;

  const splitSummary = useMemo(() => {
    if (!order) {
      return {
        selectedCount: 0,
        splitTotal: 0,
        selectedItems: [] as SplitBillSelection[],
      };
    }

    let selectedCount = 0;
    let splitTotal = 0;
    const selectedItems: SplitBillSelection[] = [];

    for (const item of order.items) {
      const rawQty = splitQuantities[item.id] ?? 0;
      const qty = Math.min(Math.max(0, rawQty), item.quantity);
      if (qty > 0) {
        selectedCount += qty;
        splitTotal += item.unitPrice * qty;
        selectedItems.push({ orderItemId: item.id, quantity: qty });
      }
    }

    return { selectedCount, splitTotal, selectedItems };
  }, [order, splitQuantities]);

  const payableTotal = order
    ? payMode === 'split'
      ? splitSummary.splitTotal
      : order.total
    : 0;

  const handleCashChange = (raw: string) => {
    setSubmitError(null);
    const parsed = parseRupiahInput(raw);
    setCashText(parsed === null ? '' : formatThousands(parsed));
  };

  const applyQuickAmount = (amount: number) => {
    setSubmitError(null);
    setCashText(formatThousands(amount));
  };

  const handleSelectMethod = (nextMethod: PayOption) => {
    setSubmitError(null);
    setPaymentMethod(nextMethod);
  };

  const handleSelectPayMode = (nextMode: 'full' | 'split') => {
    setSubmitError(null);
    setPayMode(nextMode);
    if (nextMode === 'split' && paymentMethod === 'kasbon') {
      setPaymentMethod('cash');
    }
  };

  const handleSetSplitQty = (orderItemId: number, maxQty: number, nextQty: number) => {
    setSubmitError(null);
    const clamped = Math.min(Math.max(0, nextQty), maxQty);
    setSplitQuantities((prev) => ({
      ...prev,
      [orderItemId]: clamped,
    }));
  };

  const handleToggleAllSplit = () => {
    if (!order) {
      return;
    }
    setSubmitError(null);
    const allSelected = splitSummary.selectedCount === totalOrderItemCount;
    if (allSelected) {
      setSplitQuantities({});
      return;
    }
    const allMap: Record<number, number> = {};
    for (const item of order.items) {
      allMap[item.id] = item.quantity;
    }
    setSplitQuantities(allMap);
  };

  const hasValidSelection =
    payMode === 'full' || splitSummary.selectedCount > 0;

  const canConfirm =
    order !== null &&
    order.status === 'active' &&
    order.items.length > 0 &&
    hasValidSelection &&
    !submitting &&
    (paymentMethod === 'qris' ||
      (paymentMethod === 'kasbon' &&
        payMode === 'full' &&
        order.total > 0 &&
        kasbonCustomer.trim().length > 0) ||
      (paymentMethod === 'cash' &&
        cashReceived !== null &&
        cashReceived >= payableTotal));

  const handleConfirmPayment = async () => {
    if (!canConfirm || order === null) {
      return;
    }

    if (paymentMethod === 'cash' && cashReceived === null) {
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      if (paymentMethod === 'kasbon') {
        const created = await createKasbonFromOrder(db, order.id, {
          customerName: kasbonCustomer.trim(),
          note: kasbonNote.trim().length > 0 ? kasbonNote.trim() : null,
        });
        void triggerLightHaptic();
        setFlashMessage(`Dipindah ke Kasbon atas nama ${created.customerName}.`);
        router.replace('/');
        return;
      }

      let paidOrder: OrderWithItems;
      if (payMode === 'split') {
        const result = await payPartialOrder(db, order.id, {
          items: splitSummary.selectedItems,
          paymentMethod,
          cashReceived:
            paymentMethod === 'cash'
              ? (cashReceived ?? payableTotal)
              : undefined,
        });
        paidOrder = result.paidOrder;
      } else {
        paidOrder =
          paymentMethod === 'qris'
            ? await payOrder(db, order.id, { paymentMethod: 'qris' })
            : await payOrder(db, order.id, {
                paymentMethod: 'cash',
                cashReceived: cashReceived ?? order.total,
              });
      }
      void triggerLightHaptic();
      router.replace({
        pathname: '/orders/receipt',
        params: { id: String(paidOrder.id) },
      });
    } catch (err) {
      setSubmitError(
        formatFriendlyError(err, 'Pembayaran belum berhasil. Coba lagi.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const headerTitle = order
    ? order.tableNumber !== null
      ? `Bayar - Meja ${order.tableNumber}`
      : `Bayar - Bawa Pulang #${order.id}`
    : 'Bayar';

  const renderHeader = () => (
    <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
      <Pressable
        style={({ pressed }) => [
          styles.backButton,
          pressed && styles.pressedSurface,
        ]}
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Kembali ke pesanan"
      >
        <Ionicons
          name="arrow-back"
          size={Sizes.iconButton}
          color={colors.tintaInk}
        />
      </Pressable>
      <Text style={styles.headerTitle}>{headerTitle}</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.screen}>
        {renderHeader()}
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Memuat pembayaran...</Text>
        </View>
      </View>
    );
  }

  if (loadError || !order) {
    return (
      <View style={styles.screen}>
        {renderHeader()}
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
              styles.backActionButton,
              pressed && styles.backActionButtonPressed,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Text style={styles.backActionText}>Kembali</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (order.status !== 'active' || order.items.length === 0) {
    return (
      <View style={styles.screen}>
        {renderHeader()}
        <View style={styles.centerState}>
          <Text style={styles.stateText}>
            {order.status === 'cancelled'
              ? 'Pesanan sudah dibatalkan dan tidak dapat dibayar.'
              : 'Pesanan masih kosong. Tambahkan item dulu.'}
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.backActionButton,
              pressed && styles.backActionButtonPressed,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Text style={styles.backActionText}>Kembali</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const isInsufficient =
    hasValidSelection && cashReceived !== null && cashReceived < payableTotal;
  const isSufficient =
    hasValidSelection && cashReceived !== null && cashReceived >= payableTotal;
  const difference =
    cashReceived !== null ? Math.abs(cashReceived - payableTotal) : 0;

  return (
    <View style={styles.screen}>
      {renderHeader()}

      {canSplit && (
        <View style={styles.modeTabs}>
          <Pressable
            style={[
              styles.modeTab,
              payMode === 'full' && styles.modeTabActive,
            ]}
            onPress={() => handleSelectPayMode('full')}
            disabled={submitting}
            accessibilityRole="tab"
            accessibilityState={{ selected: payMode === 'full' }}
          >
            <Text
              style={[
                styles.modeTabText,
                payMode === 'full' && styles.modeTabTextActive,
              ]}
            >
              Bayar Semua
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.modeTab,
              payMode === 'split' && styles.modeTabActive,
            ]}
            onPress={() => handleSelectPayMode('split')}
            disabled={submitting}
            accessibilityRole="tab"
            accessibilityState={{ selected: payMode === 'split' }}
          >
            <Text
              style={[
                styles.modeTabText,
                payMode === 'split' && styles.modeTabTextActive,
              ]}
            >
              Bayar Terpisah
            </Text>
          </Pressable>
        </View>
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {payMode === 'split' && canSplit && (
            <View style={styles.splitCard}>
              <View style={styles.splitHeaderRow}>
                <Text style={styles.fieldLabel}>Pilih item yang dibayar</Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.splitToggleAllButton,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={handleToggleAllSplit}
                  disabled={submitting}
                  accessibilityRole="button"
                  accessibilityLabel={
                    splitSummary.selectedCount === totalOrderItemCount
                      ? 'Kosongkan pilihan item'
                      : 'Pilih semua item'
                  }
                >
                  <Text style={styles.splitToggleAllText}>
                    {splitSummary.selectedCount === totalOrderItemCount
                      ? 'Kosongkan'
                      : 'Pilih Semua'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.splitList}>
                {order.items.map((item) => {
                  const selectedQty = Math.min(
                    splitQuantities[item.id] ?? 0,
                    item.quantity
                  );
                  const active = selectedQty > 0;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.splitItemRow,
                        active && styles.splitItemRowActive,
                      ]}
                    >
                      <Pressable
                        style={({ pressed }) => [
                          styles.splitItemInfo,
                          pressed && styles.pressedSurface,
                        ]}
                        onPress={() =>
                          handleSetSplitQty(
                            item.id,
                            item.quantity,
                            selectedQty === 0 ? item.quantity : 0
                          )
                        }
                        disabled={submitting}
                        accessibilityRole="button"
                        accessibilityLabel={`Pilih ${item.productName}, sisa ${item.quantity}`}
                      >
                        <Text style={styles.splitItemName}>
                          {item.productName}
                        </Text>
                        <Text style={styles.splitItemMeta}>
                          {item.unitPrice === 0
                            ? 'Gratis'
                            : formatRupiah(item.unitPrice)}{' '}
                          · Sisa {item.quantity}
                        </Text>
                      </Pressable>

                      <View style={styles.stepper}>
                        <Pressable
                          style={({ pressed }) => [
                            styles.stepperButton,
                            pressed && styles.pressedSurface,
                            selectedQty === 0 && styles.stepperDisabled,
                          ]}
                          onPress={() =>
                            handleSetSplitQty(
                              item.id,
                              item.quantity,
                              selectedQty - 1
                            )
                          }
                          disabled={submitting || selectedQty === 0}
                          accessibilityRole="button"
                          accessibilityLabel={`Kurangi pilihan ${item.productName}`}
                        >
                          <Ionicons
                            name="remove"
                            size={Sizes.iconInline}
                            color={
                              selectedQty === 0 ? colors.abu : colors.tintaInk
                            }
                          />
                        </Pressable>

                        <Text style={styles.stepperQty}>{selectedQty}</Text>

                        <Pressable
                          style={({ pressed }) => [
                            styles.stepperButton,
                            pressed && styles.pressedSurface,
                            selectedQty >= item.quantity &&
                              styles.stepperDisabled,
                          ]}
                          onPress={() =>
                            handleSetSplitQty(
                              item.id,
                              item.quantity,
                              selectedQty + 1
                            )
                          }
                          disabled={submitting || selectedQty >= item.quantity}
                          accessibilityRole="button"
                          accessibilityLabel={`Tambah pilihan ${item.productName}`}
                        >
                          <Ionicons
                            name="add"
                            size={Sizes.iconInline}
                            color={
                              selectedQty >= item.quantity
                                ? colors.abu
                                : colors.tintaInk
                            }
                          />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>
              {payMode === 'split' ? 'Tagihan terpisah' : 'Total tagihan'}
            </Text>
            <Text style={styles.totalAmount}>{formatRupiah(payableTotal)}</Text>
            <Text style={styles.orderMeta}>
              {payMode === 'split'
                ? `${splitSummary.selectedCount} dari ${totalOrderItemCount} item · Sisa meja ${formatRupiah(
                    Math.max(0, order.total - payableTotal)
                  )}`
                : `${totalOrderItemCount} item${order.note ? ` · ${order.note}` : ''}`}
            </Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Metode pembayaran</Text>
            <View style={styles.methodRow}>
              <Pressable
                style={[
                  styles.methodButton,
                  paymentMethod === 'cash' && styles.methodButtonActive,
                ]}
                onPress={() => handleSelectMethod('cash')}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityState={{ selected: paymentMethod === 'cash' }}
                accessibilityLabel="Bayar dengan Tunai"
              >
                <Ionicons
                  name="cash-outline"
                  size={Sizes.iconInline}
                  color={paymentMethod === 'cash' ? colors.onSolid : colors.arang}
                />
                <Text
                  style={[
                    styles.methodText,
                    paymentMethod === 'cash' && styles.methodTextActive,
                  ]}
                >
                  Tunai
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.methodButton,
                  paymentMethod === 'qris' && styles.methodButtonActive,
                ]}
                onPress={() => handleSelectMethod('qris')}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityState={{ selected: paymentMethod === 'qris' }}
                accessibilityLabel="Bayar dengan QRIS"
              >
                <Ionicons
                  name="qr-code-outline"
                  size={Sizes.iconInline}
                  color={paymentMethod === 'qris' ? colors.onSolid : colors.arang}
                />
                <Text
                  style={[
                    styles.methodText,
                    paymentMethod === 'qris' && styles.methodTextActive,
                  ]}
                >
                  QRIS
                </Text>
              </Pressable>

              {payMode === 'full' && order.total > 0 && (
                <Pressable
                  style={[
                    styles.methodButton,
                    paymentMethod === 'kasbon' && styles.methodButtonKasbon,
                  ]}
                  onPress={() => handleSelectMethod('kasbon')}
                  disabled={submitting}
                  accessibilityRole="button"
                  accessibilityState={{ selected: paymentMethod === 'kasbon' }}
                  accessibilityLabel="Catat sebagai Kasbon bayar nanti"
                >
                  <Ionicons
                    name="book-outline"
                    size={Sizes.iconInline}
                    color={
                      paymentMethod === 'kasbon' ? colors.onKopi : colors.arang
                    }
                  />
                  <Text
                    style={[
                      styles.methodText,
                      paymentMethod === 'kasbon' && styles.methodTextKasbon,
                    ]}
                  >
                    Kasbon
                  </Text>
                </Pressable>
              )}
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
                    editable={!submitting}
                    accessibilityLabel="Nominal uang diterima dalam rupiah"
                  />
                  {cashText.length > 0 && (
                    <Pressable
                      style={styles.clearButton}
                      onPress={() => handleCashChange('')}
                      disabled={submitting}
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
                      cashReceived === payableTotal &&
                        hasValidSelection &&
                        styles.quickChipActive,
                    ]}
                    onPress={() => applyQuickAmount(payableTotal)}
                    disabled={submitting || !hasValidSelection}
                    hitSlop={Sizes.hitSlop}
                    accessibilityRole="button"
                    accessibilityLabel={`Uang Pas ${formatRupiah(payableTotal)}`}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        cashReceived === payableTotal &&
                          hasValidSelection &&
                          styles.quickChipTextActive,
                      ]}
                    >
                      Uang Pas
                    </Text>
                  </Pressable>

                  {QUICK_AMOUNTS.map((amount) => {
                    const active =
                      cashReceived === amount && amount !== payableTotal;
                    const shortLabel = `${amount / 1000}rb`;
                    return (
                      <Pressable
                        key={amount}
                        style={[
                          styles.quickChip,
                          active && styles.quickChipActive,
                        ]}
                        onPress={() => applyQuickAmount(amount)}
                        disabled={submitting}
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
                          {shortLabel}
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
                <Text style={styles.sectionLabel}>
                  {isInsufficient ? 'Status pembayaran' : 'Kembalian'}
                </Text>

                {!hasValidSelection ? (
                  <Text style={styles.changePlaceholder}>
                    Pilih minimal 1 item di atas untuk bayar terpisah.
                  </Text>
                ) : cashReceived === null ? (
                  <Text style={styles.changePlaceholder}>
                    Masukkan atau pilih nominal uang diterima.
                  </Text>
                ) : isInsufficient ? (
                  <View style={styles.statusRow}>
                    <Ionicons
                      name="alert-circle-outline"
                      size={Sizes.iconButton}
                      color={colors.batalInk}
                    />
                    <Text style={styles.insufficientText}>
                      Uang kurang {formatRupiah(difference)}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.statusRow}>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={Sizes.iconButton}
                      color={colors.lunasInk}
                    />
                    <Text style={styles.changeAmount}>
                      {formatRupiah(difference)}
                    </Text>
                  </View>
                )}
              </View>
            </>
          ) : paymentMethod === 'kasbon' ? (
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>Catat sebagai Kasbon</Text>
              <Text style={styles.changePlaceholder}>
                Meja akan langsung dibebaskan. Tagihan tidak masuk ke laci hari ini dan tercatat di daftar Kasbon untuk dicicil atau dilunasi nanti.
              </Text>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Nama pelanggan</Text>
                <TextInput
                  style={styles.kasbonInput}
                  value={kasbonCustomer}
                  onChangeText={(next) => {
                    setSubmitError(null);
                    setKasbonCustomer(next);
                  }}
                  placeholder="Contoh: Pak Budi, Mas Dani"
                  placeholderTextColor={colors.abu}
                  editable={!submitting}
                  accessibilityLabel="Nama pelanggan kasbon"
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Catatan (opsional)</Text>
                <TextInput
                  style={styles.kasbonInput}
                  value={kasbonNote}
                  onChangeText={setKasbonNote}
                  placeholder="Contoh: Bayar besok sore"
                  placeholderTextColor={colors.abu}
                  editable={!submitting}
                  accessibilityLabel="Catatan kasbon"
                />
              </View>
            </View>
          ) : (
            <View style={[styles.card, hasValidSelection && styles.cardSufficient]}>
              <Text style={styles.sectionLabel}>Pembayaran QRIS</Text>
              <View style={styles.statusRow}>
                <Ionicons
                  name="qr-code-outline"
                  size={Sizes.iconButton}
                  color={hasValidSelection ? colors.lunasInk : colors.abu}
                />
                <Text
                  style={
                    hasValidSelection
                      ? styles.changeAmount
                      : styles.totalMutedAmount
                  }
                >
                  {formatRupiah(payableTotal)}
                </Text>
              </View>
              <Text style={styles.changePlaceholder}>
                {hasValidSelection
                  ? 'Pastikan pembayaran QRIS pelanggan sudah berhasil sebelum konfirmasi.'
                  : 'Pilih minimal 1 item di atas untuk dibayar lewat QRIS.'}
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
            { paddingBottom: Math.max(insets.bottom, Spacing.lg) },
          ]}
        >
          <Pressable
            style={({ pressed }) => [
              styles.confirmButton,
              !canConfirm && styles.confirmButtonDisabled,
              canConfirm && pressed && styles.confirmButtonPressed,
            ]}
            onPress={() => void handleConfirmPayment()}
            disabled={!canConfirm}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canConfirm }}
            accessibilityLabel="Konfirmasi Bayar"
          >
            <Text
              style={[
                styles.confirmButtonText,
                !canConfirm && styles.confirmButtonTextDisabled,
              ]}
            >
              {submitting
                ? 'Memproses...'
                : paymentMethod === 'kasbon'
                  ? 'Simpan sebagai Kasbon'
                  : 'Konfirmasi Bayar'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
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
      backgroundColor: colors.surfacePressed,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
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
    splitCard: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.sm,
    },
    splitHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    splitToggleAllButton: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.sm,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    splitToggleAllText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    splitList: {
      gap: Spacing.sm,
    },
    splitItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.rowMinHeight,
      overflow: 'hidden',
    },
    splitItemRowActive: {
      borderColor: colors.kopiBorder,
      borderWidth: Sizes.secondaryBorderWidth,
    },
    splitItemInfo: {
      flex: 1,
      minHeight: Sizes.rowMinHeight,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      justifyContent: 'center',
      gap: Spacing.xs,
    },
    splitItemName: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    splitItemMeta: {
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
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stepperDisabled: {
      opacity: 0.45,
    },
    stepperQty: {
      ...Typography.bodyBold,
      color: colors.arang,
      minWidth: Sizes.stepperQtyMinWidth,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    totalMutedAmount: {
      ...Typography.totalLarge,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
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
    backActionButton: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    backActionButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    backActionText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    content: {
      padding: Spacing.lg,
      gap: Spacing.lg,
    },
    card: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.xs,
    },
    cardInsufficient: {
      borderColor: colors.batalInk,
    },
    cardSufficient: {
      borderColor: colors.lunasInk,
    },
    sectionLabel: {
      ...Typography.labelBold,
      color: colors.abu,
    },
    totalAmount: {
      ...Typography.totalLarge,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    orderMeta: {
      ...Typography.label,
      color: colors.abu,
    },
    fieldGroup: {
      gap: Spacing.md,
    },
    fieldLabel: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    methodRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    methodButton: {
      flex: 1,
      flexDirection: 'row',
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    methodButtonActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    methodText: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    methodTextActive: {
      color: colors.onSolid,
    },
    cashInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.primaryButtonHeight,
      paddingLeft: Spacing.lg,
      paddingRight: Spacing.xs,
      gap: Spacing.sm,
    },
    currencyPrefix: {
      ...Typography.sectionTitle,
      color: colors.abu,
    },
    cashInput: {
      flex: 1,
      ...Typography.screenTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
      paddingVertical: Spacing.sm,
    },
    clearButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      justifyContent: 'center',
      alignItems: 'center',
    },
    quickGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    quickChip: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.sm,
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
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    quickChipTextActive: {
      color: colors.onSolid,
    },
    changePlaceholder: {
      ...Typography.body,
      color: colors.abu,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    insufficientText: {
      ...Typography.totalLarge,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
    },
    changeAmount: {
      ...Typography.totalLarge,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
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
    bottomBar: {
      backgroundColor: colors.putih,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
    },
    confirmButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.lunas,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.xl,
    },
    confirmButtonPressed: {
      backgroundColor: colors.lunasPressed,
    },
    confirmButtonDisabled: {
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
    },
    confirmButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    confirmButtonTextDisabled: {
      color: colors.abu,
    },
    methodButtonKasbon: {
      backgroundColor: colors.kopi,
      borderColor: colors.kopiBorder,
    },
    methodTextKasbon: {
      color: colors.onKopi,
    },
    kasbonInput: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      ...Typography.body,
      color: colors.arang,
    },
  });
