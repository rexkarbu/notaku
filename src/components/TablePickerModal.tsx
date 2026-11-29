import { Ionicons } from '@expo/vector-icons';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { MAX_TABLE_NUMBER, MIN_TABLE_NUMBER } from '@/db';
import { listActiveOrders } from '@/repositories';
import type { ActiveOrderSummary } from '@/types/database';
import { formatRupiah } from '@/utils/format';

interface TablePickerModalProps {
  visible: boolean;
  currentOrderId: number | null;
  selectedTable: number | null;
  allowOccupiedTables?: boolean;
  onSelect: (tableNumber: number | null) => void;
  onClose: () => void;
}

const TABLE_NUMBERS = Array.from(
  { length: MAX_TABLE_NUMBER - MIN_TABLE_NUMBER + 1 },
  (_, index) => MIN_TABLE_NUMBER + index
);

function chunkRows<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

export function TablePickerModal({
  visible,
  currentOrderId,
  selectedTable,
  allowOccupiedTables = false,
  onSelect,
  onClose,
}: TablePickerModalProps) {
  const db = useSQLiteContext();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);
  const [activeOrders, setActiveOrders] = useState<ActiveOrderSummary[]>([]);
  const [loading, setLoading] = useState(false);

  const loadActiveTables = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listActiveOrders(db);
      setActiveOrders(items);
    } catch {
      setActiveOrders([]);
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    if (visible) {
      void loadActiveTables();
    }
  }, [visible, loadActiveTables]);

  const occupiedByTable = useMemo(() => {
    const map = new Map<number, ActiveOrderSummary>();
    for (const item of activeOrders) {
      if (item.tableNumber !== null && item.orderId !== currentOrderId) {
        map.set(item.tableNumber, item);
      }
    }
    return map;
  }, [activeOrders, currentOrderId]);

  const rows = useMemo(() => chunkRows(TABLE_NUMBERS, 3), []);
  const isUnassigned = selectedTable === null;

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
        accessibilityLabel="Tutup pilihan meja"
      >
        <Pressable
          style={styles.sheet}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Pilih meja pesanan</Text>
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

          <Pressable
            style={({ pressed }) => [
              styles.unassignedOption,
              isUnassigned && styles.unassignedSelected,
              !isUnassigned && pressed && styles.pressedSurface,
            ]}
            onPress={() => {
              onSelect(null);
              onClose();
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: isUnassigned }}
            accessibilityLabel="Tanpa meja atau bawa pulang"
          >
            <Ionicons
              name="bag-handle-outline"
              size={Sizes.iconInline}
              color={isUnassigned ? colors.onSolid : colors.tintaInk}
            />
            <Text
              style={[
                styles.unassignedText,
                isUnassigned && styles.unassignedTextSelected,
              ]}
            >
              Belum pilih meja / Bawa Pulang
            </Text>
          </Pressable>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={colors.tintaInk} />
              <Text style={styles.loadingText}>Memeriksa meja kosong...</Text>
            </View>
          ) : (
            <ScrollView
              style={styles.gridScroll}
              contentContainerStyle={styles.grid}
            >
              {rows.map((row, rowIndex) => (
                <View key={rowIndex} style={styles.gridRow}>
                  {row.map((tableNumber) => {
                    const occupant = occupiedByTable.get(tableNumber);
                    const isCurrent = selectedTable === tableNumber;
                    const disabled = !allowOccupiedTables && occupant !== undefined;

                    return (
                      <Pressable
                        key={tableNumber}
                        style={({ pressed }) => [
                          styles.tile,
                          isCurrent && styles.tileCurrent,
                          disabled && styles.tileOccupied,
                          !isCurrent && !disabled && pressed && styles.pressedSurface,
                        ]}
                        onPress={() => {
                          onSelect(tableNumber);
                          onClose();
                        }}
                        disabled={disabled}
                        accessibilityRole="button"
                        accessibilityState={{
                          selected: isCurrent,
                          disabled,
                        }}
                        accessibilityLabel={
                          disabled
                            ? `Meja ${tableNumber} terisi ${formatRupiah(occupant.total)}`
                            : `Pilih Meja ${tableNumber}`
                        }
                      >
                        <Text
                          style={[
                            styles.tileNumber,
                            disabled && styles.tileTextOccupied,
                            isCurrent && styles.tileTextSelected,
                          ]}
                        >
                          {tableNumber}
                        </Text>
                        <Text
                          style={[
                            styles.tileStatus,
                            disabled && styles.tileTextOccupied,
                            isCurrent && styles.tileTextSelected,
                          ]}
                        >
                          {isCurrent
                            ? 'Dipilih'
                            : disabled
                              ? 'Terisi'
                              : 'Kosong'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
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
      maxHeight: '85%',
      gap: Spacing.md,
      ...shadow.floating,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    title: {
      ...Typography.sectionTitle,
      color: colors.arang,
      flex: 1,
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
    unassignedOption: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      backgroundColor: colors.putih,
      paddingHorizontal: Spacing.lg,
      gap: Spacing.sm,
    },
    unassignedSelected: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    unassignedText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    unassignedTextSelected: {
      color: colors.onSolid,
    },
    loadingBox: {
      paddingVertical: Spacing.xl,
      alignItems: 'center',
      gap: Spacing.sm,
    },
    loadingText: {
      ...Typography.label,
      color: colors.abu,
    },
    gridScroll: {
      flexGrow: 0,
    },
    grid: {
      gap: Spacing.sm,
    },
    gridRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    tile: {
      flex: 1,
      minHeight: Sizes.rowMinHeight,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      backgroundColor: colors.putih,
      padding: Spacing.sm,
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    tileCurrent: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    tileOccupied: {
      backgroundColor: colors.kopi,
      borderColor: colors.kopiBorder,
    },
    tileNumber: {
      ...Typography.sectionTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    tileStatus: {
      ...Typography.caption,
      color: colors.abu,
    },
    tileTextOccupied: {
      color: colors.onKopi,
    },
    tileTextSelected: {
      color: colors.onSolid,
    },
  });
