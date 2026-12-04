import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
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
import type { EquipmentItem } from '@/types/database';
import { formatThousands, parseRupiahInput } from '@/utils/format';

export type EquipmentAdjustMode = 'add' | 'reduce';

interface EquipmentAdjustModalProps {
  visible: boolean;
  item: EquipmentItem | null;
  initialMode?: EquipmentAdjustMode;
  saving?: boolean;
  error?: string | null;
  onSave: (delta: number, note: string | null) => void;
  onClose: () => void;
}

const QUICK_AMOUNTS = [1, 2, 5, 10] as const;

export function EquipmentAdjustModal({
  visible,
  item,
  initialMode = 'add',
  saving = false,
  error = null,
  onSave,
  onClose,
}: EquipmentAdjustModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [mode, setMode] = useState<EquipmentAdjustMode>(initialMode);
  const [amountText, setAmountText] = useState('1');
  const [noteText, setNoteText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && item) {
      setMode(initialMode);
      setAmountText('1');
      setNoteText('');
      setLocalError(null);
    }
  }, [visible, item, initialMode]);

  const parsedAmount = parseRupiahInput(amountText);
  const currentAmount = parsedAmount ?? 0;
  const currentQty = item?.quantity ?? 0;
  const signedDelta = mode === 'add' ? currentAmount : -currentAmount;
  const nextQty = currentQty + signedDelta;
  const isUnderflow = mode === 'reduce' && currentAmount > currentQty;
  const displayError = localError ?? error;

  const handleStep = (step: number) => {
    setLocalError(null);
    const next = Math.max(1, currentAmount + step);
    setAmountText(String(next));
  };

  const handleModeChange = (nextMode: EquipmentAdjustMode) => {
    setLocalError(null);
    setMode(nextMode);
  };

  const handleConfirm = () => {
    const valid = parseRupiahInput(amountText);
    if (valid === null || valid <= 0) {
      setLocalError('Jumlah harus berupa angka minimal 1.');
      return;
    }
    if (mode === 'reduce' && valid > currentQty) {
      setLocalError('Jumlah pengurangan melebihi sisa barang/alat.');
      return;
    }
    const delta = mode === 'add' ? valid : -valid;
    const trimmedNote = noteText.trim();
    onSave(delta, trimmedNote.length > 0 ? trimmedNote : null);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={saving ? undefined : onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={saving ? undefined : onClose}
        accessibilityRole="button"
        accessibilityLabel="Tutup penyesuaian barang"
      >
        <Pressable
          style={styles.card}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.titleRow}>
            <Ionicons
              name={mode === 'add' ? 'add-circle-outline' : 'remove-circle-outline'}
              size={Sizes.iconButton}
              color={mode === 'add' ? colors.lunasInk : colors.batalInk}
            />
            <Text style={styles.title} numberOfLines={2}>
              {item ? item.name : 'Sesuaikan Stok'}
            </Text>
          </View>

          <View style={styles.modeRow}>
            <Pressable
              style={({ pressed }) => [
                styles.modeButton,
                mode === 'add' ? styles.modeAddActive : styles.modeInactive,
                pressed && mode !== 'add' && styles.pressedSurface,
              ]}
              onPress={() => handleModeChange('add')}
              disabled={saving}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === 'add' }}
              accessibilityLabel="Tambah stok barang"
            >
              <Ionicons
                name="add"
                size={Sizes.iconInline}
                color={mode === 'add' ? colors.onSolid : colors.arang}
              />
              <Text
                style={
                  mode === 'add' ? styles.modeActiveText : styles.modeInactiveText
                }
              >
                Tambah
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.modeButton,
                mode === 'reduce' ? styles.modeReduceActive : styles.modeInactive,
                pressed && mode !== 'reduce' && styles.pressedSurface,
              ]}
              onPress={() => handleModeChange('reduce')}
              disabled={saving}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === 'reduce' }}
              accessibilityLabel="Kurangi stok barang"
            >
              <Ionicons
                name="remove"
                size={Sizes.iconInline}
                color={mode === 'reduce' ? colors.onSolid : colors.arang}
              />
              <Text
                style={
                  mode === 'reduce'
                    ? styles.modeActiveText
                    : styles.modeInactiveText
                }
              >
                Kurangi
              </Text>
            </Pressable>
          </View>

          <View style={styles.previewBox}>
            <View style={styles.previewColumn}>
              <Text style={styles.previewLabel}>Sekarang</Text>
              <Text style={styles.previewValue}>
                {formatThousands(currentQty)} {item?.unit ?? 'pcs'}
              </Text>
            </View>
            <Ionicons
              name="arrow-forward"
              size={Sizes.iconInline}
              color={colors.abu}
            />
            <View style={styles.previewColumn}>
              <Text style={styles.previewLabel}>Jadi</Text>
              <Text
                style={[
                  styles.previewValue,
                  isUnderflow || mode === 'reduce'
                    ? styles.previewReduce
                    : styles.previewAdd,
                ]}
              >
                {formatThousands(Math.max(0, nextQty))} {item?.unit ?? 'pcs'}
              </Text>
            </View>
          </View>

          <View style={styles.stepperRow}>
            <Pressable
              style={({ pressed }) => [
                styles.stepperButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => handleStep(-1)}
              disabled={saving || currentAmount <= 1}
              accessibilityRole="button"
              accessibilityLabel="Kurangi jumlah penyesuaian"
            >
              <Ionicons name="remove" size={Sizes.iconInline} color={colors.arang} />
            </Pressable>

            <TextInput
              style={styles.amountInput}
              value={amountText}
              onChangeText={(next) => {
                setLocalError(null);
                setAmountText(next.replace(/\D/g, ''));
              }}
              keyboardType="number-pad"
              selectTextOnFocus
              editable={!saving}
              accessibilityLabel="Jumlah perubahan"
            />

            <Pressable
              style={({ pressed }) => [
                styles.stepperButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => handleStep(1)}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Tambah jumlah penyesuaian"
            >
              <Ionicons name="add" size={Sizes.iconInline} color={colors.arang} />
            </Pressable>
          </View>

          <View style={styles.quickRow}>
            {QUICK_AMOUNTS.map((qty) => (
              <Pressable
                key={qty}
                style={({ pressed }) => [
                  styles.quickChip,
                  currentAmount === qty && styles.quickChipActive,
                  pressed && currentAmount !== qty && styles.pressedSurface,
                ]}
                onPress={() => {
                  setLocalError(null);
                  setAmountText(String(qty));
                }}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={`Pilih jumlah ${qty}`}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    currentAmount === qty && styles.quickChipTextActive,
                  ]}
                >
                  {qty}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Catatan / alasan (opsional)</Text>
            <TextInput
              style={styles.noteInput}
              value={noteText}
              onChangeText={setNoteText}
              placeholder={
                mode === 'add'
                  ? 'Contoh: Beli baru atau tambahan alat'
                  : 'Contoh: Pecah, hilang, atau habis dipakai'
              }
              placeholderTextColor={colors.abu}
              editable={!saving}
              accessibilityLabel="Catatan perubahan barang"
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
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Batal"
            >
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.button,
                mode === 'add' ? styles.addConfirmButton : styles.reduceConfirmButton,
                pressed &&
                  (mode === 'add'
                    ? styles.addConfirmPressed
                    : styles.reduceConfirmPressed),
                (saving || isUnderflow) && styles.disabledButton,
              ]}
              onPress={handleConfirm}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Simpan penyesuaian barang"
            >
              <Text style={styles.confirmText}>
                {saving
                  ? 'Menyimpan...'
                  : mode === 'add'
                    ? 'Simpan (+)'
                    : 'Simpan (-)'}
              </Text>
            </Pressable>
          </View>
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
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.xl,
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
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
      borderWidth: Sizes.borderWidth,
    },
    modeAddActive: {
      backgroundColor: colors.lunas,
      borderColor: colors.lunas,
    },
    modeReduceActive: {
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
    previewBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.kertas,
      borderRadius: Radius.input,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
    },
    previewColumn: {
      flex: 1,
      alignItems: 'center',
      gap: Spacing.xs,
    },
    previewLabel: {
      ...Typography.caption,
      color: colors.abu,
    },
    previewValue: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    previewAdd: {
      color: colors.lunasInk,
    },
    previewReduce: {
      color: colors.batalInk,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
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
    amountInput: {
      flex: 1,
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      textAlign: 'center',
      ...Typography.screenTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    quickRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    quickChip: {
      flex: 1,
      minHeight: Sizes.chipMinHeight,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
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
    fieldGroup: {
      gap: Spacing.xs,
    },
    fieldLabel: {
      ...Typography.label,
      color: colors.abu,
    },
    noteInput: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      ...Typography.body,
      color: colors.arang,
    },
    errorText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    actions: {
      flexDirection: 'row',
      gap: Spacing.md,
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
    addConfirmButton: {
      backgroundColor: colors.lunas,
    },
    addConfirmPressed: {
      backgroundColor: colors.lunasPressed,
    },
    reduceConfirmButton: {
      backgroundColor: colors.batal,
    },
    reduceConfirmPressed: {
      backgroundColor: colors.batalPressed,
    },
    confirmText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    disabledButton: {
      opacity: 0.6,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
  });
