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

import { Colors, Radius, Shadow, Sizes, Spacing, Typography } from '@/constants/theme';
import { MAX_TABLE_NUMBER, MIN_TABLE_NUMBER } from '@/db';
import { listActiveOrders } from '@/repositories';
import type { ActiveOrderSummary } from '@/types/database';
import { formatRupiah } from '@/utils/format';

interface TablePickerModalProps {
  visible: boolean;
  currentOrderId: number | null;
  selectedTable: number | null;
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
  onSelect,
  onClose,
}: TablePickerModalProps) {
  const db = useSQLiteContext();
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
                color={Colors.arang}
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
              color={isUnassigned ? Colors.putih : Colors.tinta}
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
              <ActivityIndicator size="small" color={Colors.tinta} />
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
                    const disabled = occupant !== undefined;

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
                            isCurrent && styles.tileTextSelected,
                          ]}
                        >
                          {tableNumber}
                        </Text>
                        <Text
                          style={[
                            styles.tileStatus,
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

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.scrim,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.putih,
    borderTopLeftRadius: Radius.card,
    borderTopRightRadius: Radius.card,
    borderTopWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xl,
    maxHeight: '85%',
    gap: Spacing.md,
    ...Shadow.floating,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  title: {
    ...Typography.sectionTitle,
    color: Colors.arang,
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
    backgroundColor: Colors.kertas,
  },
  unassignedOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Sizes.touchMin,
    borderRadius: Radius.button,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.tinta,
    backgroundColor: Colors.putih,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  unassignedSelected: {
    backgroundColor: Colors.tinta,
  },
  unassignedText: {
    ...Typography.bodyBold,
    color: Colors.tinta,
    flexShrink: 1,
  },
  unassignedTextSelected: {
    color: Colors.putih,
  },
  loadingBox: {
    paddingVertical: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  loadingText: {
    ...Typography.label,
    color: Colors.abu,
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
    borderColor: Colors.garis,
    backgroundColor: Colors.putih,
    padding: Spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  tileCurrent: {
    backgroundColor: Colors.tinta,
    borderColor: Colors.tinta,
  },
  tileOccupied: {
    backgroundColor: Colors.kopi,
    borderColor: Colors.kopiBorder,
    opacity: 0.7,
  },
  tileNumber: {
    ...Typography.sectionTitle,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  tileStatus: {
    ...Typography.caption,
    color: Colors.abu,
  },
  tileTextSelected: {
    color: Colors.putih,
  },
});
