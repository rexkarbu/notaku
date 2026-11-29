import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Resolve extensionless TypeScript imports in src/ under Node's built-in TS loader.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsPath = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { MIGRATIONS, migrateDatabase } = await import('../src/db/migrations.ts');
const { seedSampleProducts, SAMPLE_PRODUCTS } = await import('../src/db/seed.ts');
const {
  formatDateTimeId,
  formatPaymentMethodLabel,
  formatReceiptText,
  formatRupiah,
  formatThousands,
  formatTimeHHmm,
  getLocalDayUtcRange,
  parseRupiahInput,
  shiftLocalDate,
} = await import('../src/utils/format.ts');
const { getDailyReport } = await import('../src/repositories/reportRepository.ts');
const { formatFriendlyError } = await import('../src/utils/feedback.ts');
const {
  DARK_COLORS,
  LIGHT_COLORS,
  getThemeColors,
  resolveThemeMode,
} = await import('../src/constants/palette.ts');
const {
  createProduct,
  getProductById,
  listProducts,
  listCategories,
  updateProduct,
  deleteProduct,
} = await import('../src/repositories/productRepository.ts');
const {
  createOrder,
  getOrderById,
  getActiveOrderByTable,
  listActiveOrders,
  listOrders,
  updateOrderNote,
  updateOrderTable,
  addOrderItem,
  updateOrderItemQuantity,
  removeOrderItem,
  payOrder,
  cancelOrder,
  deleteOrder,
} = await import('../src/repositories/orderRepository.ts');

function createTestDb(dbPath = ':memory:') {
  const sqlite = new DatabaseSync(dbPath);
  let inTransaction = false;

  const normalizeParams = (params = []) =>
    params.map((value) => (typeof value === 'boolean' ? (value ? 1 : 0) : value));

  const executor = {
    async execAsync(source) {
      sqlite.exec(source);
    },
    async runAsync(source, params = []) {
      const result = sqlite.prepare(source).run(...normalizeParams(params));
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    async getFirstAsync(source, params = []) {
      const row = sqlite.prepare(source).get(...normalizeParams(params));
      return row ?? null;
    },
    async getAllAsync(source, params = []) {
      return sqlite.prepare(source).all(...normalizeParams(params));
    },
  };

  return {
    ...executor,
    raw: sqlite,
    async isInTransactionAsync() {
      return inTransaction;
    },
    async withExclusiveTransactionAsync(task) {
      sqlite.exec('BEGIN IMMEDIATE');
      inTransaction = true;
      try {
        await task(executor);
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      } finally {
        inTransaction = false;
      }
    },
    async withTransactionAsync(task) {
      await this.withExclusiveTransactionAsync(async () => {
        await task();
      });
    },
  };
}

test('migrations create schema idempotently and enforce integer rupiah constraints', async () => {
  const db = createTestDb();
  await migrateDatabase(db);
  await migrateDatabase(db);

  const version = await db.getFirstAsync('PRAGMA user_version;');
  assert.equal(version.user_version, MIGRATIONS.length);

  const tables = await db.getAllAsync(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('products', 'orders', 'order_items') ORDER BY name"
  );
  assert.deepEqual(
    tables.map((t) => t.name),
    ['order_items', 'orders', 'products']
  );

  // Float prices must fail at SQLite level too, not only in TypeScript validation.
  assert.throws(() => {
    db.raw
      .prepare("INSERT INTO products (name, price, category, is_available) VALUES ('Kopi', 4500.5, 'Kopi', 1)")
      .run();
  });
});

test('product repository CRUD, search, category filter, and rupiah validation', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  await assert.rejects(
    () => createProduct(db, { name: 'Kopi', price: 4500.5, category: 'Kopi' }),
    /bilangan bulat rupiah/
  );
  await assert.rejects(
    () => createProduct(db, { name: 'Kopi', price: -100, category: 'Kopi' }),
    /bilangan bulat rupiah/
  );

  const kopi = await createProduct(db, {
    name: 'Kopi Hitam',
    price: 4000,
    category: 'Kopi',
  });
  assert.equal(kopi.isAvailable, true);
  assert.equal(kopi.price, 4000);

  const esTeh = await createProduct(db, {
    name: 'Es Teh Manis',
    price: 3000,
    category: 'Minuman Lain',
    isAvailable: false,
  });
  assert.equal(esTeh.isAvailable, false);

  const fetched = await getProductById(db, kopi.id);
  assert.deepEqual(fetched, kopi);

  assert.deepEqual(await listCategories(db), ['Kopi', 'Minuman Lain']);
  assert.equal((await listProducts(db, { onlyAvailable: true })).length, 1);
  assert.equal((await listProducts(db, { category: 'Minuman Lain' })).length, 1);
  assert.equal((await listProducts(db, { search: 'Kopi' })).length, 1);

  const updated = await updateProduct(db, esTeh.id, { price: 3500, isAvailable: true });
  assert.equal(updated.price, 3500);
  assert.equal(updated.isAvailable, true);

  assert.equal(await deleteProduct(db, esTeh.id), true);
  assert.equal(await getProductById(db, esTeh.id), null);
});

