import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

interface FreeQuantityModalProps {
  visible: boolean;
  mode: 'free' | 'restore';
  productName: string;
  maxQuantity: number;
  priceLabel?: string;
  onConfirm: (quantity: number) => void;
  onClose: () => void;
}

export function FreeQuantityModal({
  visible,
  mode,
  productName,
  maxQuantity,
  priceLabel,
  onConfirm,
  onClose,
}: FreeQuantityModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (visible) {
      setQuantity(1);
    }
  }, [visible, maxQuantity, mode]);

  const safeMax = Math.max(1, maxQuantity);
  const clampedQty = Math.min(Math.max(1, quantity), safeMax);
  const isFreeMode = mode === 'free';

  const quickOptions = useMemo(() => {
    const opts: { label: string; value: number }[] = [
      { label: '1 item', value: 1 },
    ];
    if (safeMax >= 2) {
      opts.push({ label: '2 item', value: 2 });
    }
    if (safeMax > 2) {
      opts.push({ label: `Semua (${safeMax})`, value: safeMax });
    }
    return opts;
  }, [safeMax]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Tutup pilihan jumlah"
      >
        <Pressable style={styles.card} onPress={(event) => event.stopPropagation()}>
          <View style={styles.titleRow}>
            <Ionicons
              name={isFreeMode ? 'gift-outline' : 'pricetag-outline'}
              size={Sizes.iconButton}
              color={isFreeMode ? colors.lunasInk : colors.tintaInk}
            />
            <Text style={styles.title}>
              {isFreeMode ? 'Gratis-kan item' : 'Kembalikan harga normal'}
            </Text>
          </View>

          <Text style={styles.subtitle}>
            {productName}
            {priceLabel ? ` (${priceLabel})` : ''} · Tersedia {safeMax} item
          </Text>

          <Text style={styles.hint}>
            {isFreeMode
              ? 'Item gratis tetap tercatat di pesanan dan struk, tanpa menambah total harga.'
              : 'Item akan dihitung kembali sesuai harga menu normal.'}
          </Text>

          <View style={styles.quickRow}>
            {quickOptions.map((opt) => (
              <Pressable
                key={opt.value}
                style={({ pressed }) => [
                  styles.quickButton,
                  clampedQty === opt.value && styles.quickButtonSelected,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => {
                  onConfirm(opt.value);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  isFreeMode
                    ? `Gratis-kan ${opt.label} ${productName}`
                    : `Kembalikan harga ${opt.label} ${productName}`
                }
              >
                <Text
                  style={[
                    styles.quickButtonText,
                    clampedQty === opt.value && styles.quickButtonTextSelected,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {safeMax > 2 && (
            <View style={styles.stepperSection}>
              <Text style={styles.stepperLabel}>Atau pilih jumlah tepat:</Text>
              <View style={styles.stepper}>
                <Pressable
                  style={({ pressed }) => [
                    styles.stepperButton,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={clampedQty <= 1}
                  accessibilityRole="button"
                  accessibilityLabel="Kurangi jumlah"
                >
                  <Ionicons
                    name="remove"
                    size={Sizes.iconInline}
                    color={clampedQty <= 1 ? colors.abu : colors.tintaInk}
                  />
                </Pressable>

                <Text style={styles.stepperQty}>{clampedQty}</Text>

                <Pressable
                  style={({ pressed }) => [
                    styles.stepperButton,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => setQuantity((q) => Math.min(safeMax, q + 1))}
                  disabled={clampedQty >= safeMax}
                  accessibilityRole="button"
                  accessibilityLabel="Tambah jumlah"
                >
                  <Ionicons
                    name="add"
                    size={Sizes.iconInline}
                    color={clampedQty >= safeMax ? colors.abu : colors.tintaInk}
                  />
                </Pressable>
              </View>
            </View>
          )}

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [
                styles.button,
                styles.cancelButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Batal"
            >
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>

            {safeMax > 2 && (
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.confirmButton,
                  pressed && styles.confirmButtonPressed,
                ]}
                onPress={() => {
                  onConfirm(clampedQty);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  isFreeMode
                    ? `Gratis-kan ${clampedQty} item`
                    : `Kembalikan ${clampedQty} item`
                }
              >
                <Text style={styles.confirmText}>
                  {isFreeMode ? `Gratis ${clampedQty}` : `Normal ${clampedQty}`}
                </Text>
              </Pressable>
            )}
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
    subtitle: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    hint: {
      ...Typography.label,
      color: colors.abu,
    },
    quickRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    quickButton: {
      flexGrow: 1,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    quickButtonSelected: {
      borderColor: colors.tintaInk,
      borderWidth: Sizes.secondaryBorderWidth,
    },
    quickButtonText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    quickButtonTextSelected: {
      color: colors.tintaInk,
    },
    stepperSection: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
      paddingTop: Spacing.xs,
    },
    stepperLabel: {
      ...Typography.label,
      color: colors.abu,
      flex: 1,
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
      fontVariant: ['tabular-nums'],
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
    confirmButton: {
      backgroundColor: colors.tinta,
    },
    confirmButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    confirmText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
  });
