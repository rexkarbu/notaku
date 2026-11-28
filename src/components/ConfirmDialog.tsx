import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Sizes, Spacing, Typography } from '@/constants/theme';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Batal',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={loading ? undefined : onCancel}
    >
      <Pressable
        style={styles.backdrop}
        onPress={loading ? undefined : onCancel}
        accessibilityRole="button"
        accessibilityLabel="Tutup dialog konfirmasi"
      >
        <Pressable style={styles.card} onPress={(event) => event.stopPropagation()}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [
                styles.button,
                styles.cancelButton,
                pressed && styles.cancelPressed,
              ]}
              onPress={onCancel}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
            >
              <Text style={styles.cancelText}>{cancelLabel}</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.button,
                destructive ? styles.destructiveButton : styles.primaryButton,
                pressed && (destructive ? styles.destructivePressed : styles.primaryPressed),
                loading && styles.disabledButton,
              ]}
              onPress={onConfirm}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
            >
              <Text style={styles.confirmText}>
                {loading ? 'Memproses...' : confirmLabel}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: Sizes.modalMaxWidth,
    backgroundColor: Colors.putih,
    borderRadius: Radius.card,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  title: {
    ...Typography.sectionTitle,
    color: Colors.arang,
  },
  message: {
    ...Typography.body,
    color: Colors.abu,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  button: {
    flex: 1,
    minHeight: Sizes.touchMin,
    borderRadius: Radius.button,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  cancelButton: {
    backgroundColor: Colors.putih,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.garis,
  },
  cancelPressed: {
    backgroundColor: Colors.kertas,
  },
  cancelText: {
    ...Typography.bodyBold,
    color: Colors.arang,
  },
  primaryButton: {
    backgroundColor: Colors.tinta,
  },
  primaryPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  destructiveButton: {
    backgroundColor: Colors.batal,
  },
  destructivePressed: {
    backgroundColor: Colors.batalPressed,
  },
  disabledButton: {
    opacity: 0.6,
  },
  confirmText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
});
