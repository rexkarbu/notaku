import { runTransaction } from '../db/migrations';
import type {
  CreateKasbonFromOrderInput,
  CreateKasbonInput,
  DatabaseExecutor,
  DatabaseSession,
  DateRangeFilter,
  Kasbon,
  KasbonFilter,
  KasbonPayment,
  KasbonPaymentEntry,
  PayKasbonInput,
  PaymentMethod,
  SQLiteParam,
} from '../types/database';
import { getOrderById } from './orderRepository';
import {
  assertNonEmptyText,
  assertPositiveInteger,
  escapeLikePattern,
  normalizeNote,
} from './validation';

interface KasbonRow {
  id: number;
  order_id: number | null;
  customer_name: string;
  total_amount: number;
  paid_amount: number;
  status: string;
  items_summary: string | null;
  note: string | null;
  created_at: string;
  paid_at: string | null;
}

interface KasbonPaymentRow {
  id: number;
  kasbon_id: number;
  amount: number;
  payment_method: string;
  note: string | null;
  paid_at: string;
}

interface KasbonPaymentEntryRow extends KasbonPaymentRow {
  customer_name: string;
}

const KASBON_COLUMNS = `
  id,
  order_id,
  customer_name,
  total_amount,
  paid_amount,
  status,
  items_summary,
  note,
  created_at,
  paid_at
`;

const KASBON_PAYMENT_COLUMNS = `
  id,
  kasbon_id,
  amount,
  payment_method,
  note,
  paid_at
`;

function assertPaymentMethod(method: PaymentMethod): PaymentMethod {
  if (method !== 'cash' && method !== 'qris') {
    throw new Error("Metode pembayaran kasbon harus 'cash' atau 'qris'.");
  }
  return method;
}

function mapKasbonRow(row: KasbonRow): Kasbon {
  return {
    id: row.id,
    orderId: row.order_id,
    customerName: row.customer_name,
    totalAmount: row.total_amount,
    paidAmount: row.paid_amount,
    remainingAmount: Math.max(0, row.total_amount - row.paid_amount),
    status: row.status === 'paid' ? 'paid' : 'open',
    itemsSummary: row.items_summary,
    note: row.note,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

function mapKasbonPaymentRow(row: KasbonPaymentRow): KasbonPayment {
  return {
    id: row.id,
    kasbonId: row.kasbon_id,
    amount: row.amount,
    paymentMethod: row.payment_method === 'qris' ? 'qris' : 'cash',
    note: row.note,
    paidAt: row.paid_at,
  };
}

export async function getKasbonById(
  db: DatabaseExecutor,
  id: number
): Promise<Kasbon | null> {
  const validId = assertPositiveInteger(id, 'ID kasbon');
  const row = await db.getFirstAsync<KasbonRow>(
    `SELECT ${KASBON_COLUMNS} FROM kasbons WHERE id = ?`,
    [validId]
  );
  return row ? mapKasbonRow(row) : null;
}

export async function listKasbons(
  db: DatabaseExecutor,
  filter: KasbonFilter = {}
): Promise<Kasbon[]> {
  const conditions: string[] = [];
  const params: SQLiteParam[] = [];

  if (filter.status === 'open' || filter.status === 'paid') {
    conditions.push('status = ?');
    params.push(filter.status);
  }

  if (filter.search !== undefined) {
    const trimmed = filter.search.trim();
    if (trimmed.length > 0) {
      conditions.push(
        "(customer_name LIKE ? ESCAPE '\\' OR COALESCE(note, '') LIKE ? ESCAPE '\\' OR COALESCE(items_summary, '') LIKE ? ESCAPE '\\')"
      );
      const pattern = `%${escapeLikePattern(trimmed)}%`;
      params.push(pattern, pattern, pattern);
    }
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await db.getAllAsync<KasbonRow>(
    `
      SELECT ${KASBON_COLUMNS}
      FROM kasbons
      ${whereClause}
      ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END ASC, created_at DESC, id DESC
    `,
    params
  );

  return rows.map(mapKasbonRow);
}

export async function getOpenKasbonSummary(
  db: DatabaseExecutor
): Promise<{ count: number; totalRemaining: number }> {
  const row = await db.getFirstAsync<{
    open_count: number;
    open_total: number;
  }>(
    `
      SELECT
        CAST(COUNT(*) AS INTEGER) AS open_count,
        CAST(COALESCE(SUM(total_amount - paid_amount), 0) AS INTEGER) AS open_total
      FROM kasbons
      WHERE status = 'open'
    `
  );
  return {
    count: row?.open_count ?? 0,
    totalRemaining: row?.open_total ?? 0,
  };
}

export async function createKasbon(
  db: DatabaseSession,
  input: CreateKasbonInput
): Promise<Kasbon> {
  const customerName = assertNonEmptyText(input.customerName, 'Nama pelanggan');
  const totalAmount = assertPositiveInteger(input.totalAmount, 'Nominal kasbon');
  const itemsSummary = normalizeNote(input.itemsSummary);
  const note = normalizeNote(input.note);
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const result = await tx.runAsync(
      `
        INSERT INTO kasbons (
          order_id,
          customer_name,
          total_amount,
          paid_amount,
          status,
          items_summary,
          note,
          created_at
        )
        VALUES (NULL, ?, ?, 0, 'open', ?, ?, ?)
      `,
      [customerName, totalAmount, itemsSummary, note, createdAt]
    );
    const createdId = Number(result.lastInsertRowId);
    const created = await getKasbonById(tx, createdId);
    if (!created) {
      throw new Error('Gagal membaca data kasbon setelah disimpan.');
    }
    return created;
  });
}

/**
 * Moves an active order to Kasbon: frees the table without recording today's
 * paid revenue or cash-in-drawer, and keeps product stock deducted since items
 * were already served.
 */
export async function createKasbonFromOrder(
  db: DatabaseSession,
  orderId: number,
  input: CreateKasbonFromOrderInput
): Promise<Kasbon> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const customerName = assertNonEmptyText(input.customerName, 'Nama pelanggan');
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const order = await getOrderById(tx, validOrderId);
    if (!order) {
      throw new Error(`Pesanan #${validOrderId} tidak ditemukan.`);
    }
    if (order.status !== 'active') {
      throw new Error('Hanya pesanan aktif yang bisa dipindah ke Kasbon.');
    }
    if (order.items.length === 0 || order.total <= 0) {
      throw new Error('Pesanan kosong atau Rp 0 tidak dapat dijadikan Kasbon.');
    }

    const itemsSummary = order.items
      .map((item) =>
        item.unitPrice === 0
          ? `${item.quantity}x ${item.productName} (Gratis)`
          : `${item.quantity}x ${item.productName}`
      )
      .join(', ');

    const combinedNote = normalizeNote(
      input.note ??
        (order.tableNumber !== null
          ? order.note
            ? `Meja ${order.tableNumber} · ${order.note}`
            : `Dari Meja ${order.tableNumber}`
          : order.note)
    );

    // Release the table and close the active order without touching product stock.
    await tx.runAsync(
      `
        UPDATE orders
        SET status = 'cancelled', table_number = NULL
        WHERE id = ?
      `,
      [validOrderId]
    );

    const result = await tx.runAsync(
      `
        INSERT INTO kasbons (
          order_id,
          customer_name,
          total_amount,
          paid_amount,
          status,
          items_summary,
          note,
          created_at
        )
        VALUES (?, ?, ?, 0, 'open', ?, ?, ?)
      `,
      [
        validOrderId,
        customerName,
        order.total,
        itemsSummary,
        combinedNote,
        createdAt,
      ]
    );

    const createdId = Number(result.lastInsertRowId);
    const created = await getKasbonById(tx, createdId);
    if (!created) {
      throw new Error('Gagal membaca kasbon setelah memindahkan pesanan.');
    }
    return created;
  });
}