test('table uniqueness rule: max 1 active order per table 1-18, multiple active takeaway allowed', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  await assert.rejects(() => createOrder(db, { tableNumber: 0 }), /Nomor meja/);
  await assert.rejects(() => createOrder(db, { tableNumber: 19 }), /Nomor meja/);

  const table5Order = await createOrder(db, { tableNumber: 5, note: 'Pak Budi' });
  assert.equal(table5Order.status, 'active');
  assert.equal(table5Order.tableNumber, 5);

  await assert.rejects(
    () => createOrder(db, { tableNumber: 5 }),
    /Meja 5 masih punya pesanan aktif/
  );

  // Verify the DB partial unique index also rejects direct SQL insertion.
  assert.throws(() => {
    db.raw
      .prepare("INSERT INTO orders (table_number, status, total) VALUES (5, 'active', 0)")
      .run();
  }, /UNIQUE constraint failed/);

  // Multiple active takeaway orders (tableNumber = null) must succeed.
  const takeaway1 = await createOrder(db, { tableNumber: null, note: 'Budi' });
  const takeaway2 = await createOrder(db, { tableNumber: null, note: 'Siti' });
  assert.equal(takeaway1.tableNumber, null);
  assert.equal(takeaway2.tableNumber, null);
  assert.notEqual(takeaway1.id, takeaway2.id);

  // Cancelling table 5 frees it for a new active order.
  const cancelled = await cancelOrder(db, table5Order.id);
  assert.equal(cancelled.status, 'cancelled');

  const newTable5Order = await createOrder(db, { tableNumber: 5 });
  assert.equal(newTable5Order.status, 'active');
});

