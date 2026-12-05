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
  EXPENSE_CATEGORIES,
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createExpense,
  deleteExpense,
  getExpenseById,
  updateExpense,
} from '@/repositories';
import type { ExpenseSource } from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import { formatRupiah, parseRupiahInput } from '@/utils/format';

const QUICK_EXPENSE_PRESETS = [
  { title: 'Es batu', category: 'Bahan Baku' },
  { title: 'Tabung gas 3kg', category: 'Operasional' },
  { title: 'Galon air', category: 'Bahan Baku' },
  { title: 'Kopi bubuk', category: 'Bahan Baku' },
  { title: 'Gula pasir', category: 'Bahan Baku' },
  { title: 'Listrik / Token', category: 'Utilitas' },
] as const;

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000] as const;

export default function ExpenseFormScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id?: string }>();

  const expenseId = useMemo(() => {
    if (!id) {
      return null;
    }
    const parsed = Number(id);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  const isEditMode = expenseId !== null;

  const [loadingInitial, setLoadingInitial] = useState(isEditMode);
  const [notFound, setNotFound] = useState(false);
  const [loadedTitle, setLoadedTitle] = useState('');

  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [source, setSource] = useState<ExpenseSource>('cash');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadExistingExpense = useCallback(async () => {
    if (expenseId === null) {
      setLoadingInitial(false);
      return;
    }
    try {
      const existing = await getExpenseById(db, expenseId);
      if (!existing) {
        setNotFound(true);
        return;
      }
      setLoadedTitle(existing.title);
      setTitle(existing.title);
      setAmountText(String(existing.amount));
      setSource(existing.source);
      setCategory(existing.category);
      setNote(existing.note ?? '');
      setNotFound(false);
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat data kas keluar.'));
    } finally {
      setLoadingInitial(false);
    }
  }, [db, expenseId]);

  useEffect(() => {
    void loadExistingExpense();
  }, [loadExistingExpense]);

  const parsedAmount = parseRupiahInput(amountText);

  const handleSave = async () => {
    if (saving || deleting) {
      return;
    }
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      setError('Nama pengeluaran / keperluan tidak boleh kosong.');
      return;
    }
    if (parsedAmount === null || parsedAmount <= 0) {
      setError('Nominal pengeluaran harus lebih dari Rp 0.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const normalizedNote = note.trim().length > 0 ? note.trim() : null;
      if (isEditMode && expenseId !== null) {
        await updateExpense(db, expenseId, {
          title: trimmedTitle,
          category,
          amount: parsedAmount,
          source,
          note: normalizedNote,
        });
        setFlashMessage('Catatan kas keluar diperbarui.');
      } else {
        await createExpense(db, {
          title: trimmedTitle,
          category,
          amount: parsedAmount,
          source,
          note: normalizedNote,
        });
        setFlashMessage('Kas keluar dicatat.');
      }
      router.back();
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal menyimpan kas keluar.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (expenseId === null || deleting) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const removed = await deleteExpense(db, expenseId);
      setConfirmDeleteOpen(false);
      if (removed) {
        setFlashMessage('Catatan kas keluar dihapus.');
      }
      router.back();
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(formatFriendlyError(err, 'Gagal menghapus kas keluar.'));
    } finally {
      setDeleting(false);
    }
  };

  const busy = saving || deleting;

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
          <Text style={styles.headerTitle}>Edit Kas Keluar</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tinta} />
          <Text style={styles.stateText}>Memuat catatan kas keluar...</Text>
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
          <Text style={styles.headerTitle}>Catatan Tidak Ditemukan</Text>
        </View>
        <View style={styles.centerState}>
          <Text style={styles.stateText}>
            Catatan kas keluar ini sudah dihapus atau tidak tersedia.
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
            pressed && styles.pressedSurface,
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
          {isEditMode ? 'Edit Kas Keluar' : 'Catat Kas Keluar'}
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
          <View style={styles.formCard}>
            {!isEditMode && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Pilih cepat (opsional)</Text>
                <View style={styles.chipWrap}>
                  {QUICK_EXPENSE_PRESETS.map((preset) => {
                    const selected = title.trim() === preset.title;
                    return (
                      <Pressable
                        key={preset.title}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => {
                          setError(null);
                          setTitle(preset.title);
                          setCategory(preset.category);
                        }}
                        disabled={busy}
                        accessibilityRole="button"
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selected && styles.chipTextSelected,
                          ]}
                        >
                          {preset.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Keperluan / nama belanja</Text>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="Contoh: Beli es batu, Gas 3kg, Kopi bubuk"
                placeholderTextColor={colors.abu}
                editable={!busy}
                accessibilityLabel="Keperluan atau nama belanja"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Nominal (Rp)</Text>
              <TextInput
                style={styles.amountInput}
                value={amountText}
                onChangeText={(next) => {
                  setError(null);
                  setAmountText(next.replace(/\D/g, ''));
                }}
                placeholder="0"
                placeholderTextColor={colors.abu}
                keyboardType="number-pad"
                editable={!busy}
                accessibilityLabel="Nominal pengeluaran dalam rupiah"
              />
              {parsedAmount !== null && parsedAmount > 0 && (
                <Text style={styles.helperText}>
                  Nominal: {formatRupiah(parsedAmount)}
                </Text>
              )}
              <View style={styles.chipWrap}>
                {QUICK_AMOUNTS.map((amt) => {
                  const selected = parsedAmount === amt;
                  return (
                    <Pressable
                      key={amt}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => {
                        setError(null);
                        setAmountText(String(amt));
                      }}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={`Nominal ${formatRupiah(amt)}`}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {amt / 1000}rb
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Ambil uang dari</Text>
              <View style={styles.sourceRow}>
                <Pressable
                  style={[
                    styles.sourceButton,
                    source === 'cash' && styles.sourceSelected,
                  ]}
                  onPress={() => setSource('cash')}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: source === 'cash' }}
                >
                  <Ionicons
                    name="cash-outline"
                    size={Sizes.iconInline}
                    color={source === 'cash' ? colors.onSolid : colors.lunasInk}
                  />
                  <Text
                    style={[
                      styles.sourceText,
                      source === 'cash' && styles.sourceTextSelected,
                    ]}
                  >
                    Laci Tunai
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.sourceButton,
                    source === 'qris' && styles.sourceSelected,
                  ]}
                  onPress={() => setSource('qris')}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: source === 'qris' }}
                >
                  <Ionicons
                    name="qr-code-outline"
                    size={Sizes.iconInline}
                    color={source === 'qris' ? colors.onSolid : colors.tintaInk}
                  />
                  <Text
                    style={[
                      styles.sourceText,
                      source === 'qris' && styles.sourceTextSelected,
                    ]}
                  >
                    QRIS / Rekening
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.helperText}>
                {source === 'cash'
                  ? 'Mengurangi perhitungan sisa tunai di laci pada laporan shift.'
                  : 'Dibayar lewat saldo QRIS/rekening, tidak memotong laci tunai.'}
              </Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Kategori</Text>
              <View style={styles.chipWrap}>
                {EXPENSE_CATEGORIES.map((cat) => {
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
              <Text style={styles.label}>Catatan (opsional)</Text>
              <TextInput
                style={[styles.input, styles.multilineInput]}
                value={note}
                onChangeText={setNote}
                placeholder="Contoh: 2 kantong besar di warung depan"
                placeholderTextColor={colors.abu}
                multiline
                editable={!busy}
                accessibilityLabel="Catatan pengeluaran"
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
              accessibilityLabel="Simpan kas keluar"
            >
              <Text style={styles.saveButtonText}>
                {saving
                  ? 'Menyimpan...'
                  : isEditMode
                    ? 'Simpan Perubahan'
                    : 'Simpan Kas Keluar'}
              </Text>
            </Pressable>

            {isEditMode && (
              <Pressable
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.pressedSurface,
                  busy && styles.disabledButton,
                ]}
                onPress={() => setConfirmDeleteOpen(true)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Hapus catatan kas keluar"
              >
                <Text style={styles.deleteButtonText}>Hapus catatan ini</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Hapus catatan kas keluar?"
        message={`Hapus pengeluaran ${loadedTitle || title.trim()}? Laporan akan dihitung ulang tanpa catatan ini.`}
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
    screen: { flex: 1, backgroundColor: colors.kertas },
    flex: { flex: 1 },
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
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    stateText: { ...Typography.body, color: colors.abu, textAlign: 'center' },
    scrollContent: { padding: Spacing.lg, gap: Spacing.md },
    formCard: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    fieldGroup: { gap: Spacing.xs },
    label: { ...Typography.labelBold, color: colors.arang },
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
    amountInput: {
      minHeight: Sizes.touchMin,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      ...Typography.sectionTitle,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    multilineInput: {
      minHeight: Sizes.touchMin + Spacing.xl,
      textAlignVertical: 'top',
    },
    helperText: { ...Typography.caption, color: colors.abu },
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
    chipSelected: { backgroundColor: colors.tinta, borderColor: colors.tinta },
    chipText: { ...Typography.label, color: colors.arang },
    chipTextSelected: { ...Typography.labelBold, color: colors.onSolid },
    sourceRow: { flexDirection: 'row', gap: Spacing.sm },
    sourceButton: {
      flex: 1,
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      backgroundColor: colors.kertas,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.xs,
      paddingHorizontal: Spacing.sm,
    },
    sourceSelected: { backgroundColor: colors.tinta, borderColor: colors.tinta },
    sourceText: { ...Typography.labelBold, color: colors.arang },
    sourceTextSelected: { color: colors.onSolid },
    errorText: { ...Typography.label, color: colors.batalInk },
    saveButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: Spacing.xs,
    },
    saveButtonPressed: { backgroundColor: colors.tintaPressed },
    saveButtonText: { ...Typography.bodyBold, color: colors.onSolid },
    deleteButton: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.batal,
      justifyContent: 'center',
      alignItems: 'center',
    },
    deleteButtonText: { ...Typography.bodyBold, color: colors.batalInk },
    disabledButton: { opacity: 0.6 },
  });
