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
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KasTransaksiTable } from '@/components/KasTransaksiTable';
import {
  Radius,
  Sizes,
  Spacing,
  type ThemeColors,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  getDailyReport,
  getLatestShiftClosingBefore,
  getShiftClosing,
  saveShiftClosing,
} from '@/repositories';
import type {
  CashCountBreakdown,
  DailyReport,
  ReportShift,
  ShiftClosing,
} from '@/types/database';
import { formatFriendlyError, setFlashMessage } from '@/utils/feedback';
import {
  type LocalDateParts,
  formatDateTimeId,
  formatLocalDateShort,
  formatRupiah,
  formatShiftLabel,
  formatShiftWindow,
  getOperationalShift,
  getShiftUtcRange,
  parseRupiahInput,
  toLocalDateKey,
} from '@/utils/format';
import { DEFAULT_WARKOP_NAME, getWarkopName } from '@/utils/settings';
import {
  CASH_BILL_DENOMINATIONS,
  type CashBillKey,
  EMPTY_CASH_BREAKDOWN,
  calculateExpectedClosingCash,
  calculatePhysicalCashTotal,
  calculateShiftSalesWithNonCash,
  formatShiftClosingWhatsAppText,
} from '@/utils/shiftClosing';

function parseDateParam(raw?: string): LocalDateParts | null {
  if (!raw) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return { year, month, day };
}

