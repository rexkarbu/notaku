import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  KasbonPayModal,
  type KasbonPayPayload,
} from '@/components/KasbonPayModal';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createKasbon,
  deleteKasbon,
  listKasbonPayments,
  listKasbons,
  payKasbon,
} from '@/repositories';
import type { Kasbon, KasbonPayment, KasbonStatus } from '@/types/database';
import { consumeFlashMessage, formatFriendlyError } from '@/utils/feedback';
import {
  formatDateTimeId,
  formatRupiah,
  parseRupiahInput,
} from '@/utils/format';

type TabKey = 'open' | 'paid' | 'all';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'open', label: 'Belum Lunas' },
  { key: 'paid', label: 'Lunas' },
  { key: 'all', label: 'Semua' },
];

export default function KasbonListScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);

  const [tab, setTab] = useState<TabKey>('open');
  const [search, setSearch] = useState('');
  const [kasbons, setKasbons] = useState<Kasbon[]>([]);
  const [allKasbons, setAllKasbons] = useState<Kasbon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [selectedKasbon, setSelectedKasbon] = useState<Kasbon | null>(null);
  const [selectedPayments, setSelectedPayments] = useState<KasbonPayment[]>([]);
  const [paying, setPaying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState('');
  const [newAmountText, setNewAmountText] = useState('');
  const [newNote, setNewNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadKasbons = useCallback(async () => {
    setError(null);
    try {
      const statusFilter: KasbonStatus | undefined =
        tab === 'all' ? undefined : tab;
      const trimmedSearch = search.trim();
      const [filtered, allRows] = await Promise.all([
        listKasbons(db, {
          status: statusFilter,
          search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
        }),
        listKasbons(db),
      ]);
      setKasbons(filtered);
      setAllKasbons(allRows);
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat daftar kasbon.'));
    } finally {
      setLoading(false);
    }
  }, [db, search, tab]);

  useFocusEffect(
    useCallback(() => {
      const flash = consumeFlashMessage();
      if (flash) {
        showToast(flash);
      }
      void loadKasbons();
    }, [loadKasbons, showToast])
  );

  const summary = useMemo(() => {
    let openCount = 0;
    let openTotal = 0;
    let paidCount = 0;
    for (const item of allKasbons) {
      if (item.status === 'open') {
        openCount += 1;
        openTotal += item.remainingAmount;
      } else {
        paidCount += 1;
      }
    }
    return { openCount, openTotal, paidCount };
  }, [allKasbons]);

  const openKasbonDetail = async (item: Kasbon) => {
    setModalError(null);
    setSelectedKasbon(item);
    try {
      const rows = await listKasbonPayments(db, item.id);
      setSelectedPayments(rows);
    } catch {
      setSelectedPayments([]);
    }
  };

  const handlePayKasbon = async (payload: KasbonPayPayload) => {
    if (!selectedKasbon || paying || deleting) {
      return;
    }
    setPaying(true);
    setModalError(null);
    try {
      const updated = await payKasbon(db, selectedKasbon.id, payload);
      setSelectedKasbon(null);
      setSelectedPayments([]);
      await loadKasbons();
      showToast(
        updated.status === 'paid'
          ? `Kasbon ${updated.customerName} lunas!`
          : `Cicilan ${formatRupiah(payload.amount)} dicatat. Sisa ${formatRupiah(updated.remainingAmount)}.`
      );
    } catch (err) {
      setModalError(formatFriendlyError(err, 'Gagal mencatat pembayaran kasbon.'));
    } finally {
      setPaying(false);
    }
  };

  const handleDeleteKasbon = async (id: number) => {
    if (paying || deleting) {
      return;
    }
    setDeleting(true);
    setModalError(null);
    try {
      await deleteKasbon(db, id);
      setSelectedKasbon(null);
      setSelectedPayments([]);
      await loadKasbons();
      showToast('Catatan kasbon dihapus.');
    } catch (err) {
      setModalError(formatFriendlyError(err, 'Gagal menghapus kasbon.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateManual = async () => {
    if (creating) {
      return;
    }
    const name = newCustomer.trim();
    const amount = parseRupiahInput(newAmountText);
    if (name.length === 0) {
      setCreateError('Nama pelanggan tidak boleh kosong.');
      return;
    }
    if (amount === null || amount <= 0) {
      setCreateError('Nominal kasbon harus lebih dari Rp 0.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      await createKasbon(db, {
        customerName: name,
        totalAmount: amount,
        note: newNote.trim().length > 0 ? newNote.trim() : null,
      });
      setAddModalOpen(false);
      setNewCustomer('');
      setNewAmountText('');
      setNewNote('');
      await loadKasbons();
      showToast(`Kasbon ${name} ditambahkan.`);
    } catch (err) {
      setCreateError(formatFriendlyError(err, 'Gagal menambahkan kasbon.'));
    } finally {
      setCreating(false);
    }
  };

  const renderItem = ({ item }: { item: Kasbon }) => {
    const isPaid = item.status === 'paid';
    return (
      <Pressable
        style={({ pressed }) => [styles.rowCard, pressed && styles.rowPressed]}
        onPress={() => void openKasbonDetail(item)}
        accessibilityRole="button"
        accessibilityLabel={`Kasbon ${item.customerName}, sisa ${formatRupiah(item.remainingAmount)}`}
      >
        <View style={styles.rowTop}>
          <Text style={styles.customerName} numberOfLines={2}>
            {item.customerName}
          </Text>
          <View style={[styles.statusBadge, isPaid ? styles.badgePaid : styles.badgeOpen]}>
            <Ionicons
              name={isPaid ? 'checkmark-circle' : 'time-outline'}
              size={Sizes.iconBadge}
              color={isPaid ? colors.onSolid : colors.onKopi}
            />
            <Text style={isPaid ? styles.badgePaidText : styles.badgeOpenText}>
              {isPaid ? 'Lunas' : 'Belum Lunas'}
            </Text>
          </View>
        </View>

        {item.itemsSummary && (
          <Text style={styles.itemsSummary} numberOfLines={2}>
            {item.itemsSummary}
          </Text>
        )}

        {item.note && (
          <Text style={styles.noteText} numberOfLines={1}>
            {item.note}
          </Text>
        )}

        <Text style={styles.dateText}>
          Dicatat {formatDateTimeId(item.createdAt)}
          {item.paidAt ? ` · Lunas ${formatDateTimeId(item.paidAt)}` : ''}
        </Text>

        <View style={styles.rowFooter}>
          <View style={styles.amountCol}>
            <Text style={styles.amountMeta}>
              Total {formatRupiah(item.totalAmount)} · Dibayar{' '}
              {formatRupiah(item.paidAmount)}
            </Text>
            <Text style={isPaid ? styles.remainingPaid : styles.remainingOpen}>
              {isPaid ? 'Lunas' : `Sisa ${formatRupiah(item.remainingAmount)}`}
            </Text>
          </View>

          {!isPaid && (
            <Pressable
              style={({ pressed }) => [
                styles.payBtn,
                pressed && styles.payBtnPressed,
              ]}
              onPress={() => void openKasbonDetail(item)}
              accessibilityRole="button"
              accessibilityLabel={`Bayar atau cicil kasbon ${item.customerName}`}
            >
              <Text style={styles.payBtnText}>Bayar / Cicil</Text>
            </Pressable>
          )}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.screen}>
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top, Spacing.md) },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={colors.arang}
          />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Kasbon Pelanggan
        </Text>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryCol}>
          <Text style={styles.summaryLabel}>
            Piutang belum lunas ({summary.openCount})
          </Text>
          <Text style={styles.summaryTotalOpen}>
            {formatRupiah(summary.openTotal)}
          </Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryCol}>
          <Text style={styles.summaryLabel}>Sudah lunas</Text>
          <Text style={styles.summaryPaidCount}>{summary.paidCount} catatan</Text>
        </View>
      </View>

      <View style={styles.controls}>
        <View style={styles.tabRow}>
          {TABS.map((option) => {
            const active = tab === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setTab(option.key)}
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

        <View style={styles.searchBox}>
          <Ionicons name="search" size={Sizes.iconInline} color={colors.abu} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari nama pelanggan atau catatan..."
            placeholderTextColor={colors.abu}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Cari kasbon pelanggan"
          />
          {search.length > 0 && (
            <Pressable
              onPress={() => setSearch('')}
              hitSlop={Sizes.hitSlop}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
            >
              <Ionicons
                name="close-circle"
                size={Sizes.iconInline}
                color={colors.abu}
              />
            </Pressable>
          )}
        </View>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            onPress={() => void loadKasbons()}
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>Coba lagi</Text>
          </Pressable>
        </View>
      )}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tinta} />
          <Text style={styles.stateText}>Memuat daftar kasbon...</Text>
        </View>
      ) : kasbons.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons
            name="book-outline"
            size={Sizes.iconLarge}
            color={colors.abu}
          />
          <Text style={styles.emptyTitle}>
            {tab === 'open'
              ? 'Tidak ada kasbon belum lunas'
              : 'Belum ada catatan kasbon'}
          </Text>
          <Text style={styles.stateText}>
            Pilih metode Kasbon saat membayar pesanan meja, atau ketuk tombol + di kanan bawah untuk mencatat kasbon manual.
          </Text>
        </View>
      ) : (
        <FlatList
          data={kasbons}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom:
                Sizes.fabSize + Spacing.xl + Math.max(insets.bottom, Spacing.md),
            },
          ]}
        />
      )}

      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom: Math.max(insets.bottom, Spacing.lg) },
          pressed && styles.fabPressed,
        ]}
        onPress={() => {
          setCreateError(null);
          setAddModalOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Tambah kasbon manual"
      >
        <Ionicons name="add" size={Sizes.iconFab} color={colors.onSolid} />
      </Pressable>

      {toastMessage && (
        <View
          style={[
            styles.toast,
            {
              bottom:
                Math.max(insets.bottom, Spacing.lg) + Spacing.xxl + Spacing.lg,
            },
          ]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}

      <KasbonPayModal
        visible={selectedKasbon !== null}
        kasbon={selectedKasbon}
        payments={selectedPayments}
        saving={paying}
        deleting={deleting}
        error={modalError}
        onPay={(payload) => void handlePayKasbon(payload)}
        onDelete={(id) => void handleDeleteKasbon(id)}
        onClose={() => {
          if (!paying && !deleting) {
            setSelectedKasbon(null);
            setSelectedPayments([]);
          }
        }}
      />

      <Modal
        visible={addModalOpen}
        transparent
        animationType="none"
        onRequestClose={creating ? undefined : () => setAddModalOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={creating ? undefined : () => setAddModalOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Tutup tambah kasbon manual"
        >
          <Pressable
            style={styles.modalCard}
            onPress={(event) => event.stopPropagation()}
          >
            <Text style={styles.modalTitle}>Tambah Kasbon Manual</Text>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Nama pelanggan</Text>
              <TextInput
                style={styles.input}
                value={newCustomer}
                onChangeText={(next) => {
                  setCreateError(null);
                  setNewCustomer(next);
                }}
                placeholder="Contoh: Pak Budi"
                placeholderTextColor={colors.abu}
                editable={!creating}
              />
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Nominal (Rp)</Text>
              <TextInput
                style={styles.input}
                value={newAmountText}
                onChangeText={(next) => {
                  setCreateError(null);
                  setNewAmountText(next.replace(/\D/g, ''));
                }}
                placeholder="0"
                placeholderTextColor={colors.abu}
                keyboardType="number-pad"
                editable={!creating}
              />
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Catatan (opsional)</Text>
              <TextInput
                style={styles.input}
                value={newNote}
                onChangeText={setNewNote}
                placeholder="Contoh: Kopi + rokok 1 bungkus"
                placeholderTextColor={colors.abu}
                editable={!creating}
              />
            </View>
            {createError && <Text style={styles.errorText}>{createError}</Text>}
            <View style={styles.modalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.modalBtn,
                  styles.modalCancelBtn,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => setAddModalOpen(false)}
                disabled={creating}
                accessibilityRole="button"
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.modalBtn,
                  styles.modalSaveBtn,
                  pressed && styles.fabPressed,
                  creating && styles.disabledBtn,
                ]}
                onPress={() => void handleCreateManual()}
                disabled={creating}
                accessibilityRole="button"
              >
                <Text style={styles.payBtnText}>
                  {creating ? 'Menyimpan...' : 'Simpan'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemeColors, shadow: ThemeShadow) =>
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
    pressedSurface: { backgroundColor: colors.surfacePressed },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
    },
    summaryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      marginHorizontal: Spacing.lg,
      marginTop: Spacing.md,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
    },
    summaryCol: { flex: 1, gap: Spacing.xs },
    summaryDivider: {
      width: Sizes.borderWidth,
      alignSelf: 'stretch',
      backgroundColor: colors.garis,
      marginHorizontal: Spacing.md,
    },
    summaryLabel: { ...Typography.caption, color: colors.abu },
    summaryTotalOpen: {
      ...Typography.sectionTitle,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
    },
    summaryPaidCount: {
      ...Typography.sectionTitle,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    controls: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      paddingBottom: Spacing.sm,
      gap: Spacing.sm,
    },
    tabRow: { flexDirection: 'row', gap: Spacing.sm },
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
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      minHeight: Sizes.touchMin,
      gap: Spacing.sm,
    },
    searchInput: {
      flex: 1,
      ...Typography.body,
      color: colors.arang,
      paddingVertical: Spacing.sm,
    },
    errorBanner: {
      marginHorizontal: Spacing.lg,
      marginBottom: Spacing.sm,
      padding: Spacing.md,
      borderRadius: Radius.card,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batal,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    errorText: { ...Typography.label, color: colors.batalInk, flex: 1 },
    retryText: { ...Typography.labelBold, color: colors.tintaInk },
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
    listContent: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.xs,
      gap: Spacing.sm,
    },
    rowCard: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.xs,
    },
    rowPressed: { backgroundColor: colors.surfacePressed },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    customerName: { ...Typography.bodyBold, color: colors.arang, flex: 1 },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      borderRadius: Radius.chip,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.xs,
    },
    badgeOpen: { backgroundColor: colors.kopi },
    badgePaid: { backgroundColor: colors.lunas },
    badgeOpenText: { ...Typography.caption, color: colors.onKopi },
    badgePaidText: { ...Typography.caption, color: colors.onSolid },
    itemsSummary: { ...Typography.label, color: colors.arang },
    noteText: { ...Typography.caption, color: colors.abu },
    dateText: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    rowFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      marginTop: Spacing.xs,
      paddingTop: Spacing.sm,
      gap: Spacing.sm,
    },
    amountCol: { flex: 1, gap: Spacing.xs },
    amountMeta: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    remainingOpen: {
      ...Typography.bodyBold,
      color: colors.batalInk,
      fontVariant: ['tabular-nums'],
    },
    remainingPaid: {
      ...Typography.bodyBold,
      color: colors.lunasInk,
      fontVariant: ['tabular-nums'],
    },
    payBtn: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.lunas,
      justifyContent: 'center',
      alignItems: 'center',
    },
    payBtnPressed: { backgroundColor: colors.lunasPressed },
    payBtnText: { ...Typography.labelBold, color: colors.onSolid },
    fab: {
      position: 'absolute',
      right: Spacing.lg,
      width: Sizes.fabSize,
      height: Sizes.fabSize,
      borderRadius: Radius.chip,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      ...shadow.floating,
    },
    fabPressed: { backgroundColor: colors.tintaPressed },
    toast: {
      position: 'absolute',
      left: Spacing.lg,
      right: Spacing.lg,
      backgroundColor: colors.toastBg,
      borderRadius: Radius.button,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      alignItems: 'center',
      ...shadow.floating,
    },
    toastText: {
      ...Typography.label,
      color: colors.toastText,
      textAlign: 'center',
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.lg,
    },
    modalCard: {
      width: '100%',
      maxWidth: Sizes.modalMaxWidth,
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    modalTitle: { ...Typography.sectionTitle, color: colors.arang },
    fieldGroup: { gap: Spacing.xs },
    fieldLabel: { ...Typography.labelBold, color: colors.arang },
    input: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      ...Typography.body,
      color: colors.arang,
    },
    modalActions: { flexDirection: 'row', gap: Spacing.sm },
    modalBtn: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalCancelBtn: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.controlBorder,
    },
    modalCancelText: { ...Typography.bodyBold, color: colors.arang },
    modalSaveBtn: { backgroundColor: colors.tinta },
    disabledBtn: { opacity: 0.6 },
  });
