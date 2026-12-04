import { runTransaction } from '../db/migrations';
import type {
  ActiveOrderSummary,
  CreateOrderInput,
  DatabaseExecutor,
  DatabaseSession,
  Order,
  OrderFilter,
  OrderItem,
  OrderStatus,
  OrderWithItems,
  PayOrderInput,
  PaySplitBillInput,
  PaySplitBillResult,
  PaymentMethod,
  SQLiteParam,
  UpdatePaidOrderInput,
} from '../types/database';
import {
  assertIntegerRupiah,
  assertNonNegativeInteger,
  assertPositiveInteger,
  assertValidTableNumber,
  normalizeNote,
} from './validation';

export interface OrderRow {
  id: number;
  table_number: number | null;
  note: string | null;
  status: OrderStatus;
  payment_method: PaymentMethod | null;
  created_at: string;
  paid_at: string | null;
  updated_at: string | null;
  total: number;
  cash_received: number | null;
  change_amount: number | null;
}

interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number | null;
  product_name: string;
  unit_price: number;
  quantity: number;
}

interface ActiveOrderSummaryRow {
  order_id: number;
  table_number: number | null;
  note: string | null;
  total: number;
  item_count: number;
  created_at: string;
}

export function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    tableNumber: row.table_number,
    note: row.note,
    status: row.status,
    paymentMethod: row.payment_method ?? null,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    updatedAt: row.updated_at ?? null,
    total: row.total,
    cashReceived: row.cash_received,
    changeAmount: row.change_amount,
  };
}

function mapOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: row.product_id,
    productName: row.product_name,
    unitPrice: row.unit_price,
    quantity: row.quantity,
  };
}

export const ORDER_SELECT = `
  SELECT id, table_number, note, status, payment_method, created_at, paid_at, updated_at, total, cash_received, change_amount
  FROM orders
`;

async function fetchOrderRow(db: DatabaseExecutor, orderId: number): Promise<OrderRow | null> {
  return db.getFirstAsync<OrderRow>(`${ORDER_SELECT} WHERE id = ?`, [orderId]);
}

async function fetchActiveOrderRow(db: DatabaseExecutor, orderId: number): Promise<OrderRow> {
  const row = await fetchOrderRow(db, orderId);
  if (!row) {
    throw new Error('Pesanan tidak ditemukan.');
  }
  if (row.status !== 'active') {
    throw new Error('Pesanan sudah ditutup dan tidak dapat diubah.');
  }
  return row;
}

async function fetchOrderWithItems(
  db: DatabaseExecutor,
  orderId: number
): Promise<OrderWithItems | null> {
  const row = await fetchOrderRow(db, orderId);
  if (!row) {
    return null;
  }

  const itemRows = await db.getAllAsync<OrderItemRow>(
    `SELECT id, order_id, product_id, product_name, unit_price, quantity
     FROM order_items
     WHERE order_id = ?
     ORDER BY id ASC`,
    [orderId]
  );

  return {
    ...mapOrder(row),
    items: itemRows.map(mapOrderItem),
  };
}

async function recalculateOrderTotal(db: DatabaseExecutor, orderId: number): Promise<void> {
  await db.runAsync(
    `UPDATE orders
     SET total = COALESCE(
       (SELECT SUM(unit_price * quantity) FROM order_items WHERE order_id = ?),
       0
     )
     WHERE id = ?`,
    [orderId, orderId]
  );
}

function isActiveTableUniqueError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return (
    error.message.includes('idx_orders_one_active_per_table') ||
    error.message.includes('UNIQUE constraint failed: orders.table_number')
  );
}

