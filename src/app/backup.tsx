import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  createBackup,
  getBackupReminderState,
  parseBackup,
  restoreBackup,
  serializeBackup,
  summarizeBackup,
  type BackupFile,
  type BackupSummary,
} from '@/db';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import { formatDateTimeId, formatThousands } from '@/utils/format';
import {
  getLastBackupAt,
  getWarkopName,
  setLastBackupAt,
  setWarkopName,
} from '@/utils/settings';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function buildBackupFileName(now = new Date()): string {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `notaku-backup-${date}-${time}.json`;
}

export default function BackupScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [lastBackupAt, setLastBackupState] = useState<string | null>(null);
  const [busy, setBusy] = useState<'backup' | 'pick' | 'restore' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);

  useEffect(() => {
    void getLastBackupAt().then(setLastBackupState);
  }, []);

  const pendingSummary: BackupSummary | null = useMemo(
    () => (pending ? summarizeBackup(pending) : null),
    [pending]
  );
  const reminder = useMemo(
    () => getBackupReminderState(lastBackupAt, { hasData: true }),
    [lastBackupAt]
  );

  const handleBackup = useCallback(async () => {
    if (busy) {
      return;
    }
    setBusy('backup');
    setError(null);
    setMessage(null);
    try {
      const warkopName = await getWarkopName();
      const backup = await createBackup(db, { warkopName });
      const file = new File(Paths.cache, buildBackupFileName());
      file.create({ overwrite: true });
      await file.write(serializeBackup(backup));

      await setLastBackupAt(backup.exportedAt);
      setLastBackupState(backup.exportedAt);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Simpan cadangan NotaKu',
        });
        setMessage('Cadangan dibuat. Simpan file ke Google Drive atau kirim ke WhatsApp.');
      } else {
        setError('Fitur bagikan file tidak tersedia di perangkat ini.');
      }
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal membuat cadangan.'));
    } finally {
      setBusy(null);
    }
  }, [busy, db]);

  const handlePick = useCallback(async () => {
    if (busy) {
      return;
    }
    setBusy('pick');
    setError(null);
    setMessage(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || result.assets.length === 0) {
        return;
      }
      const text = await new File(result.assets[0].uri).text();
      setPending(parseBackup(text));
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal membaca file cadangan.'));
    } finally {
      setBusy(null);
    }
  }, [busy]);

  const handleRestore = useCallback(async () => {
    if (!pending || busy === 'restore') {
      return;
    }
    setBusy('restore');
    setError(null);
    try {
      await restoreBackup(db, pending);
      const restoredName = pending.settings?.warkopName?.trim();
      if (restoredName) {
        await setWarkopName(restoredName);
      }
      setPending(null);
      setFlashMessage('Data berhasil dipulihkan dari cadangan.');
      router.replace('/');
    } catch (err) {
      setPending(null);
      setError(
        formatFriendlyError(err, 'Gagal memulihkan data. Data saat ini tidak berubah.')
      );
    } finally {
      setBusy(null);
    }
  }, [busy, db, pending, router]);

  return (
    <View style={styles.screen}>
      <View
        style={[styles.header, { paddingTop: Math.max(insets.top, Spacing.md) }]}
      >
        <Pressable
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={Sizes.iconButton} color={colors.arang} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Cadangan Data
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.lg },
        ]}
      >
        <View
          style={[
            styles.statusCard,
            reminder.needed && styles.statusCardWarning,
          ]}
        >
          <Ionicons
            name={
              reminder.needed
                ? 'alert-circle-outline'
                : 'shield-checkmark-outline'
            }
            size={Sizes.iconButton}
            color={reminder.needed ? colors.kopiBorder : colors.lunasInk}
          />
          <Text style={styles.statusText}>
            {!lastBackupAt
              ? 'Belum pernah dicadangkan. Data hanya ada di HP ini.'
              : reminder.needed && reminder.daysSince !== null
                ? `Terakhir dicadangkan: ${formatDateTimeId(lastBackupAt)} (${reminder.daysSince} hari lalu). Disarankan buat cadangan baru.`
                : `Terakhir dicadangkan: ${formatDateTimeId(lastBackupAt)}`}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Cadangkan data</Text>
          <Text style={styles.cardBody}>
            Simpan produk, pesanan, laporan, kas keluar, dan inventaris alat ke satu file.
            Kirim file itu ke Google Drive atau WhatsApp supaya aman jika HP hilang.
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryPressed,
              busy !== null && styles.disabled,
            ]}
            onPress={() => void handleBackup()}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel="Buat dan bagikan file cadangan"
          >
            <Ionicons name="cloud-upload-outline" size={Sizes.iconButton} color={colors.onSolid} />
            <Text style={styles.primaryText}>
              {busy === 'backup' ? 'Membuat cadangan...' : 'Buat Cadangan'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Pulihkan data</Text>
          <Text style={styles.cardBody}>
            Pilih file cadangan NotaKu (.json). Semua data di HP ini akan diganti
            dengan isi file tersebut.
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
              busy !== null && styles.disabled,
            ]}
            onPress={() => void handlePick()}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel="Pilih file cadangan untuk dipulihkan"
          >
            <Ionicons name="cloud-download-outline" size={Sizes.iconButton} color={colors.tintaInk} />
            <Text style={styles.secondaryText}>
              {busy === 'pick' ? 'Membaca file...' : 'Pilih File Cadangan'}
            </Text>
          </Pressable>
        </View>

        {message && <Text style={styles.successText}>{message}</Text>}
        {error && <Text style={styles.errorText}>{error}</Text>}
      </ScrollView>

      <ConfirmDialog
        visible={pending !== null}
        title="Pulihkan data?"
        message={
          pendingSummary
            ? `Cadangan ${pendingSummary.exportedAt ? formatDateTimeId(pendingSummary.exportedAt) : 'tanpa tanggal'}: ${formatThousands(pendingSummary.products)} produk, ${formatThousands(pendingSummary.orders)} pesanan, ${formatThousands(pendingSummary.equipmentItems)} alat, ${formatThousands(pendingSummary.expenses)} kas keluar, ${formatThousands(pendingSummary.cashDeposits)} modal laci. Semua data saat ini akan diganti dan tidak bisa dikembalikan.`
            : ''
        }
        confirmLabel="Pulihkan"
        cancelLabel="Batal"
        destructive
        loading={busy === 'restore'}
        onCancel={() => setPending(null)}
        onConfirm={() => void handleRestore()}
      />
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
    content: { padding: Spacing.lg, gap: Spacing.md },
    statusCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
    },
    statusCardWarning: {
      borderColor: colors.kopiBorder,
      borderWidth: Sizes.secondaryBorderWidth,
    },
    statusText: {
      ...Typography.labelBold,
      color: colors.arang,
      flex: 1,
    },
    card: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    cardTitle: { ...Typography.sectionTitle, color: colors.arang },
    cardBody: { ...Typography.body, color: colors.abu },
    primaryButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingHorizontal: Spacing.lg,
    },
    primaryPressed: { backgroundColor: colors.tintaPressed },
    primaryText: { ...Typography.bodyBold, color: colors.onSolid },
    secondaryButton: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      backgroundColor: colors.putih,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingHorizontal: Spacing.lg,
    },
    secondaryText: { ...Typography.bodyBold, color: colors.tintaInk },
    disabled: { opacity: 0.6 },
    successText: { ...Typography.labelBold, color: colors.lunasInk },
    errorText: { ...Typography.labelBold, color: colors.batalInk },
  });
