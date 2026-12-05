import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  EquipmentAdjustModal,
  type EquipmentAdjustMode,
} from '@/components/EquipmentAdjustModal';
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_UNITS,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  adjustEquipmentStock,
  createEquipmentItem,
  deleteEquipmentItem,
  getEquipmentItemById,
  listEquipmentLogs,
  updateEquipmentItem,
} from '@/repositories';
import type { EquipmentItem, EquipmentLog } from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import {
  formatDateTimeId,
  formatThousands,
  parseRupiahInput,
} from '@/utils/format';

export default function EquipmentFormScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id?: string }>();

  const equipmentId = useMemo(() => {
    if (!id) {
      return null;
    }
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const isEditMode = equipmentId !== null;

  const [loadingInitial, setLoadingInitial] = useState(isEditMode);
  const [notFound, setNotFound] = useState(false);

  const [loadedItem, setLoadedItem] = useState<EquipmentItem | null>(null);
  const [logs, setLogs] = useState<EquipmentLog[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(EQUIPMENT_CATEGORIES[0]);
  const [unit, setUnit] = useState<string>(EQUIPMENT_UNITS[0]);
  const [quantityText, setQuantityText] = useState('1');
  const [minText, setMinText] = useState('0');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [adjustModalMode, setAdjustModalMode] =
    useState<EquipmentAdjustMode | null>(null);
  const [savingAdjust, setSavingAdjust] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadExistingItem = useCallback(async () => {
    if (equipmentId === null) {
      setLoadingInitial(false);
      return;
    }
    try {
      const [item, itemLogs] = await Promise.all([
        getEquipmentItemById(db, equipmentId),
        listEquipmentLogs(db, equipmentId, 15),
      ]);
      if (!item) {
        setNotFound(true);
        return;
      }
      setLoadedItem(item);
      setLogs(itemLogs);
      setName(item.name);
      setCategory(item.category);
      setUnit(item.unit);
      setNote(item.note ?? '');
      setMinText(String(item.minQuantity));
      setNotFound(false);
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat data barang/alat.'));
    } finally {
      setLoadingInitial(false);
    }
  }, [db, equipmentId]);

  useEffect(() => {
    void loadExistingItem();
  }, [loadExistingItem]);

  const parsedInitialQty = parseRupiahInput(quantityText) ?? 0;

  const handleStepInitialQty = (delta: number) => {
    setError(null);
    const next = Math.max(0, parsedInitialQty + delta);
    setQuantityText(String(next));
  };

  const handleSave = async () => {
    if (saving || deleting) {
      return;
    }
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setError('Nama barang atau alat tidak boleh kosong.');
      return;
    }
    const trimmedUnit = unit.trim();
    if (trimmedUnit.length === 0) {
      setError('Satuan tidak boleh kosong.');
      return;
    }

    setSaving(true);
    setError(null);
    const minQuantity = parseRupiahInput(minText) ?? 0;
    try {
      if (isEditMode && equipmentId !== null) {
        await updateEquipmentItem(db, equipmentId, {
          name: trimmedName,
          category,
          unit: trimmedUnit,
          minQuantity,
          note: note.trim().length > 0 ? note.trim() : null,
        });
        setFlashMessage('Barang/alat diperbarui.');
      } else {
        const qty = parseRupiahInput(quantityText);
        if (qty === null || qty < 0) {
          setError('Jumlah awal harus berupa angka minimal 0.');
          setSaving(false);
          return;
        }
        await createEquipmentItem(db, {
          name: trimmedName,
          category,
          unit: trimmedUnit,
          quantity: qty,
          minQuantity,
          note: note.trim().length > 0 ? note.trim() : null,
        });
        setFlashMessage('Barang/alat ditambahkan.');
      }
      router.back();
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal menyimpan barang/alat.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (delta: number, adjustNote: string | null) => {
    if (equipmentId === null || savingAdjust) {
      return;
    }
    setSavingAdjust(true);
    setAdjustError(null);
    try {
      const updated = await adjustEquipmentStock(db, equipmentId, {
        delta,
        note: adjustNote,
      });
      const updatedLogs = await listEquipmentLogs(db, equipmentId, 15);
      setLoadedItem(updated);
      setLogs(updatedLogs);
      setAdjustModalMode(null);
    } catch (err) {
      setAdjustError(formatFriendlyError(err, 'Gagal menyesuaikan stok barang/alat.'));
    } finally {
      setSavingAdjust(false);
    }
  };

  const handleDelete = async () => {
    if (equipmentId === null || deleting) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const removed = await deleteEquipmentItem(db, equipmentId);
      setConfirmDeleteOpen(false);
      if (removed) {
        setFlashMessage('Barang/alat dihapus.');
      }
      router.back();
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(formatFriendlyError(err, 'Gagal menghapus barang/alat.'));
    } finally {
      setDeleting(false);
    }
  };

  const busy = saving || deleting || savingAdjust;

  if (loadingInitial) {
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
              pressed && styles.backButtonPressed,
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
          <Text style={styles.headerTitle}>Edit Barang / Alat</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tinta} />
          <Text style={styles.stateText}>Memuat data barang...</Text>
        </View>
      </View>
    );
  }

  if (notFound) {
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
              pressed && styles.backButtonPressed,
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
          <Text style={styles.headerTitle}>Barang Tidak Ditemukan</Text>
        </View>
        <View style={styles.centerState}>
          <Text style={styles.stateText}>
            Data barang/alat ini sudah dihapus atau tidak tersedia.
          </Text>
        </View>
      </View>
    );
  }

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
            pressed && styles.backButtonPressed,
          ]}
          onPress={() => router.back()}
          disabled={busy}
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
          {isEditMode ? 'Edit Barang / Alat' : 'Tambah Barang / Alat'}
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.lg },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {isEditMode && loadedItem && (
            <View style={styles.stockPanel}>
              <View style={styles.stockPanelTop}>
                <View style={styles.stockPanelInfo}>
                  <Text style={styles.stockPanelLabel}>Sisa saat ini</Text>
                  <Text style={styles.stockPanelValue}>
                    {formatThousands(loadedItem.quantity)} {loadedItem.unit}
                  </Text>
                </View>
                <View style={styles.stockPanelActions}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.adjustQuickBtn,
                      styles.adjustAddBtn,
                      pressed && styles.adjustAddPressed,
                    ]}
                    onPress={() => {
                      setAdjustError(null);
                      setAdjustModalMode('add');
                    }}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Tambah stok barang"
                  >
                    <Ionicons name="add" size={Sizes.iconInline} color={colors.onSolid} />
                    <Text style={styles.adjustBtnText}>Tambah</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.adjustQuickBtn,
                      styles.adjustReduceBtn,
                      pressed && styles.adjustReducePressed,
                      loadedItem.quantity === 0 && styles.disabledButton,
                    ]}
                    onPress={() => {
                      setAdjustError(null);
                      setAdjustModalMode('reduce');
                    }}
                    disabled={busy || loadedItem.quantity === 0}
                    accessibilityRole="button"
                    accessibilityLabel="Kurangi stok barang"
                  >
                    <Ionicons
                      name="remove"
                      size={Sizes.iconInline}
                      color={colors.onSolid}
                    />
                    <Text style={styles.adjustBtnText}>Kurangi</Text>
                  </Pressable>
                </View>
              </View>
              <Text style={styles.stockHint}>
                Gunakan tombol Tambah atau Kurangi agar setiap perubahan tercatat di riwayat.
              </Text>
            </View>
          )}

          <View style={styles.formCard}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Nama barang atau alat</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Contoh: Gelas kopi, Kompor, Tabung gas"
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Nama barang atau alat"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Kategori</Text>
              <View style={styles.chipWrap}>
                {EQUIPMENT_CATEGORIES.map((cat) => {
                  const selected = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => setCategory(cat)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Satuan</Text>
              <View style={styles.chipWrap}>
                {EQUIPMENT_UNITS.map((unitOption) => {
                  const selected =
                    unit.trim().toLowerCase() === unitOption.toLowerCase();
                  return (
                    <Pressable
                      key={unitOption}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => setUnit(unitOption)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {unitOption}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                style={styles.input}
                value={unit}
                onChangeText={setUnit}
                placeholder="Atau ketik satuan sendiri (misal: lembar)"
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Satuan barang atau alat"
              />
            </View>

            {!isEditMode && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Jumlah awal</Text>
                <View style={styles.stepperRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.stepperButton,
                      pressed && styles.backButtonPressed,
                    ]}
                    onPress={() => handleStepInitialQty(-1)}
                    disabled={busy || parsedInitialQty <= 0}
                    accessibilityRole="button"
                    accessibilityLabel="Kurangi jumlah awal"
                  >
                    <Ionicons
                      name="remove"
                      size={Sizes.iconInline}
                      color={colors.arang}
                    />
                  </Pressable>
                  <TextInput
                    style={styles.qtyInput}
                    value={quantityText}
                    onChangeText={(next) =>
                      setQuantityText(next.replace(/\D/g, ''))
                    }
                    keyboardType="number-pad"
                    selectTextOnFocus
                    editable={!busy}
                    accessibilityLabel="Jumlah awal barang"
                  />
                  <Pressable
                    style={({ pressed }) => [
                      styles.stepperButton,
                      pressed && styles.backButtonPressed,
                    ]}
                    onPress={() => handleStepInitialQty(1)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Tambah jumlah awal"
                  >
                    <Ionicons name="add" size={Sizes.iconInline} color={colors.arang} />
                  </Pressable>
                </View>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Batas hampir habis</Text>
              <View style={styles.stepperRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.stepperButton,
                    pressed && styles.backButtonPressed,
                  ]}
                  onPress={() =>
                    setMinText(
                      String(Math.max(0, (parseRupiahInput(minText) ?? 0) - 1))
                    )
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Kurangi batas hampir habis"
                >
                  <Ionicons name="remove" size={Sizes.iconInline} color={colors.arang} />
                </Pressable>
                <TextInput
                  style={styles.qtyInput}
                  value={minText}
                  onChangeText={(next) => setMinText(next.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  editable={!busy}
                  accessibilityLabel="Batas hampir habis"
                />
                <Pressable
                  style={({ pressed }) => [
                    styles.stepperButton,
                    pressed && styles.backButtonPressed,
                  ]}
                  onPress={() =>
                    setMinText(String((parseRupiahInput(minText) ?? 0) + 1))
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Tambah batas hampir habis"
                >
                  <Ionicons name="add" size={Sizes.iconInline} color={colors.arang} />
                </Pressable>
              </View>
              <Text style={styles.stockHint}>
                Tampil tanda Hampir habis saat jumlah sama atau di bawah batas ini. Isi 0 jika tidak perlu pengingat.
              </Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Catatan (opsional)</Text>
              <TextInput
                style={[styles.input, styles.multilineInput]}
                value={note}
                onChangeText={setNote}
                placeholder="Contoh: Ditaruh di meja racik atau cadangan gudang"
                placeholderTextColor={colors.abu}
                multiline
                editable={!busy}
                accessibilityLabel="Catatan barang atau alat"
              />
            </View>

            {error && <Text style={styles.errorText}>{error}</Text>}

            <Pressable
              style={({ pressed }) => [
                styles.saveButton,
                pressed && styles.saveButtonPressed,
                busy && styles.disabledButton,
              ]}
              onPress={() => void handleSave()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Simpan barang atau alat"
            >
              <Text style={styles.saveButtonText}>
                {saving
                  ? 'Menyimpan...'
                  : isEditMode
                    ? 'Simpan Perubahan'
                    : 'Simpan Barang / Alat'}
              </Text>
            </Pressable>

            {isEditMode && (
              <Pressable
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.backButtonPressed,
                  busy && styles.disabledButton,
                ]}
                onPress={() => setConfirmDeleteOpen(true)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Hapus barang atau alat"
              >
                <Text style={styles.deleteButtonText}>Hapus barang / alat</Text>
              </Pressable>
            )}
          </View>

          {isEditMode && (
            <View style={styles.logsCard}>
              <Text style={styles.logsTitle}>Riwayat tambah dan kurang</Text>
              {logs.length === 0 ? (
                <Text style={styles.logsEmpty}>
                  Belum ada catatan penambahan atau pengurangan.
                </Text>
              ) : (
                logs.map((entry) => {
                  const isPositive = entry.delta > 0;
                  return (
                    <View key={entry.id} style={styles.logRow}>
                      <View style={styles.logLeft}>
                        <Text
                          style={[
                            styles.logDelta,
                            isPositive ? styles.logPlus : styles.logMinus,
                          ]}
                        >
                          {isPositive
                            ? `+${formatThousands(entry.delta)}`
                            : `-${formatThousands(Math.abs(entry.delta))}`}
                        </Text>
                        <Text style={styles.logBalance}>
                          Sisa: {formatThousands(entry.balanceAfter)}{' '}
                          {loadedItem?.unit ?? unit}
                        </Text>
                        {entry.note && (
                          <Text style={styles.logNote}>{entry.note}</Text>
                        )}
                      </View>
                      <Text style={styles.logDate}>
                        {formatDateTimeId(entry.createdAt)}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <EquipmentAdjustModal
        visible={adjustModalMode !== null}
        item={loadedItem}
        initialMode={adjustModalMode ?? 'add'}
        saving={savingAdjust}
        error={adjustError}
        onSave={(delta, adjustNote) => void handleAdjustStock(delta, adjustNote)}
        onClose={() => {
          if (!savingAdjust) {
            setAdjustModalMode(null);
          }
        }}
      />

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Hapus barang / alat?"
        message={`Hapus ${loadedItem?.name ?? name.trim()} beserta riwayat jumlahnya?`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        destructive
        loading={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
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
    scrollContent: {
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    stockPanel: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    stockPanelTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    stockPanelInfo: {
      flex: 1,
      gap: Spacing.xs,
    },
    stockPanelLabel: {
      ...Typography.caption,
      color: colors.abu,
    },
    stockPanelValue: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
    },
    stockPanelActions: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    adjustQuickBtn: {
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.xs,
    },
    adjustAddBtn: {
      backgroundColor: colors.lunas,
    },
    adjustAddPressed: {
      backgroundColor: colors.lunasPressed,
    },
    adjustReduceBtn: {
      backgroundColor: colors.batal,
    },
    adjustReducePressed: {
      backgroundColor: colors.batalPressed,
    },
    adjustBtnText: {
      ...Typography.labelBold,
      color: colors.onSolid,
    },
    stockHint: {
      ...Typography.caption,
      color: colors.abu,
    },
    formCard: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    fieldGroup: {
      gap: Spacing.xs,
    },
    label: {
      ...Typography.labelBold,
      color: colors.arang,
    },
    input: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      ...Typography.body,
      color: colors.arang,
    },
    multilineInput: {
      minHeight: Sizes.touchMin + Spacing.xl,
      textAlignVertical: 'top',
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.sm,
    },
    chip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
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
      ...Typography.label,
      color: colors.arang,
    },
    chipTextSelected: {
      ...Typography.labelBold,
      color: colors.onSolid,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    stepperButton: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    qtyInput: {
      flex: 1,
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      textAlign: 'center',
      ...Typography.sectionTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    errorText: {
      ...Typography.label,
      color: colors.batalInk,
    },
    saveButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: Spacing.xs,
    },
    saveButtonPressed: {
      backgroundColor: colors.tintaPressed,
    },
    saveButtonText: {
      ...Typography.bodyBold,
      color: colors.onSolid,
    },
    deleteButton: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.batal,
      justifyContent: 'center',
      alignItems: 'center',
    },
    deleteButtonText: {
      ...Typography.bodyBold,
      color: colors.batalInk,
    },
    disabledButton: {
      opacity: 0.6,
    },
    logsCard: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.sm,
    },
    logsTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    logsEmpty: {
      ...Typography.label,
      color: colors.abu,
    },
    logRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
      gap: Spacing.sm,
    },
    logLeft: {
      flex: 1,
      gap: Spacing.xs,
    },
    logDelta: {
      ...Typography.bodyBold,
      fontVariant: ['tabular-nums'],
    },
    logPlus: {
      color: colors.lunasInk,
    },
    logMinus: {
      color: colors.batalInk,
    },
    logBalance: {
      ...Typography.label,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    logNote: {
      ...Typography.caption,
      color: colors.abu,
    },
    logDate: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
  });
