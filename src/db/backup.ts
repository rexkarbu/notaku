import { MIGRATIONS, runTransaction } from './migrations';
import type { DatabaseExecutor, DatabaseSession, SQLiteParam } from '../types/database';

export const BACKUP_FORMAT = 'notaku-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_REMINDER_DAYS = 7;

export interface BackupReminderState {
  needed: boolean;
  daysSince: number | null;
}

export function getBackupReminderState(
  lastBackupIso: string | null,
  options: {
    hasData?: boolean;
    now?: Date;
    thresholdDays?: number;
  } = {}
): BackupReminderState {
  const hasData = options.hasData ?? true;
  const now = options.now ?? new Date();
  const thresholdDays = options.thresholdDays ?? BACKUP_REMINDER_DAYS;

  if (!lastBackupIso) {
    return {
      needed: hasData,
      daysSince: null,
    };
  }

  const parsed = new Date(lastBackupIso);
  if (Number.isNaN(parsed.getTime())) {
    return {
      needed: hasData,
      daysSince: null,
    };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const diffDays = Math.max(
    0,
    Math.floor((now.getTime() - parsed.getTime()) / msPerDay)
  );

  return {
    needed: diffDays >= thresholdDays,
    daysSince: diffDays,
  };
}

// Parent tables first. Restore deletes in reverse order and inserts in this order.
export const BACKUP_TABLES = [
  'products',
  'orders',
  'order_items',
  'equipment_items',
  'equipment_logs',
  'expenses',
  'cash_deposits',
  'shift_closings',
  'kasbons',
  'kasbon_payments',
] as const;

const REQUIRED_TABLES = ['products', 'orders'] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];
export type BackupRow = Record<string, string | number | null>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  schemaVersion: number;
  exportedAt: string;
  settings?: { warkopName?: string };
  tables: Partial<Record<BackupTableName, BackupRow[]>>;
}

export interface BackupSummary {
  exportedAt: string;
  products: number;
  orders: number;
  equipmentItems: number;
  expenses: number;
  cashDeposits: number;
}

export async function createBackup(
  db: DatabaseExecutor,
  options: { exportedAt?: string; warkopName?: string } = {}
): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const table of BACKUP_TABLES) {
    tables[table] = await db.getAllAsync<BackupRow>(
      `SELECT * FROM ${table} ORDER BY id ASC`
    );
  }

  const versionRow = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version;'
  );

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: versionRow?.user_version ?? MIGRATIONS.length,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    settings:
      options.warkopName !== undefined
        ? { warkopName: options.warkopName }
        : undefined,
    tables,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup);
}

function isPlainRow(value: unknown): value is BackupRow {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every(
    (cell) =>
      cell === null || typeof cell === 'string' || typeof cell === 'number'
  );
}

export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('File bukan cadangan NotaKu yang valid.');
  }

  if (
    typeof data !== 'object' ||
    data === null ||
    (data as { format?: unknown }).format !== BACKUP_FORMAT
  ) {
    throw new Error('File bukan cadangan NotaKu yang valid.');
  }

  const candidate = data as Partial<BackupFile>;
  if (
    typeof candidate.version !== 'number' ||
    candidate.version > BACKUP_VERSION
  ) {
    throw new Error('Versi cadangan tidak dikenali. Perbarui aplikasi lebih dulu.');
  }
  if (
    typeof candidate.schemaVersion !== 'number' ||
    !Number.isSafeInteger(candidate.schemaVersion) ||
    candidate.schemaVersion < 1
  ) {
    throw new Error('File cadangan rusak (versi skema tidak valid).');
  }
  if (candidate.schemaVersion > MIGRATIONS.length) {
    throw new Error(
      'Cadangan dibuat dari versi aplikasi yang lebih baru. Perbarui aplikasi lebih dulu.'
    );
  }
  if (typeof candidate.tables !== 'object' || candidate.tables === null) {
    throw new Error('File cadangan rusak (tabel tidak ditemukan).');
  }

  const tables = candidate.tables as Record<string, unknown>;
  for (const table of REQUIRED_TABLES) {
    if (!Array.isArray(tables[table])) {
      throw new Error(`File cadangan rusak (tabel ${table} tidak ada).`);
    }
  }
  for (const table of BACKUP_TABLES) {
    const rows = tables[table];
    if (rows === undefined) {
      continue;
    }
    if (!Array.isArray(rows) || !rows.every(isPlainRow)) {
      throw new Error(`File cadangan rusak (isi tabel ${table} tidak valid).`);
    }
  }

  return {
    format: BACKUP_FORMAT,
    version: candidate.version,
    schemaVersion: candidate.schemaVersion,
    exportedAt:
      typeof candidate.exportedAt === 'string' ? candidate.exportedAt : '',
    settings:
      typeof candidate.settings === 'object' && candidate.settings !== null
        ? candidate.settings
        : undefined,
    tables: tables as BackupFile['tables'],
  };
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  return {
    exportedAt: backup.exportedAt,
    products: backup.tables.products?.length ?? 0,
    orders: backup.tables.orders?.length ?? 0,
    equipmentItems: backup.tables.equipment_items?.length ?? 0,
    expenses: backup.tables.expenses?.length ?? 0,
    cashDeposits: backup.tables.cash_deposits?.length ?? 0,
  };
}

/**
 * Replaces all app data with the backup contents in a single transaction.
 * Any failure rolls back and leaves current data untouched.
 */
export async function restoreBackup(
  db: DatabaseSession,
  backup: BackupFile
): Promise<BackupSummary> {
  return runTransaction(db, async (tx) => {
    const columnsByTable = new Map<BackupTableName, Set<string>>();
    for (const table of BACKUP_TABLES) {
      const info = await tx.getAllAsync<{ name: string }>(
        `PRAGMA table_info(${table})`
      );
      columnsByTable.set(table, new Set(info.map((column) => column.name)));
    }

    for (const table of BACKUP_TABLES) {
      const columns = columnsByTable.get(table) as Set<string>;
      for (const row of backup.tables[table] ?? []) {
        for (const key of Object.keys(row)) {
          if (!columns.has(key)) {
            throw new Error(
              `File cadangan rusak (kolom ${key} tidak dikenal di ${table}).`
            );
          }
        }
      }
    }

    for (const table of [...BACKUP_TABLES].reverse()) {
      await tx.runAsync(`DELETE FROM ${table}`);
    }

    for (const table of BACKUP_TABLES) {
      for (const row of backup.tables[table] ?? []) {
        const keys = Object.keys(row);
        if (keys.length === 0) {
          continue;
        }
        const params: SQLiteParam[] = keys.map((key) => row[key]);
        await tx.runAsync(
          `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys
            .map(() => '?')
            .join(', ')})`,
          params
        );
      }
    }

    return summarizeBackup(backup);
  });
}