test('order items copy product snapshot, recalculate totals, and handle payment & product deletion', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Hitam', price: 4000, category: 'Kopi' });
  const gorengan = await createProduct(db, { name: 'Tempe Goreng', price: 2000, category: 'Makanan' });
  const habis = await createProduct(db, {
    name: 'Mie Goreng',
    price: 8000,
    category: 'Makanan',
    isAvailable: false,
  });

  const order = await createOrder(db, { tableNumber: 3, note: 'Kopi tanpa gula' });

  await assert.rejects(() => addOrderItem(db, order.id, habis.id, 1), /sedang habis/);
  await assert.rejects(
    () => payOrder(db, order.id, { cashReceived: 10000 }),
    /Pesanan kosong/
  );

  await addOrderItem(db, order.id, kopi.id, 2);
  let detail = await addOrderItem(db, order.id, gorengan.id, 3);
  assert.equal(detail.total, 2 * 4000 + 3 * 2000);
  assert.equal(detail.items.length, 2);

  // Tapping the same product again increments existing line quantity when price hasn't changed.
  detail = await addOrderItem(db, order.id, kopi.id, 1);
  assert.equal(detail.items.length, 2);
  assert.equal(detail.items[0].quantity, 3);
  assert.equal(detail.total, 3 * 4000 + 3 * 2000);

  // Raising catalog price does not rewrite already-copied order item prices.
  await updateProduct(db, kopi.id, { price: 5000 });
  detail = await getActiveOrderByTable(db, 3);
  assert.equal(detail.items[0].unitPrice, 4000);
  assert.equal(detail.total, 18000);

  // Deleting catalog product keeps historical order_items intact with productId = null.
  await deleteProduct(db, gorengan.id);
  detail = await getOrderById(db, order.id);
  assert.equal(detail.items[1].productId, null);
  assert.equal(detail.items[1].productName, 'Tempe Goreng');
  assert.equal(detail.items[1].unitPrice, 2000);

  // Adjusting item quantity and note.
  detail = await updateOrderItemQuantity(db, order.id, detail.items[1].id, 1);
  assert.equal(detail.total, 3 * 4000 + 1 * 2000);

  const noted = await updateOrderNote(db, order.id, 'Gula dipisah');
  assert.equal(noted.note, 'Gula dipisah');

  const activeList = await listActiveOrders(db);
  assert.equal(activeList.length, 1);
  assert.equal(activeList[0].itemCount, 4);
  assert.equal(activeList[0].total, 14000);

  // Underpayment rejected.
  await assert.rejects(
    () => payOrder(db, order.id, { cashReceived: 10000 }),
    /kurang dari total/
  );

  // Exact/over cash payment closes order and computes changeAmount.
  const paid = await payOrder(db, order.id, {
    cashReceived: 20000,
    paidAt: '2026-11-28T04:00:00.000Z',
  });
  assert.equal(paid.status, 'paid');
  assert.equal(paid.cashReceived, 20000);
  assert.equal(paid.changeAmount, 6000);
  assert.equal(paid.paidAt, '2026-11-28T04:00:00.000Z');

  // Table 3 is now free again and paid order cannot be edited.
  assert.equal(await getActiveOrderByTable(db, 3), null);
  await assert.rejects(() => removeOrderItem(db, order.id, paid.items[0].id), /sudah ditutup/);

  const paidOrders = await listOrders(db, {
    status: 'paid',
    paidFrom: '2026-11-28T00:00:00.000Z',
    paidTo: '2026-11-29T00:00:00.000Z',
  });
  assert.equal(paidOrders.length, 1);
  assert.equal(await deleteOrder(db, order.id), true);
  assert.equal(await getOrderById(db, order.id), null);
});

test('seedSampleProducts seeds once across all 5 categories and format helpers produce Rp 5.000', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  assert.equal(await seedSampleProducts(db), true);
  assert.equal(await seedSampleProducts(db), false);

  const products = await listProducts(db);
  assert.equal(products.length, SAMPLE_PRODUCTS.length);

  const categories = new Set(products.map((p) => p.category));
  for (const required of ['Kopi', 'Minuman Lain', 'Makanan', 'Rokok', 'Lainnya']) {
    assert.equal(categories.has(required), true);
  }
  assert.equal(products.some((p) => !p.isAvailable), true);

  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatRupiah(5000), 'Rp 5.000');
  assert.equal(formatRupiah(15000), 'Rp 15.000');
  assert.equal(formatThousands(26000), '26.000');
  assert.equal(parseRupiahInput('15.000'), 15000);
  assert.equal(parseRupiahInput(''), null);
  assert.match(formatTimeHHmm('2026-11-28T04:05:00.000Z'), /^\d{2}:\d{2}$/);
  assert.match(formatDateTimeId('2026-11-28T04:05:00.000Z'), /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);

  const receipt = formatReceiptText(
    {
      id: 9,
      tableNumber: 4,
      note: 'Pak Joko',
      status: 'paid',
      paymentMethod: 'cash',
      createdAt: '2026-11-28T04:00:00.000Z',
      paidAt: '2026-11-28T04:10:00.000Z',
      total: 10000,
      cashReceived: 20000,
      changeAmount: 10000,
      items: [
        {
          id: 1,
          orderId: 9,
          productId: 1,
          productName: 'Kopi Tubruk',
          unitPrice: 5000,
          quantity: 2,
        },
      ],
    },
    'Warkop Mas Adi'
  );
  assert.equal(receipt.includes('Warkop Mas Adi'), true);
  assert.equal(receipt.includes('Meja 4'), true);
  assert.equal(receipt.includes('Metode  : Tunai'), true);
  assert.equal(receipt.includes('Kopi Tubruk'), true);
  assert.equal(receipt.includes('Rp 10.000'), true);
  assert.equal(receipt.includes('Rp 20.000'), true);

  const qrisReceipt = formatReceiptText(
    {
      id: 10,
      tableNumber: null,
      note: null,
      status: 'paid',
      paymentMethod: 'qris',
      createdAt: '2026-11-28T04:00:00.000Z',
      paidAt: '2026-11-28T04:12:00.000Z',
      total: 10000,
      cashReceived: 10000,
      changeAmount: 0,
      items: [
        {
          id: 2,
          orderId: 10,
          productId: 1,
          productName: 'Kopi Tubruk',
          unitPrice: 5000,
          quantity: 2,
        },
      ],
    },
    'Warkop Mas Adi'
  );
  assert.equal(formatPaymentMethodLabel('qris'), 'QRIS');
  assert.equal(formatPaymentMethodLabel('cash'), 'Tunai');
  assert.equal(formatPaymentMethodLabel(null), 'Tunai');
  assert.equal(qrisReceipt.includes('Metode  : QRIS'), true);
  assert.equal(qrisReceipt.includes('Bayar     : Rp 10.000 (QRIS)'), true);
  assert.equal(qrisReceipt.includes('Kembalian'), false);
});

