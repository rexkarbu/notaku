import { runTransaction } from '../db/migrations';
import type {
  CashDeposit,
  CashDepositDirection,
  CashDepositFilter,
  CreateCashDepositInput,
  DatabaseExecutor,
  DatabaseSession,
  ExpenseSource,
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
  direction: string;
  source: string;
  note: string | null;
  created_at: string;
}

const CASH_DEPOSIT_COLUMNS = `
  id,
  title,
  amount,
  direction,
  source,
  note,
  created_at
`;

function assertDirection(direction: CashDepositDirection): CashDepositDirection {
  if (direction !== 'in' && direction !== 'out') {
    throw new Error("Arah penyesuaian saldo harus 'in' atau 'out'.");
  }
  return direction;
}

function assertSource(source: ExpenseSource): ExpenseSource {
  if (source !== 'cash' && source !== 'qris') {
    throw new Error("Sumber saldo kasir harus 'cash' atau 'qris'.");
  }
  return source;
}

function mapCashDepositRow(row: CashDepositRow): CashDeposit {
  return {
    id: row.id,
    title: row.title,
    amount: row.amount,
    direction: row.direction === 'out' ? 'out' : 'in',
    source: row.source === 'qris' ? 'qris' : 'cash',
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

  if (filter.direction !== undefined) {
    conditions.push('direction = ?');
    params.push(assertDirection(filter.direction));
  }

  if (filter.source !== undefined) {
    conditions.push('source = ?');
    params.push(assertSource(filter.source));
  }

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
  const title = assertNonEmptyText(input.title, 'Keterangan saldo kasir');
  const amount = assertPositiveInteger(input.amount, 'Nominal saldo kasir');
  const direction = assertDirection(input.direction ?? 'in');
  const source = assertSource(input.source ?? 'cash');
  const note = normalizeNote(input.note);
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const result = await tx.runAsync(
      `
        INSERT INTO cash_deposits (title, amount, direction, source, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [title, amount, direction, source, note, createdAt]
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
        ? assertNonEmptyText(input.title, 'Keterangan saldo kasir')
        : existing.title;
    const amount =
      input.amount !== undefined
        ? assertPositiveInteger(input.amount, 'Nominal saldo kasir')
        : existing.amount;
    const direction =
      input.direction !== undefined
        ? assertDirection(input.direction)
        : existing.direction;
    const source =
      input.source !== undefined ? assertSource(input.source) : existing.source;
    const note =
      input.note !== undefined ? normalizeNote(input.note) : existing.note;
    const createdAt = input.createdAt ?? existing.createdAt;

    await tx.runAsync(
      `
        UPDATE cash_deposits
        SET title = ?, amount = ?, direction = ?, source = ?, note = ?, created_at = ?
        WHERE id = ?
      `,
      [title, amount, direction, source, note, createdAt, id]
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
