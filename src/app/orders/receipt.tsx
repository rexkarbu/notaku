import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  Radius,
  ReceiptTypography,
  Sizes,
  Spacing,
  type ThemeColors,
  type ThemeShadow,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { deleteOrder, getOrderById } from '@/repositories';
import type { OrderWithItems } from '@/types/database';
import {
  consumeFlashMessage,
  formatFriendlyError,
  setFlashMessage,
} from '@/utils/feedback';
import {
  formatDateTimeId,
  formatPaymentMethodLabel,
  formatReceiptText,
  formatRupiah,
} from '@/utils/format';
import {
  DEFAULT_WARKOP_NAME,
  getWarkopName,
  setWarkopName,
} from '@/utils/settings';

const RECEIPT_DIVIDER = '- - - - - - - - - - - - - - - -';

export default function ReceiptScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadow), [colors, shadow]);
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>();
  const isFromReport = from === 'report';

  const orderId = useMemo(() => {
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const receiptShotRef = useRef<ViewShotRef | null>(null);

  const [order, setOrder] = useState<OrderWithItems | null>(null);
  const [warkopName, setWarkopNameState] = useState(DEFAULT_WARKOP_NAME);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [sharingImage, setSharingImage] = useState(false);

  const [editNameOpen, setEditNameOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [flashMessage, setFlashMessageState] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (orderId === null) {
      setLoadError('Struk tidak valid.');
      setLoading(false);
      return;
    }

    setLoadError(null);
    try {
      const [loadedOrder, storedName] = await Promise.all([
        getOrderById(db, orderId),
        getWarkopName(),
      ]);

      if (!loadedOrder) {
        setLoadError('Pesanan tidak ditemukan.');
        return;
      }

      setOrder(loadedOrder);
      setWarkopNameState(storedName);
    } catch {
      setLoadError('Gagal memuat struk pembayaran. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [db, orderId]);

  useFocusEffect(
    useCallback(() => {
      const pending = consumeFlashMessage();
      if (pending) {
        setFlashMessageState(pending);
      }
      void loadData();
    }, [loadData])
  );

  useEffect(() => {
    if (!flashMessage) {
      return;
    }
    const timer = setTimeout(() => setFlashMessageState(null), 2500);
    return () => clearTimeout(timer);
  }, [flashMessage]);

  const handleOpenEditName = () => {
    setNameInput(warkopName);
    setNameError(null);
    setEditNameOpen(true);
  };

  const handleSaveWarkopName = async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length === 0) {
      setNameError('Nama warkop tidak boleh kosong.');
      return;
    }

    setSavingName(true);
    try {
      const saved = await setWarkopName(trimmed);
      setWarkopNameState(saved);
      setEditNameOpen(false);
    } catch (err) {
      setNameError(
        formatFriendlyError(err, 'Nama warkop belum tersimpan. Coba lagi.')
      );
    } finally {
      setSavingName(false);
    }
  };

  const handleShareText = async () => {
    if (!order) {
      return;
    }
    setShareSheetOpen(false);
    setShareError(null);
    try {
      await Share.share({
        message: formatReceiptText(order, warkopName),
      });
    } catch {
      setShareError('Tidak dapat membagikan struk sebagai teks.');
    }
  };

  const handleShareImage = async () => {
    if (!order || !receiptShotRef.current) {
      return;
    }
    setShareSheetOpen(false);
    setSharingImage(true);
    setShareError(null);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setShareError('Fitur bagikan gambar tidak tersedia di perangkat ini.');
        return;
      }
      const uri = await receiptShotRef.current.capture();
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Bagikan struk',
      });
    } catch {
      setShareError('Tidak dapat membagikan gambar struk. Coba lagi.');
    } finally {
      setSharingImage(false);
    }
  };

  const handleDone = () => {
    if (isFromReport && router.canGoBack()) {
      router.back();
      return;
    }
    setFlashMessage('Pembayaran selesai');
    router.replace('/');
  };

  const handleEditOrder = () => {
    if (!order) {
      return;
    }
    setDeleteError(null);
    router.push({
      pathname: '/orders/edit-paid',
      params: { id: String(order.id) },
    });
  };

  const handleConfirmDeleteOrder = async () => {
    if (!order || deleting) {
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const deleted = await deleteOrder(db, order.id);
      if (!deleted) {
        setDeleteError('Pesanan sudah tidak ada.');
        setDeleteConfirmOpen(false);
        return;
      }
      setDeleteConfirmOpen(false);
      setFlashMessage('Pesanan dihapus');
      if (isFromReport && router.canGoBack()) {
        router.back();
        return;
      }
      router.replace('/');
    } catch (err) {
      setDeleteError(
        formatFriendlyError(err, 'Gagal menghapus pesanan. Coba lagi.')
      );
      setDeleteConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
          <Text style={styles.headerTitle}>Struk pembayaran</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Menyiapkan struk...</Text>
        </View>
      </View>
    );
  }

  if (loadError || !order || order.status !== 'paid') {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
          <Text style={styles.headerTitle}>Struk pembayaran</Text>
        </View>
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
          />
          <Text style={styles.stateText}>
            {loadError ?? 'Struk hanya tersedia untuk pesanan yang sudah lunas.'}
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              styles.compactButton,
              pressed && styles.primaryButtonPressed,
            ]}
            onPress={() => router.replace('/')}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke denah meja"
          >
            <Text style={styles.primaryButtonText}>Kembali ke denah</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const targetLabel =
    order.tableNumber !== null ? `Meja ${order.tableNumber}` : 'Bawa Pulang';
  const paidDateLabel = formatDateTimeId(order.paidAt ?? order.createdAt);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]}>
        <View style={styles.headerLeft}>
          {isFromReport ? (
            <Pressable
              style={({ pressed }) => [
                styles.backButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={handleDone}
              accessibilityRole="button"
              accessibilityLabel="Kembali ke laporan"
            >
              <Ionicons
                name="arrow-back"
                size={Sizes.iconButton}
                color={colors.tintaInk}
              />
            </Pressable>
          ) : (
            <Ionicons
              name="checkmark-circle-outline"
              size={Sizes.iconButton}
              color={colors.lunasInk}
            />
          )}
          <Text style={styles.headerTitle}>
            {isFromReport ? 'Struk transaksi' : 'Pembayaran lunas'}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.editNameButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={handleOpenEditName}
          accessibilityRole="button"
          accessibilityLabel="Atur nama warkop"
        >
          <Ionicons
            name="create-outline"
            size={Sizes.iconInline}
            color={colors.tintaInk}
          />
          <Text style={styles.editNameText}>Nama Warkop</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {flashMessage && (
          <View style={styles.flashBanner}>
            <Ionicons
              name="checkmark-circle-outline"
              size={Sizes.iconInline}
              color={colors.toastText}
            />
            <Text style={styles.flashBannerText}>{flashMessage}</Text>
          </View>
        )}

        {order.updatedAt && (
          <View style={styles.editedBanner}>
            <Ionicons
              name="create-outline"
              size={Sizes.iconInline}
              color={colors.onKopi}
            />
            <Text style={styles.editedBannerText}>
              Pesanan pernah diedit · {formatDateTimeId(order.updatedAt)}
            </Text>
          </View>
        )}

        <ViewShot
          ref={receiptShotRef}
          style={styles.receiptCard}
          options={{
            format: 'png',
            quality: 1,
            fileName: `struk-notaku-${order.id}`,
          }}
        >
          <Text style={styles.receiptStoreName}>{warkopName}</Text>
          <Text style={styles.receiptMeta}>{paidDateLabel}</Text>
          <Text style={styles.receiptMeta}>{targetLabel}</Text>
          <Text style={styles.receiptMeta}>
            Metode: {formatPaymentMethodLabel(order.paymentMethod)}
          </Text>
          {order.note ? (
            <Text style={styles.receiptMeta}>Catatan: {order.note}</Text>
          ) : null}
          {order.updatedAt ? (
            <Text style={styles.receiptMeta}>
              Status: Diedit ({formatDateTimeId(order.updatedAt)})
            </Text>
          ) : null}

          <Text style={styles.receiptDivider}>{RECEIPT_DIVIDER}</Text>

          <View style={styles.receiptItems}>
            {order.items.map((item) => (
              <View key={item.id} style={styles.receiptItemBlock}>
                <Text style={styles.receiptItemName}>{item.productName}</Text>
                <View style={styles.receiptLine}>
                  <Text style={styles.receiptQtyPrice}>
                    {item.quantity} x{' '}
                    {item.unitPrice === 0
                      ? 'Gratis'
                      : formatRupiah(item.unitPrice)}
                  </Text>
                  <Text style={styles.receiptAmount}>
                    {formatRupiah(item.unitPrice * item.quantity)}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <Text style={styles.receiptDivider}>{RECEIPT_DIVIDER}</Text>

          <View style={styles.receiptTotals}>
            <View style={styles.receiptLine}>
              <Text style={styles.receiptTotalLabel}>Total</Text>
              <Text style={styles.receiptTotalValue}>
                {formatRupiah(order.total)}
              </Text>
            </View>
            {order.paymentMethod === 'qris' ? (
              <View style={styles.receiptLine}>
                <Text style={styles.receiptMeta}>Bayar (QRIS)</Text>
                <Text style={styles.receiptAmount}>
                  {formatRupiah(order.cashReceived ?? order.total)}
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.receiptLine}>
                  <Text style={styles.receiptMeta}>Tunai</Text>
                  <Text style={styles.receiptAmount}>
                    {formatRupiah(order.cashReceived ?? 0)}
                  </Text>
                </View>
                <View style={styles.receiptLine}>
                  <Text style={styles.receiptTotalLabel}>Kembalian</Text>
                  <Text style={styles.receiptTotalValue}>
                    {formatRupiah(order.changeAmount ?? 0)}
                  </Text>
                </View>
              </>
            )}
          </View>

          <Text style={styles.receiptDivider}>{RECEIPT_DIVIDER}</Text>
          <Text style={styles.receiptFooter}>Terima kasih sudah mampir!</Text>
        </ViewShot>

        {shareError && (
          <View style={styles.errorBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={Sizes.iconInline}
              color={colors.batalInk}
            />
            <Text style={styles.errorBannerText}>{shareError}</Text>
          </View>
        )}

        {deleteError && (
          <View style={styles.errorBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={Sizes.iconInline}
              color={colors.batalInk}
            />
            <Text style={styles.errorBannerText}>{deleteError}</Text>
          </View>
        )}

        <View style={styles.receiptActionsRow}>
          <Pressable
            style={({ pressed }) => [
              styles.editOrderButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={handleEditOrder}
            disabled={deleting}
            accessibilityRole="button"
            accessibilityLabel="Edit pesanan ini"
          >
            <Ionicons
              name="create-outline"
              size={Sizes.iconInline}
              color={colors.tintaInk}
            />
            <Text style={styles.editOrderButtonText}>Edit Pesanan</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.deleteOrderButton,
              pressed && styles.pressedSurface,
            ]}
            onPress={() => {
              setDeleteError(null);
              setDeleteConfirmOpen(true);
            }}
            disabled={deleting}
            accessibilityRole="button"
            accessibilityLabel="Hapus pesanan selesai"
          >
            <Ionicons
              name="trash-outline"
              size={Sizes.iconInline}
              color={colors.batalInk}
            />
            <Text style={styles.deleteOrderButtonText}>Hapus</Text>
          </Pressable>
        </View>
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, Spacing.md) },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
            sharingImage && styles.disabledButton,
          ]}
          onPress={() => setShareSheetOpen(true)}
          disabled={sharingImage}
          accessibilityRole="button"
          accessibilityLabel="Bagikan struk"
        >
          <Ionicons
            name="share-outline"
            size={Sizes.iconInline}
            color={colors.onSolid}
          />
          <Text style={styles.primaryButtonText}>
            {sharingImage ? 'Menyiapkan...' : 'Bagikan'}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.doneButton,
            pressed && styles.pressedSurface,
          ]}
          onPress={handleDone}
          accessibilityRole="button"
          accessibilityLabel={
            isFromReport
              ? 'Tutup struk dan kembali ke laporan'
              : 'Selesai dan kembali ke denah meja'
          }
        >
          <Text style={styles.doneButtonText}>
            {isFromReport ? 'Tutup' : 'Selesai'}
          </Text>
        </Pressable>
      </View>

      <Modal
        visible={shareSheetOpen}
        transparent
        animationType="none"
        onRequestClose={() => setShareSheetOpen(false)}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setShareSheetOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Tutup pilihan bagikan struk"
        >
          <Pressable
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, Spacing.lg) },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <Text style={styles.sheetTitle}>Bagikan struk</Text>

            <Pressable
              style={({ pressed }) => [
                styles.sheetOptionPrimary,
                pressed && styles.primaryButtonPressed,
              ]}
              onPress={() => void handleShareImage()}
              accessibilityRole="button"
              accessibilityLabel="Bagikan struk sebagai gambar"
            >
              <Ionicons
                name="image-outline"
                size={Sizes.iconInline}
                color={colors.onSolid}
              />
              <Text style={styles.primaryButtonText}>Bagikan sebagai gambar</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.sheetOptionSecondary,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => void handleShareText()}
              accessibilityRole="button"
              accessibilityLabel="Bagikan struk sebagai teks"
            >
              <Ionicons
                name="document-text-outline"
                size={Sizes.iconInline}
                color={colors.tintaInk}
              />
              <Text style={styles.secondaryButtonText}>Bagikan sebagai teks</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.sheetCancelButton,
                pressed && styles.pressedSurface,
              ]}
              onPress={() => setShareSheetOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Batal bagikan"
            >
              <Text style={styles.modalCancelText}>Batal</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={editNameOpen}
        transparent
        animationType="none"
        onRequestClose={() => (savingName ? undefined : setEditNameOpen(false))}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => (savingName ? undefined : setEditNameOpen(false))}
          accessibilityRole="button"
          accessibilityLabel="Tutup pengaturan nama warkop"
        >
          <Pressable
            style={styles.modalCard}
            onPress={(event) => event.stopPropagation()}
          >
            <Text style={styles.modalTitle}>Nama warkop di struk</Text>
            <TextInput
              style={[styles.modalInput, nameError && styles.modalInputError]}
              value={nameInput}
              onChangeText={(text) => {
                setNameInput(text);
                if (nameError) {
                  setNameError(null);
                }
              }}
              placeholder="Contoh: Warkop Pak Slamet"
              placeholderTextColor={colors.abu}
              maxLength={60}
              editable={!savingName}
              accessibilityLabel="Nama warkop"
            />
            {nameError && <Text style={styles.modalErrorText}>{nameError}</Text>}

            <View style={styles.modalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.modalCancelButton,
                  pressed && styles.pressedSurface,
                ]}
                onPress={() => setEditNameOpen(false)}
                disabled={savingName}
                accessibilityRole="button"
                accessibilityLabel="Batal"
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.modalSaveButton,
                  pressed && styles.primaryButtonPressed,
                  savingName && styles.disabledButton,
                ]}
                onPress={() => void handleSaveWarkopName()}
                disabled={savingName}
                accessibilityRole="button"
                accessibilityLabel="Simpan nama warkop"
              >
                <Text style={styles.modalSaveText}>
                  {savingName ? 'Menyimpan...' : 'Simpan'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={deleteConfirmOpen}
        title="Hapus pesanan ini?"
        message={`Transaksi ${targetLabel} senilai ${formatRupiah(order.total)} akan dihapus permanen dan omzet di laporan ikut berkurang.`}
        confirmLabel={deleting ? 'Menghapus...' : 'Hapus'}
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDeleteOrder()}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, shadow: ThemeShadow) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.kertas,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.putih,
      borderBottomWidth: Sizes.borderWidth,
      borderBottomColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.md,
      gap: Spacing.sm,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      flex: 1,
    },
    backButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: -Spacing.sm,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flexShrink: 1,
    },
    editNameButton: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      gap: Spacing.xs,
    },
    editNameText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
    },
    pressedSurface: {
      backgroundColor: colors.surfacePressed,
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
      color: colors.abu,
      textAlign: 'center',
    },
    scrollContent: {
      padding: Spacing.lg,
      alignItems: 'center',
      gap: Spacing.lg,
    },
    flashBanner: {
      width: '100%',
      maxWidth: Sizes.receiptMaxWidth,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.toastBg,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    flashBannerText: {
      ...Typography.bodyBold,
      color: colors.toastText,
      flex: 1,
    },
    editedBanner: {
      width: '100%',
      maxWidth: Sizes.receiptMaxWidth,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.kopi,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.kopiBorder,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    editedBannerText: {
      ...Typography.labelBold,
      color: colors.onKopi,
      flex: 1,
    },
    receiptActionsRow: {
      width: '100%',
      maxWidth: Sizes.receiptMaxWidth,
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    editOrderButton: {
      flex: 1,
      flexDirection: 'row',
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.md,
      gap: Spacing.xs,
    },
    editOrderButtonText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    deleteOrderButton: {
      flexDirection: 'row',
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.batalInk,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
      gap: Spacing.xs,
    },
    deleteOrderButtonText: {
      ...Typography.bodyBold,
      color: colors.batalInk,
    },
    receiptCard: {
      width: '100%',
      maxWidth: Sizes.receiptMaxWidth,
      backgroundColor: colors.receiptPaper,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.receiptBorder,
      borderRadius: Radius.card,
      padding: Spacing.lg,
      gap: Spacing.sm,
    },
    receiptStoreName: {
      ...ReceiptTypography.storeName,
      color: colors.receiptInk,
      textAlign: 'center',
    },
    receiptMeta: {
      ...ReceiptTypography.body,
      color: colors.receiptInk,
    },
    receiptDivider: {
      ...ReceiptTypography.body,
      color: colors.receiptMuted,
      textAlign: 'center',
    },
    receiptItems: {
      gap: Spacing.sm,
    },
    receiptItemBlock: {
      gap: Spacing.xs,
    },
    receiptItemName: {
      ...ReceiptTypography.itemTitle,
      color: colors.receiptInk,
    },
    receiptLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: Spacing.sm,
    },
    receiptQtyPrice: {
      ...ReceiptTypography.body,
      color: colors.receiptMuted,
      fontVariant: ['tabular-nums'],
    },
    receiptAmount: {
      ...ReceiptTypography.body,
      color: colors.receiptInk,
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
    },
    receiptTotals: {
      gap: Spacing.xs,
    },
    receiptTotalLabel: {
      ...ReceiptTypography.total,
      color: colors.receiptInk,
    },
    receiptTotalValue: {
      ...ReceiptTypography.total,
      color: colors.receiptInk,
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
    },
    receiptFooter: {
      ...ReceiptTypography.body,
      color: colors.receiptInk,
      textAlign: 'center',
    },
    errorBanner: {
      width: '100%',
      maxWidth: Sizes.receiptMaxWidth,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batalInk,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    errorBannerText: {
      ...Typography.label,
      color: colors.batalInk,
      flex: 1,
    },
    bottomBar: {
      backgroundColor: colors.putih,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      gap: Spacing.sm,
    },
    primaryButton: {
      flexDirection: 'row',
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.xl,
      gap: Spacing.sm,
    },
    compactButton: {
      alignSelf: 'center',
    },
    primaryButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    primaryButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    secondaryButtonText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    doneButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.xl,
    },
    doneButtonText: {
      ...Typography.bodyBold,
      color: colors.tintaInk,
    },
    disabledButton: {
      opacity: 0.6,
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'flex-end',
    },
    sheetCard: {
      backgroundColor: colors.putih,
      borderTopLeftRadius: Radius.card,
      borderTopRightRadius: Radius.card,
      borderTopWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.lg,
      gap: Spacing.md,
      ...shadow.floating,
    },
    sheetTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    sheetOptionPrimary: {
      flexDirection: 'row',
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
      gap: Spacing.sm,
    },
    sheetOptionSecondary: {
      flexDirection: 'row',
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
      gap: Spacing.sm,
    },
    sheetCancelButton: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
    },
    modalCard: {
      width: '100%',
      maxWidth: Sizes.modalMaxWidth,
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.xl,
      gap: Spacing.md,
    },
    modalTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    modalInput: {
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      ...Typography.body,
      color: colors.arang,
    },
    modalInputError: {
      borderColor: colors.batalInk,
    },
    modalErrorText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    modalActions: {
      flexDirection: 'row',
      gap: Spacing.md,
    },
    modalButton: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.md,
    },
    modalCancelButton: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.controlBorder,
    },
    modalCancelText: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    modalSaveButton: {
      backgroundColor: colors.tinta,
    },
    modalSaveText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
  });