test('daily report counts only paid orders in local day range, ranks top products by qty, and separates active unpaid', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const gorengan = await createProduct(db, { name: 'Gorengan', price: 2000, category: 'Makanan' });
  const rokok = await createProduct(db, { name: 'Surya 12', price: 26000, category: 'Rokok' });
  const kopi = await createProduct(db, { name: 'Kopi Hitam', price: 4000, category: 'Kopi' });

  const targetDay = { year: 2026, month: 11, day: 28 };
  const yesterday = shiftLocalDate(targetDay, -1);
  const targetRange = getLocalDayUtcRange(targetDay);

  // Just after local midnight (00:05 local time) must land inside targetRange.
  const earlyLocalPaidAt = new Date(2026, 10, 28, 0, 5, 0, 0).toISOString();
  const middayLocalPaidAt = new Date(2026, 10, 28, 14, 30, 0, 0).toISOString();
  const yesterdayCreatedAt = new Date(yesterday.year, yesterday.month - 1, yesterday.day, 23, 50, 0, 0).toISOString();
  const yesterdayPaidAt = new Date(yesterday.year, yesterday.month - 1, yesterday.day, 23, 55, 0, 0).toISOString();

  // Order 1 (paid today): 5 Gorengan = 10.000
  const o1 = await createOrder(db, { tableNumber: 1, createdAt: earlyLocalPaidAt });
  await addOrderItem(db, o1.id, gorengan.id, 5);
  await payOrder(db, o1.id, { cashReceived: 10000, paidAt: earlyLocalPaidAt });

  // Order 2 (paid today): 1 Surya 12 = 26.000 + 2 Kopi = 8.000 -> total 34.000
  const o2 = await createOrder(db, { tableNumber: null, note: 'Pak RT', createdAt: middayLocalPaidAt });
  await addOrderItem(db, o2.id, rokok.id, 1);
  await addOrderItem(db, o2.id, kopi.id, 2);
  await payOrder(db, o2.id, { cashReceived: 50000, paidAt: middayLocalPaidAt });

  // Order 3 (cancelled today): must be excluded from revenue, top products, and unpaid active list.
  const o3 = await createOrder(db, { tableNumber: 2, createdAt: middayLocalPaidAt });
  await addOrderItem(db, o3.id, kopi.id, 3);
  await cancelOrder(db, o3.id);

  // Order 4 (active today): must NOT count in revenue, MUST appear in unpaidOrders.
  const o4 = await createOrder(db, { tableNumber: 7, note: 'Mas Agung', createdAt: middayLocalPaidAt });
  await addOrderItem(db, o4.id, kopi.id, 2);

  // Order 5 (paid yesterday): must NOT appear in today's report.
  const o5 = await createOrder(db, { tableNumber: 3, createdAt: yesterdayCreatedAt });
  await addOrderItem(db, o5.id, rokok.id, 2);
  await payOrder(db, o5.id, { cashReceived: 60000, paidAt: yesterdayPaidAt });

  const report = await getDailyReport(db, targetRange);
  assert.equal(report.totalRevenue, 44000);
  assert.equal(Number.isSafeInteger(report.totalRevenue), true);
  assert.equal(report.paidTransactionCount, 2);
  assert.equal(report.paidOrders.length, 2);
  assert.equal(report.unpaidOrders.length, 1);
  assert.equal(report.unpaidOrders[0].orderId, o4.id);
  assert.equal(report.unpaidTotal, 8000);

  // Top products ranked by quantitySold DESC: Gorengan (5), Kopi Hitam (2), Surya 12 (1).
  assert.deepEqual(
    report.topProducts.map((p) => [p.productName, p.quantitySold, p.revenue]),
    [
      ['Gorengan', 5, 10000],
      ['Kopi Hitam', 2, 8000],
      ['Surya 12', 1, 26000],
    ]
  );

  // Yesterday's report contains only Order 5.
  const yesterdayReport = await getDailyReport(db, getLocalDayUtcRange(yesterday));
  assert.equal(yesterdayReport.totalRevenue, 52000);
  assert.equal(yesterdayReport.paidTransactionCount, 1);
  assert.equal(yesterdayReport.unpaidOrders.length, 0);
});

