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
import {
  type LocalDateParts,
  compareLocalDate,
  formatMonthYearId,
  getTodayLocalDate,
  isSameLocalDate,
} from '@/utils/format';

interface DatePickerModalProps {
  visible: boolean;
  selectedDate: LocalDateParts;
  maxDate: LocalDateParts;
  onSelect: (date: LocalDateParts) => void;
  onClose: () => void;
}

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

function buildCalendarCells(
  year: number,
  month: number
): (LocalDateParts | null)[] {
  const firstDay = new Date(year, month - 1, 1);
  // Shift JS Sunday=0..Saturday=6 into Monday=0..Sunday=6.
  const leadingEmpty = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();

  const cells: (LocalDateParts | null)[] = [];
  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ year, month, day });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function DatePickerModal({
  visible,
  selectedDate,
  maxDate,
  onSelect,
  onClose,
}: DatePickerModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [cursorYear, setCursorYear] = useState(selectedDate.year);
  const [cursorMonth, setCursorMonth] = useState(selectedDate.month);

  useEffect(() => {
    if (visible) {
      setCursorYear(selectedDate.year);
      setCursorMonth(selectedDate.month);
    }
  }, [visible, selectedDate.year, selectedDate.month]);

  const cells = useMemo(
    () => buildCalendarCells(cursorYear, cursorMonth),
    [cursorYear, cursorMonth]
  );

  const weeks = useMemo(() => {
    const rows: (LocalDateParts | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

  const canGoNextMonth =
    cursorYear < maxDate.year ||
    (cursorYear === maxDate.year && cursorMonth < maxDate.month);

  const shiftMonth = (delta: number) => {
    const next = new Date(cursorYear, cursorMonth - 1 + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth() + 1);
  };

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
        accessibilityLabel="Tutup pemilih tanggal"
      >
        <Pressable
          style={styles.card}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.monthHeader}>
            <Pressable
              style={({ pressed }) => [
                styles.navButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => shiftMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Bulan sebelumnya"
            >
              <Ionicons
                name="chevron-back"
                size={Sizes.iconButton}
                color={colors.tintaInk}
              />
            </Pressable>

            <Text style={styles.monthTitle}>
              {formatMonthYearId(cursorYear, cursorMonth)}
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.navButton,
                canGoNextMonth && pressed && styles.pressedSurface,
                !canGoNextMonth && styles.navButtonDisabled,
              ]}
              onPress={() => shiftMonth(1)}
              disabled={!canGoNextMonth}
              accessibilityRole="button"
              accessibilityLabel="Bulan berikutnya"
            >
              <Ionicons
                name="chevron-forward"
                size={Sizes.iconButton}
                color={canGoNextMonth ? colors.tintaInk : colors.abu}
              />
            </Pressable>
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAY_LABELS.map((label) => (
              <Text key={label} style={styles.weekdayLabel}>
                {label}
              </Text>
            ))}
          </View>

          <View style={styles.calendarGrid}>
            {weeks.map((week, weekIndex) => (
              <View key={weekIndex} style={styles.weekRow}>
                {week.map((cell, dayIndex) => {
                  if (!cell) {
                    return <View key={dayIndex} style={styles.dayCellSpacer} />;
                  }

                  const isFuture = compareLocalDate(cell, maxDate) > 0;
                  const isSelected = isSameLocalDate(cell, selectedDate);
                  const isToday = isSameLocalDate(
                    cell,
                    getTodayLocalDate()
                  );

                  return (
                    <Pressable
                      key={cell.day}
                      style={({ pressed }) => [
                        styles.dayCell,
                        isToday && !isSelected && styles.dayCellToday,
                        isSelected && styles.dayCellSelected,
                        !isFuture && !isSelected && pressed && styles.pressedSurface,
                      ]}
                      onPress={() => {
                        onSelect(cell);
                        onClose();
                      }}
                      disabled={isFuture}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: isSelected,
                        disabled: isFuture,
                      }}
                      accessibilityLabel={`Tanggal ${cell.day} ${formatMonthYearId(
                        cell.year,
                        cell.month
                      )}`}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          isFuture && styles.dayTextDisabled,
                          isSelected && styles.dayTextSelected,
                        ]}
                      >
                        {cell.day}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={styles.footer}>
            <Pressable
              style={({ pressed }) => [
                styles.footerButton,
                styles.todayButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => {
                onSelect(maxDate);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel="Pilih hari ini"
            >
              <Text style={styles.todayButtonText}>Hari Ini</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.footerButton,
                styles.cancelButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Tutup"
            >
              <Text style={styles.cancelButtonText}>Tutup</Text>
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
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    monthHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    navButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    navButtonDisabled: {
      opacity: 0.45,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
    monthTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
      textAlign: 'center',
      flex: 1,
    },
    weekdayRow: {
      flexDirection: 'row',
    },
    weekdayLabel: {
      flex: 1,
      ...Typography.caption,
      color: colors.abu,
      textAlign: 'center',
    },
    calendarGrid: {
      gap: Spacing.xs,
    },
    weekRow: {
      flexDirection: 'row',
      gap: Spacing.xs,
    },
    dayCellSpacer: {
      flex: 1,
      minHeight: Sizes.calendarCellMinHeight,
    },
    dayCell: {
      flex: 1,
      minHeight: Sizes.calendarCellMinHeight,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    dayCellToday: {
      borderWidth: Sizes.borderWidth,
      borderColor: colors.tintaInk,
    },
    dayCellSelected: {
      backgroundColor: colors.tinta,
    },
    dayText: {
      ...Typography.labelBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    dayTextDisabled: {
      color: colors.abu,
      opacity: 0.45,
    },
    dayTextSelected: {
      color: colors.onSolid,
    },
    footer: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginTop: Spacing.xs,
    },
    footerButton: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.md,
    },
    todayButton: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
    },
    todayButtonText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    cancelButton: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
    },
    cancelButtonText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
  });
