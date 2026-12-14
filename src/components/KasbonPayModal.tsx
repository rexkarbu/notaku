import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import type { Kasbon, KasbonPayment, PaymentMethod } from '@/types/database';
import {
  formatDateTimeId,
  formatPaymentMethodLabel,
  formatRupiah,
  parseRupiahInput,
} from '@/utils/format';

export interface KasbonPayPayload {
  amount: number;
  paymentMethod: PaymentMethod;
  note: string | null;
}

interface KasbonPayModalProps {
  visible: boolean;
  kasbon: Kasbon | null;
  payments: KasbonPayment[];
  saving?: boolean;
  deleting?: boolean;
  error?: string | null;
  onPay: (payload: KasbonPayPayload) => void;
  onDelete: (id: number) => void;
  onClose: () => void;
}

const QUICK_PAY_AMOUNTS = [10000, 20000, 50000] as const;

export function KasbonPayModal({
  visible,
  kasbon,
  payments,
  saving = false,
  deleting = false,
  error = null,
  onPay,
  onDelete,
  onClose,
}: KasbonPayModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !kasbon) {
      return;
    }
    setPaymentMethod('cash');
    setAmountText(
      kasbon.remainingAmount > 0 ? String(kasbon.remainingAmount) : ''
    );
    setNote('');
    setConfirmDelete(false);
    setLocalError(null);
  }, [visible, kasbon]);

  const parsedAmount = parseRupiahInput(amountText);
  const remaining = kasbon?.remainingAmount ?? 0;
  const nextRemaining = Math.max(0, remaining - (parsedAmount ?? 0));
  const isExceeding = parsedAmount !== null && parsedAmount > remaining;
  const busy = saving || deleting;
  const displayError = localError ?? error;

  const handleConfirmPay = () => {
    if (!kasbon || kasbon.status === 'paid') {
      return;
    }
    if (parsedAmount === null || parsedAmount <= 0) {
      setLocalError('Nominal pembayaran harus lebih dari Rp 0.');
      return;
    }
    if (parsedAmount > remaining) {
      setLocalError('Nominal bayar melebihi sisa kasbon.');
      return;
    }
    const trimmed = note.trim();
    onPay({
      amount: parsedAmount,
      paymentMethod,
      note: trimmed.length > 0 ? trimmed : null,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={busy ? undefined : onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={busy ? undefined : onClose}
        accessibilityRole="button"
        accessibilityLabel="Tutup detail kasbon"
      >
        <Pressable
          style={styles.card}
          onPress={(event) => event.stopPropagation()}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.cardContent}
          >
            <View style={styles.titleRow}>
              <Ionicons
                name={
                  kasbon?.status === 'paid'
                    ? 'checkmark-circle'
                    : 'book-outline'
                }
                size={Sizes.iconButton}
                color={
                  kasbon?.status === 'paid' ? colors.lunasInk : colors.kopiBorder
                }
              />
              <Text style={styles.title} numberOfLines={2}>
                {kasbon ? kasbon.customerName : 'Detail Kasbon'}
              </Text>
            </View>

            {kasbon?.itemsSummary && (
              <Text style={styles.subMeta}>{kasbon.itemsSummary}</Text>
            )}
            {kasbon?.note && (
              <Text style={styles.subMeta}>Catatan: {kasbon.note}</Text>
            )}

            <View style={styles.summaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total kasbon</Text>
                <Text style={styles.summaryValue}>
                  {formatRupiah(kasbon?.totalAmount ?? 0)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Sudah dibayar</Text>
                <Text style={styles.positiveValue}>
                  {formatRupiah(kasbon?.paidAmount ?? 0)}
                </Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabelBold}>Sisa kasbon</Text>
                <Text
                  style={[
                    styles.remainingValue,
                    remaining === 0 && styles.positiveValue,
                  ]}
                >
                  {remaining === 0 ? 'Lunas (Rp 0)' : formatRupiah(remaining)}
                </Text>
              </View>
            </View>

            {kasbon && kasbon.status === 'open' && (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Bayar lewat</Text>
                  <View style={styles.methodRow}>
                    <Pressable
                      style={[
                        styles.methodBtn,
                        paymentMethod === 'cash' && styles.methodActive,
                      ]}
                      onPress={() => setPaymentMethod('cash')}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ selected: paymentMethod === 'cash' }}
                    >
                      <Ionicons
                        name="cash-outline"
                        size={Sizes.iconInline}
                        color={
                          paymentMethod === 'cash'
                            ? colors.onSolid
                            : colors.lunasInk
                        }
                      />
                      <Text
                        style={[
                          styles.methodText,
                          paymentMethod === 'cash' && styles.methodTextActive,
                        ]}
                      >
                        Tunai (Laci)
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.methodBtn,
                        paymentMethod === 'qris' && styles.methodActive,
                      ]}
                      onPress={() => setPaymentMethod('qris')}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ selected: paymentMethod === 'qris' }}
                    >
                      <Ionicons
                        name="qr-code-outline"
                        size={Sizes.iconInline}
                        color={
                          paymentMethod === 'qris'
                            ? colors.onSolid
                            : colors.tintaInk
                        }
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

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Nominal bayar / cicil (Rp)</Text>
                  <TextInput
                    style={styles.amountInput}
                    value={amountText}
                    onChangeText={(next) => {
                      setLocalError(null);
                      setAmountText(next.replace(/\D/g, ''));
                    }}
                    placeholder="0"
                    placeholderTextColor={colors.abu}
                    keyboardType="number-pad"
                    selectTextOnFocus
                    editable={!busy}
                    accessibilityLabel="Nominal pembayaran kasbon"
                  />

                  <View style={styles.chipWrap}>
                    <Pressable
                      style={[
                        styles.chip,
                        parsedAmount === remaining && styles.chipSelected,
                      ]}
                      onPress={() => {
                        setLocalError(null);
                        setAmountText(String(remaining));
                      }}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.chipText,
                          parsedAmount === remaining && styles.chipTextSelected,
                        ]}
                      >
                        Lunasi Penuh
                      </Text>
                    </Pressable>
                    {QUICK_PAY_AMOUNTS.filter((amt) => amt < remaining).map(
                      (amt) => (
                        <Pressable
                          key={amt}
                          style={[
                            styles.chip,
                            parsedAmount === amt && styles.chipSelected,
                          ]}
                          onPress={() => {
                            setLocalError(null);
                            setAmountText(String(amt));
                          }}
                          disabled={busy}
                          accessibilityRole="button"
                        >
                          <Text
                            style={[
                              styles.chipText,
                              parsedAmount === amt && styles.chipTextSelected,
                            ]}
                          >
                            {amt / 1000}rb
                          </Text>
                        </Pressable>
                      )
                    )}
                  </View>

                  {!isExceeding && parsedAmount !== null && parsedAmount > 0 && (
                    <Text style={styles.previewHint}>
                      {nextRemaining === 0
                        ? 'Kasbon akan berstatus Lunas dan langsung masuk saldo hari ini.'
                        : `Sisa setelah cicilan ini: ${formatRupiah(nextRemaining)}`}
                    </Text>
                  )}
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Catatan cicilan (opsional)</Text>
                  <TextInput
                    style={styles.input}
                    value={note}
                    onChangeText={setNote}
                    placeholder="Contoh: Cicilan pertama"
                    placeholderTextColor={colors.abu}
                    editable={!busy}
                    accessibilityLabel="Catatan pembayaran kasbon"
                  />
                </View>
              </>
            )}

            {displayError && <Text style={styles.errorText}>{displayError}</Text>}

            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.cancelButton,
                  pressed && styles.pressedSurface,
                ]}
                onPress={onClose}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>Tutup</Text>
              </Pressable>

              {kasbon && kasbon.status === 'open' && (
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.payButton,
                    pressed && styles.payButtonPressed,
                    (busy || isExceeding) && styles.disabledButton,
                  ]}
                  onPress={handleConfirmPay}
                  disabled={busy}
                  accessibilityRole="button"
                >
                  <Text style={styles.payButtonText}>
                    {saving ? 'Menyimpan...' : 'Catat Bayar'}
                  </Text>
                </Pressable>
              )}
            </View>

            {payments.length > 0 && (
              <View style={styles.historyBox}>
                <Text style={styles.fieldLabel}>Riwayat pembayaran</Text>
                {payments.map((entry) => (
                  <View key={entry.id} style={styles.historyRow}>
                    <View style={styles.historyLeft}>
                      <Text style={styles.historyAmount}>
                        +{formatRupiah(entry.amount)} (
                        {formatPaymentMethodLabel(entry.paymentMethod)})
                      </Text>
                      {entry.note && (
                        <Text style={styles.subMeta}>{entry.note}</Text>
                      )}
                    </View>
                    <Text style={styles.historyTime}>
                      {formatDateTimeId(entry.paidAt)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {kasbon && !confirmDelete && (
              <Pressable
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.pressedSurface,
                  busy && styles.disabledButton,
                ]}
                onPress={() => setConfirmDelete(true)}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={styles.deleteText}>Hapus catatan kasbon</Text>
              </Pressable>
            )}

            {kasbon && confirmDelete && (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmText}>
                  Hapus kasbon atas nama {kasbon.customerName} beserta riwayat
                  pembayarannya?
                </Text>
                <View style={styles.actions}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.button,
                      styles.cancelButton,
                      pressed && styles.pressedSurface,
                    ]}
                    onPress={() => setConfirmDelete(false)}
                    disabled={busy}
                    accessibilityRole="button"
                  >
                    <Text style={styles.cancelText}>Batal</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.button,
                      styles.confirmDeleteBtn,
                      pressed && styles.confirmDeletePressed,
                    ]}
                    onPress={() => onDelete(kasbon.id)}
                    disabled={busy}
                    accessibilityRole="button"
                  >
                    <Text style={styles.payButtonText}>
                      {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.lg,
    },
    card: {
      width: '100%',
      maxWidth: Sizes.modalMaxWidth,
      maxHeight: '90%',
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
    },
    cardContent: { gap: Spacing.md },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    title: {
      ...Typography.sectionTitle,
      color: colors.arang,
      flex: 1,
    },
    subMeta: { ...Typography.caption, color: colors.abu },
    summaryBox: {
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    summaryLabel: { ...Typography.caption, color: colors.abu },
    summaryLabelBold: { ...Typography.labelBold, color: colors.arang },
    summaryValue: {
      ...Typography.labelBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    positiveValue: {
      ...Typography.labelBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    remainingValue: {
      ...Typography.bodyBold,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
    },
    divider: { height: Sizes.borderWidth, backgroundColor: colors.garis },
    fieldGroup: { gap: Spacing.xs },
    fieldLabel: { ...Typography.labelBold, color: colors.arang },
    methodRow: { flexDirection: 'row', gap: Spacing.sm },
    methodBtn: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      backgroundColor: colors.kertas,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    methodActive: { backgroundColor: colors.tinta, borderColor: colors.tinta },
    methodText: { ...Typography.labelBold, color: colors.arang },
    methodTextActive: { color: colors.onSolid },
    amountInput: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      ...Typography.sectionTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    input: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      ...Typography.body,
      color: colors.arang,
    },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
    chip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    chipSelected: { backgroundColor: colors.tinta, borderColor: colors.tinta },
    chipText: { ...Typography.caption, color: colors.arang },
    chipTextSelected: { ...Typography.caption, color: colors.onSolid },
    previewHint: { ...Typography.caption, color: colors.lunasInk },
    errorText: { ...Typography.label, color: colors.batalInk },
    actions: { flexDirection: 'row', gap: Spacing.sm },
    button: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.md,
    },
    cancelButton: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.controlBorder,
    },
    cancelText: { ...Typography.bodyBold, color: colors.arang },
    payButton: { backgroundColor: colors.lunas },
    payButtonPressed: { backgroundColor: colors.lunasPressed },
    payButtonText: { ...Typography.bodyBold, color: colors.onSolid },
    historyBox: {
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
      gap: Spacing.xs,
    },
    historyRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: Spacing.sm,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.xs,
    },
    historyLeft: { flex: 1, gap: Spacing.xs },
    historyAmount: {
      ...Typography.labelBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    historyTime: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    deleteButton: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.batal,
      justifyContent: 'center',
      alignItems: 'center',
    },
    deleteText: { ...Typography.labelBold, color: colors.batalInk },
    confirmBox: {
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batal,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    confirmText: { ...Typography.label, color: colors.batalInk },
    confirmDeleteBtn: { backgroundColor: colors.batal },
    confirmDeletePressed: { backgroundColor: colors.batalPressed },
    disabledButton: { opacity: 0.6 },
    pressedSurface: { backgroundColor: colors.surfacePressed },
  });
