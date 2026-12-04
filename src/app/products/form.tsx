import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  PRODUCT_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createProduct,
  deleteProduct,
  getProductById,
  updateProduct,
} from '@/repositories';
import {
  DEFAULT_STARTER_STOCK,
  LOW_STOCK_THRESHOLD,
} from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import { formatThousands, parseRupiahInput } from '@/utils/format';

export default function ProductFormScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id?: string }>();

  const productId = useMemo(() => {
    if (!id) {
      return null;
    }
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const isEditMode = productId !== null;

  const [loadingInitial, setLoadingInitial] = useState(isEditMode);
  const [notFound, setNotFound] = useState(false);

  const [name, setName] = useState('');
  const [loadedName, setLoadedName] = useState('');
  const [priceText, setPriceText] = useState('');
  const [stockText, setStockText] = useState(
    isEditMode ? '' : String(DEFAULT_STARTER_STOCK)
  );
  const [category, setCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [isAvailable, setIsAvailable] = useState(true);

  const [nameError, setNameError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!isEditMode || productId === null) {
      return;
    }

    let active = true;
    (async () => {
      try {
        const product = await getProductById(db, productId);
        if (!active) {
          return;
        }
        if (!product) {
          setNotFound(true);
          return;
        }
        setName(product.name);
        setLoadedName(product.name);
        setPriceText(formatThousands(product.price));
        setStockText(String(product.stock));
        setCategory(product.category);
        setIsAvailable(product.isAvailable);
      } catch {
        if (active) {
          setSubmitError('Gagal memuat produk. Coba lagi.');
        }
      } finally {
        if (active) {
          setLoadingInitial(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [db, isEditMode, productId]);

  const categoryOptions = useMemo(() => {
    const base: string[] = [...PRODUCT_CATEGORIES];
    if (category && !base.includes(category)) {
      base.push(category);
    }
    return base;
  }, [category]);

  const handlePriceChange = (raw: string) => {
    setPriceError(null);
    const parsed = parseRupiahInput(raw);
    setPriceText(parsed === null ? '' : formatThousands(parsed));
  };

  const handleSave = async () => {
    setSubmitError(null);

    const trimmedName = name.trim();
    const parsedPrice = parseRupiahInput(priceText);
    const parsedStock = parseRupiahInput(stockText);

    let valid = true;
    if (trimmedName.length === 0) {
      setNameError('Nama produk harus diisi.');
      valid = false;
    } else {
      setNameError(null);
    }

    if (parsedPrice === null) {
      setPriceError('Harga produk harus diisi.');
      valid = false;
    } else {
      setPriceError(null);
    }

    if (parsedStock === null || parsedStock < 0) {
      setStockError('Jumlah stok barang harus diisi (>= 0).');
      valid = false;
    } else {
      setStockError(null);
    }

    if (!valid || parsedPrice === null || parsedStock === null) {
      return;
    }

    setSaving(true);
    try {
      if (isEditMode && productId !== null) {
        await updateProduct(db, productId, {
          name: trimmedName,
          price: parsedPrice,
          category,
          stock: parsedStock,
          isAvailable,
        });
        setFlashMessage('Produk diperbarui');
      } else {
        await createProduct(db, {
          name: trimmedName,
          price: parsedPrice,
          category,
          stock: parsedStock,
          isAvailable,
        });
        setFlashMessage('Produk ditambahkan');
      }
      router.back();
    } catch (err) {
      setSubmitError(
        formatFriendlyError(err, 'Produk belum tersimpan. Coba lagi.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (productId === null) {
      return;
    }
    setDeleting(true);
    setSubmitError(null);
    try {
      await deleteProduct(db, productId);
      setConfirmDeleteOpen(false);
      setFlashMessage('Produk dihapus');
      router.back();
    } catch {
      setConfirmDeleteOpen(false);
      setSubmitError('Produk belum terhapus. Coba lagi.');
    } finally {
      setDeleting(false);
    }
  };

  const renderHeader = () => (
    <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
      <Pressable
        style={({ pressed }) => [
          styles.backButton,
          pressed && styles.backButtonPressed,
        ]}
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Kembali ke katalog produk"
      >
        <Ionicons name="arrow-back" size={Sizes.iconButton} color={colors.tintaInk} />
      </Pressable>
      <Text style={styles.headerTitle}>
        {isEditMode ? 'Ubah produk' : 'Tambah produk'}
      </Text>
    </View>
  );

  if (loadingInitial) {
    return (
      <View style={styles.screen}>
        {renderHeader()}
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Memuat data produk...</Text>
        </View>
      </View>
    );
  }

  if (notFound) {
    return (
      <View style={styles.screen}>
        {renderHeader()}
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
          />
          <Text style={styles.stateText}>Produk tidak ditemukan.</Text>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              styles.compactButton,
              pressed && styles.primaryButtonPressed,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Text style={styles.primaryButtonText}>Kembali</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const busy = saving || deleting;

  return (
    <View style={styles.screen}>
      {renderHeader()}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.formContent,
            { paddingBottom: Spacing.xl + insets.bottom },
          ]}
        >
          <View style={styles.fieldsSection}>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Nama produk</Text>
              <TextInput
                style={[styles.input, nameError && styles.inputError]}
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (nameError) {
                    setNameError(null);
                  }
                }}
                placeholder="Contoh: Kopi Tubruk"
                placeholderTextColor={colors.abu}
                maxLength={80}
                editable={!busy}
                accessibilityLabel="Nama produk"
              />
              {nameError && <Text style={styles.errorText}>{nameError}</Text>}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Harga</Text>
              <View style={[styles.priceInputWrap, priceError && styles.inputError]}>
                <Text style={styles.currencyPrefix}>Rp</Text>
                <TextInput
                  style={styles.priceInput}
                  value={priceText}
                  onChangeText={handlePriceChange}
                  placeholder="0"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  maxLength={12}
                  editable={!busy}
                  accessibilityLabel="Harga produk dalam rupiah"
                />
              </View>
              {priceError && <Text style={styles.errorText}>{priceError}</Text>}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Stok tersedia</Text>
              <View style={styles.stockRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.stockStepButton,
                    pressed && styles.switchRowPressed,
                  ]}
                  onPress={() => {
                    setStockError(null);
                    const next = Math.max(0, (parseRupiahInput(stockText) ?? 0) - 1);
                    setStockText(String(next));
                  }}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Kurangi stok 1"
                >
                  <Ionicons
                    name="remove"
                    size={Sizes.iconInline}
                    color={colors.tintaInk}
                  />
                </Pressable>

                <TextInput
                  style={[styles.stockInput, stockError && styles.inputError]}
                  value={stockText}
                  onChangeText={(raw) => {
                    setStockError(null);
                    const parsed = parseRupiahInput(raw);
                    setStockText(parsed === null ? '' : String(parsed));
                  }}
                  placeholder="0"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!busy}
                  accessibilityLabel="Jumlah stok barang"
                />

                <Pressable
                  style={({ pressed }) => [
                    styles.stockStepButton,
                    pressed && styles.switchRowPressed,
                  ]}
                  onPress={() => {
                    setStockError(null);
                    const next = (parseRupiahInput(stockText) ?? 0) + 1;
                    setStockText(String(next));
                  }}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Tambah stok 1"
                >
                  <Ionicons
                    name="add"
                    size={Sizes.iconInline}
                    color={colors.tintaInk}
                  />
                </Pressable>
              </View>
              <Text style={styles.fieldHint}>
                Otomatis ditandai menipis jika sisa {LOW_STOCK_THRESHOLD} atau kurang, dan Habis saat 0.
              </Text>
              {stockError && <Text style={styles.errorText}>{stockError}</Text>}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Kategori</Text>
              <View style={styles.chipGrid}>
                {categoryOptions.map((item) => {
                  const selected = category === item;
                  return (
                    <Pressable
                      key={item}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => setCategory(item)}
                      disabled={busy}
                      hitSlop={Sizes.hitSlop}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Kategori ${item}`}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.switchRow,
                pressed && styles.switchRowPressed,
              ]}
              onPress={() => setIsAvailable((prev) => !prev)}
              disabled={busy}
              accessibilityRole="switch"
              accessibilityState={{ checked: isAvailable }}
              accessibilityLabel={`Ketersediaan produk, saat ini ${
                isAvailable ? 'tersedia' : 'habis'
              }`}
            >
              <View style={styles.switchLabelGroup}>
                <Text style={styles.switchTitle}>Ketersediaan produk</Text>
                <Text
                  style={[
                    styles.switchStatus,
                    isAvailable ? styles.statusAvailable : styles.statusUnavailable,
                  ]}
                >
                  {isAvailable ? 'Tersedia untuk dipesan' : 'Habis (tidak bisa dipesan)'}
                </Text>
              </View>

              <Switch
                value={isAvailable}
                onValueChange={setIsAvailable}
                disabled={busy}
                trackColor={{ false: colors.controlBorder, true: colors.lunas }}
                thumbColor={colors.onSolid}
              />
            </Pressable>

            {submitError && (
              <View style={styles.submitErrorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={Sizes.iconInline}
                  color={colors.batalInk}
                />
                <Text style={styles.submitErrorText}>{submitError}</Text>
              </View>
            )}
          </View>

          <View style={styles.actionsSection}>
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
                busy && styles.disabledButton,
              ]}
              onPress={handleSave}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Simpan produk"
            >
              <Text style={styles.primaryButtonText}>
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Text>
            </Pressable>

            {isEditMode && (
              <Pressable
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.deleteButtonPressed,
                  busy && styles.disabledButton,
                ]}
                onPress={() => setConfirmDeleteOpen(true)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Hapus produk"
              >
                <Text style={styles.deleteButtonText}>Hapus produk</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Hapus produk?"
        message={`Hapus ${loadedName || name.trim()} dari katalog? Riwayat penjualan lama tidak berubah.`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        destructive
        loading={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.kertas,
    },
    flex: {
      flex: 1,
    },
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
    backButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      flex: 1,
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
    formContent: {
      flexGrow: 1,
      justifyContent: 'space-between',
      padding: Spacing.lg,
      gap: Spacing.xl,
    },
    fieldsSection: {
      gap: Spacing.lg,
    },
    fieldGroup: {
      gap: Spacing.sm,
    },
    fieldLabel: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    input: {
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
      ...Typography.body,
      color: colors.arang,
    },
    priceInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      gap: Spacing.sm,
    },
    currencyPrefix: {
      ...Typography.bodyBold,
      color: colors.abu,
    },
    priceInput: {
      flex: 1,
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
      paddingVertical: Spacing.md,
    },
    stockRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    stockStepButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stockInput: {
      flex: 1,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      textAlign: 'center',
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    fieldHint: {
      ...Typography.label,
      color: colors.abu,
    },
    inputError: {
      borderColor: colors.batalInk,
    },
    errorText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    chipGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    chip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.sm,
      borderRadius: Radius.chip,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    chipSelected: {
      backgroundColor: colors.tinta,
      borderColor: colors.tinta,
    },
    chipText: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    chipTextSelected: {
      color: colors.onSolid,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.card,
      minHeight: Sizes.cardRowMinHeight,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      gap: Spacing.md,
    },
    switchRowPressed: {
      backgroundColor: colors.surfacePressed,
    },
    switchLabelGroup: {
      flex: 1,
      gap: Spacing.xs,
    },
    switchTitle: {
      ...Typography.bodyBold,
      color: colors.arang,
    },
    switchStatus: {
      ...Typography.label,
    },
    statusAvailable: {
      color: colors.lunasInk,
    },
    statusUnavailable: {
      color: colors.batalInk,
    },
    submitErrorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.batalInk,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    submitErrorText: {
      ...Typography.label,
      color: colors.batalInk,
      flex: 1,
    },
    actionsSection: {
      marginTop: Spacing.sm,
      gap: Spacing.xl,
    },
    primaryButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.xl,
      paddingVertical: Spacing.md,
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
    deleteButton: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.batalInk,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.xl,
      paddingVertical: Spacing.md,
    },
    deleteButtonPressed: {
      backgroundColor: colors.surfacePressed,
    },
    deleteButtonText: {
      ...Typography.bodyBold,
      color: colors.batalInk,
    },
    disabledButton: {
      opacity: 0.6,
    },
  });