export async function createOrder(
  db: DatabaseSession,
  input: CreateOrderInput
): Promise<Order> {
  const tableNumber = assertValidTableNumber(input.tableNumber);
  const note = normalizeNote(input.note);
  const createdAt = input.createdAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    if (tableNumber !== null) {
      const existing = await tx.getFirstAsync<{ id: number }>(
        "SELECT id FROM orders WHERE table_number = ? AND status = 'active'",
        [tableNumber]
      );
      if (existing) {
        throw new Error(
          `Meja ${tableNumber} masih punya pesanan aktif. Buka pesanannya untuk menambah item.`
        );
      }
    }

    try {
      const result = await tx.runAsync(
        `INSERT INTO orders (table_number, note, status, created_at, total)
         VALUES (?, ?, 'active', ?, 0)`,
        [tableNumber, note, createdAt]
      );

      const created = await fetchOrderRow(tx, result.lastInsertRowId);
      if (!created) {
        throw new Error('Gagal membaca pesanan yang baru dibuat.');
      }
      return mapOrder(created);
    } catch (error) {
      if (tableNumber !== null && isActiveTableUniqueError(error)) {
        throw new Error(
          `Meja ${tableNumber} masih punya pesanan aktif. Buka pesanannya untuk menambah item.`
        );
      }
      throw error;
    }
  });
}

export async function getOrderById(
  db: DatabaseExecutor,
  orderId: number
): Promise<OrderWithItems | null> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  return fetchOrderWithItems(db, validOrderId);
}

export async function getActiveOrderByTable(
  db: DatabaseExecutor,
  tableNumber: number
): Promise<OrderWithItems | null> {
  const validTable = assertValidTableNumber(tableNumber);
  if (validTable === null) {
    throw new Error('Nomor meja harus diisi antara 1 sampai 18.');
  }

  const row = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM orders WHERE table_number = ? AND status = 'active'",
    [validTable]
  );
  if (!row) {
    return null;
  }
  return fetchOrderWithItems(db, row.id);
}

export async function listActiveOrders(db: DatabaseExecutor): Promise<ActiveOrderSummary[]> {
  const rows = await db.getAllAsync<ActiveOrderSummaryRow>(
    `SELECT
       o.id AS order_id,
       o.table_number,
       o.note,
       o.total,
       COALESCE(SUM(oi.quantity), 0) AS item_count,
       o.created_at
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.status = 'active'
     GROUP BY o.id
     ORDER BY o.table_number IS NULL ASC, o.table_number ASC, o.created_at ASC, o.id ASC`
  );

  return rows.map((row) => ({
    orderId: row.order_id,
    tableNumber: row.table_number,
    note: row.note,
    total: row.total,
    itemCount: row.item_count,
    createdAt: row.created_at,
  }));
}

