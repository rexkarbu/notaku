import { runTransaction } from '../db/migrations';
import type {
  AdjustEquipmentInput,
  CreateEquipmentInput,
  DatabaseExecutor,
  DatabaseSession,
  EquipmentFilter,
  EquipmentItem,
  EquipmentLog,
  SQLiteParam,
  UpdateEquipmentInput,
} from '../types/database';
import {
  assertNonEmptyText,
  assertNonNegativeInteger,
  escapeLikePattern,
  normalizeNote,
} from './validation';

interface EquipmentRow {
  id: number;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  note: string | null;
  updated_at: string;
}

interface EquipmentLogRow {
  id: number;
  equipment_id: number;
  delta: number;
  balance_after: number;
  note: string | null;
  created_at: string;
}

const EQUIPMENT_COLUMNS = `
  id,
  name,
  category,
  unit,
  quantity,
  note,
  updated_at
`;

const EQUIPMENT_LOG_COLUMNS = `
  id,
  equipment_id,
  delta,
  balance_after,
  note,
  created_at
`;

function mapEquipmentRow(row: EquipmentRow): EquipmentItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    unit: row.unit,
    quantity: row.quantity,
    note: row.note,
    updatedAt: row.updated_at,
  };
}

function mapEquipmentLogRow(row: EquipmentLogRow): EquipmentLog {
  return {
    id: row.id,
    equipmentId: row.equipment_id,
    delta: row.delta,
    balanceAfter: row.balance_after,
    note: row.note,
    createdAt: row.created_at,
  };
}

function assertNonZeroDelta(delta: number): number {
  if (typeof delta !== 'number' || !Number.isSafeInteger(delta) || delta === 0) {
    throw new Error('Perubahan stok harus berupa bilangan bulat selain 0.');
  }
  return delta;
}

export async function getEquipmentItemById(
  db: DatabaseExecutor,
  id: number
): Promise<EquipmentItem | null> {
  const row = await db.getFirstAsync<EquipmentRow>(
    `SELECT ${EQUIPMENT_COLUMNS} FROM equipment_items WHERE id = ?`,
    [id]
  );
  return row ? mapEquipmentRow(row) : null;
}

