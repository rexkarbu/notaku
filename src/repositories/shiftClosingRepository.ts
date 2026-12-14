import { runTransaction } from '../db/migrations';
import type {
  CashCountBreakdown,
  DatabaseExecutor,
  DatabaseSession,
  ReportShift,
  SaveShiftClosingInput,
  ShiftClosing,
} from '../types/database';
import {
  calculatePhysicalCashTotal,
  normalizeCashBreakdown,
} from '../utils/shiftClosing';
import {
  assertNonEmptyText,
  assertNonNegativeInteger,
  normalizeNote,
} from './validation';

interface ShiftClosingRow {
  id: number;
  shift_date: string;
  shift: string;
  opening_cash: number;
  expected_cash: number;
  physical_cash: number;
  difference: number;
  non_cash_amount: number | null;
  deposit_amount: number;
  breakdown_json: string;
  cashier_name: string | null;
  note: string | null;
  closed_at: string;
}

const SHIFT_CLOSING_COLUMNS = `
  id,
  shift_date,
  shift,
  opening_cash,
  expected_cash,
  physical_cash,
  difference,
  non_cash_amount,
  deposit_amount,
  breakdown_json,
  cashier_name,
  note,
  closed_at
`;

function assertShift(shift: ReportShift): ReportShift {
  if (shift !== 'morning' && shift !== 'night') {
    throw new Error("Shift harus 'morning' atau 'night'.");
  }
  return shift;
}

function parseBreakdownJson(raw: string): CashCountBreakdown {
  try {
    const parsed = JSON.parse(raw) as Partial<CashCountBreakdown>;
    return normalizeCashBreakdown(parsed);
  } catch {
    return normalizeCashBreakdown(null);
  }
}

function mapShiftClosingRow(row: ShiftClosingRow): ShiftClosing {
  return {
    id: row.id,
    shiftDate: row.shift_date,
    shift: row.shift === 'night' ? 'night' : 'morning',
    openingCash: row.opening_cash ?? 0,
    expectedCash: row.expected_cash,
    physicalCash: row.physical_cash,
    difference: row.difference,
    nonCashAmount:
      typeof row.non_cash_amount === 'number' ? row.non_cash_amount : null,
    depositAmount: row.deposit_amount ?? 0,
    breakdown: parseBreakdownJson(row.breakdown_json),
    cashierName: row.cashier_name,
    note: row.note,
    closedAt: row.closed_at,
  };
}

export async function getShiftClosing(
  db: DatabaseExecutor,
  shiftDate: string,
  shift: ReportShift
): Promise<ShiftClosing | null> {
  const validDate = assertNonEmptyText(shiftDate, 'Tanggal shift');
  const validShift = assertShift(shift);
  const row = await db.getFirstAsync<ShiftClosingRow>(
    `
      SELECT ${SHIFT_CLOSING_COLUMNS}
      FROM shift_closings
      WHERE shift_date = ? AND shift = ?
    `,
    [validDate, validShift]
  );
  return row ? mapShiftClosingRow(row) : null;
}

/**
 * Finds the most recent saved shift closing chronologically prior to (shiftDate, shift),
 * useful for auto-filling "Kas awal" from the previous shift's leftover drawer cash.
 */
export async function getLatestShiftClosingBefore(
  db: DatabaseExecutor,
  shiftDate: string,
  shift: ReportShift
): Promise<ShiftClosing | null> {
  const validDate = assertNonEmptyText(shiftDate, 'Tanggal shift');
  const validShift = assertShift(shift);
  const row = await db.getFirstAsync<ShiftClosingRow>(
    `
      SELECT ${SHIFT_CLOSING_COLUMNS}
      FROM shift_closings
      WHERE shift_date < ?
         OR (shift_date = ? AND shift = 'morning' AND ? = 'night')
      ORDER BY shift_date DESC, CASE WHEN shift = 'night' THEN 1 ELSE 0 END DESC, id DESC
      LIMIT 1
    `,
    [validDate, validDate, validShift]
  );
  return row ? mapShiftClosingRow(row) : null;
}

export async function listShiftClosings(
  db: DatabaseExecutor,
  limit = 30
): Promise<ShiftClosing[]> {
  const safeLimit =
    typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0
      ? limit
      : 30;

  const rows = await db.getAllAsync<ShiftClosingRow>(
    `
      SELECT ${SHIFT_CLOSING_COLUMNS}
      FROM shift_closings
      ORDER BY closed_at DESC, id DESC
      LIMIT ?
    `,
    [safeLimit]
  );

  return rows.map(mapShiftClosingRow);
}

export async function saveShiftClosing(
  db: DatabaseSession,
  input: SaveShiftClosingInput
): Promise<ShiftClosing> {
  const shiftDate = assertNonEmptyText(input.shiftDate, 'Tanggal shift');
  const shift = assertShift(input.shift);
  if (
    typeof input.expectedCash !== 'number' ||
    !Number.isSafeInteger(input.expectedCash)
  ) {
    throw new Error('Saldo laci sistem harus berupa bilangan bulat.');
  }

  const breakdown = normalizeCashBreakdown(input.breakdown);
  const openingCash =
    input.openingCash !== undefined
      ? assertNonNegativeInteger(input.openingCash, 'Kas awal')
      : 0;
  const physicalCash =
    input.physicalCash !== undefined
      ? assertNonNegativeInteger(input.physicalCash, 'Kas akhir')
      : calculatePhysicalCashTotal(breakdown);
  const depositAmount =
    input.depositAmount !== undefined
      ? assertNonNegativeInteger(input.depositAmount, 'Jumlah setoran')
      : 0;
  const nonCashAmount =
    input.nonCashAmount !== undefined && input.nonCashAmount !== null
      ? assertNonNegativeInteger(
          input.nonCashAmount,
          'Transaksi non-tunai / QRIS'
        )
      : null;
  const difference = physicalCash - input.expectedCash;
  const breakdownJson = JSON.stringify(breakdown);
  const cashierName = normalizeNote(input.cashierName);
  const note = normalizeNote(input.note);
  const closedAt = input.closedAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    await tx.runAsync(
      `
        INSERT INTO shift_closings (
          shift_date,
          shift,
          opening_cash,
          expected_cash,
          physical_cash,
          difference,
          non_cash_amount,
          deposit_amount,
          breakdown_json,
          cashier_name,
          note,
          closed_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shift_date, shift) DO UPDATE SET
          opening_cash = excluded.opening_cash,
          expected_cash = excluded.expected_cash,
          physical_cash = excluded.physical_cash,
          difference = excluded.difference,
          non_cash_amount = excluded.non_cash_amount,
          deposit_amount = excluded.deposit_amount,
          breakdown_json = excluded.breakdown_json,
          cashier_name = excluded.cashier_name,
          note = excluded.note,
          closed_at = excluded.closed_at
      `,
      [
        shiftDate,
        shift,
        openingCash,
        input.expectedCash,
        physicalCash,
        difference,
        nonCashAmount,
        depositAmount,
        breakdownJson,
        cashierName,
        note,
        closedAt,
      ]
    );

    const saved = await getShiftClosing(tx, shiftDate, shift);
    if (!saved) {
      throw new Error('Gagal membaca data tutup shift setelah disimpan.');
    }
    return saved;
  });
}

export async function deleteShiftClosing(
  db: DatabaseExecutor,
  id: number
): Promise<boolean> {
  const result = await db.runAsync('DELETE FROM shift_closings WHERE id = ?', [
    id,
  ]);
  return result.changes > 0;
}