export async function listOrders(
  db: DatabaseExecutor,
  filter?: OrderFilter
): Promise<Order[]> {
  const clauses: string[] = [];
  const params: SQLiteParam[] = [];

  if (filter?.status !== undefined) {
    clauses.push('status = ?');
    params.push(filter.status);
  }

  if (filter?.tableNumber !== undefined) {
    if (filter.tableNumber === null) {
      clauses.push('table_number IS NULL');
    } else {
      clauses.push('table_number = ?');
      params.push(assertValidTableNumber(filter.tableNumber));
    }
  }

  if (filter?.paidFrom !== undefined) {
    clauses.push('paid_at >= ?');
    params.push(filter.paidFrom);
  }

  if (filter?.paidTo !== undefined) {
    clauses.push('paid_at < ?');
    params.push(filter.paidTo);
  }

  if (filter?.createdFrom !== undefined) {
    clauses.push('created_at >= ?');
    params.push(filter.createdFrom);
  }

  if (filter?.createdTo !== undefined) {
    clauses.push('created_at < ?');
    params.push(filter.createdTo);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.getAllAsync<OrderRow>(
    `${ORDER_SELECT} ${where} ORDER BY created_at DESC, id DESC`,
    params
  );

  return rows.map(mapOrder);
}

export async function updateOrderNote(
  db: DatabaseSession,
  orderId: number,
  note: string | null
): Promise<Order> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const normalized = normalizeNote(note);

  return runTransaction(db, async (tx) => {
    await fetchActiveOrderRow(tx, validOrderId);
    await tx.runAsync('UPDATE orders SET note = ? WHERE id = ?', [normalized, validOrderId]);
    const updated = await fetchOrderRow(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return mapOrder(updated);
  });
}

export async function updateOrderTable(
  db: DatabaseSession,
  orderId: number,
  tableNumber: number | null
): Promise<OrderWithItems> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const validTable = assertValidTableNumber(tableNumber);

  return runTransaction(db, async (tx) => {
    const current = await fetchActiveOrderRow(tx, validOrderId);

    if (current.table_number === validTable) {
      const unchanged = await fetchOrderWithItems(tx, validOrderId);
      if (!unchanged) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      return unchanged;
    }

    if (validTable !== null) {
      const occupant = await tx.getFirstAsync<{ id: number }>(
        "SELECT id FROM orders WHERE table_number = ? AND status = 'active' AND id != ?",
        [validTable, validOrderId]
      );
      if (occupant) {
        throw new Error(
          `Meja ${validTable} masih punya pesanan aktif. Buka pesanannya untuk menambah item.`
        );
      }
    }

    try {
      await tx.runAsync('UPDATE orders SET table_number = ? WHERE id = ? AND status = ?', [
        validTable,
        validOrderId,
        'active',
      ]);
    } catch (error) {
      if (validTable !== null && isActiveTableUniqueError(error)) {
        throw new Error(
          `Meja ${validTable} masih punya pesanan aktif. Buka pesanannya untuk menambah item.`
        );
      }
      throw error;
    }

    const updated = await fetchOrderWithItems(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return updated;
  });
}

async function upsertOrderItemLine(
  db: DatabaseExecutor,
  orderId: number,
  item: {
    productId: number | null;
    productName: string;
    unitPrice: number;
    quantity: number;
  }
): Promise<void> {
  // Match copied snapshot fields so distinct historical prices stay separate; IS handles NULL product_id cleanly.
  const existingItem = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM order_items
     WHERE order_id = ? AND product_id IS ? AND product_name = ? AND unit_price = ?`,
    [orderId, item.productId, item.productName, item.unitPrice]
  );

  if (existingItem) {
    await db.runAsync('UPDATE order_items SET quantity = quantity + ? WHERE id = ?', [
      item.quantity,
      existingItem.id,
    ]);
  } else {
    await db.runAsync(
      `INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity)
       VALUES (?, ?, ?, ?, ?)`,
      [orderId, item.productId, item.productName, item.unitPrice, item.quantity]
    );
  }
}

function resolvePaymentAmounts(
  paymentMethod: PaymentMethod,
  totalAmount: number,
  cashReceivedInput?: number
): { receivedAmount: number; changeAmount: number } {
  if (paymentMethod === 'qris') {
    const receivedAmount =
      cashReceivedInput !== undefined
        ? assertIntegerRupiah(cashReceivedInput, 'Nominal QRIS')
        : totalAmount;
    if (receivedAmount !== totalAmount) {
      throw new Error('Nominal QRIS harus sama persis dengan total pesanan.');
    }
    return { receivedAmount, changeAmount: 0 };
  }

  if (cashReceivedInput === undefined) {
    throw new Error('Uang diterima harus diisi untuk pembayaran tunai.');
  }
  const receivedAmount = assertIntegerRupiah(cashReceivedInput, 'Uang diterima');
  if (receivedAmount < totalAmount) {
    throw new Error('Uang diterima kurang dari total pesanan.');
  }
  return {
    receivedAmount,
    changeAmount: receivedAmount - totalAmount,
  };
}

async function applyOrderStockDelta(
  tx: DatabaseExecutor,
  productId: number | null,
  delta: number,
  options?: { requireAvailable?: boolean }
): Promise<void> {
  if (productId === null || delta === 0) {
    return;
  }

  if (delta > 0) {
    await tx.runAsync('UPDATE products SET stock = stock + ? WHERE id = ?', [
      delta,
      productId,
    ]);
    return;
  }

  const needed = Math.abs(delta);
  const product = await tx.getFirstAsync<{
    id: number;
    name: string;
    stock: number;
    is_available: number;
  }>('SELECT id, name, stock, is_available FROM products WHERE id = ?', [productId]);

  if (!product) {
    throw new Error('Produk tidak ditemukan.');
  }
  if (options?.requireAvailable && product.is_available !== 1) {
    throw new Error(`Produk ${product.name} sedang habis dan tidak dapat ditambahkan.`);
  }
  if (product.stock < needed) {
    if (product.stock === 0) {
      throw new Error(`Stok ${product.name} sedang habis.`);
    }
    throw new Error(
      `Sisa stok ${product.name} hanya ${product.stock}.`
    );
  }

  const result = await tx.runAsync(
    'UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?',
    [needed, productId, needed]
  );
  if (result.changes === 0) {
    throw new Error(`Stok ${product.name} tidak mencukupi.`);
  }
}

export async function addOrderItem(
  db: DatabaseSession,
  orderId: number,
  productId: number,
  quantity = 1
): Promise<OrderWithItems> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const validProductId = assertPositiveInteger(productId, 'ID produk');
  const validQuantity = assertPositiveInteger(quantity, 'Jumlah item');

  return runTransaction(db, async (tx) => {
    await fetchActiveOrderRow(tx, validOrderId);

    const product = await tx.getFirstAsync<{
      id: number;
      name: string;
      price: number;
      stock: number;
      is_available: number;
    }>('SELECT id, name, price, stock, is_available FROM products WHERE id = ?', [validProductId]);

    if (!product) {
      throw new Error('Produk tidak ditemukan.');
    }
    if (product.is_available !== 1) {
      throw new Error('Produk sedang habis dan tidak dapat ditambahkan.');
    }

    await applyOrderStockDelta(tx, product.id, -validQuantity, {
      requireAvailable: true,
    });

    await upsertOrderItemLine(tx, validOrderId, {
      productId: product.id,
      productName: product.name,
      unitPrice: product.price,
      quantity: validQuantity,
    });

    await recalculateOrderTotal(tx, validOrderId);

    const updated = await fetchOrderWithItems(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return updated;
  });
}

export async function updateOrderItemQuantity(
  db: DatabaseSession,
  orderId: number,
  orderItemId: number,
  quantity: number
): Promise<OrderWithItems> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const validOrderItemId = assertPositiveInteger(orderItemId, 'ID item pesanan');
  const validQuantity = assertNonNegativeInteger(quantity, 'Jumlah item');

  return runTransaction(db, async (tx) => {
    await fetchActiveOrderRow(tx, validOrderId);

    const existingItem = await tx.getFirstAsync<{
      id: number;
      product_id: number | null;
      quantity: number;
    }>(
      'SELECT id, product_id, quantity FROM order_items WHERE id = ? AND order_id = ?',
      [validOrderItemId, validOrderId]
    );

    if (!existingItem) {
      throw new Error('Item pesanan tidak ditemukan.');
    }

    const stockDelta = existingItem.quantity - validQuantity;
    if (stockDelta !== 0) {
      await applyOrderStockDelta(tx, existingItem.product_id, stockDelta, {
        requireAvailable: stockDelta < 0,
      });
    }

    if (validQuantity === 0) {
      await tx.runAsync('DELETE FROM order_items WHERE id = ? AND order_id = ?', [
        validOrderItemId,
        validOrderId,
      ]);
    } else {
      await tx.runAsync('UPDATE order_items SET quantity = ? WHERE id = ? AND order_id = ?', [
        validQuantity,
        validOrderItemId,
        validOrderId,
      ]);
    }

    await recalculateOrderTotal(tx, validOrderId);

    const updated = await fetchOrderWithItems(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return updated;
  });
}

export async function removeOrderItem(
  db: DatabaseSession,
  orderId: number,
  orderItemId: number
): Promise<OrderWithItems> {
  return updateOrderItemQuantity(db, orderId, orderItemId, 0);
}

async function repriceOrderItem(
  db: DatabaseSession,
  orderId: number,
  orderItemId: number,
  mode: 'free' | 'restore',
  targetQuantity?: number
): Promise<OrderWithItems> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const validOrderItemId = assertPositiveInteger(orderItemId, 'ID item pesanan');
  const requestedQty =
    targetQuantity !== undefined
      ? assertPositiveInteger(targetQuantity, 'Jumlah item')
      : null;

  return runTransaction(db, async (tx) => {
    await fetchActiveOrderRow(tx, validOrderId);

    const item = await tx.getFirstAsync<OrderItemRow>(
      `SELECT id, order_id, product_id, product_name, unit_price, quantity
       FROM order_items
       WHERE id = ? AND order_id = ?`,
      [validOrderItemId, validOrderId]
    );
    if (!item) {
      throw new Error('Item pesanan tidak ditemukan.');
    }

    const moveQty = requestedQty ?? item.quantity;
    if (moveQty > item.quantity) {
      throw new Error('Jumlah melebihi jumlah item pada pesanan.');
    }

    let nextUnitPrice = 0;
    if (mode === 'restore') {
      if (item.unit_price > 0) {
        const current = await fetchOrderWithItems(tx, validOrderId);
        if (!current) {
          throw new Error('Pesanan tidak ditemukan.');
        }
        return current;
      }
      if (item.product_id === null) {
        throw new Error('Harga normal menu tidak tersedia di katalog.');
      }
      const product = await tx.getFirstAsync<{ price: number }>(
        'SELECT price FROM products WHERE id = ?',
        [item.product_id]
      );
      if (!product) {
        throw new Error('Menu sudah dihapus dari katalog sehingga harga asli tidak tersedia.');
      }
      nextUnitPrice = product.price;
    } else if (item.unit_price === 0) {
      const current = await fetchOrderWithItems(tx, validOrderId);
      if (!current) {
        throw new Error('Pesanan tidak ditemukan.');
      }
      return current;
    }

    if (moveQty === item.quantity) {
      await tx.runAsync('DELETE FROM order_items WHERE id = ? AND order_id = ?', [
        validOrderItemId,
        validOrderId,
      ]);
    } else {
      await tx.runAsync(
        'UPDATE order_items SET quantity = quantity - ? WHERE id = ? AND order_id = ?',
        [moveQty, validOrderItemId, validOrderId]
      );
    }

    await upsertOrderItemLine(tx, validOrderId, {
      productId: item.product_id,
      productName: item.product_name,
      unitPrice: nextUnitPrice,
      quantity: moveQty,
    });

    await recalculateOrderTotal(tx, validOrderId);

    const updated = await fetchOrderWithItems(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return updated;
  });
}

export async function makeOrderItemFree(
  db: DatabaseSession,
  orderId: number,
  orderItemId: number,
  freeQuantity?: number
): Promise<OrderWithItems> {
  return repriceOrderItem(db, orderId, orderItemId, 'free', freeQuantity);
}

export async function restoreOrderItemPrice(
  db: DatabaseSession,
  orderId: number,
  orderItemId: number,
  restoreQuantity?: number
): Promise<OrderWithItems> {
  return repriceOrderItem(db, orderId, orderItemId, 'restore', restoreQuantity);
}

async function finalizeFullOrderPayment(
  tx: DatabaseExecutor,
  order: OrderWithItems,
  paymentMethod: PaymentMethod,
  paidAt: string,
  cashReceivedInput?: number
): Promise<OrderWithItems> {
  const computedTotal = order.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const { receivedAmount, changeAmount } = resolvePaymentAmounts(
    paymentMethod,
    computedTotal,
    cashReceivedInput
  );

  await tx.runAsync(
    `UPDATE orders
     SET status = 'paid', payment_method = ?, total = ?, paid_at = ?, cash_received = ?, change_amount = ?
     WHERE id = ? AND status = 'active'`,
    [paymentMethod, computedTotal, paidAt, receivedAmount, changeAmount, order.id]
  );

  const updated = await fetchOrderWithItems(tx, order.id);
  if (!updated) {
    throw new Error('Pesanan tidak ditemukan.');
  }
  return updated;
}

export async function payOrder(
  db: DatabaseSession,
  orderId: number,
  input: PayOrderInput
): Promise<OrderWithItems> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const paymentMethod: PaymentMethod = input.paymentMethod ?? 'cash';
  if (paymentMethod !== 'cash' && paymentMethod !== 'qris') {
    throw new Error('Metode pembayaran harus Tunai atau QRIS.');
  }
  const paidAt = input.paidAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const order = await fetchOrderWithItems(tx, validOrderId);
    if (!order) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    if (order.status !== 'active') {
      throw new Error('Pesanan sudah ditutup dan tidak dapat dibayar.');
    }
    if (order.items.length === 0) {
      throw new Error('Pesanan kosong tidak dapat dibayar.');
    }

    return finalizeFullOrderPayment(
      tx,
      order,
      paymentMethod,
      paidAt,
      input.cashReceived
    );
  });
}

export async function mergeOrders(
  db: DatabaseSession,
  targetOrderId: number,
  sourceOrderId: number
): Promise<OrderWithItems> {
  const validTargetId = assertPositiveInteger(targetOrderId, 'ID pesanan tujuan');
  const validSourceId = assertPositiveInteger(sourceOrderId, 'ID pesanan asal');
  if (validTargetId === validSourceId) {
    throw new Error('Pilih pesanan lain untuk digabung.');
  }

  return runTransaction(db, async (tx) => {
    const targetRow = await fetchActiveOrderRow(tx, validTargetId);
    const sourceOrder = await fetchOrderWithItems(tx, validSourceId);
    if (!sourceOrder) {
      throw new Error('Pesanan asal tidak ditemukan.');
    }
    if (sourceOrder.status !== 'active') {
      throw new Error('Pesanan asal sudah ditutup dan tidak dapat digabung.');
    }

    for (const item of sourceOrder.items) {
      await upsertOrderItemLine(tx, validTargetId, {
        productId: item.productId,
        productName: item.productName,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
      });
    }

    const targetNote = normalizeNote(targetRow.note);
    const sourceNote = normalizeNote(sourceOrder.note);
    let mergedNote = targetNote;
    if (!targetNote && sourceNote) {
      mergedNote = sourceNote;
    } else if (targetNote && sourceNote && targetNote !== sourceNote) {
      mergedNote = `${targetNote}, ${sourceNote}`.slice(0, 120);
    }

    await tx.runAsync('UPDATE orders SET note = ? WHERE id = ? AND status = ?', [
      mergedNote,
      validTargetId,
      'active',
    ]);

    await tx.runAsync("DELETE FROM orders WHERE id = ? AND status = 'active'", [
      validSourceId,
    ]);

    await recalculateOrderTotal(tx, validTargetId);

    const updated = await fetchOrderWithItems(tx, validTargetId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return updated;
  });
}

export async function payPartialOrder(
  db: DatabaseSession,
  sourceOrderId: number,
  input: PaySplitBillInput
): Promise<PaySplitBillResult> {
  const validOrderId = assertPositiveInteger(sourceOrderId, 'ID pesanan');
  const paymentMethod: PaymentMethod = input.paymentMethod ?? 'cash';
  if (paymentMethod !== 'cash' && paymentMethod !== 'qris') {
    throw new Error('Metode pembayaran harus Tunai atau QRIS.');
  }
  const paidAt = input.paidAt ?? new Date().toISOString();

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Pilih minimal 1 item untuk dibayar.');
  }

  const selectedQtyByItemId = new Map<number, number>();
  for (const selection of input.items) {
    const itemId = assertPositiveInteger(selection.orderItemId, 'ID item pesanan');
    const qty = assertPositiveInteger(selection.quantity, 'Jumlah item dibayar');
    if (selectedQtyByItemId.has(itemId)) {
      throw new Error('Item duplikat dalam pilihan bayar terpisah.');
    }
    selectedQtyByItemId.set(itemId, qty);
  }

  return runTransaction(db, async (tx) => {
    const sourceOrder = await fetchOrderWithItems(tx, validOrderId);
    if (!sourceOrder) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    if (sourceOrder.status !== 'active') {
      throw new Error('Pesanan sudah ditutup dan tidak dapat dibayar.');
    }
    if (sourceOrder.items.length === 0) {
      throw new Error('Pesanan kosong tidak dapat dibayar.');
    }

    const itemById = new Map(sourceOrder.items.map((item) => [item.id, item]));
    const selectedLines: { sourceItem: OrderItem; quantity: number }[] = [];

    for (const [itemId, qty] of selectedQtyByItemId.entries()) {
      const sourceItem = itemById.get(itemId);
      if (!sourceItem) {
        throw new Error('Item pesanan tidak ditemukan.');
      }
      if (qty > sourceItem.quantity) {
        throw new Error(`Jumlah ${sourceItem.productName} melebihi sisa pesanan.`);
      }
      selectedLines.push({ sourceItem, quantity: qty });
    }

    const isPayingAll = sourceOrder.items.every(
      (item) => selectedQtyByItemId.get(item.id) === item.quantity
    );

    if (isPayingAll) {
      const paidOrder = await finalizeFullOrderPayment(
        tx,
        sourceOrder,
        paymentMethod,
        paidAt,
        input.cashReceived
      );
      return { paidOrder, remainingOrder: null };
    }

    const splitTotal = selectedLines.reduce(
      (sum, entry) => sum + entry.sourceItem.unitPrice * entry.quantity,
      0
    );
    const { receivedAmount, changeAmount } = resolvePaymentAmounts(
      paymentMethod,
      splitTotal,
      input.cashReceived
    );

    const splitNote = sourceOrder.note
      ? `${sourceOrder.note} (Terpisah)`.slice(0, 120)
      : 'Bayar terpisah';

    const insertResult = await tx.runAsync(
      `INSERT INTO orders (
         table_number, note, status, payment_method, created_at, paid_at, total, cash_received, change_amount
       ) VALUES (?, ?, 'paid', ?, ?, ?, ?, ?, ?)`,
      [
        sourceOrder.tableNumber,
        splitNote,
        paymentMethod,
        sourceOrder.createdAt,
        paidAt,
        splitTotal,
        receivedAmount,
        changeAmount,
      ]
    );

    const newPaidOrderId = insertResult.lastInsertRowId;
    for (const entry of selectedLines) {
      await tx.runAsync(
        `INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity)
         VALUES (?, ?, ?, ?, ?)`,
        [
          newPaidOrderId,
          entry.sourceItem.productId,
          entry.sourceItem.productName,
          entry.sourceItem.unitPrice,
          entry.quantity,
        ]
      );

      if (entry.quantity === entry.sourceItem.quantity) {
        await tx.runAsync('DELETE FROM order_items WHERE id = ? AND order_id = ?', [
          entry.sourceItem.id,
          validOrderId,
        ]);
      } else {
        await tx.runAsync(
          'UPDATE order_items SET quantity = quantity - ? WHERE id = ? AND order_id = ?',
          [entry.quantity, entry.sourceItem.id, validOrderId]
        );
      }
    }

    await recalculateOrderTotal(tx, validOrderId);

    const [paidOrder, remainingOrder] = await Promise.all([
      fetchOrderWithItems(tx, newPaidOrderId),
      fetchOrderWithItems(tx, validOrderId),
    ]);
    if (!paidOrder || !remainingOrder) {
      throw new Error('Gagal memproses pembayaran terpisah.');
    }
    return { paidOrder, remainingOrder };
  });
}

export async function updatePaidOrder(
  db: DatabaseSession,
  orderId: number,
  input: UpdatePaidOrderInput
): Promise<OrderWithItems> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');
  const tableNumber = assertValidTableNumber(input.tableNumber);
  const note = normalizeNote(input.note);
  const paymentMethod = input.paymentMethod;
  if (paymentMethod !== 'cash' && paymentMethod !== 'qris') {
    throw new Error('Metode pembayaran harus Tunai atau QRIS.');
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error(
      'Pesanan selesai harus memiliki minimal 1 item. Gunakan hapus pesanan jika ingin membatalkan transaksi.'
    );
  }

  const normalizedItems = input.items.map((item) => {
    const productName = item.productName.trim();
    if (!productName) {
      throw new Error('Nama item pesanan tidak boleh kosong.');
    }
    const productId =
      item.productId !== null ? assertPositiveInteger(item.productId, 'ID produk') : null;
    const unitPrice = assertIntegerRupiah(item.unitPrice, 'Harga item');
    const quantity = assertPositiveInteger(item.quantity, 'Jumlah item');
    return {
      productId,
      productName,
      unitPrice,
      quantity,
    };
  });

  const computedTotal = normalizedItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const { receivedAmount, changeAmount } = resolvePaymentAmounts(
    paymentMethod,
    computedTotal,
    input.cashReceived
  );
  const updatedAt = input.updatedAt ?? new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const existing = await fetchOrderRow(tx, validOrderId);
    if (!existing) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    if (existing.status !== 'paid') {
      throw new Error('Hanya pesanan selesai yang dapat diedit di sini.');
    }

    const oldItems = await tx.getAllAsync<{ product_id: number | null; quantity: number }>(
      'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
      [validOrderId]
    );

    const oldQtyByProduct = new Map<number, number>();
    for (const row of oldItems) {
      if (row.product_id !== null) {
        oldQtyByProduct.set(
          row.product_id,
          (oldQtyByProduct.get(row.product_id) ?? 0) + row.quantity
        );
      }
    }

    const newQtyByProduct = new Map<number, number>();
    for (const item of normalizedItems) {
      if (item.productId !== null) {
        newQtyByProduct.set(
          item.productId,
          (newQtyByProduct.get(item.productId) ?? 0) + item.quantity
        );
      }
    }

    const allProductIds = new Set<number>([
      ...oldQtyByProduct.keys(),
      ...newQtyByProduct.keys(),
    ]);
    for (const pid of allProductIds) {
      const delta = (oldQtyByProduct.get(pid) ?? 0) - (newQtyByProduct.get(pid) ?? 0);
      if (delta > 0) {
        await applyOrderStockDelta(tx, pid, delta);
      }
    }
    for (const pid of allProductIds) {
      const delta = (oldQtyByProduct.get(pid) ?? 0) - (newQtyByProduct.get(pid) ?? 0);
      if (delta < 0) {
        await applyOrderStockDelta(tx, pid, delta);
      }
    }

    await tx.runAsync('DELETE FROM order_items WHERE order_id = ?', [validOrderId]);
    for (const item of normalizedItems) {
      await upsertOrderItemLine(tx, validOrderId, item);
    }

    await tx.runAsync(
      `UPDATE orders
       SET table_number = ?, note = ?, payment_method = ?, total = ?, cash_received = ?, change_amount = ?, updated_at = ?
       WHERE id = ? AND status = 'paid'`,
      [
        tableNumber,
        note,
        paymentMethod,
        computedTotal,
        receivedAmount,
        changeAmount,
        updatedAt,
        validOrderId,
      ]
    );

    const updated = await fetchOrderWithItems(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return updated;
  });
}

export async function cancelOrder(db: DatabaseSession, orderId: number): Promise<Order> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');

  return runTransaction(db, async (tx) => {
    await fetchActiveOrderRow(tx, validOrderId);

    const existingItems = await tx.getAllAsync<{ product_id: number | null; quantity: number }>(
      'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
      [validOrderId]
    );
    for (const row of existingItems) {
      await applyOrderStockDelta(tx, row.product_id, row.quantity);
    }

    await tx.runAsync("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'active'", [
      validOrderId,
    ]);

    const updated = await fetchOrderRow(tx, validOrderId);
    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return mapOrder(updated);
  });
}

export async function deleteOrder(db: DatabaseSession, orderId: number): Promise<boolean> {
  const validOrderId = assertPositiveInteger(orderId, 'ID pesanan');

  return runTransaction(db, async (tx) => {
    const existing = await fetchOrderRow(tx, validOrderId);
    if (!existing) {
      return false;
    }

    if (existing.status === 'active' || existing.status === 'paid') {
      const existingItems = await tx.getAllAsync<{ product_id: number | null; quantity: number }>(
        'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
        [validOrderId]
      );
      for (const row of existingItems) {
        await applyOrderStockDelta(tx, row.product_id, row.quantity);
      }
    }

    const result = await tx.runAsync('DELETE FROM orders WHERE id = ?', [validOrderId]);
    return result.changes > 0;
  });
}
