import { Ionicons } from '@expo/vector-icons';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { listActiveOrders } from '@/repositories';
import type { ActiveOrderSummary } from '@/types/database';
import { formatRupiah, formatTimeHHmm } from '@/utils/format';

interface MergeOrderModalProps {
  visible: boolean;
  currentOrderId: number | null;
  currentOrderLabel: string;
  onSelectSource: (source: ActiveOrderSummary) => void;
  onClose: () => void;
}

export function MergeOrderModal({
  visible,
  currentOrderId,
  currentOrderLabel,
  onSelectSource,
  onClose,
}: MergeOrderModalProps) {
  const db = useSQLiteContext();
  const { colors, shadow } = useTheme();
  const styles = createStyles(colors, shadow);

  const [candidates, setCandidates] = useState<ActiveOrderSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listActiveOrders(db);
      setCandidates(items.filter((item) => item.orderId !== currentOrderId));
    } catch {
      setCandidates([]);
      setError('Gagal memuat daftar pesanan aktif.');
    } finally {
      setLoading(false);
    }
  }, [currentOrderId, db]);

  useEffect(() => {
    if (visible) {
      void loadCandidates();
    }
  }, [visible, loadCandidates]);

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
        accessibilityLabel="Tutup pilihan gabung pesanan"
      >
        <Pressable
          style={styles.sheet}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.header}>
            <View style={styles.headerTextGroup}>
              <Text style={styles.title}>Gabung ke {currentOrderLabel}</Text>
              <Text style={styles.subtitle}>
                Pilih pesanan lain yang ingin digabung ke sini.
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Tutup"
            >
              <Ionicons
                name="close"
                size={Sizes.iconButton}
                color={colors.arang}
              />
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="small" color={colors.tintaInk} />
              <Text style={styles.stateText}>Memuat pesanan aktif...</Text>
            </View>
          ) : error ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>{error}</Text>
            </View>
          ) : candidates.length === 0 ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>
                Belum ada pesanan aktif lain untuk digabung.
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.listScroll}
              contentContainerStyle={styles.listContent}
            >
              {candidates.map((item) => {
                const label =
                  item.tableNumber !== null
                    ? `Meja ${item.tableNumber}`
                    : `Tanpa Meja #${item.orderId}`;

                return (
                  <Pressable
                    key={item.orderId}
                    style={({ pressed }) => [
                      styles.row,
                      pressed && styles.pressedSurface,
                    ]}
                    onPress={() => {
                      onSelectSource(item);
                      onClose();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Gabung ${label}, ${item.itemCount} item, ${formatRupiah(item.total)}`}
                  >
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowTitle}>{label}</Text>
                      <Text style={styles.rowMeta}>
                        {formatTimeHHmm(item.createdAt)} · {item.itemCount} item
                        {item.note ? ` · ${item.note}` : ''}
                      </Text>
                    </View>

                    <View style={styles.rowRight}>
                      <Text style={styles.rowTotal}>
                        {formatRupiah(item.total)}
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={Sizes.iconInline}
                        color={colors.abu}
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
  );
}

const createStyles = (colors: ThemeColors, shadow: ThemeShadow) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.putih,
      borderTopLeftRadius: Radius.card,
      borderTopRightRadius: Radius.card,
      borderTopWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      paddingBottom: Spacing.xl,
      maxHeight: '80%',
      gap: Spacing.md,
      ...shadow.floating,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    headerTextGroup: {
      flex: 1,
      gap: Spacing.xs,
    },
    title: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    subtitle: {
      ...Typography.label,
      color: colors.abu,
    },
    closeButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
    stateBox: {
      paddingVertical: Spacing.xl,
      alignItems: 'center',
      gap: Spacing.sm,
    },
    stateText: {
      ...Typography.label,
      color: colors.abu,
      textAlign: 'center',
    },
    listScroll: {
      flexGrow: 0,
    },
    listContent: {
      gap: Spacing.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.cardRowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.md,
    },
    rowInfo: {
      flex: 1,
      gap: Spacing.xs,
    },
    rowTitle: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    rowMeta: {
      ...Typography.label,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    rowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      flexShrink: 0,
    },
    rowTotal: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
  });