export default function CloseShiftScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const params = useLocalSearchParams<{ date?: string; shift?: string }>();
  const targetShift = useMemo(() => {
    const fallback = getOperationalShift();
    const parsedDate = parseDateParam(params.date) ?? fallback.date;
    const parsedShift: ReportShift =
      params.shift === 'morning' || params.shift === 'night'
        ? params.shift
        : fallback.shift;
    return {
      date: parsedDate,
      dateKey: toLocalDateKey(parsedDate),
      shift: parsedShift,
    };
  }, [params.date, params.shift]);

  const [report, setReport] = useState<DailyReport | null>(null);
  const [existingClosing, setExistingClosing] = useState<ShiftClosing | null>(
    null
  );
  const [previousShiftCarryover, setPreviousShiftCarryover] = useState<
    number | null
  >(null);
  const [warkopName, setWarkopName] = useState(DEFAULT_WARKOP_NAME);

  const [openingCashText, setOpeningCashText] = useState('');
  const [closingCashText, setClosingCashText] = useState('');
  const [nonCashText, setNonCashText] = useState('');
  const [depositText, setDepositText] = useState('');
  const [showDenoms, setShowDenoms] = useState(false);

  const [breakdown, setBreakdown] = useState<CashCountBreakdown>({
    ...EMPTY_CASH_BREAKDOWN,
  });
  const [coinsText, setCoinsText] = useState('');
  const [cashierName, setCashierName] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingAction, setSavingAction] = useState<'save' | 'share' | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const range = getShiftUtcRange(targetShift.date, targetShift.shift);
      const [reportData, savedClosing, prevClosing, storedName] =
        await Promise.all([
          getDailyReport(db, range, { useOperationalDay: true }),
          getShiftClosing(db, targetShift.dateKey, targetShift.shift),
          getLatestShiftClosingBefore(db, targetShift.dateKey, targetShift.shift),
          getWarkopName(),
        ]);

      setReport(reportData);
      setExistingClosing(savedClosing);
      setWarkopName(storedName);

      const carryover =
        prevClosing !== null
          ? Math.max(0, prevClosing.physicalCash - prevClosing.depositAmount)
          : null;
      setPreviousShiftCarryover(carryover);

      if (savedClosing) {
        setOpeningCashText(
          savedClosing.openingCash > 0 ? String(savedClosing.openingCash) : ''
        );
        setClosingCashText(
          savedClosing.physicalCash > 0 ? String(savedClosing.physicalCash) : ''
        );
        const initialNonCash =
          savedClosing.nonCashAmount !== null
            ? savedClosing.nonCashAmount
            : reportData.qrisRevenue;
        setNonCashText(initialNonCash > 0 ? String(initialNonCash) : '');
        setDepositText(
          savedClosing.depositAmount > 0
            ? String(savedClosing.depositAmount)
            : ''
        );
        setBreakdown(savedClosing.breakdown);
        setCoinsText(
          savedClosing.breakdown.coinsAmount > 0
            ? String(savedClosing.breakdown.coinsAmount)
            : ''
        );
        const savedDenomTotal = calculatePhysicalCashTotal(
          savedClosing.breakdown
        );
        setShowDenoms(savedDenomTotal > 0);
        setCashierName(savedClosing.cashierName ?? '');
        setNote(savedClosing.note ?? '');
      } else {
        const suggestedOpening =
          carryover !== null
            ? Math.max(0, carryover + reportData.cashDepositsTotal)
            : Math.max(0, reportData.cashDepositsTotal);
        setOpeningCashText(
          suggestedOpening > 0 ? String(suggestedOpening) : ''
        );
        setNonCashText(
          reportData.qrisRevenue > 0 ? String(reportData.qrisRevenue) : ''
        );
      }
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal memuat data shift.'));
    } finally {
      setLoading(false);
    }
  }, [db, targetShift.date, targetShift.dateKey, targetShift.shift]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const effectiveBreakdown = useMemo((): CashCountBreakdown => {
    const coins = parseRupiahInput(coinsText) ?? 0;
    return { ...breakdown, coinsAmount: coins };
  }, [breakdown, coinsText]);

  const denomTotal = useMemo(
    () => calculatePhysicalCashTotal(effectiveBreakdown),
    [effectiveBreakdown]
  );

  const openingCash = useMemo(
    () => parseRupiahInput(openingCashText) ?? 0,
    [openingCashText]
  );

  const closingCash = useMemo(
    () => parseRupiahInput(closingCashText) ?? 0,
    [closingCashText]
  );

  const nonCashAmount = useMemo(
    () => parseRupiahInput(nonCashText) ?? 0,
    [nonCashText]
  );

  const { nonCashSales, shiftSales } = useMemo(
    () =>
      report
        ? calculateShiftSalesWithNonCash(report, nonCashAmount)
        : { nonCashSales: nonCashAmount, shiftSales: nonCashAmount },
    [nonCashAmount, report]
  );

  const depositAmount = useMemo(
    () => parseRupiahInput(depositText) ?? 0,
    [depositText]
  );

  const expectedCash = useMemo(
    () =>
      report
        ? calculateExpectedClosingCash({
            openingCash,
            cashRevenue: report.cashRevenue,
            kasbonCashPaid: report.kasbonCashPaid,
            cashExpenses: report.cashExpenses,
          })
        : openingCash,
    [openingCash, report]
  );

  const cashChange = closingCash - openingCash;
  const hasAnyDenomCount = denomTotal > 0;

  const updateBillCount = (key: CashBillKey, nextCount: number) => {
    const safe = Math.max(0, Math.trunc(nextCount));
    const nextBreakdown: CashCountBreakdown = {
      ...effectiveBreakdown,
      [key]: safe,
    };
    setBreakdown((prev) => ({ ...prev, [key]: safe }));
    const nextTotal = calculatePhysicalCashTotal(nextBreakdown);
    setClosingCashText(nextTotal > 0 ? String(nextTotal) : '');
  };

  const handleCoinsChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    setCoinsText(digits);
    const coins = parseRupiahInput(digits) ?? 0;
    const nextTotal = calculatePhysicalCashTotal({
      ...breakdown,
      coinsAmount: coins,
    });
    setClosingCashText(nextTotal > 0 ? String(nextTotal) : '');
  };

  const handleResetCounts = () => {
    setBreakdown({ ...EMPTY_CASH_BREAKDOWN });
    setCoinsText('');
    setClosingCashText('');
  };

  const handleSave = async (shareAfter: boolean) => {
    if (!report || savingAction) {
      return;
    }
    setSavingAction(shareAfter ? 'share' : 'save');
    setError(null);
    try {
      const closedAt = new Date().toISOString();
      // Keep denomination detail only when it matches the final Kas akhir amount.
      const breakdownToSave =
        denomTotal === closingCash && denomTotal > 0
          ? effectiveBreakdown
          : { ...EMPTY_CASH_BREAKDOWN };

      const saved = await saveShiftClosing(db, {
        shiftDate: targetShift.dateKey,
        shift: targetShift.shift,
        openingCash,
        expectedCash,
        physicalCash: closingCash,
        nonCashAmount,
        depositAmount,
        breakdown: breakdownToSave,
        cashierName: cashierName.trim() || null,
        note: note.trim() || null,
        closedAt,
      });
      setExistingClosing(saved);

      if (shareAfter) {
        const message = formatShiftClosingWhatsAppText({
          warkopName,
          shiftDate: targetShift.date,
          shift: targetShift.shift,
          report,
          breakdown: saved.breakdown,
          openingCash: saved.openingCash,
          physicalCash: saved.physicalCash,
          expectedCash: saved.expectedCash,
          nonCashAmount: saved.nonCashAmount,
          depositAmount: saved.depositAmount,
          cashierName: saved.cashierName,
          note: saved.note,
          closedAt: saved.closedAt,
        });
        await Share.share({
          title: `Tutup Shift ${formatLocalDateShort(targetShift.date)}`,
          message,
        });
        setFlashMessage('Kas & tutup shift tersimpan.');
      } else {
        setFlashMessage('Kas & tutup shift tersimpan.');
        router.back();
      }
    } catch (err) {
      setError(formatFriendlyError(err, 'Gagal menyimpan laporan tutup shift.'));
    } finally {
      setSavingAction(null);
    }
  };

  const shiftSubtitle = `${formatShiftLabel(targetShift.shift)} · ${formatShiftWindow(
    targetShift.date,
    targetShift.shift
  )}`;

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
          disabled={savingAction !== null}
          accessibilityRole="button"
          accessibilityLabel="Kembali ke laporan"
        >
          <Ionicons
            name="arrow-back"
            size={Sizes.iconButton}
            color={colors.arang}
          />
        </Pressable>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Kas &amp; Tutup Shift
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {shiftSubtitle}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.tintaInk} />
          <Text style={styles.stateText}>Memuat ringkasan shift...</Text>
        </View>
      ) : !report ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={Sizes.iconLarge}
            color={colors.batalInk}
          />
          <Text style={styles.stateText}>
            {error ?? 'Gagal memuat data shift.'}
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.retryBtn,
              pressed && styles.retryPressed,
            ]}
            onPress={() => {
              setLoading(true);
              void loadData();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>Coba lagi</Text>
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            {existingClosing && (
              <View style={styles.infoBanner}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={Sizes.iconInline}
                  color={colors.lunasInk}
                />
                <Text style={styles.infoBannerText}>
                  Shift ini sudah dicatat pada{' '}
                  {formatDateTimeId(existingClosing.closedAt)}. Anda bisa ubah
                  nominal atau kirim ulang ke WhatsApp.
                </Text>
              </View>
            )}

            {report.unpaidOrders.length > 0 && (
              <View style={styles.warnBanner}>
                <Ionicons
                  name="warning"
                  size={Sizes.iconInline}
                  color={colors.kopiBorder}
                />
                <Text style={styles.warnBannerText}>
                  Masih ada {report.unpaidOrders.length} pesanan aktif belum
                  dibayar ({formatRupiah(report.unpaidTotal)}).
                </Text>
              </View>
            )}

            <KasTransaksiTable
              openingCash={openingCash}
              closingCash={
                closingCashText.trim().length > 0 || existingClosing !== null
                  ? closingCash
                  : null
              }
              nonCashSales={nonCashSales}
              shiftSales={shiftSales}
              depositAmount={depositAmount}
              expectedCash={expectedCash}
              cashExpenses={report.cashExpenses}
            />

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Isi Kas &amp; Setoran</Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Kas awal (Rp)</Text>
                <TextInput
                  style={styles.input}
                  value={openingCashText}
                  onChangeText={(raw) =>
                    setOpeningCashText(raw.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 955500"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  editable={savingAction === null}
                  accessibilityLabel="Kas awal dalam rupiah"
                />
                {previousShiftCarryover !== null && (
                  <Text style={styles.helperText}>
                    Sisa kas shift sebelumnya:{' '}
                    {formatRupiah(previousShiftCarryover)}
                  </Text>
                )}
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={styles.fieldLabel}>Kas akhir (Rp)</Text>
                  <Pressable
                    style={({ pressed }) => [
                      styles.inlineChip,
                      pressed && styles.pressedSurface,
                    ]}
                    onPress={() =>
                      setClosingCashText(
                        expectedCash > 0 ? String(expectedCash) : ''
                      )
                    }
                    disabled={savingAction !== null || expectedCash <= 0}
                    accessibilityRole="button"
                    accessibilityLabel="Isi kas akhir sesuai hitungan sistem"
                  >
                    <Text style={styles.inlineChipText}>
                      Sesuai sistem ({formatRupiah(Math.max(0, expectedCash))})
                    </Text>
                  </Pressable>
                </View>
                <TextInput
                  style={styles.input}
                  value={closingCashText}
                  onChangeText={(raw) =>
                    setClosingCashText(raw.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 1056500"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  editable={savingAction === null}
                  accessibilityLabel="Kas akhir dalam rupiah"
                />

                <Pressable
                  style={({ pressed }) => [
                    styles.toggleDenomBtn,
                    pressed && styles.pressedSurface,
                  ]}
                  onPress={() => setShowDenoms((prev) => !prev)}
                  disabled={savingAction !== null}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showDenoms }}
                  accessibilityLabel="Hitung kas akhir lewat pecahan uang 100 ribu sampai koin"
                >
                  <Ionicons
                    name="calculator-outline"
                    size={Sizes.iconInline}
                    color={colors.tintaInk}
                  />
                  <Text style={styles.toggleDenomText}>
                    {showDenoms
                      ? 'Sembunyikan hitung pecahan uang'
                      : 'Hitung lewat pecahan uang (100rb - koin)'}
                  </Text>
                  <Ionicons
                    name={showDenoms ? 'chevron-up' : 'chevron-down'}
                    size={Sizes.iconInline}
                    color={colors.tintaInk}
                  />
                </Pressable>
              </View>

              {showDenoms && (
                <View style={styles.denomBox}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.denomBoxTitle}>
                      Pecahan uang ({formatRupiah(denomTotal)})
                    </Text>
                    {hasAnyDenomCount && (
                      <Pressable
                        style={({ pressed }) => [
                          styles.resetBtn,
                          pressed && styles.pressedSurface,
                        ]}
                        onPress={handleResetCounts}
                        disabled={savingAction !== null}
                        accessibilityRole="button"
                        accessibilityLabel="Reset hitungan uang fisik"
                      >
                        <Text style={styles.resetBtnText}>Reset</Text>
                      </Pressable>
                    )}
                  </View>

                  {CASH_BILL_DENOMINATIONS.map((denom) => {
                    const count = breakdown[denom.key];
                    const subtotal = count * denom.value;
                    return (
                      <View key={denom.key} style={styles.denomRow}>
                        <View style={styles.denomInfo}>
                          <Text style={styles.denomLabel}>{denom.label}</Text>
                          <Text
                            style={[
                              styles.denomSubtotal,
                              subtotal > 0 && styles.denomSubtotalActive,
                            ]}
                          >
                            {formatRupiah(subtotal)}
                          </Text>
                        </View>

                        <View style={styles.stepperWrap}>
                          <Pressable
                            style={({ pressed }) => [
                              styles.stepBtn,
                              pressed && styles.pressedSurface,
                              count === 0 && styles.stepDisabled,
                            ]}
                            onPress={() => updateBillCount(denom.key, count - 1)}
                            disabled={savingAction !== null || count === 0}
                            accessibilityRole="button"
                            accessibilityLabel={`Kurangi lembar ${denom.label}`}
                          >
                            <Ionicons
                              name="remove"
                              size={Sizes.iconInline}
                              color={count === 0 ? colors.abu : colors.arang}
                            />
                          </Pressable>

                          <TextInput
                            style={styles.countInput}
                            value={count === 0 ? '' : String(count)}
                            onChangeText={(raw) => {
                              const parsed = parseRupiahInput(raw);
                              updateBillCount(denom.key, parsed ?? 0);
                            }}
                            placeholder="0"
                            placeholderTextColor={colors.abu}
                            keyboardType="number-pad"
                            selectTextOnFocus
                            editable={savingAction === null}
                            accessibilityLabel={`Jumlah lembar ${denom.label}`}
                          />

                          <Pressable
                            style={({ pressed }) => [
                              styles.stepBtn,
                              pressed && styles.pressedSurface,
                            ]}
                            onPress={() => updateBillCount(denom.key, count + 1)}
                            disabled={savingAction !== null}
                            accessibilityRole="button"
                            accessibilityLabel={`Tambah lembar ${denom.label}`}
                          >
                            <Ionicons
                              name="add"
                              size={Sizes.iconInline}
                              color={colors.arang}
                            />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}

                  <View style={styles.coinsBlock}>
                    <Text style={styles.denomLabel}>
                      Uang koin / receh (Rp)
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={coinsText}
                      onChangeText={handleCoinsChange}
                      placeholder="Contoh: 3500"
                      placeholderTextColor={colors.abu}
                      keyboardType="number-pad"
                      editable={savingAction === null}
                      accessibilityLabel="Total uang koin dalam rupiah"
                    />
                  </View>
                </View>
              )}

              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={styles.fieldLabel}>
                    Transaksi non-tunai / QRIS (Rp)
                  </Text>
                  {report.qrisRevenue > 0 &&
                    nonCashAmount !== report.qrisRevenue && (
                      <Pressable
                        style={({ pressed }) => [
                          styles.inlineChip,
                          pressed && styles.pressedSurface,
                        ]}
                        onPress={() =>
                          setNonCashText(String(report.qrisRevenue))
                        }
                        disabled={savingAction !== null}
                        accessibilityRole="button"
                        accessibilityLabel="Isi transaksi non-tunai sesuai catatan QRIS kasir"
                      >
                        <Text style={styles.inlineChipText}>
                          Sesuai kasir ({formatRupiah(report.qrisRevenue)})
                        </Text>
                      </Pressable>
                    )}
                </View>
                <TextInput
                  style={styles.input}
                  value={nonCashText}
                  onChangeText={(raw) =>
                    setNonCashText(raw.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 12000"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  editable={savingAction === null}
                  accessibilityLabel="Total transaksi non-tunai atau QRIS dalam rupiah"
                />
                <Text style={styles.helperText}>
                  Masuk ke Penjualan shift: Tunai{' '}
                  {formatRupiah(report.cashRevenue)} + QRIS{' '}
                  {formatRupiah(nonCashSales)} = {formatRupiah(shiftSales)}
                  {report.qrisRevenue !== nonCashSales
                    ? ` (QRIS kasir: ${formatRupiah(report.qrisRevenue)})`
                    : ''}
                </Text>
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={styles.depositFieldLabel}>
                    Jumlah Setoran (Rp)
                  </Text>
                  {cashChange > 0 && (
                    <Pressable
                      style={({ pressed }) => [
                        styles.inlineChip,
                        pressed && styles.pressedSurface,
                      ]}
                      onPress={() => setDepositText(String(cashChange))}
                      disabled={savingAction !== null}
                      accessibilityRole="button"
                      accessibilityLabel="Setor sesuai selisih kas"
                    >
                      <Text style={styles.inlineChipText}>
                        Setor selisih ({formatRupiah(cashChange)})
                      </Text>
                    </Pressable>
                  )}
                </View>
                <TextInput
                  style={[styles.input, styles.depositInput]}
                  value={depositText}
                  onChangeText={(raw) =>
                    setDepositText(raw.replace(/\D/g, ''))
                  }
                  placeholder="Kosongkan jika belum setor"
                  placeholderTextColor={colors.abu}
                  keyboardType="number-pad"
                  editable={savingAction === null}
                  accessibilityLabel="Jumlah setoran dalam rupiah"
                />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Keterangan Tutup Shift</Text>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Nama kasir (opsional)</Text>
                <TextInput
                  style={styles.input}
                  value={cashierName}
                  onChangeText={setCashierName}
                  placeholder="Contoh: Budi"
                  placeholderTextColor={colors.abu}
                  editable={savingAction === null}
                  accessibilityLabel="Nama kasir"
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Catatan (opsional)</Text>
                <TextInput
                  style={[styles.input, styles.multilineInput]}
                  value={note}
                  onChangeText={setNote}
                  placeholder="Contoh: Disisakan receh untuk shift malam"
                  placeholderTextColor={colors.abu}
                  multiline
                  editable={savingAction === null}
                  accessibilityLabel="Catatan tutup shift"
                />
              </View>
            </View>

            {error && <Text style={styles.errorText}>{error}</Text>}
          </ScrollView>

          <View
            style={[
              styles.bottomBar,
              { paddingBottom: Math.max(insets.bottom, Spacing.md) },
            ]}
          >
            <Pressable
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.primaryBtnPressed,
                savingAction !== null && styles.disabledBtn,
              ]}
              onPress={() => void handleSave(true)}
              disabled={savingAction !== null}
              accessibilityRole="button"
              accessibilityLabel="Simpan dan kirim ringkasan tutup shift ke WhatsApp"
            >
              <Ionicons
                name="logo-whatsapp"
                size={Sizes.iconInline}
                color={colors.onSolid}
              />
              <Text style={styles.primaryBtnText}>
                {savingAction === 'share'
                  ? 'Menyiapkan...'
                  : 'Simpan & Kirim WhatsApp'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && styles.pressedSurface,
                savingAction !== null && styles.disabledBtn,
              ]}
              onPress={() => void handleSave(false)}
              disabled={savingAction !== null}
              accessibilityRole="button"
              accessibilityLabel="Simpan tutup shift saja"
            >
              <Text style={styles.secondaryBtnText}>
                {savingAction === 'save' ? 'Menyimpan...' : 'Simpan Saja'}
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      )}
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
    headerTextWrap: { flex: 1, gap: Spacing.xs },
    headerTitle: {
      ...Typography.screenTitle,
      color: colors.tintaInk,
    },
    headerSubtitle: {
      ...Typography.caption,
      color: colors.abu,
    },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    stateText: { ...Typography.body, color: colors.abu, textAlign: 'center' },
    retryBtn: {
      minHeight: Sizes.primaryButtonHeight,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.button,
      backgroundColor: colors.tinta,
      justifyContent: 'center',
      alignItems: 'center',
    },
    retryPressed: { backgroundColor: colors.tintaPressed },
    retryText: { ...Typography.bodyBold, color: colors.onSolid },
    content: {
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    infoBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.lunas,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    infoBannerText: { ...Typography.label, color: colors.arang, flex: 1 },
    warnBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.kopiBorder,
      borderRadius: Radius.card,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    warnBannerText: { ...Typography.labelBold, color: colors.arang, flex: 1 },
    card: {
      backgroundColor: colors.putih,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    cardTitle: {
      ...Typography.sectionTitle,
      color: colors.arang,
    },
    fieldGroup: { gap: Spacing.xs },
    fieldLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: Spacing.xs,
    },
    fieldLabel: { ...Typography.labelBold, color: colors.arang },
    depositFieldLabel: { ...Typography.labelBold, color: colors.batalInk },
    helperText: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    inlineChip: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    inlineChipText: {
      ...Typography.caption,
      color: colors.tintaInk,
      fontVariant: ['tabular-nums'],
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
      fontVariant: ['tabular-nums'],
    },
    depositInput: {
      borderColor: colors.batalInk,
    },
    multilineInput: {
      minHeight: Sizes.touchMin + Spacing.xl,
      textAlignVertical: 'top',
    },
    toggleDenomBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: Sizes.touchMin,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.button,
      backgroundColor: colors.kertas,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      gap: Spacing.sm,
      marginTop: Spacing.xs,
    },
    toggleDenomText: {
      ...Typography.labelBold,
      color: colors.tintaInk,
      flex: 1,
    },
    denomBox: {
      backgroundColor: colors.kertas,
      borderRadius: Radius.card,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.garis,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    denomBoxTitle: {
      ...Typography.labelBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    resetBtn: {
      minHeight: Sizes.chipMinHeight,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.chip,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      backgroundColor: colors.putih,
      justifyContent: 'center',
      alignItems: 'center',
    },
    resetBtnText: { ...Typography.labelBold, color: colors.tintaInk },
    denomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.sm,
      gap: Spacing.sm,
    },
    denomInfo: { flex: 1, gap: Spacing.xs },
    denomLabel: {
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    denomSubtotal: {
      ...Typography.caption,
      color: colors.abu,
      fontVariant: ['tabular-nums'],
    },
    denomSubtotalActive: {
      color: colors.tintaInk,
    },
    stepperWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
    },
    stepBtn: {
      width: Sizes.touchMin,
      height: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stepDisabled: {
      opacity: 0.5,
    },
    countInput: {
      minWidth: Sizes.touchMin + Spacing.sm,
      height: Sizes.touchMin,
      backgroundColor: colors.putih,
      borderWidth: Sizes.borderWidth,
      borderColor: colors.controlBorder,
      borderRadius: Radius.input,
      paddingHorizontal: Spacing.sm,
      textAlign: 'center',
      ...Typography.bodyBold,
      color: colors.arang,
      fontVariant: ['tabular-nums'],
    },
    coinsBlock: {
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingTop: Spacing.md,
      gap: Spacing.xs,
    },
    errorText: { ...Typography.label, color: colors.batalInk },
    bottomBar: {
      backgroundColor: colors.putih,
      borderTopWidth: Sizes.borderWidth,
      borderTopColor: colors.garis,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
      gap: Spacing.sm,
    },
    primaryBtn: {
      minHeight: Sizes.primaryButtonHeight,
      borderRadius: Radius.button,
      backgroundColor: colors.lunas,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingHorizontal: Spacing.lg,
    },
    primaryBtnPressed: { backgroundColor: colors.lunasPressed },
    primaryBtnText: { ...Typography.bodyBold, color: colors.onSolid },
    secondaryBtn: {
      minHeight: Sizes.touchMin,
      borderRadius: Radius.button,
      backgroundColor: colors.putih,
      borderWidth: Sizes.secondaryBorderWidth,
      borderColor: colors.tintaInk,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: Spacing.lg,
    },
    secondaryBtnText: { ...Typography.bodyBold, color: colors.tintaInk },
    disabledBtn: { opacity: 0.6 },
  });