export async function listEquipmentItems(
  db: DatabaseExecutor,
  filter: EquipmentFilter = {}
): Promise<EquipmentItem[]> {
  const conditions: string[] = [];
  const params: SQLiteParam[] = [];

  if (filter.category !== undefined) {
    const trimmedCategory = filter.category.trim();
    if (trimmedCategory.length > 0) {
      conditions.push('category = ?');
      params.push(trimmedCategory);
    }
  }

  if (filter.search !== undefined) {
    const trimmedSearch = filter.search.trim();
    if (trimmedSearch.length > 0) {
      conditions.push("(name LIKE ? ESCAPE '\\' OR COALESCE(note, '') LIKE ? ESCAPE '\\')");
      const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
      params.push(pattern, pattern);
    }
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await db.getAllAsync<EquipmentRow>(
    `
      SELECT ${EQUIPMENT_COLUMNS}
      FROM equipment_items
      ${whereClause}
      ORDER BY category ASC, name ASC, id ASC
    `,
    params
  );

  return rows.map(mapEquipmentRow);
}

export async function createEquipmentItem(
  db: DatabaseSession,
  input: CreateEquipmentInput
): Promise<EquipmentItem> {
  const name = assertNonEmptyText(input.name, 'Nama barang/alat');
  const category = assertNonEmptyText(input.category, 'Kategori');
  const unit = assertNonEmptyText(input.unit ?? 'pcs', 'Satuan');
  const quantity = assertNonNegativeInteger(input.quantity ?? 0, 'Jumlah');
  const note = normalizeNote(input.note);
  const updatedAt = input.updatedAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const result = await tx.runAsync(
      `
        INSERT INTO equipment_items (name, category, unit, quantity, note, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [name, category, unit, quantity, note, updatedAt]
    );

    const createdId = Number(result.lastInsertRowId);
    if (quantity > 0) {
      await tx.runAsync(
        `
          INSERT INTO equipment_logs (equipment_id, delta, balance_after, note, created_at)
          VALUES (?, ?, ?, ?, ?)
        `,
        [createdId, quantity, quantity, 'Stok awal', updatedAt]
      );
    }

    const created = await getEquipmentItemById(tx, createdId);
    if (!created) {
      throw new Error('Gagal membaca barang/alat setelah disimpan.');
    }
    return created;
  });
}

export async function updateEquipmentItem(
  db: DatabaseSession,
  id: number,
  input: UpdateEquipmentInput
): Promise<EquipmentItem> {
  return runTransaction(db, async (tx) => {
    const existing = await getEquipmentItemById(tx, id);
    if (!existing) {
      throw new Error(`Barang/alat #${id} tidak ditemukan.`);
    }

    const name =
      input.name !== undefined
        ? assertNonEmptyText(input.name, 'Nama barang/alat')
        : existing.name;
    const category =
      input.category !== undefined
        ? assertNonEmptyText(input.category, 'Kategori')
        : existing.category;
    const unit =
      input.unit !== undefined
        ? assertNonEmptyText(input.unit, 'Satuan')
        : existing.unit;
    const note =
      input.note !== undefined ? normalizeNote(input.note) : existing.note;
    const updatedAt = input.updatedAt ?? new Date().toISOString();

    await tx.runAsync(
      `
        UPDATE equipment_items
        SET name = ?, category = ?, unit = ?, note = ?, updated_at = ?
        WHERE id = ?
      `,
      [name, category, unit, note, updatedAt, id]
    );

    const updated = await getEquipmentItemById(tx, id);
    if (!updated) {
      throw new Error('Gagal membaca barang/alat setelah diperbarui.');
    }
    return updated;
  });
}

export async function adjustEquipmentStock(
  db: DatabaseSession,
  id: number,
  input: AdjustEquipmentInput
): Promise<EquipmentItem> {
  const delta = assertNonZeroDelta(input.delta);
  const note = normalizeNote(input.note);
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const existing = await getEquipmentItemById(tx, id);
    if (!existing) {
      throw new Error(`Barang/alat #${id} tidak ditemukan.`);
    }

    const nextBalance = existing.quantity + delta;
    if (nextBalance < 0) {
      throw new Error('Jumlah pengurangan melebihi sisa barang/alat.');
    }

    await tx.runAsync(
      `
        UPDATE equipment_items
        SET quantity = ?, updated_at = ?
        WHERE id = ?
      `,
      [nextBalance, createdAt, id]
    );

    await tx.runAsync(
      `
        INSERT INTO equipment_logs (equipment_id, delta, balance_after, note, created_at)
        VALUES (?, ?, ?, ?, ?)
      `,
      [id, delta, nextBalance, note, createdAt]
    );

    const updated = await getEquipmentItemById(tx, id);
    if (!updated) {
      throw new Error('Gagal membaca barang/alat setelah penyesuaian stok.');
    }
    return updated;
  });
}

export async function listEquipmentLogs(
  db: DatabaseExecutor,
  equipmentId: number,
  limit = 20
): Promise<EquipmentLog[]> {
  const safeLimit =
    typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0
      ? limit
      : 20;

  const rows = await db.getAllAsync<EquipmentLogRow>(
    `
      SELECT ${EQUIPMENT_LOG_COLUMNS}
      FROM equipment_logs
      WHERE equipment_id = ?
      ORDER BY id DESC
      LIMIT ?
    `,
    [equipmentId, safeLimit]
  );

  return rows.map(mapEquipmentLogRow);
}

export async function deleteEquipmentItem(
  db: DatabaseExecutor,
  id: number
): Promise<boolean> {
  const result = await db.runAsync('DELETE FROM equipment_items WHERE id = ?', [
    id,
  ]);
  return result.changes > 0;
}
