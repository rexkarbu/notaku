import { MAX_TABLE_NUMBER, MIN_TABLE_NUMBER } from '../db/migrations';

export function assertNonEmptyText(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new Error(`${fieldName} tidak boleh kosong.`);
  }
  return trimmed;
}

export function assertIntegerRupiah(value: number, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${fieldName} harus berupa bilangan bulat rupiah (>= 0).`);
  }
  return value;
}

export function assertPositiveInteger(value: number, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${fieldName} harus berupa bilangan bulat lebih dari 0.`);
  }
  return value;
}

export function assertNonNegativeInteger(value: number, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${fieldName} harus berupa bilangan bulat (>= 0).`);
  }
  return value;
}

export function assertValidTableNumber(tableNumber: number | null): number | null {
  if (tableNumber === null) {
    return null;
  }
  if (
    typeof tableNumber !== 'number' ||
    !Number.isSafeInteger(tableNumber) ||
    tableNumber < MIN_TABLE_NUMBER ||
    tableNumber > MAX_TABLE_NUMBER
  ) {
    throw new Error(`Nomor meja harus antara ${MIN_TABLE_NUMBER} sampai ${MAX_TABLE_NUMBER} atau null untuk bawa pulang.`);
  }
  return tableNumber;
}

export function normalizeNote(note?: string | null): string | null {
  if (note == null) {
    return null;
  }
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
