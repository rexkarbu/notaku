import { runTransaction } from '../db/migrations';
import type {
  CashDeposit,
  CashDepositFilter,
  CreateCashDepositInput,
  DatabaseExecutor,
  DatabaseSession,
  SQLiteParam,
  UpdateCashDepositInput,
} from '../types/database';
import {
  assertNonEmptyText,
  assertPositiveInteger,
  escapeLikePattern,
  normalizeNote,
} from './validation';

interface CashDepositRow {
  id: number;
  title: string;
  amount: number;
  note: string | null;
  created_at: string;
}

const CASH_DEPOSIT_COLUMNS = `
  id,
  title,
  amount,
  note,
  created_at
`;

function mapCashDepositRow(row: CashDepositRow): CashDeposit {
  return {
    id: row.id,
    title: row.title,
    amount: row.amount,
    note: row.note,
    createdAt: row.created_at,
  };
}

export async function getCashDepositById(
  db: DatabaseExecutor,
  id: number
): Promise<CashDeposit | null> {
  const row = await db.getFirstAsync<CashDepositRow>(
    `SELECT ${CASH_DEPOSIT_COLUMNS} FROM cash_deposits WHERE id = ?`,
    [id]
  );
  return row ? mapCashDepositRow(row) : null;
}

export async function listCashDeposits(
  db: DatabaseExecutor,
  filter: CashDepositFilter = {}
): Promise<CashDeposit[]> {
  const conditions: string[] = [];
  const params: SQLiteParam[] = [];

  if (filter.range !== undefined) {
    conditions.push('created_at >= ? AND created_at < ?');
    params.push(filter.range.startIso, filter.range.endIso);
  }

  if (filter.search !== undefined) {
    const trimmedSearch = filter.search.trim();
    if (trimmedSearch.length > 0) {
      conditions.push("(title LIKE ? ESCAPE '\\' OR COALESCE(note, '') LIKE ? ESCAPE '\\')");
      const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
      params.push(pattern, pattern);
    }
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await db.getAllAsync<CashDepositRow>(
    `
      SELECT ${CASH_DEPOSIT_COLUMNS}
      FROM cash_deposits
      ${whereClause}
      ORDER BY created_at DESC, id DESC
    `,
    params
  );

  return rows.map(mapCashDepositRow);
}

export async function createCashDeposit(
  db: DatabaseSession,
  input: CreateCashDepositInput
): Promise<CashDeposit> {
  const title = assertNonEmptyText(input.title, 'Keterangan uang laci');
  const amount = assertPositiveInteger(input.amount, 'Nominal uang laci');
  const note = normalizeNote(input.note);
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const result = await tx.runAsync(
      `
        INSERT INTO cash_deposits (title, amount, note, created_at)
        VALUES (?, ?, ?, ?)
      `,
      [title, amount, note, createdAt]
    );

    const createdId = Number(result.lastInsertRowId);
    const created = await getCashDepositById(tx, createdId);
    if (!created) {
      throw new Error('Gagal membaca catatan uang laci setelah disimpan.');
    }
    return created;
  });
}

export async function updateCashDeposit(
  db: DatabaseSession,
  id: number,
  input: UpdateCashDepositInput
): Promise<CashDeposit> {
  return runTransaction(db, async (tx) => {
    const existing = await getCashDepositById(tx, id);
    if (!existing) {
      throw new Error(`Catatan uang laci #${id} tidak ditemukan.`);
    }

    const title =
      input.title !== undefined
        ? assertNonEmptyText(input.title, 'Keterangan uang laci')
        : existing.title;
    const amount =
      input.amount !== undefined
        ? assertPositiveInteger(input.amount, 'Nominal uang laci')
        : existing.amount;
    const note =
      input.note !== undefined ? normalizeNote(input.note) : existing.note;
    const createdAt = input.createdAt ?? existing.createdAt;

    await tx.runAsync(
      `
        UPDATE cash_deposits
        SET title = ?, amount = ?, note = ?, created_at = ?
        WHERE id = ?
      `,
      [title, amount, note, createdAt, id]
    );

    const updated = await getCashDepositById(tx, id);
    if (!updated) {
      throw new Error('Gagal membaca catatan uang laci setelah diperbarui.');
    }
    return updated;
  });
}

export async function deleteCashDeposit(
  db: DatabaseExecutor,
  id: number
): Promise<boolean> {
  const result = await db.runAsync('DELETE FROM cash_deposits WHERE id = ?', [
    id,
  ]);
  return result.changes > 0;
}
