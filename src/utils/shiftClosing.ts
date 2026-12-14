import type {
  CashCountBreakdown,
  DailyReport,
  ReportShift,
} from '../types/database';
import {
  type LocalDateParts,
  formatDateTimeId,
  formatLocalDateShort,
  formatRupiah,
  formatShiftLabel,
  formatShiftWindow,
  formatThousands,
} from './format';

export const CASH_BILL_DENOMINATIONS = [
  { key: 'n100000', value: 100000, label: 'Rp 100.000', shortLabel: '100rb' },
  { key: 'n50000', value: 50000, label: 'Rp 50.000', shortLabel: '50rb' },
  { key: 'n20000', value: 20000, label: 'Rp 20.000', shortLabel: '20rb' },
  { key: 'n10000', value: 10000, label: 'Rp 10.000', shortLabel: '10rb' },
  { key: 'n5000', value: 5000, label: 'Rp 5.000', shortLabel: '5rb' },
  { key: 'n2000', value: 2000, label: 'Rp 2.000', shortLabel: '2rb' },
  { key: 'n1000', value: 1000, label: 'Rp 1.000', shortLabel: '1rb' },
] as const;

export type CashBillKey = (typeof CASH_BILL_DENOMINATIONS)[number]['key'];

export const EMPTY_CASH_BREAKDOWN: CashCountBreakdown = {
  n100000: 0,
  n50000: 0,
  n20000: 0,
  n10000: 0,
  n5000: 0,
  n2000: 0,
  n1000: 0,
  coinsAmount: 0,
};

function toSafeNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  const intVal = Math.trunc(value);
  return intVal > 0 ? intVal : 0;
}

export function normalizeCashBreakdown(
  raw?: Partial<CashCountBreakdown> | null
): CashCountBreakdown {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_CASH_BREAKDOWN };
  }
  return {
    n100000: toSafeNonNegativeInt(raw.n100000),
    n50000: toSafeNonNegativeInt(raw.n50000),
    n20000: toSafeNonNegativeInt(raw.n20000),
    n10000: toSafeNonNegativeInt(raw.n10000),
    n5000: toSafeNonNegativeInt(raw.n5000),
    n2000: toSafeNonNegativeInt(raw.n2000),
    n1000: toSafeNonNegativeInt(raw.n1000),
    coinsAmount: toSafeNonNegativeInt(raw.coinsAmount),
  };
}

export function calculatePhysicalCashTotal(
  breakdown: CashCountBreakdown
): number {
  const safe = normalizeCashBreakdown(breakdown);
  let total = safe.coinsAmount;
  for (const denom of CASH_BILL_DENOMINATIONS) {
    total += safe[denom.key] * denom.value;
  }
  return total;
}

export interface CashDifferenceResult {
  diff: number;
  status: 'exact' | 'over' | 'short';
  label: string;
}

export function calculateCashDifference(
  physicalCash: number,
  expectedCash: number
): CashDifferenceResult {
  const diff = Math.trunc(physicalCash) - Math.trunc(expectedCash);
  if (diff === 0) {
    return { diff: 0, status: 'exact', label: 'Pas (Rp 0)' };
  }
  if (diff > 0) {
    return {
      diff,
      status: 'over',
      label: `Lebih +${formatRupiah(diff)}`,
    };
  }
  return {
    diff,
    status: 'short',
    label: `Kurang -${formatRupiah(Math.abs(diff))}`,
  };
}

export interface FormatShiftClosingParams {
  warkopName: string;
  shiftDate: LocalDateParts;
  shift: ReportShift;
  report: DailyReport;
  breakdown: CashCountBreakdown;
  openingCash?: number;
  physicalCash: number;
  expectedCash: number;
  nonCashAmount?: number | null;
  depositAmount?: number;
  cashierName?: string | null;
  note?: string | null;
  closedAt?: string;
}

export function calculateShiftSalesWithNonCash(
  report: Pick<DailyReport, 'cashRevenue' | 'qrisRevenue' | 'totalRevenue'>,
  nonCashAmount?: number | null
): { nonCashSales: number; shiftSales: number } {
  if (nonCashAmount === undefined || nonCashAmount === null) {
    return {
      nonCashSales: report.qrisRevenue,
      shiftSales: report.totalRevenue,
    };
  }
  const safeNonCash = Math.max(0, Math.trunc(nonCashAmount));
  return {
    nonCashSales: safeNonCash,
    shiftSales: report.cashRevenue + safeNonCash,
  };
}

export function calculateExpectedClosingCash(params: {
  openingCash: number;
  cashRevenue: number;
  kasbonCashPaid?: number;
  cashExpenses: number;
}): number {
  return (
    Math.trunc(params.openingCash) +
    Math.trunc(params.cashRevenue) +
    Math.trunc(params.kasbonCashPaid ?? 0) -
    Math.trunc(params.cashExpenses)
  );
}

