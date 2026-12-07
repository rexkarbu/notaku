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
import type {
  CashDeposit,
  CashDepositDirection,
  ExpenseSource,
} from '@/types/database';
import { formatRupiah, parseRupiahInput } from '@/utils/format';

export interface CashDepositFormPayload {
  title: string;
  amount: number;
  direction: CashDepositDirection;
  source: ExpenseSource;
  note: string | null;
}

interface CashDepositModalProps {
  visible: boolean;
  deposit?: CashDeposit | null;
  initialDirection?: CashDepositDirection;
  initialSource?: ExpenseSource;
  currentCashBalance: number;
  currentQrisBalance: number;
  saving?: boolean;
  deleting?: boolean;
  error?: string | null;
  onSave: (data: CashDepositFormPayload) => void;
  onDelete?: (id: number) => void;
  onClose: () => void;
}

const IN_PRESETS = [
  'Modal awal laci',
  'Tambah uang kembalian',
  'Setoran modal',
  'Koreksi tambah',
] as const;

const OUT_PRESETS = [
  'Setor ke pemilik',
  'Ambil uang laci',
  'Tarik saldo QRIS',
  'Koreksi kurang',
] as const;

const QUICK_AMOUNTS = [20000, 50000, 100000, 200000, 500000] as const;

export function CashDepositModal({
  visible,
  deposit = null,
  initialDirection = 'in',
  initialSource = 'cash',
  currentCashBalance,
  currentQrisBalance,
  saving = false,
  deleting = false,
  error = null,
  onSave,
  onDelete,
  onClose,
}: CashDepositModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [direction, setDirection] = useState<CashDepositDirection>(initialDirection);
  const [source, setSource] = useState<ExpenseSource>(initialSource);
  const [title, setTitle] = useState(IN_PRESETS[0] as string);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    if (deposit) {
      setDirection(deposit.direction);
      setSource(deposit.source);
      setTitle(deposit.title);
      setAmountText(String(deposit.amount));
      setNote(deposit.note ?? '');
    } else {
      setDirection(initialDirection);
      setSource(initialSource);
      setTitle(initialDirection === 'out' ? OUT_PRESETS[0] : IN_PRESETS[0]);
      setAmountText('');
      setNote('');
    }
    setConfirmDelete(false);
    setLocalError(null);
  }, [visible, deposit, initialDirection, initialSource]);

  const handleChangeDirection = (nextDir: CashDepositDirection) => {
    setLocalError(null);
    setDirection(nextDir);
    if (!deposit) {
      const prevPresets: readonly string[] =
        nextDir === 'out' ? IN_PRESETS : OUT_PRESETS;
      if (prevPresets.includes(title.trim()) || title.trim().length === 0) {
        setTitle(nextDir === 'out' ? OUT_PRESETS[0] : IN_PRESETS[0]);
      }
    }
  };

  const parsedAmount = parseRupiahInput(amountText);
  const effectiveAmount = parsedAmount ?? 0;
  const selectedBalance =
    source === 'qris' ? currentQrisBalance : currentCashBalance;
  const oldSignedEffect =
    deposit && deposit.source === source
      ? deposit.direction === 'out'
        ? -deposit.amount
        : deposit.amount
      : 0;
  const baseBalance = selectedBalance - oldSignedEffect;
  const nextSignedEffect =
    direction === 'out' ? -effectiveAmount : effectiveAmount;
  const nextBalance = baseBalance + nextSignedEffect;

  const presets = direction === 'out' ? OUT_PRESETS : IN_PRESETS;
  const busy = saving || deleting;
  const displayError = localError ?? error;

  const handleConfirm = () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      setLocalError('Keterangan tidak boleh kosong.');
      return;
    }
    if (parsedAmount === null || parsedAmount <= 0) {
      setLocalError('Nominal saldo harus lebih dari Rp 0.');
      return;
    }
    const trimmedNote = note.trim();
    onSave({
      title: trimmedTitle,
      amount: parsedAmount,
      direction,
      source,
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
        accessibilityLabel="Tutup atur saldo kasir"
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
                  direction === 'in'
                    ? 'add-circle-outline'
                    : 'remove-circle-outline'
                }
                size={Sizes.iconButton}
                color={direction === 'in' ? colors.lunasInk : colors.batalInk}
              />
              <Text style={styles.title}>
                {deposit ? 'Edit Saldo Kasir' : 'Tambah / Kurangi Saldo'}
              </Text>
            </View>

            <View style={styles.modeRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.modeButton,
                  direction === 'in' ? styles.modeInActive : styles.modeInactive,
                  pressed && direction !== 'in' && styles.pressedSurface,
                ]}
                onPress={() => handleChangeDirection('in')}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected: direction === 'in' }}
              >
                <Ionicons
                  name="add"
                  size={Sizes.iconInline}
                  color={direction === 'in' ? colors.onSolid : colors.arang}
                />
                <Text
                  style={
                    direction === 'in'
                      ? styles.modeActiveText
                      : styles.modeInactiveText
                  }
                >
                  Tambah (+)
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modeButton,
                  direction === 'out'
                    ? styles.modeOutActive
                    : styles.modeInactive,
                  pressed && direction !== 'out' && styles.pressedSurface,
                ]}
                onPress={() => handleChangeDirection('out')}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected: direction === 'out' }}
              >
                <Ionicons
                  name="remove"
                  size={Sizes.iconInline}
                  color={direction === 'out' ? colors.onSolid : colors.arang}
                />
                <Text
                  style={
                    direction === 'out'
                      ? styles.modeActiveText
                      : styles.modeInactiveText
                  }
                >
                  Kurangi (-)
                </Text>
              </Pressable>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Saldo yang diubah</Text>
              <View style={styles.modeRow}>
                <Pressable
                  style={[
                    styles.sourceButton,
                    source === 'cash' && styles.sourceActive,
                  ]}
                  onPress={() => setSource('cash')}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: source === 'cash' }}
                >
                  <Ionicons
                    name="cash-outline"
                    size={Sizes.iconInline}
                    color={source === 'cash' ? colors.onSolid : colors.lunasInk}
                  />
                  <Text
                    style={[
                      styles.sourceText,
                      source === 'cash' && styles.sourceTextActive,
                    ]}
                  >
                    Laci Tunai
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.sourceButton,
                    source === 'qris' && styles.sourceActive,
                  ]}
                  onPress={() => setSource('qris')}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: source === 'qris' }}
                >
                  <Ionicons
                    name="qr-code-outline"
                    size={Sizes.iconInline}
                    color={source === 'qris' ? colors.onSolid : colors.tintaInk}
                  />
                  <Text
                    style={[
                      styles.sourceText,
                      source === 'qris' && styles.sourceTextActive,
                    ]}
                  >
                    QRIS / Rekening
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.previewBox}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>
                  {source === 'qris' ? 'Saldo QRIS saat ini' : 'Saldo laci saat ini'}
                </Text>
                <Text style={styles.previewValue}>
                  {formatRupiah(baseBalance)}
                </Text>
              </View>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Jadi setelah disimpan</Text>
                <Text
                  style={[
                    styles.previewResult,
                    (direction === 'out' || nextBalance < 0) &&
                      styles.previewNegative,
                  ]}
                >
                  {formatRupiah(nextBalance)}
                </Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Keterangan</Text>
              <View style={styles.chipWrap}>
                {presets.map((preset) => {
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
                placeholder={
                  direction === 'out'
                    ? 'Contoh: Setor ke pemilik'
                    : 'Contoh: Modal awal laci'
                }
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Keterangan perubahan saldo kasir"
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
                accessibilityLabel="Nominal perubahan saldo dalam rupiah"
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
                placeholder="Contoh: Pecahan 5rb dan 10rb atau alasan koreksi"
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Catatan tambahan saldo kasir"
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
                  direction === 'in'
                    ? styles.saveInButton
                    : styles.saveOutButton,
                  pressed &&
                    (direction === 'in'
                      ? styles.saveInPressed
                      : styles.saveOutPressed),
                  busy && styles.disabledButton,
                ]}
                onPress={handleConfirm}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Simpan perubahan saldo kasir"
              >
                <Text style={styles.saveText}>
                  {saving
                    ? 'Menyimpan...'
                    : direction === 'in'
                      ? 'Simpan (+)'
                      : 'Simpan (-)'}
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
                accessibilityLabel="Hapus catatan saldo kasir"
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
                      styles.saveOutButton,
                      pressed && styles.saveOutPressed,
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
    modeRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    modeButton: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    modeInActive: {
      backgroundColor: colors.lunas,
      borderColor: colors.lunas,
    },
    modeOutActive: {
      backgroundColor: colors.batal,
      borderColor: colors.batal,
    },
    modeInactive: {
      backgroundColor: colors.kertas,
      borderColor: colors.controlBorder,
    },
    modeActiveText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    modeInactiveText: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    sourceButton: {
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
      paddingHorizontal: Spacing.sm,
    },
    sourceActive: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    sourceText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    sourceTextActive: {
      color: colors.onSolid,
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
    previewNegative: {
      color: colors.batalInk,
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
    saveInButton: {
      backgroundColor: colors.lunas,
    },
    saveInPressed: {
      backgroundColor: colors.lunasPressed,
    },
    saveOutButton: {
      backgroundColor: colors.batal,
    },
    saveOutPressed: {
      backgroundColor: colors.batalPressed,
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
    disabledButton: {
      opacity: 0.6,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
  });
