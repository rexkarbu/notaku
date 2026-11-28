import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Radius, Sizes, Spacing, Typography } from '@/constants/theme';
import { createOrder, listActiveOrders } from '@/repositories';
import type { ActiveOrderSummary } from '@/types/database';
import { formatRupiah, formatTimeHHmm } from '@/utils/format';

export default function TakeawayOrdersScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [orders, setOrders] = useState<ActiveOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const lockRef = useRef(false);

  const loadTakeawayOrders = useCallback(async () => {
    setError(null);
    try {
      const allActive = await listActiveOrders(db);
      setOrders(allActive.filter((item) => item.tableNumber === null));
    } catch {
      setError('Gagal memuat daftar bawa pulang. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      lockRef.current = false;
      void loadTakeawayOrders();
    }, [loadTakeawayOrders])
  );

  const handleCreateTakeaway = async () => {
    if (lockRef.current) {
      return;
    }
    lockRef.current = true;
    setCreating(true);
    setError(null);

    try {
      const created = await createOrder(db, { tableNumber: null });
      router.push({
        pathname: '/orders/[id]',
        params: { id: String(created.id) },
      });
    } catch {
      lockRef.current = false;
      setError('Pesanan bawa pulang belum dibuat. Coba lagi.');
    } finally {
      setCreating(false);
    }
  };

  const handleOpenOrder = (orderId: number) => {
    if (lockRef.current) {
      return;
    }
    lockRef.current = true;
    router.push({
      pathname: '/orders/[id]',
      params: { id: String(orderId) },
    });
  };

  const renderItem = ({ item }: { item: ActiveOrderSummary }) => (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => handleOpenOrder(item.orderId)}
      accessibilityRole="button"
      accessibilityLabel={`Bawa pulang ${item.note ?? `nomor ${item.orderId}`}, ${item.itemCount} item, ${formatRupiah(item.total)}`}
    >
      <View style={styles.cardInfo}>
        <Text style={styles.cardTitle}>
          {item.note ?? `Bawa Pulang #${item.orderId}`}
        </Text>
        <Text style={styles.cardMeta}>
          #{item.orderId} · {formatTimeHHmm(item.createdAt)} · {item.itemCount}{' '}
          item
        </Text>
      </View>

      <View style={styles.cardRight}>
        <Text style={styles.cardTotal}>{formatRupiah(item.total)}</Text>
        <Ionicons
          name="chevron-forward"
          size={Sizes.iconInline}
          color={Colors.abu}
        />
      </View>
    </Pressable>
  );

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={Colors.tinta} />
          <Text style={styles.stateText}>Memuat pesanan bawa pulang...</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={Colors.batal}
          />
          <Text style={styles.stateText}>{error}</Text>
          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.cardPressed,
            ]}
            onPress={() => {
              setLoading(true);
              void loadTakeawayOrders();
            }}
            accessibilityRole="button"
            accessibilityLabel="Coba muat ulang daftar bawa pulang"
          >
            <Text style={styles.secondaryButtonText}>Coba lagi</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.centerState}>
        <Text style={styles.stateText}>
          Belum ada pesanan bawa pulang aktif.
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.cardPressed,
          ]}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Kembali ke denah meja"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={Colors.tinta}
          />
        </Pressable>
        <Text style={styles.headerTitle}>Bawa Pulang</Text>
        {!loading && !error && (
          <Text style={styles.headerCount}>{orders.length} aktif</Text>
        )}
      </View>

      <FlatList
        data={loading || error ? [] : orders}
        keyExtractor={(item) => String(item.orderId)}
        renderItem={renderItem}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, Spacing.lg) },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
            creating && styles.disabledButton,
          ]}
          onPress={() => void handleCreateTakeaway()}
          disabled={creating}
          accessibilityRole="button"
          accessibilityLabel="Buat pesanan bawa pulang baru"
        >
          <Ionicons name="add" size={Sizes.iconButton} color={Colors.putih} />
          <Text style={styles.primaryButtonText}>
            {creating ? 'Membuat...' : 'Pesanan Bawa Pulang Baru'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.kertas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.putih,
    borderBottomWidth: Sizes.borderWidth,
    borderBottomColor: Colors.garis,
    paddingHorizontal: Spacing.sm,
    paddingRight: Spacing.lg,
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
  headerTitle: {
    ...Typography.screenTitle,
    color: Colors.tinta,
    flex: 1,
  },
  headerCount: {
    ...Typography.labelBold,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    padding: Spacing.lg,
    flexGrow: 1,
  },
  separator: {
    height: Spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.putih,
    borderWidth: Sizes.borderWidth,
    borderColor: Colors.garis,
    borderRadius: Radius.card,
    minHeight: Sizes.cardRowMinHeight,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  cardPressed: {
    backgroundColor: Colors.kertas,
  },
  cardInfo: {
    flex: 1,
    gap: Spacing.xs,
  },
  cardTitle: {
    ...Typography.bodyBold,
    color: Colors.arang,
  },
  cardMeta: {
    ...Typography.label,
    color: Colors.abu,
    fontVariant: ['tabular-nums'],
  },
  cardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 0,
  },
  cardTotal: {
    ...Typography.bodyBold,
    color: Colors.arang,
    fontVariant: ['tabular-nums'],
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  stateText: {
    ...Typography.body,
    color: Colors.abu,
    textAlign: 'center',
  },
  secondaryButton: {
    minHeight: Sizes.touchMin,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.button,
    backgroundColor: Colors.putih,
    borderWidth: Sizes.secondaryBorderWidth,
    borderColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    ...Typography.bodyBold,
    color: Colors.tinta,
  },
  bottomBar: {
    backgroundColor: Colors.putih,
    borderTopWidth: Sizes.borderWidth,
    borderTopColor: Colors.garis,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  primaryButton: {
    flexDirection: 'row',
    minHeight: Sizes.primaryButtonHeight,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  primaryButtonPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  primaryButtonText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
  disabledButton: {
    opacity: 0.6,
  },
});
