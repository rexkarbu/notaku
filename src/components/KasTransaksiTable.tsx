import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  FontFamily,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { formatRupiah } from '@/utils/format';
import { calculateCashDifference } from '@/utils/shiftClosing';

interface KasTransaksiTableProps {
  openingCash: number;
  closingCash: number | null;
  nonCashSales: number;
  shiftSales: number;
  depositAmount: number;
  expectedCash: number;
  cashExpenses?: number;
  title?: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

function formatSignedRupiah(amount: number): string {
  if (amount < 0) {
    return `-${formatRupiah(Math.abs(amount))}`;
  }
  return formatRupiah(amount);
}

export function KasTransaksiTable({
  openingCash,
  closingCash,
  nonCashSales,
  shiftSales,
  depositAmount,
  expectedCash,
  cashExpenses = 0,
  title = '1. KAS DAN TRANSAKSI',
  actionLabel,
  onActionPress,
}: KasTransaksiTableProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const cashChange =
    closingCash !== null ? closingCash - openingCash : null;
  const remainingCash =
    closingCash !== null ? Math.max(0, closingCash - depositAmount) : null;
  const systemDiff =
    closingCash !== null
      ? calculateCashDifference(closingCash, expectedCash)
      : null;

  return (
    <View style={styles.wrapper}>
      <View style={styles.topRow}>
        <Text style={styles.sectionHeading}>{title}</Text>
        {actionLabel && onActionPress && (
          <Pressable
            style={({ pressed }) => [
              styles.actionBtn,
              pressed && styles.pressedSurface,
            ]}
            onPress={onActionPress}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
            <Ionicons
              name="chevron-forward"
              size={Sizes.iconBadge}
              color={colors.tintaInk}
            />
          </Pressable>
        )}
      </View>

      <View style={styles.tableBox}>
        <View style={styles.tableHeader}>
          <View style={styles.headerCellLeft}>
            <Text style={styles.headerText}>Kas &amp; Non-Tunai</Text>
          </View>
          <View style={styles.headerCellRight}>
            <Text style={styles.headerText}>Transaksi &amp; Setoran</Text>
          </View>
        </View>

        <View style={styles.tableRow}>
          <View style={styles.cellLeft}>
            <Text style={styles.cellLabel}>Kas awal</Text>
            <Text style={styles.cellValue}>{formatRupiah(openingCash)}</Text>
          </View>
          <View style={styles.cellRight}>
            <Text style={styles.cellLabel}>Penjualan shift</Text>
            <Text style={styles.cellValue}>{formatRupiah(shiftSales)}</Text>
          </View>
        </View>

        <View style={styles.tableRow}>
          <View style={styles.cellLeft}>
            <Text style={styles.cellLabel}>Kas akhir</Text>
            <Text
              style={[
                styles.cellValue,
                closingCash === null && styles.cellValueMuted,
              ]}
            >
              {closingCash !== null ? formatRupiah(closingCash) : 'Belum diisi'}
            </Text>
          </View>
          <View style={styles.cellRight}>
            <Text style={styles.cellLabel}>Selisih kas</Text>
            <Text
              style={[
                styles.cellValue,
                cashChange === null
                  ? styles.cellValueMuted
                  : cashChange < 0
                    ? styles.cellValueDanger
                    : styles.cellValuePositive,
              ]}
            >
              {cashChange !== null ? formatSignedRupiah(cashChange) : '-'}
            </Text>
          </View>
        </View>

        <View style={styles.tableRowLast}>
          <View style={styles.cellLeft}>
            <Text style={styles.cellLabel}>Transaksi non-tunai</Text>
            <Text style={styles.cellValue}>{formatRupiah(nonCashSales)}</Text>
          </View>
          <View style={styles.cellRight}>
            <Text style={styles.cellLabelDeposit}>Jumlah Setoran</Text>
            <Text
              style={[
                styles.cellValue,
                depositAmount > 0
                  ? styles.cellValueDeposit
                  : styles.cellValueMuted,
              ]}
            >
              {depositAmount > 0 ? formatRupiah(depositAmount) : '-'}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.footnoteBox}>
        {closingCash !== null && systemDiff ? (
          <View style={styles.footnoteRow}>
            <Ionicons
              name={
                systemDiff.status === 'exact'
                  ? 'checkmark-circle-outline'
                  : 'information-circle-outline'
              }
              size={Sizes.iconBadge}
              color={
                systemDiff.status === 'exact'
                  ? colors.lunasInk
                  : systemDiff.status === 'over'
                    ? colors.tintaInk
                    : colors.batalInk
              }
            />
            <Text style={styles.footnoteText}>
              Hitung sistem: {formatRupiah(expectedCash)} ({systemDiff.label})
              {cashExpenses > 0
                ? ` · Belanja laci ${formatRupiah(cashExpenses)}`
                : ''}
            </Text>
          </View>
        ) : (
          <View style={styles.footnoteRow}>
            <Ionicons
              name="information-circle-outline"
              size={Sizes.iconBadge}
              color={colors.abu}
            />
            <Text style={styles.footnoteText}>
              Perkiraan kas akhir sistem: {formatRupiah(expectedCash)}
              {cashExpenses > 0
                ? ` (sudah dikurangi belanja ${formatRupiah(cashExpenses)})`
                : ''}
            </Text>
          </View>
        )}

        {remainingCash !== null && depositAmount > 0 && (
          <View style={styles.footnoteRow}>
            <Ionicons
              name="wallet-outline"
              size={Sizes.iconBadge}
              color={colors.tintaInk}
            />
            <Text style={styles.footnoteText}>
              Sisa kas di laci setelah setor: {formatRupiah(remainingCash)}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      gap: Spacing.sm,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    sectionHeading: {
      ...Typography.labelBold,
      color: colors.kopiBorder,
      letterSpacing: 0.3,
    },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.sm,
      borderRadius: Radius.button,
      gap: Spacing.xs,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
    },
    actionText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    tableBox: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      borderRadius: Radius.card,
      overflow: 'hidden',
    },
    tableHeader: {
      flexDirection: 'row',
      backgroundColor: colors.tinta,
    },
    headerCellLeft: {
      flex: 1,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      borderRightWidth: Sizes.borderWidth,
      borderRightColor: colors.tintaPressed,
    },
    headerCellRight: {
      flex: 1,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
    },
    headerText: {
      ...Typography.caption,
      fontFamily: FontFamily.bold,
      color: colors.onSolid,
    },
    tableRow: {
      flexDirection: 'row',
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
    },
    tableRowLast: {
      flexDirection: 'row',
    },
    cellLeft: {
      flex: 1,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
      borderRightWidth: Sizes.borderWidth,
      borderRightColor: colors.garis,
      gap: Spacing.xs,
    },
    cellRight: {
      flex: 1,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
      gap: Spacing.xs,
    },
    cellLabel: {
      ...Typography.caption,
      color: colors.abu,
    },
    cellLabelDeposit: {
      ...Typography.caption,
      fontFamily: FontFamily.bold,
      color: colors.batalInk,
    },
    cellValue: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    cellValuePositive: {
      color: colors.lunasInk,
    },
    cellValueDanger: {
      color: colors.batalInk,
    },
    cellValueDeposit: {
      color: colors.batalInk,
    },
    cellValueMuted: {
      color: colors.abu,
    },
    footnoteBox: {
      gap: Spacing.xs,
      paddingHorizontal: Spacing.xs,
    },
    footnoteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    footnoteText: {
      ...Typography.caption,
      color: colors.abu,
      flex: 1,
      fontVariant: ['tabular-nums'],
    },
  });