test('total calculation across quantity updates, mid-order price changes, exact/over cash change, and table release on paid', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Susu', price: 6000, category: 'Kopi' });
  const mie = await createProduct(db, { name: 'Indomie', price: 8000, category: 'Makanan' });

  const order = await createOrder(db, { tableNumber: 12 });
  await addOrderItem(db, order.id, kopi.id, 2); // 12.000
  await addOrderItem(db, order.id, mie.id, 1);  // 8.000 -> total 20.000

  // Raising catalog price creates a distinct line item instead of mutating previous items.
  await updateProduct(db, kopi.id, { price: 7000 });
  let detail = await addOrderItem(db, order.id, kopi.id, 1); // +7.000 -> total 27.000
  assert.equal(detail.items.length, 3);
  assert.equal(detail.total, 27000);

  // Removing Indomie drops total to 19.000.
  detail = await removeOrderItem(db, order.id, detail.items[1].id);
  assert.equal(detail.total, 19000);

  // Paying exact amount yields changeAmount = 0 and releases Table 12.
  const paidExact = await payOrder(db, order.id, { cashReceived: 19000 });
  assert.equal(paidExact.status, 'paid');
  assert.equal(paidExact.changeAmount, 0);
  assert.equal(await getActiveOrderByTable(db, 12), null);

  // Table 12 can now accept a new active order and compute over-payment change.
  const nextOrder = await createOrder(db, { tableNumber: 12 });
  await addOrderItem(db, nextOrder.id, mie.id, 2); // 16.000
  await assert.rejects(
    () => payOrder(db, nextOrder.id, { cashReceived: 15000 }),
    /kurang dari total/
  );
  const paidOver = await payOrder(db, nextOrder.id, { cashReceived: 50000 });
  assert.equal(paidOver.changeAmount, 34000);
});