export async function payKasbon(
  db: DatabaseSession,
  kasbonId: number,
  input: PayKasbonInput
): Promise<Kasbon> {
  const validKasbonId = assertPositiveInteger(kasbonId, 'ID kasbon');
  const amount = assertPositiveInteger(input.amount, 'Nominal pembayaran');
  const paymentMethod = assertPaymentMethod(input.paymentMethod);
  const note = normalizeNote(input.note);
  const paidAt = input.paidAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const existing = await getKasbonById(tx, validKasbonId);
    if (!existing) {
      throw new Error(`Kasbon #${validKasbonId} tidak ditemukan.`);
    }
    if (existing.status === 'paid' || existing.remainingAmount <= 0) {
      throw new Error('Kasbon ini sudah lunas.');
    }
    if (amount > existing.remainingAmount) {
      throw new Error('Nominal bayar melebihi sisa kasbon.');
    }

    await tx.runAsync(
      `
        INSERT INTO kasbon_payments (kasbon_id, amount, payment_method, note, paid_at)
        VALUES (?, ?, ?, ?, ?)
      `,
      [validKasbonId, amount, paymentMethod, note, paidAt]
    );

    const nextPaidAmount = existing.paidAmount + amount;
    const isNowPaid = nextPaidAmount >= existing.totalAmount;

    await tx.runAsync(
      `
        UPDATE kasbons
        SET paid_amount = ?, status = ?, paid_at = ?
        WHERE id = ?
      `,
      [
        nextPaidAmount,
        isNowPaid ? 'paid' : 'open',
        isNowPaid ? paidAt : null,
        validKasbonId,
      ]
    );

    const updated = await getKasbonById(tx, validKasbonId);
    if (!updated) {
      throw new Error('Gagal membaca kasbon setelah pembayaran.');
    }
    return updated;
  });
}

export async function listKasbonPayments(
  db: DatabaseExecutor,
  kasbonId: number
): Promise<KasbonPayment[]> {
  const validId = assertPositiveInteger(kasbonId, 'ID kasbon');
  const rows = await db.getAllAsync<KasbonPaymentRow>(
    `
      SELECT ${KASBON_PAYMENT_COLUMNS}
      FROM kasbon_payments
      WHERE kasbon_id = ?
      ORDER BY paid_at DESC, id DESC
    `,
    [validId]
  );
  return rows.map(mapKasbonPaymentRow);
}

export async function listKasbonPaymentsInRange(
  db: DatabaseExecutor,
  range: DateRangeFilter
): Promise<KasbonPaymentEntry[]> {
  const rows = await db.getAllAsync<KasbonPaymentEntryRow>(
    `
      SELECT
        kp.id,
        kp.kasbon_id,
        kp.amount,
        kp.payment_method,
        kp.note,
        kp.paid_at,
        k.customer_name
      FROM kasbon_payments kp
      INNER JOIN kasbons k ON k.id = kp.kasbon_id
      WHERE kp.paid_at >= ? AND kp.paid_at < ?
      ORDER BY kp.paid_at DESC, kp.id DESC
    `,
    [range.startIso, range.endIso]
  );

  return rows.map((row) => ({
    ...mapKasbonPaymentRow(row),
    customerName: row.customer_name,
  }));
}

export async function deleteKasbon(
  db: DatabaseExecutor,
  id: number
): Promise<boolean> {
  const validId = assertPositiveInteger(id, 'ID kasbon');
  const result = await db.runAsync('DELETE FROM kasbons WHERE id = ?', [
    validId,
  ]);
  return result.changes > 0;
}
