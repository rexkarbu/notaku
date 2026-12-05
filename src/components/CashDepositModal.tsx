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
import type { CashDeposit } from '@/types/database';
import { formatRupiah, parseRupiahInput } from '@/utils/format';

interface CashDepositModalProps {
  visible: boolean;
  deposit?: CashDeposit | null;
  currentDrawerCash: number;
  saving?: boolean;
  deleting?: boolean;
  error?: string | null;
  onSave: (data: { title: string; amount: number; note: string | null }) => void;
  onDelete?: (id: number) => void;
  onClose: () => void;
}

const DEPOSIT_PRESETS = [
  'Modal awal laci',
  'Tambah uang kembalian',
  'Setoran uang laci',
] as const;

const QUICK_AMOUNTS = [50000, 100000, 200000, 500000] as const;

export function CashDepositModal({
  visible,
  deposit = null,
  currentDrawerCash,
  saving = false,
  deleting = false,
  error = null,
  onSave,
  onDelete,
  onClose,
}: CashDepositModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [title, setTitle] = useState(DEPOSIT_PRESETS[0] as string);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    if (deposit) {
      setTitle(deposit.title);
      setAmountText(String(deposit.amount));
      setNote(deposit.note ?? '');
    } else {
      setTitle(DEPOSIT_PRESETS[0]);
      setAmountText('');
      setNote('');
    }
    setConfirmDelete(false);
    setLocalError(null);
  }, [visible, deposit]);

  const parsedAmount = parseRupiahInput(amountText);
  const effectiveAmount = parsedAmount ?? 0;
  const baseDrawerCash = deposit
    ? currentDrawerCash - deposit.amount
    : currentDrawerCash;
  const nextDrawerCash = baseDrawerCash + effectiveAmount;
  const busy = saving || deleting;
  const displayError = localError ?? error;

  const handleConfirm = () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      setLocalError('Keterangan tidak boleh kosong.');
      return;
    }
    if (parsedAmount === null || parsedAmount <= 0) {
      setLocalError('Nominal uang laci harus lebih dari Rp 0.');
      return;
    }
    const trimmedNote = note.trim();
    onSave({
      title: trimmedTitle,
      amount: parsedAmount,
      note: trimmedNote.length > 0 ? trimmedNote : null,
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
        accessibilityLabel="Tutup tambah uang laci"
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
                name="wallet-outline"
                size={Sizes.iconButton}
                color={colors.lunasInk}
              />
              <Text style={styles.title}>
                {deposit ? 'Edit Uang di Laci' : 'Tambah Uang di Laci Kasir'}
              </Text>
            </View>

            <View style={styles.previewBox}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>
                  {deposit ? 'Laci sebelum catatan ini' : 'Uang di laci saat ini'}
                </Text>
                <Text style={styles.previewValue}>
                  {formatRupiah(baseDrawerCash)}
                </Text>
              </View>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Jadi setelah disimpan</Text>
                <Text style={styles.previewResult}>
                  {formatRupiah(nextDrawerCash)}
                </Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Keterangan</Text>
              <View style={styles.chipWrap}>
                {DEPOSIT_PRESETS.map((preset) => {
                  const selected = title.trim() === preset;
                  return (
                    <Pressable
                      key={preset}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => {
                        setLocalError(null);
                        setTitle(preset);
                      }}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {preset}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={(next) => {
                  setLocalError(null);
                  setTitle(next);
                }}
                placeholder="Contoh: Modal awal shift"
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Keterangan uang di laci kasir"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Nominal (Rp)</Text>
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
                accessibilityLabel="Nominal uang laci dalam rupiah"
              />
              <View style={styles.chipWrap}>
                {QUICK_AMOUNTS.map((amt) => {
                  const selected = parsedAmount === amt;
                  return (
                    <Pressable
                      key={amt}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => {
                        setLocalError(null);
                        setAmountText(String(amt));
                      }}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={`Pilih ${formatRupiah(amt)}`}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {amt / 1000}rb
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Catatan (opsional)</Text>
              <TextInput
                style={styles.input}
                value={note}
                onChangeText={setNote}
                placeholder="Contoh: Pecahan 5rb dan 10rb"
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Catatan tambahan uang laci"
              />
            </View>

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
                accessibilityLabel="Batal"
              >
                <Text style={styles.cancelText}>Batal</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.saveButton,
                  pressed && styles.savePressed,
                  busy && styles.disabledButton,
                ]}
                onPress={handleConfirm}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Simpan uang laci"
              >
                <Text style={styles.saveText}>
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </Text>
              </Pressable>
            </View>

            {deposit && onDelete && !confirmDelete && (
              <Pressable
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.pressedSurface,
                  busy && styles.disabledButton,
                ]}
                onPress={() => setConfirmDelete(true)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Hapus catatan uang laci"
              >
                <Text style={styles.deleteText}>Hapus catatan ini</Text>
              </Pressable>
            )}

            {deposit && onDelete && confirmDelete && (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmText}>
                  Hapus catatan {deposit.title} ({formatRupiah(deposit.amount)})?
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
                    onPress={() => onDelete(deposit.id)}
                    disabled={busy}
                    accessibilityRole="button"
                  >
                    <Text style={styles.saveText}>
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
    cardContent: {
      gap: Spacing.md,
    },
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
    previewBox: {
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    previewRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    previewLabel: {
      ...Typography.caption,
      color: colors.abu,
      flex: 1,
    },
    previewValue: {
      ...Typography.labelBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    previewResult: {
      ...Typography.bodyBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    fieldGroup: {
      gap: Spacing.xs,
    },
    fieldLabel: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
    },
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
    chipSelected: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    chipText: {
      ...Typography.caption,
      color: colors.arang,
    },
    chipTextSelected: {
      ...Typography.caption,
      color: colors.onSolid,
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
    errorText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    actions: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginTop: Spacing.xs,
    },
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
    cancelText: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    saveButton: {
      backgroundColor: colors.lunas,
    },
    savePressed: {
      backgroundColor: colors.lunasPressed,
    },
    saveText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    deleteButton: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.batal,
      justifyContent: 'center',
      alignItems: 'center',
    },
    deleteText: {
      ...Typography.labelBold,
      color: colors.batalInk,
    },
    confirmBox: {
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batal,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    confirmText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    confirmDeleteBtn: {
      backgroundColor: colors.batal,
    },
    confirmDeletePressed: {
      backgroundColor: colors.batalPressed,
    },
    disabledButton: {
      opacity: 0.6,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
  });
