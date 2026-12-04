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
import { LOW_STOCK_THRESHOLD, type Product } from '@/types/database';
import { parseRupiahInput } from '@/utils/format';

interface StockAdjustModalProps {
  visible: boolean;
  product: Product | null;
  saving?: boolean;
  error?: string | null;
  onSave: (nextStock: number) => void;
  onClose: () => void;
}

const RESTOCK_DELTAS = [5, 10, 20] as const;

export function StockAdjustModal({
  visible,
  product,
  saving = false,
  error = null,
  onSave,
  onClose,
}: StockAdjustModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [stockText, setStockText] = useState('0');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && product) {
      setStockText(String(product.stock));
      setLocalError(null);
    }
  }, [visible, product]);

  const parsedStock = parseRupiahInput(stockText);
  const currentValue = parsedStock ?? 0;
  const displayError = localError ?? error;

  const applyDelta = (delta: number) => {
    setLocalError(null);
    const next = Math.max(0, currentValue + delta);
    setStockText(String(next));
  };

  const handleConfirm = () => {
    const valid = parseRupiahInput(stockText);
    if (valid === null || valid < 0) {
      setLocalError('Jumlah stok harus berupa angka (>= 0).');
      return;
    }
    onSave(valid);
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
        accessibilityLabel="Tutup pengatur stok"
      >
        <Pressable
          style={styles.card}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.titleRow}>
            <Ionicons
              name="cube-outline"
              size={Sizes.iconButton}
              color={colors.tintaInk}
            />
            <Text style={styles.title}>Atur stok barang</Text>
          </View>

          {product && (
            <Text style={styles.productSummary}>
              {product.name} · Stok tercatat {product.stock}
            </Text>
          )}

          <View style={styles.stepperRow}>
            <Pressable
              style={({ pressed }) => [
                styles.stepperButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => applyDelta(-1)}
              disabled={saving || currentValue <= 0}
              accessibilityRole="button"
              accessibilityLabel="Kurangi stok 1"
            >
              <Ionicons
                name="remove"
                size={Sizes.iconButton}
                color={currentValue <= 0 ? colors.abu : colors.tintaInk}
              />
            </Pressable>

            <TextInput
              style={styles.stockInput}
              value={stockText}
              onChangeText={(raw) => {
                setLocalError(null);
                const parsed = parseRupiahInput(raw);
                setStockText(parsed === null ? '' : String(parsed));
              }}
              keyboardType="number-pad"
              maxLength={6}
              editable={!saving}
              placeholder="0"
              placeholderTextColor={colors.abu}
              accessibilityLabel="Jumlah stok barang"
            />

            <Pressable
              style={({ pressed }) => [
                styles.stepperButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => applyDelta(1)}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Tambah stok 1"
            >
              <Ionicons
                name="add"
                size={Sizes.iconButton}
                color={colors.tintaInk}
              />
            </Pressable>
          </View>

          <View style={styles.quickRow}>
            {RESTOCK_DELTAS.map((delta) => (
              <Pressable
                key={delta}
                style={({ pressed }) => [
                  styles.quickChip,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => applyDelta(delta)}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={`Tambah stok ${delta}`}
              >
                <Text style={styles.quickChipText}>+{delta}</Text>
              </Pressable>
            ))}

            <Pressable
              style={({ pressed }) => [
                styles.quickChip,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => {
                setLocalError(null);
                setStockText('0');
              }}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Kosongkan stok jadi 0"
            >
              <Text style={styles.quickChipText}>Set 0</Text>
            </Pressable>
          </View>

          <Text style={styles.hint}>
            {currentValue === 0
              ? 'Stok 0 menandai barang Habis dan tidak bisa dipesan.'
              : currentValue <= LOW_STOCK_THRESHOLD
                ? `Stok menipis (<= ${LOW_STOCK_THRESHOLD}).`
                : 'Stok akan otomatis berkurang saat item dipesan.'}
          </Text>

          {displayError && (
            <Text style={styles.errorText}>{displayError}</Text>
          )}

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
                styles.saveButton,
                pressed && styles.saveButtonPressed,
                saving && styles.disabledButton,
              ]}
              onPress={handleConfirm}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Simpan stok"
            >
              <Text style={styles.saveText}>
                {saving ? 'Menyimpan...' : 'Simpan'}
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
      paddingHorizontal: Spacing.lg,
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
      flexShrink: 1,
    },
    productSummary: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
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
    stockInput: {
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
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    quickChip: {
      flexGrow: 1,
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    quickChipText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    hint: {
      ...Typography.label,
      color: colors.abu,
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
    saveButton: {
      backgroundColor: colors.tinta,
    },
    saveButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    saveText: {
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
