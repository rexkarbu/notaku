let pendingFlashMessage: string | null = null;

export function setFlashMessage(message: string): void {
  pendingFlashMessage = message;
}

export function consumeFlashMessage(): string | null {
  const message = pendingFlashMessage;
  pendingFlashMessage = null;
  return message;
}

const TECHNICAL_PATTERNS = [
  /SQLITE_/i,
  /constraint failed/i,
  /database is locked/i,
  /no such table/i,
  /Call to function/i,
  /NativeDatabase/i,
];

export function formatFriendlyError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) {
    return fallback;
  }

  const message = error.message.trim();
  if (message.length === 0) {
    return fallback;
  }

  if (/database is locked|SQLITE_BUSY/i.test(message)) {
    return 'Database sedang sibuk. Coba lagi sebentar.';
  }

  if (/UNIQUE constraint failed: orders\.table_number/i.test(message)) {
    return 'Meja ini masih punya pesanan aktif. Buka pesanannya untuk menambah item.';
  }

  if (TECHNICAL_PATTERNS.some((pattern) => pattern.test(message))) {
    return fallback;
  }

  return message;
}
