import { runTransaction } from '../db/migrations';
import type {
  CreateExpenseInput,
  DatabaseExecutor,
  DatabaseSession,
  Expense,
  ExpenseFilter,
  ExpenseSource,
  SQLiteParam,
  UpdateExpenseInput,
} from '../types/database';
import {
  assertNonEmptyText,
  assertPositiveInteger,
  escapeLikePattern,
  normalizeNote,
} from './validation';

interface ExpenseRow {
  id: number;
  title: string;
  category: string;
  amount: number;
  source: string;
  note: string | null;
  created_at: string;
}

const EXPENSE_COLUMNS = `
  id,
  title,
  category,
  amount,
  source,
  note,
  created_at
`;

function assertExpenseSource(source: ExpenseSource): ExpenseSource {
  if (source !== 'cash' && source !== 'qris') {
    throw new Error("Sumber dana pengeluaran harus 'cash' atau 'qris'.");
  }
  return source;
}

function mapExpenseRow(row: ExpenseRow): Expense {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    amount: row.amount,
    source: row.source === 'qris' ? 'qris' : 'cash',
    note: row.note,
    createdAt: row.created_at,
  };
}

export async function getExpenseById(
  db: DatabaseExecutor,
  id: number
): Promise<Expense | null> {
  const row = await db.getFirstAsync<ExpenseRow>(
    `SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE id = ?`,
    [id]
  );
  return row ? mapExpenseRow(row) : null;
}

export async function listExpenses(
  db: DatabaseExecutor,
  filter: ExpenseFilter = {}
): Promise<Expense[]> {
  const conditions: string[] = [];
  const params: SQLiteParam[] = [];

  if (filter.category !== undefined) {
    const trimmedCategory = filter.category.trim();
    if (trimmedCategory.length > 0) {
      conditions.push('category = ?');
      params.push(trimmedCategory);
    }
  }

  if (filter.source !== undefined) {
    conditions.push('source = ?');
    params.push(assertExpenseSource(filter.source));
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

  const rows = await db.getAllAsync<ExpenseRow>(
    `
      SELECT ${EXPENSE_COLUMNS}
      FROM expenses
      ${whereClause}
      ORDER BY created_at DESC, id DESC
    `,
    params
  );

  return rows.map(mapExpenseRow);
}

export async function createExpense(
  db: DatabaseSession,
  input: CreateExpenseInput
): Promise<Expense> {
  const title = assertNonEmptyText(input.title, 'Nama pengeluaran');
  const category = assertNonEmptyText(input.category, 'Kategori');
  const amount = assertPositiveInteger(input.amount, 'Nominal pengeluaran');
  const source = assertExpenseSource(input.source ?? 'cash');
  const note = normalizeNote(input.note);
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const result = await tx.runAsync(
      `
        INSERT INTO expenses (title, category, amount, source, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [title, category, amount, source, note, createdAt]
    );

    const createdId = Number(result.lastInsertRowId);
    const created = await getExpenseById(tx, createdId);
    if (!created) {
      throw new Error('Gagal membaca data pengeluaran setelah disimpan.');
    }
    return created;
  });
}

export async function updateExpense(
  db: DatabaseSession,
  id: number,
  input: UpdateExpenseInput
): Promise<Expense> {
  return runTransaction(db, async (tx) => {
    const existing = await getExpenseById(tx, id);
    if (!existing) {
      throw new Error(`Pengeluaran #${id} tidak ditemukan.`);
    }

    const title =
      input.title !== undefined
        ? assertNonEmptyText(input.title, 'Nama pengeluaran')
        : existing.title;
    const category =
      input.category !== undefined
        ? assertNonEmptyText(input.category, 'Kategori')
        : existing.category;
    const amount =
      input.amount !== undefined
        ? assertPositiveInteger(input.amount, 'Nominal pengeluaran')
        : existing.amount;
    const source =
      input.source !== undefined
        ? assertExpenseSource(input.source)
        : existing.source;
    const note =
      input.note !== undefined ? normalizeNote(input.note) : existing.note;
    const createdAt = input.createdAt ?? existing.createdAt;

    await tx.runAsync(
      `
        UPDATE expenses
        SET title = ?, category = ?, amount = ?, source = ?, note = ?, created_at = ?
        WHERE id = ?
      `,
      [title, category, amount, source, note, createdAt, id]
    );

    const updated = await getExpenseById(tx, id);
    if (!updated) {
      throw new Error('Gagal membaca data pengeluaran setelah diperbarui.');
    }
    return updated;
  });
}

export async function deleteExpense(
  db: DatabaseExecutor,
  id: number
): Promise<boolean> {
  const result = await db.runAsync('DELETE FROM expenses WHERE id = ?', [id]);
  return result.changes > 0;
}
