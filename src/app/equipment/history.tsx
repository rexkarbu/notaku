import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { listAllEquipmentLogs } from '@/repositories';
import type { DateRangeFilter, EquipmentLogEntry } from '@/types/database';
import { formatFriendlyError } from '@/utils/feedback';
import {
  formatDateTimeId,
  formatThousands,
  getLastNDaysLocalRange,
  getLocalDayUtcRange,
  getTodayLocalDate,
} from '@/utils/format';

type PeriodKey = 'today' | 'week' | 'all';
type KindKey = 'all' | 'add' | 'reduce';

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Hari ini' },
  { key: 'week', label: '7 hari' },
  { key: 'all', label: 'Semua' },
];

const KINDS: { key: KindKey; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'add', label: 'Tambah' },
  { key: 'reduce', label: 'Kurang' },
];

function resolveRange(period: PeriodKey): DateRangeFilter | undefined {
  const today = getTodayLocalDate();
  if (period === 'today') {
    return getLocalDayUtcRange(today);
  }
  if (period === 'week') {
    return getLastNDaysLocalRange(today, 7).range;
  }
  return undefined;
}

export default function EquipmentHistoryScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [period, setPeriod] = useState<PeriodKey>('today');
  const [kind, setKind] = useState<KindKey>('all');
  const [entries, setEntries] = useState<EquipmentLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setEntries(await listAllEquipmentLogs(db, { range: resolveRange(period) }));
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat riwayat alat.'));
    } finally {
      setLoading(false);
    }
  }, [db, period]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const visible = useMemo(
    () =>
      entries.filter((entry) =>
        kind === 'add' ? entry.delta > 0 : kind === 'reduce' ? entry.delta < 0 : true
      ),
    [entries, kind]
  );

  const totals = useMemo(() => {
    let added = 0;
    let reduced = 0;
    for (const entry of entries) {
      if (entry.delta > 0) {
        added += entry.delta;
      } else {
        reduced += Math.abs(entry.delta);
      }
    }
    return { added, reduced };
  }, [entries]);

  const renderEntry = ({ item }: { item: EquipmentLogEntry }) => {
    const isPositive = item.delta > 0;
    return (
      <View style={styles.row}>
        <View style={styles.rowTop}>
          <Text style={styles.itemName} numberOfLines={2}>
            {item.equipmentName}
          </Text>
          <View style={styles.deltaTag}>
            <Ionicons
              name={isPositive ? 'add-circle' : 'remove-circle'}
              size={Sizes.iconBadge}
              color={isPositive ? colors.lunasInk : colors.batalInk}
            />
            <Text
              style={[
                styles.deltaText,
                isPositive ? styles.plus : styles.minus,
              ]}
            >
              {isPositive ? '+' : '-'}
              {formatThousands(Math.abs(item.delta))} {item.unit}
            </Text>
          </View>
        </View>
        <Text style={styles.meta}>
          Sisa {formatThousands(item.balanceAfter)} {item.unit} ·{' '}
          {formatDateTimeId(item.createdAt)}
        </Text>
        {item.note && <Text style={styles.note}>{item.note}</Text>}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <View
        style={[styles.header, { paddingTop: Math.max(insets.top, Spacing.md) }]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={Sizes.iconButton} color={colors.arang} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Riwayat Alat
        </Text>
      </View>

      <View style={styles.controls}>
        <View style={styles.chipRow}>
          {PERIODS.map((option) => {
            const active = period === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setLoading(true);
                  setPeriod(option.key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.chipRow}>
          {KINDS.map((option) => {
            const active = kind === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setKind(option.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryCell}>
          <Text style={styles.summaryLabel}>Total ditambah</Text>
          <Text style={[styles.summaryValue, styles.plus]}>
            +{formatThousands(totals.added)}
          </Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryCell}>
          <Text style={styles.summaryLabel}>Total dikurangi</Text>
          <Text style={[styles.summaryValue, styles.minus]}>
            -{formatThousands(totals.reduced)}
          </Text>
        </View>
      </View>

      {error && <Text style={styles.errorText}>{error}</Text>}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tinta} />
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons name="time-outline" size={Sizes.iconLarge} color={colors.abu} />
          <Text style={styles.emptyTitle}>Belum ada perubahan</Text>
          <Text style={styles.stateText}>
            Perubahan jumlah alat pada periode ini akan muncul di sini.
          </Text>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderEntry}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.lg },
          ]}
        />
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.kertas },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.sm,
      paddingBottom: Spacing.sm,
      gap: Spacing.xs,
    },
    backButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    pressed: { backgroundColor: colors.surfacePressed },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
    },
    controls: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      gap: Spacing.sm,
    },
    chipRow: { flexDirection: 'row', gap: Spacing.sm },
    chip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    chipActive: { backgroundColor: colors.tinta, borderColor: colors.tinta },
    chipText: { ...Typography.label, color: colors.arang },
    chipTextActive: { ...Typography.labelBold, color: colors.onSolid },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      marginHorizontal: Spacing.lg,
      marginVertical: Spacing.md,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
    },
    summaryCell: { flex: 1, alignItems: 'center', gap: Spacing.xs },
    summaryDivider: {
      width: Sizes.borderWidth,
      alignSelf: 'stretch',
      backgroundColor: colors.garis,
    },
    summaryLabel: { ...Typography.caption, color: colors.abu },
    summaryValue: {
      ...Typography.sectionTitle,
      fontVariant: ['tabular-nums'],
    },
    plus: { color: colors.lunasInk },
    minus: { color: colors.batalInk },
    errorText: {
      ...Typography.label,
      color: colors.batalInk,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.sm,
    },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.xl,
      gap: Spacing.md,
    },
    emptyTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
      textAlign: 'center',
    },
    stateText: { ...Typography.body, color: colors.abu, textAlign: 'center' },
    listContent: { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
    row: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    itemName: { ...Typography.bodyBold, color: colors.arang, flex: 1 },
    deltaTag: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
    deltaText: { ...Typography.bodyBold, fontVariant: ['tabular-nums'] },
    meta: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    note: { ...Typography.label, color: colors.arang },
  });