export function formatShiftClosingWhatsAppText(
  params: FormatShiftClosingParams
): string {
  const {
    warkopName,
    shiftDate,
    shift,
    report,
    breakdown,
    openingCash = Math.max(0, report.cashDepositsTotal),
    physicalCash,
    expectedCash,
    nonCashAmount = null,
    depositAmount = 0,
    cashierName,
    note,
    closedAt,
  } = params;

  const safeBreakdown = normalizeCashBreakdown(breakdown);
  const { nonCashSales, shiftSales } = calculateShiftSalesWithNonCash(
    report,
    nonCashAmount
  );
  const cashChange = Math.trunc(physicalCash) - Math.trunc(openingCash);
  const remainingCash = Math.max(0, Math.trunc(physicalCash) - Math.trunc(depositAmount));
  const diffInfo = calculateCashDifference(physicalCash, expectedCash);
  const divider = '--------------------------------';
  const lines: string[] = [
    `*LAPORAN TUTUP SHIFT - ${warkopName}*`,
    `Tanggal : ${formatLocalDateShort(shiftDate)}`,
    `Shift   : ${formatShiftLabel(shift)} (${formatShiftWindow(shiftDate, shift)})`,
    `Waktu   : ${formatDateTimeId(closedAt ?? new Date().toISOString())}`,
  ];

  const trimmedCashier = cashierName?.trim();
  if (trimmedCashier) {
    lines.push(`Kasir   : ${trimmedCashier}`);
  }

  const cashChangeText =
    cashChange < 0
      ? `-${formatRupiah(Math.abs(cashChange))}`
      : formatRupiah(cashChange);

  lines.push(divider);
  lines.push('*1. KAS DAN TRANSAKSI*');
  lines.push(`Kas awal            : ${formatRupiah(openingCash)}`);
  lines.push(`Kas akhir           : ${formatRupiah(physicalCash)}`);
  lines.push(`Transaksi non-tunai : ${formatRupiah(nonCashSales)}`);
  lines.push(`Penjualan shift     : ${formatRupiah(shiftSales)} (Tunai ${formatRupiah(report.cashRevenue)} + QRIS ${formatRupiah(nonCashSales)})`);
  lines.push(`Selisih kas         : ${cashChangeText}`);
  lines.push(
    `Jumlah setoran      : ${depositAmount > 0 ? formatRupiah(depositAmount) : '-'}`
  );
  if (depositAmount > 0) {
    lines.push(`Sisa kas laci       : ${formatRupiah(remainingCash)}`);
  }

  lines.push(divider);
  lines.push('*RINCIAN SISTEM*');
  lines.push(`Tunai masuk     : +${formatRupiah(report.cashRevenue)} (${report.cashTransactionCount} trx)`);
  if (report.kasbonCashPaid > 0) {
    lines.push(`Bayar kasbon    : +${formatRupiah(report.kasbonCashPaid)}`);
  }
  if (report.cashExpenses > 0) {
    lines.push(`Belanja laci    : -${formatRupiah(report.cashExpenses)}`);
  }
  lines.push(`Kas sistem      : ${formatRupiah(expectedCash)}`);
  const statusTag =
    diffInfo.status === 'exact'
      ? '*SELISIH : PAS (Rp 0)*'
      : diffInfo.status === 'over'
        ? `*SELISIH : LEBIH +${formatRupiah(diffInfo.diff)}*`
        : `*SELISIH : KURANG -${formatRupiah(Math.abs(diffInfo.diff))}*`;
  lines.push(statusTag);

  if (report.unpaidOrders.length > 0) {
    lines.push(
      `Belum bayar     : ${formatRupiah(report.unpaidTotal)} (${report.unpaidOrders.length} pesanan aktif)`
    );
  }

  const denomLines: string[] = [];
  for (const denom of CASH_BILL_DENOMINATIONS) {
    const count = safeBreakdown[denom.key];
    if (count > 0) {
      denomLines.push(
        `- ${denom.label} x ${formatThousands(count)} = ${formatRupiah(count * denom.value)}`
      );
    }
  }
  if (safeBreakdown.coinsAmount > 0) {
    denomLines.push(`- Koin / receh = ${formatRupiah(safeBreakdown.coinsAmount)}`);
  }
  if (denomLines.length > 0) {
    lines.push(divider);
    lines.push('*RINCIAN PECAHAN KAS AKHIR*');
    lines.push(...denomLines);
  }

  const trimmedNote = note?.trim();
  if (trimmedNote) {
    lines.push(divider);
    lines.push(`Catatan : ${trimmedNote}`);
  }

  return lines.join('\n');
}
