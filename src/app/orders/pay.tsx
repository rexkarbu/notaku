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
import { getOrderById, payOrder } from '@/repositories';
import type { OrderWithItems, PaymentMethod } from '@/types/database';
import { formatFriendlyError } from '@/utils/feedback';
import {
  formatRupiah,
  formatThousands,
  parseRupiahInput,
} from '@/utils/format';
import { triggerLightHaptic } from '@/utils/haptics';

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000] as const;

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
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashText, setCashText] = useState('');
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

  const handleCashChange = (raw: string) => {
    setSubmitError(null);
    const parsed = parseRupiahInput(raw);
    setCashText(parsed === null ? '' : formatThousands(parsed));
  };

  const applyQuickAmount = (amount: number) => {
    setSubmitError(null);
    setCashText(formatThousands(amount));
  };

  const handleSelectMethod = (nextMethod: PaymentMethod) => {
    setSubmitError(null);
    setPaymentMethod(nextMethod);
  };

  const canConfirm =
    order !== null &&
    order.status === 'active' &&
    order.items.length > 0 &&
    !submitting &&
    (paymentMethod === 'qris' ||
      (cashReceived !== null && cashReceived >= order.total));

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
      const paidOrder =
        paymentMethod === 'qris'
          ? await payOrder(db, order.id, { paymentMethod: 'qris' })
          : await payOrder(db, order.id, {
              paymentMethod: 'cash',
              cashReceived: cashReceived ?? order.total,
            });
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

  const isInsufficient = cashReceived !== null && cashReceived < order.total;
  const isSufficient = cashReceived !== null && cashReceived >= order.total;
  const difference =
    cashReceived !== null ? Math.abs(cashReceived - order.total) : 0;

  return (
    <View style={styles.screen}>
      {renderHeader()}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Total tagihan</Text>
            <Text style={styles.totalAmount}>{formatRupiah(order.total)}</Text>
            <Text style={styles.orderMeta}>
              {order.items.reduce((sum, item) => sum + item.quantity, 0)} item
              {order.note ? ` · ${order.note}` : ''}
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
                      cashReceived === order.total && styles.quickChipActive,
                    ]}
                    onPress={() => applyQuickAmount(order.total)}
                    disabled={submitting}
                    hitSlop={Sizes.hitSlop}
                    accessibilityRole="button"
                    accessibilityLabel={`Uang Pas ${formatRupiah(order.total)}`}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        cashReceived === order.total && styles.quickChipTextActive,
                      ]}
                    >
                      Uang Pas
                    </Text>
                  </Pressable>

                  {QUICK_AMOUNTS.map((amount) => {
                    const active = cashReceived === amount && amount !== order.total;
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

                {cashReceived === null ? (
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
          ) : (
            <View style={[styles.card, styles.cardSufficient]}>
              <Text style={styles.sectionLabel}>Pembayaran QRIS</Text>
              <View style={styles.statusRow}>
                <Ionicons
                  name="qr-code-outline"
                  size={Sizes.iconButton}
                  color={colors.lunasInk}
                />
                <Text style={styles.changeAmount}>
                  {formatRupiah(order.total)}
                </Text>
              </View>
              <Text style={styles.changePlaceholder}>
                Pastikan pembayaran QRIS pelanggan sudah berhasil sebelum konfirmasi.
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
              {submitting ? 'Memproses...' : 'Konfirmasi Bayar'}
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
  });