test('in-progress order and note survive database close and reopen (force-close simulation)', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notaku-persist-'));
  const dbFile = path.join(tempDir, 'notaku.db');

  try {
    const db1 = createTestDb(dbFile);
    await migrateDatabase(db1);
    const kopi = await createProduct(db1, { name: 'Kopi Hitam', price: 4000, category: 'Kopi' });
    const order = await createOrder(db1, { tableNumber: 8 });
    await addOrderItem(db1, order.id, kopi.id, 3);
    await updateOrderNote(db1, order.id, 'Pak Hendra');
    db1.raw.close();

    // Reopen fresh connection from disk after simulated process termination.
    const db2 = createTestDb(dbFile);
    await migrateDatabase(db2);
    const recovered = await getActiveOrderByTable(db2, 8);
    assert.ok(recovered);
    assert.equal(recovered.note, 'Pak Hendra');
    assert.equal(recovered.total, 12000);
    assert.equal(recovered.items.length, 1);
    assert.equal(recovered.items[0].quantity, 3);
    db2.raw.close();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('formatFriendlyError maps technical SQLite errors into clear Indonesian messages', () => {
  assert.equal(
    formatFriendlyError(new Error('SQLITE_BUSY: database is locked'), 'Gagal menyimpan.'),
    'Database sedang sibuk. Coba lagi sebentar.'
  );
  assert.equal(
    formatFriendlyError(
      new Error('UNIQUE constraint failed: orders.table_number'),
      'Gagal membuat pesanan.'
    ),
    'Meja ini masih punya pesanan aktif. Buka pesanannya untuk menambah item.'
  );
  assert.equal(
    formatFriendlyError(
      new Error('Meja 5 masih punya pesanan aktif. Buka pesanannya untuk menambah item.'),
      'Fallback'
    ),
    'Meja 5 masih punya pesanan aktif. Buka pesanannya untuk menambah item.'
  );
});

test('updateOrderTable assigns table after ordering, switches tables safely, and enforces one active order per table', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Tubruk', price: 5000, category: 'Kopi' });

  // Customer orders first at the counter without choosing a table yet.
  const unassigned = await createOrder(db, { tableNumber: null, note: 'Mas Andi' });
  await addOrderItem(db, unassigned.id, kopi.id, 2);
  assert.equal(unassigned.tableNumber, null);

  // Another customer is already sitting at Table 4.
  const table4Order = await createOrder(db, { tableNumber: 4 });
  await addOrderItem(db, table4Order.id, kopi.id, 1);

  // Moving unassigned order onto occupied Table 4 is rejected.
  await assert.rejects(
    () => updateOrderTable(db, unassigned.id, 4),
    /Meja 4 masih punya pesanan aktif/
  );

  // Assign Mas Andi to empty Table 7.
  const assigned7 = await updateOrderTable(db, unassigned.id, 7);
  assert.equal(assigned7.tableNumber, 7);
  assert.equal(assigned7.total, 10000);
  assert.ok(await getActiveOrderByTable(db, 7));

  // Move Mas Andi from Table 7 to empty Table 9; Table 7 becomes free immediately.
  const moved9 = await updateOrderTable(db, unassigned.id, 9);
  assert.equal(moved9.tableNumber, 9);
  assert.equal(await getActiveOrderByTable(db, 7), null);
  assert.ok(await getActiveOrderByTable(db, 9));

  // Switch back to Tanpa Meja / Bawa Pulang frees Table 9.
  const backToTakeaway = await updateOrderTable(db, unassigned.id, null);
  assert.equal(backToTakeaway.tableNumber, null);
  assert.equal(await getActiveOrderByTable(db, 9), null);

  // Closed orders cannot change tables.
  await payOrder(db, unassigned.id, { cashReceived: 10000 });
  await assert.rejects(() => updateOrderTable(db, unassigned.id, 2), /sudah ditutup/);
});

function contrastRatio(hexA, hexB) {
  const lum = (hex) => {
    const clean = hex.replace('#', '');
    const rgb = [0, 2, 4].map((offset) => parseInt(clean.slice(offset, offset + 2), 16) / 255);
    const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('night mode palette follows DESIGN.md Section 8, preserves white receipt, and meets WCAG AA contrast', () => {
  assert.equal(resolveThemeMode('system', 'dark'), 'dark');
  assert.equal(resolveThemeMode('system', 'light'), 'light');
  assert.equal(resolveThemeMode('system', null), 'light');
  assert.equal(resolveThemeMode('dark', 'light'), 'dark');
  assert.equal(resolveThemeMode('light', 'dark'), 'light');

  const light = getThemeColors('light');
  const dark = getThemeColors('dark');
  assert.equal(light, LIGHT_COLORS);
  assert.equal(dark, DARK_COLORS);

  // DESIGN.md Section 8 core dark colors & white receipt invariant.
  assert.equal(dark.kertas, '#10171E');
  assert.equal(dark.putih, '#1A242E');
  assert.equal(dark.arang, '#E8EDF1');
  assert.equal(dark.kopi, '#E8A91D');
  assert.equal(dark.onKopi, '#17222D');
  assert.equal(dark.receiptPaper, '#FFFFFF');
  assert.equal(dark.receiptInk, '#17222D');

  for (const palette of [light, dark]) {
    assert.ok(contrastRatio(palette.arang, palette.kertas) >= 4.5);
    assert.ok(contrastRatio(palette.arang, palette.putih) >= 4.5);
    assert.ok(contrastRatio(palette.abu, palette.kertas) >= 4.5);
    assert.ok(contrastRatio(palette.abu, palette.putih) >= 4.5);
    assert.ok(contrastRatio(palette.tintaInk, palette.putih) >= 4.5);
    assert.ok(contrastRatio(palette.lunasInk, palette.putih) >= 4.5);
    assert.ok(contrastRatio(palette.batalInk, palette.putih) >= 4.5);
    assert.ok(contrastRatio(palette.onSolid, palette.tinta) >= 4.5);
    assert.ok(contrastRatio(palette.onSolid, palette.lunas) >= 4.5);
    assert.ok(contrastRatio(palette.onSolid, palette.batal) >= 4.5);
    assert.ok(contrastRatio(palette.onKopi, palette.kopi) >= 4.5);
    assert.ok(contrastRatio(palette.receiptInk, palette.receiptPaper) >= 4.5);
    assert.ok(contrastRatio(palette.receiptMuted, palette.receiptPaper) >= 4.5);
  }

  // Dark interactive control borders meet WCAG 1.4.11 non-text 3:1 minimum contrast.
  assert.ok(contrastRatio(dark.controlBorder, dark.putih) >= 3.0);
  assert.ok(contrastRatio(dark.kopiBorder, dark.putih) >= 3.0);
});

test('payOrder supports QRIS vs Tunai, migrates v1 paid orders to cash, and splits report totals accurately', async () => {
  const db = createTestDb();

  // Simulate an existing v1 database before payment_method column existed.
  await MIGRATIONS[0].up(db);
  await db.execAsync('PRAGMA user_version = 1;');

  const kopi = await createProduct(db, { name: 'Kopi Hitam', price: 4000, category: 'Kopi' });
  const mie = await createProduct(db, { name: 'Indomie', price: 8000, category: 'Makanan' });

  const today = { year: 2026, month: 11, day: 29 };
  const range = getLocalDayUtcRange(today);
  const t1 = new Date(2026, 10, 29, 9, 10, 0, 0).toISOString();
  const t2 = new Date(2026, 10, 29, 9, 25, 0, 0).toISOString();

  // Seed a v1-style paid order (no payment_method column yet).
  await db.runAsync(
    `INSERT INTO orders (table_number, note, status, created_at, paid_at, total, cash_received, change_amount)
     VALUES (1, 'Order v1', 'paid', ?, ?, 8000, 10000, 2000)`,
    [t1, t1]
  );

  // Run v2 migration on the existing v1 database.
  await migrateDatabase(db);
  const versionRow = await db.getFirstAsync('PRAGMA user_version;');
  assert.equal(versionRow.user_version, 2);

  // Legacy v1 paid order must be backfilled as 'cash'.
  const legacyOrder = await getOrderById(db, 1);
  assert.equal(legacyOrder.paymentMethod, 'cash');

  // Create and pay an order with QRIS (auto exact total, changeAmount = 0).
  const qrisOrder = await createOrder(db, { tableNumber: 5, note: 'Bu Sari', createdAt: t2 });
  await addOrderItem(db, qrisOrder.id, kopi.id, 2); // 8.000
  await addOrderItem(db, qrisOrder.id, mie.id, 1);  // +8.000 = 16.000
  await assert.rejects(
    () => payOrder(db, qrisOrder.id, { paymentMethod: 'qris', cashReceived: 20000 }),
    /sama persis/
  );
  const paidQris = await payOrder(db, qrisOrder.id, { paymentMethod: 'qris', paidAt: t2 });
  assert.equal(paidQris.status, 'paid');
  assert.equal(paidQris.paymentMethod, 'qris');
  assert.equal(paidQris.cashReceived, 16000);
  assert.equal(paidQris.changeAmount, 0);

  // Daily report separates drawer cash (8.000 / 1 tx) vs QRIS (16.000 / 1 tx).
  const report = await getDailyReport(db, range);
  assert.equal(report.totalRevenue, 24000);
  assert.equal(report.paidTransactionCount, 2);
  assert.equal(report.cashRevenue, 8000);
  assert.equal(report.cashTransactionCount, 1);
  assert.equal(report.qrisRevenue, 16000);
  assert.equal(report.qrisTransactionCount, 1);
});
