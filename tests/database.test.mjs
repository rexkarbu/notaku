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
  formatDateRangeShort,
  formatDateTimeId,
  formatLocalDateWithWeekday,
  formatPaymentMethodLabel,
  formatReceiptText,
  formatRupiah,
  formatShiftWindow,
  formatThousands,
  formatTimeHHmm,
  getLastNDaysLocalRange,
  getLocalDayUtcRange,
  getLocalMonthUtcRange,
  getOperationalShift,
  getPreviousShift,
  getShiftUtcRange,
  SHIFT_MORNING_START_HOUR,
  parseRupiahInput,
  shiftLocalDate,
  toLocalDateKey,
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
  DEFAULT_FREQUENT_PRODUCTS_LIMIT,
  createProduct,
  getProductById,
  listProducts,
  listCategories,
  listTopOrderedProducts,
  updateProduct,
  setProductStock,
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
  makeOrderItemFree,
  restoreOrderItemPrice,
  mergeOrders,
  payOrder,
  payPartialOrder,
  updatePaidOrder,
  cancelOrder,
  deleteOrder,
} = await import('../src/repositories/orderRepository.ts');
const {
  createEquipmentItem,
  getEquipmentItemById,
  listEquipmentItems,
  updateEquipmentItem,
  adjustEquipmentStock,
  listEquipmentLogs,
  listAllEquipmentLogs,
  deleteEquipmentItem,
} = await import('../src/repositories/equipmentRepository.ts');
const { isEquipmentLowStock } = await import('../src/types/database.ts');
const {
  BACKUP_REMINDER_DAYS,
  createBackup,
  getBackupReminderState,
  parseBackup,
  restoreBackup,
  serializeBackup,
} = await import('../src/db/backup.ts');
const {
  createExpense,
  getExpenseById,
  listExpenses,
  updateExpense,
  deleteExpense,
} = await import('../src/repositories/expenseRepository.ts');
const {
  createCashDeposit,
  getCashDepositById,
  listCashDeposits,
  updateCashDeposit,
  deleteCashDeposit,
} = await import('../src/repositories/cashDepositRepository.ts');
const {
  buildReportExportFilename,
  formatReportCsv,
  formatReportPdfHtml,
} = await import('../src/utils/reportExport.ts');
const {
  saveShiftClosing,
  getShiftClosing,
  getLatestShiftClosingBefore,
  listShiftClosings,
  deleteShiftClosing,
} = await import('../src/repositories/shiftClosingRepository.ts');
const {
  calculatePhysicalCashTotal,
  calculateCashDifference,
  calculateExpectedClosingCash,
  calculateShiftSalesWithNonCash,
  formatShiftClosingWhatsAppText,
} = await import('../src/utils/shiftClosing.ts');
const {
  createKasbon,
  createKasbonFromOrder,
  getKasbonById,
  listKasbons,
  getOpenKasbonSummary,
  payKasbon,
  listKasbonPayments,
  deleteKasbon,
} = await import('../src/repositories/kasbonRepository.ts');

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
      updatedAt: null,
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
      updatedAt: null,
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

  // Simulate an existing v1 database before payment_method, updated_at, and stock columns existed.
  await MIGRATIONS[0].up(db);
  await db.execAsync('PRAGMA user_version = 1;');

  const kopiRes = await db.runAsync(
    "INSERT INTO products (name, price, category, is_available) VALUES ('Kopi Hitam', 4000, 'Kopi', 1)"
  );
  const mieRes = await db.runAsync(
    "INSERT INTO products (name, price, category, is_available) VALUES ('Indomie', 8000, 'Makanan', 1)"
  );
  const offRes = await db.runAsync(
    "INSERT INTO products (name, price, category, is_available) VALUES ('Sampoerna Mild', 35000, 'Rokok', 0)"
  );
  const kopi = { id: kopiRes.lastInsertRowId };
  const mie = { id: mieRes.lastInsertRowId };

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

  // Run v2/v3/v4 migrations on the existing v1 database.
  await migrateDatabase(db);
  const versionRow = await db.getFirstAsync('PRAGMA user_version;');
  assert.equal(versionRow.user_version, MIGRATIONS.length);

  // Existing v1 products receive starter stock 20 (available) or 0 (unavailable).
  assert.equal((await getProductById(db, kopi.id)).stock, 20);
  assert.equal((await getProductById(db, offRes.lastInsertRowId)).stock, 0);

  // Legacy v1 paid order must be backfilled as 'cash' and have null updatedAt.
  const legacyOrder = await getOrderById(db, 1);
  assert.equal(legacyOrder.paymentMethod, 'cash');
  assert.equal(legacyOrder.updatedAt, null);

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

test('weekly and monthly ranges aggregate dailyBreakdown accurately across month boundaries', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Susu', price: 6000, category: 'Kopi' });
  const roti = await createProduct(db, { name: 'Roti Bakar', price: 10000, category: 'Makanan' });

  // Range helpers across month and leap-year boundaries.
  const crossMonth7d = getLastNDaysLocalRange({ year: 2026, month: 12, day: 3 }, 7);
  assert.equal(toLocalDateKey(crossMonth7d.startDate), '2026-11-27');
  assert.equal(toLocalDateKey(crossMonth7d.endDate), '2026-12-03');
  assert.equal(
    formatDateRangeShort(crossMonth7d.startDate, crossMonth7d.endDate),
    '27 Nov - 3 Des 2026'
  );
  assert.match(
    formatLocalDateWithWeekday({ year: 2026, month: 11, day: 29 }),
    /^(Min|Sen|Sel|Rab|Kam|Jum|Sab), 29 Nov$/
  );

  const leapFeb = getLocalMonthUtcRange(2024, 2);
  assert.equal(leapFeb.endDate.day, 29);

  // Seed paid orders on Nov 25, Nov 29 (cash + QRIS), and Dec 2 (within 7d of Dec 3, next month).
  const nov25 = new Date(2026, 10, 25, 11, 0, 0, 0).toISOString();
  const nov29a = new Date(2026, 10, 29, 8, 30, 0, 0).toISOString();
  const nov29b = new Date(2026, 10, 29, 20, 15, 0, 0).toISOString();
  const dec02 = new Date(2026, 11, 2, 15, 0, 0, 0).toISOString();

  const oNov25 = await createOrder(db, { tableNumber: 1, createdAt: nov25 });
  await addOrderItem(db, oNov25.id, roti.id, 2); // 20.000
  await payOrder(db, oNov25.id, { paymentMethod: 'cash', cashReceived: 20000, paidAt: nov25 });

  const oNov29a = await createOrder(db, { tableNumber: 2, createdAt: nov29a });
  await addOrderItem(db, oNov29a.id, kopi.id, 2); // 12.000
  await payOrder(db, oNov29a.id, { paymentMethod: 'cash', cashReceived: 15000, paidAt: nov29a });

  const oNov29b = await createOrder(db, { tableNumber: 3, createdAt: nov29b });
  await addOrderItem(db, oNov29b.id, roti.id, 1); // 10.000
  await payOrder(db, oNov29b.id, { paymentMethod: 'qris', paidAt: nov29b });

  const oDec02 = await createOrder(db, { tableNumber: 4, createdAt: dec02 });
  await addOrderItem(db, oDec02.id, kopi.id, 3); // 18.000
  await payOrder(db, oDec02.id, { paymentMethod: 'qris', paidAt: dec02 });

  // 7-day report ending 2026-12-03 includes Nov 29 (22.000) and Dec 2 (18.000), excludes Nov 25.
  const weekly = await getDailyReport(db, crossMonth7d.range);
  assert.equal(weekly.totalRevenue, 40000);
  assert.equal(weekly.cashRevenue, 12000);
  assert.equal(weekly.qrisRevenue, 28000);
  assert.equal(weekly.paidTransactionCount, 3);
  assert.deepEqual(
    weekly.dailyBreakdown.map((d) => [d.dateKey, d.revenue, d.cashRevenue, d.qrisRevenue, d.transactionCount]),
    [
      ['2026-12-02', 18000, 0, 18000, 1],
      ['2026-11-29', 22000, 12000, 10000, 2],
    ]
  );

  // November 2026 monthly report includes Nov 25 (20.000) and Nov 29 (22.000), excludes Dec 2.
  const novRange = getLocalMonthUtcRange(2026, 11).range;
  const monthly = await getDailyReport(db, novRange);
  assert.equal(monthly.totalRevenue, 42000);
  assert.equal(monthly.cashRevenue, 32000);
  assert.equal(monthly.qrisRevenue, 10000);
  assert.equal(monthly.paidTransactionCount, 3);
  assert.deepEqual(
    monthly.dailyBreakdown.map((d) => [d.dateKey, d.revenue, d.transactionCount]),
    [
      ['2026-11-29', 22000, 2],
      ['2026-11-25', 20000, 1],
    ]
  );
});

test('mergeOrders combines active tables, consolidates matching snapshots, preserves notes, and frees source table', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Tubruk', price: 5000, category: 'Kopi' });
  const mie = await createProduct(db, { name: 'Indomie', price: 8000, category: 'Makanan' });

  const table5 = await createOrder(db, { tableNumber: 5, note: 'Pak Budi' });
  await addOrderItem(db, table5.id, kopi.id, 2); // 10.000

  const table2 = await createOrder(db, { tableNumber: 2, note: 'Mas Andi' });
  await addOrderItem(db, table2.id, kopi.id, 1); // +5.000
  await addOrderItem(db, table2.id, mie.id, 2);  // +16.000

  // Self-merge is rejected.
  await assert.rejects(() => mergeOrders(db, table5.id, table5.id), /pesanan lain/);

  const merged = await mergeOrders(db, table5.id, table2.id);
  assert.equal(merged.tableNumber, 5);
  assert.equal(merged.note, 'Pak Budi, Mas Andi');
  assert.equal(merged.total, 31000);
  assert.equal(merged.items.length, 2);
  assert.equal(merged.items[0].productName, 'Kopi Tubruk');
  assert.equal(merged.items[0].quantity, 3);
  assert.equal(merged.items[1].productName, 'Indomie');
  assert.equal(merged.items[1].quantity, 2);

  // Table 2 is immediately free and source order no longer exists as active.
  assert.equal(await getActiveOrderByTable(db, 2), null);
  assert.equal(await getOrderById(db, table2.id), null);
  const active = await listActiveOrders(db);
  assert.equal(active.length, 1);
  assert.equal(active[0].orderId, table5.id);
});

test('payPartialOrder splits items across Tunai and QRIS, keeps table active until last item, and balances reports', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Susu', price: 6000, category: 'Kopi' });
  const roti = await createProduct(db, { name: 'Roti Bakar', price: 10000, category: 'Makanan' });

  const day = { year: 2026, month: 11, day: 29 };
  const range = getLocalDayUtcRange(day);
  const ts1 = new Date(2026, 10, 29, 12, 0, 0, 0).toISOString();
  const ts2 = new Date(2026, 10, 29, 12, 15, 0, 0).toISOString();
  const ts3 = new Date(2026, 10, 29, 12, 30, 0, 0).toISOString();

  const order = await createOrder(db, { tableNumber: 6, note: 'Rombongan', createdAt: ts1 });
  let current = await addOrderItem(db, order.id, kopi.id, 3); // 18.000
  current = await addOrderItem(db, order.id, roti.id, 2);      // 20.000 -> total 38.000

  const kopiItem = current.items.find((i) => i.productName === 'Kopi Susu');
  const rotiItem = current.items.find((i) => i.productName === 'Roti Bakar');

  // Validation rejects empty/over-quantity selection.
  await assert.rejects(() => payPartialOrder(db, order.id, { items: [], cashReceived: 0 }), /minimal 1 item/);
  await assert.rejects(
    () => payPartialOrder(db, order.id, { items: [{ orderItemId: kopiItem.id, quantity: 4 }], cashReceived: 24000 }),
    /melebihi sisa pesanan/
  );

  // Person 1 pays 1 Kopi Susu + 1 Roti Bakar via Tunai (16.000, cash 20.000 -> change 4.000).
  const split1 = await payPartialOrder(db, order.id, {
    items: [
      { orderItemId: kopiItem.id, quantity: 1 },
      { orderItemId: rotiItem.id, quantity: 1 },
    ],
    paymentMethod: 'cash',
    cashReceived: 20000,
    paidAt: ts1,
  });
  assert.equal(split1.paidOrder.status, 'paid');
  assert.equal(split1.paidOrder.tableNumber, 6);
  assert.equal(split1.paidOrder.paymentMethod, 'cash');
  assert.equal(split1.paidOrder.total, 16000);
  assert.equal(split1.paidOrder.changeAmount, 4000);
  assert.ok(split1.remainingOrder);
  assert.equal(split1.remainingOrder.status, 'active');
  assert.equal(split1.remainingOrder.total, 22000);

  // Table 6 remains occupied for the remaining friends.
  assert.ok(await getActiveOrderByTable(db, 6));

  // Person 2 pays 1 Roti Bakar via QRIS (10.000).
  const split2 = await payPartialOrder(db, order.id, {
    items: [{ orderItemId: rotiItem.id, quantity: 1 }],
    paymentMethod: 'qris',
    paidAt: ts2,
  });
  assert.equal(split2.paidOrder.paymentMethod, 'qris');
  assert.equal(split2.paidOrder.total, 10000);
  assert.ok(split2.remainingOrder);
  assert.equal(split2.remainingOrder.total, 12000);
  assert.equal(split2.remainingOrder.items.length, 1);
  assert.equal(split2.remainingOrder.items[0].quantity, 2);

  // Person 3 pays all remaining items (2 Kopi Susu = 12.000) via split tab -> closes table cleanly.
  const split3 = await payPartialOrder(db, order.id, {
    items: [{ orderItemId: kopiItem.id, quantity: 2 }],
    paymentMethod: 'cash',
    cashReceived: 12000,
    paidAt: ts3,
  });
  assert.equal(split3.paidOrder.id, order.id);
  assert.equal(split3.paidOrder.status, 'paid');
  assert.equal(split3.remainingOrder, null);
  assert.equal(await getActiveOrderByTable(db, 6), null);

  // Report totals equal original 38.000 with zero double counting.
  const report = await getDailyReport(db, range);
  assert.equal(report.totalRevenue, 38000);
  assert.equal(report.cashRevenue, 28000);
  assert.equal(report.cashTransactionCount, 2);
  assert.equal(report.qrisRevenue, 10000);
  assert.equal(report.qrisTransactionCount, 1);
  assert.equal(report.paidTransactionCount, 3);
  assert.equal(report.unpaidOrders.length, 0);
  assert.deepEqual(
    report.topProducts.map((p) => [p.productName, p.quantitySold, p.revenue]),
    [
      ['Kopi Susu', 3, 18000],
      ['Roti Bakar', 2, 20000],
    ]
  );
});

test('updatePaidOrder edits completed orders, marks updatedAt, and deleteOrder removes them from reports', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Tubruk', price: 5000, category: 'Kopi' });
  const gorengan = await createProduct(db, { name: 'Pisang Goreng', price: 3000, category: 'Snack' });

  const paidAt = '2026-11-29T05:00:00.000Z';
  const updatedAt = '2026-11-29T05:25:00.000Z';
  const range = {
    startIso: '2026-11-29T00:00:00.000Z',
    endIso: '2026-11-29T23:59:59.999Z',
  };

  // Active order cannot be edited via updatePaidOrder.
  const activeOrder = await createOrder(db, { tableNumber: 3 });
  await addOrderItem(db, activeOrder.id, kopi.id, 1);
  await assert.rejects(
    () =>
      updatePaidOrder(db, activeOrder.id, {
        tableNumber: 3,
        paymentMethod: 'cash',
        cashReceived: 5000,
        items: [{ productId: kopi.id, productName: kopi.name, unitPrice: kopi.price, quantity: 1 }],
      }),
    /Hanya pesanan selesai/
  );

  // Pay order originally as 2 Kopi Tubruk (10.000) via Tunai.
  const initialPaid = await payOrder(db, activeOrder.id, {
    paymentMethod: 'cash',
    cashReceived: 10000,
    paidAt,
  });
  assert.equal(initialPaid.updatedAt, null);

  // Reject empty item list or underpayment on paid edit.
  await assert.rejects(
    () =>
      updatePaidOrder(db, activeOrder.id, {
        tableNumber: 3,
        paymentMethod: 'cash',
        cashReceived: 10000,
        items: [],
      }),
    /minimal 1 item/
  );
  await assert.rejects(
    () =>
      updatePaidOrder(db, activeOrder.id, {
        tableNumber: 3,
        paymentMethod: 'cash',
        cashReceived: 5000,
        items: [{ productId: kopi.id, productName: kopi.name, unitPrice: kopi.price, quantity: 2 }],
      }),
    /kurang dari total/
  );

  // Edit completed order: change table 3 -> 5, add note, swap to 1 Kopi Tubruk + 2 Pisang Goreng (11.000), switch to QRIS.
  const edited = await updatePaidOrder(db, activeOrder.id, {
    tableNumber: 5,
    note: 'Revisi kasir',
    paymentMethod: 'qris',
    cashReceived: 11000,
    updatedAt,
    items: [
      { productId: kopi.id, productName: kopi.name, unitPrice: kopi.price, quantity: 1 },
      { productId: gorengan.id, productName: gorengan.name, unitPrice: gorengan.price, quantity: 2 },
    ],
  });

  assert.equal(edited.status, 'paid');
  assert.equal(edited.tableNumber, 5);
  assert.equal(edited.note, 'Revisi kasir');
  assert.equal(edited.paymentMethod, 'qris');
  assert.equal(edited.total, 11000);
  assert.equal(edited.cashReceived, 11000);
  assert.equal(edited.changeAmount, 0);
  assert.equal(edited.paidAt, paidAt);
  assert.equal(edited.updatedAt, updatedAt);
  assert.equal(edited.items.length, 2);

  // Receipt text clearly marks edited orders.
  const receiptText = formatReceiptText(edited, 'Warkop Mas Adi');
  assert.equal(receiptText.includes('Status  : Diedit ('), true);

  // Report reflects updated total, QRIS bucket, updatedAt flag, and adjusted product quantities.
  const afterEditReport = await getDailyReport(db, range);
  assert.equal(afterEditReport.totalRevenue, 11000);
  assert.equal(afterEditReport.cashRevenue, 0);
  assert.equal(afterEditReport.qrisRevenue, 11000);
  assert.equal(afterEditReport.paidOrders.length, 1);
  assert.equal(afterEditReport.paidOrders[0].updatedAt, updatedAt);
  assert.deepEqual(
    afterEditReport.topProducts.map((p) => [p.productName, p.quantitySold, p.revenue]),
    [
      ['Pisang Goreng', 2, 6000],
      ['Kopi Tubruk', 1, 5000],
    ]
  );

  // Deleting the paid order removes it and zeroes report totals.
  assert.equal(await deleteOrder(db, activeOrder.id), true);
  assert.equal(await getOrderById(db, activeOrder.id), null);
  const afterDeleteReport = await getDailyReport(db, range);
  assert.equal(afterDeleteReport.totalRevenue, 0);
  assert.equal(afterDeleteReport.paidTransactionCount, 0);
  assert.equal(afterDeleteReport.paidOrders.length, 0);
});

test('makeOrderItemFree keeps free items in order/receipt/qty without adding revenue and restoreOrderItemPrice reverses cleanly', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Tubruk', price: 5000, category: 'Kopi' });
  const teh = await createProduct(db, { name: 'Es Teh', price: 3000, category: 'Minuman Lain' });

  const order = await createOrder(db, { tableNumber: 4, note: 'Meja Rombongan' });
  let current = await addOrderItem(db, order.id, kopi.id, 3); // 15.000
  current = await addOrderItem(db, order.id, teh.id, 1);      // +3.000 = 18.000

  const kopiLine = current.items.find((i) => i.productName === 'Kopi Tubruk');
  const tehLine = current.items.find((i) => i.productName === 'Es Teh');

  // Cannot make more items free than exist on the line.
  await assert.rejects(
    () => makeOrderItemFree(db, order.id, kopiLine.id, 4),
    /melebihi jumlah item/
  );

  // Make 1 of 3 Kopi Tubruk free -> 2x Rp 5.000 + 1x Rp 0 -> total becomes 13.000.
  current = await makeOrderItemFree(db, order.id, kopiLine.id, 1);
  assert.equal(current.total, 13000);
  assert.equal(
    current.items.reduce((sum, i) => sum + i.quantity, 0),
    4
  );

  let paidKopi = current.items.find((i) => i.productName === 'Kopi Tubruk' && i.unitPrice === 5000);
  let freeKopi = current.items.find((i) => i.productName === 'Kopi Tubruk' && i.unitPrice === 0);
  assert.equal(paidKopi.quantity, 2);
  assert.equal(freeKopi.quantity, 1);

  // Make 1 more Kopi Tubruk free -> merges into the existing free line (2 free, 1 paid) -> total 8.000.
  current = await makeOrderItemFree(db, order.id, paidKopi.id, 1);
  assert.equal(current.total, 8000);
  paidKopi = current.items.find((i) => i.productName === 'Kopi Tubruk' && i.unitPrice === 5000);
  freeKopi = current.items.find((i) => i.productName === 'Kopi Tubruk' && i.unitPrice === 0);
  assert.equal(paidKopi.quantity, 1);
  assert.equal(freeKopi.quantity, 2);

  // Restore 1 free Kopi back to normal price -> 2 paid, 1 free -> total 13.000.
  current = await restoreOrderItemPrice(db, order.id, freeKopi.id, 1);
  assert.equal(current.total, 13000);
  paidKopi = current.items.find((i) => i.productName === 'Kopi Tubruk' && i.unitPrice === 5000);
  freeKopi = current.items.find((i) => i.productName === 'Kopi Tubruk' && i.unitPrice === 0);
  assert.equal(paidKopi.quantity, 2);
  assert.equal(freeKopi.quantity, 1);

  // Make single Es Teh free as well -> total drops to 10.000 (2 paid Kopi).
  current = await makeOrderItemFree(db, order.id, tehLine.id, 1);
  assert.equal(current.total, 10000);

  const paidAt = '2026-11-30T05:00:00.000Z';
  const paid = await payOrder(db, order.id, { paymentMethod: 'cash', cashReceived: 10000, paidAt });
  assert.equal(paid.total, 10000);
  assert.equal(paid.changeAmount, 0);

  // Receipt clearly shows Gratis = Rp 0 for free items while keeping all 4 items.
  const receiptText = formatReceiptText(paid, 'Warkop Mas Adi');
  assert.equal(receiptText.includes('1 x Gratis = Rp 0'), true);
  assert.equal(receiptText.includes('2 x Rp 5.000 = Rp 10.000'), true);

  // Report counts all served quantities (3 Kopi, 1 Es Teh) but revenue only counts Rp 10.000 (0 for Es Teh).
  const report = await getDailyReport(db, {
    startIso: '2026-11-30T00:00:00.000Z',
    endIso: '2026-11-30T23:59:59.999Z',
  });
  assert.equal(report.totalRevenue, 10000);
  assert.deepEqual(
    report.topProducts.map((p) => [p.productName, p.quantitySold, p.revenue]),
    [
      ['Kopi Tubruk', 3, 10000],
      ['Es Teh', 1, 0],
    ]
  );

  // Also test toggling free on a completed order via updatePaidOrder (make all 3 Kopi free -> total 0).
  const editedPaid = await updatePaidOrder(db, paid.id, {
    tableNumber: 4,
    note: 'Traktiran pemilik',
    paymentMethod: 'cash',
    cashReceived: 0,
    updatedAt: '2026-11-30T05:10:00.000Z',
    items: [
      { productId: kopi.id, productName: kopi.name, unitPrice: 0, quantity: 3 },
      { productId: teh.id, productName: teh.name, unitPrice: 0, quantity: 1 },
    ],
  });
  assert.equal(editedPaid.total, 0);
  assert.equal(editedPaid.updatedAt !== null, true);
});

test('shift reporting splits 07:00-19:00 morning and 19:00-07:00 night across midnight boundaries', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, { name: 'Kopi Tubruk', price: 5000, category: 'Kopi' });

  // Active shift detection at 02:15 AM on Dec 5 must map to Dec 4 Night Shift (19:00 - 07:00).
  const lateNightNow = new Date(2026, 11, 5, 2, 15, 0, 0);
  const activeLate = getOperationalShift(lateNightNow);
  assert.equal(activeLate.shift, 'night');
  assert.equal(toLocalDateKey(activeLate.date), '2026-12-04');
  assert.equal(formatShiftWindow(activeLate.date, 'night'), '4 Des 19:00 - 5 Des 07:00');
  assert.equal(formatShiftWindow({ year: 2026, month: 12, day: 4 }, 'morning'), '4 Des, 07:00 - 19:00');

  const prevFromNight = getPreviousShift(activeLate.date, activeLate.shift);
  assert.equal(prevFromNight.shift, 'morning');
  assert.equal(toLocalDateKey(prevFromNight.date), '2026-12-04');

  const prevFromMorning = getPreviousShift(prevFromNight.date, prevFromNight.shift);
  assert.equal(prevFromMorning.shift, 'night');
  assert.equal(toLocalDateKey(prevFromMorning.date), '2026-12-03');

  // Morning shift Dec 4: 07:00..19:00 (08:30 included, 18:59 included, 19:00 excluded).
  // Night shift Dec 4: 19:00..next day 07:00 (22:15 Dec 4 + 02:30 Dec 5 included, 07:00 Dec 5 excluded).
  const morningTs = new Date(2026, 11, 4, 8, 30, 0, 0).toISOString();
  const nightEveningTs = new Date(2026, 11, 4, 22, 15, 0, 0).toISOString();
  const nightAfterMidnightTs = new Date(2026, 11, 5, 2, 30, 0, 0).toISOString();
  const nextMorningBoundaryTs = new Date(2026, 11, 5, 7, 0, 0, 0).toISOString();

  const oMorn = await createOrder(db, { tableNumber: 1, createdAt: morningTs });
  await addOrderItem(db, oMorn.id, kopi.id, 1); // 5.000
  await payOrder(db, oMorn.id, { paymentMethod: 'cash', cashReceived: 5000, paidAt: morningTs });

  const oNight1 = await createOrder(db, { tableNumber: 2, createdAt: nightEveningTs });
  await addOrderItem(db, oNight1.id, kopi.id, 2); // 10.000
  await payOrder(db, oNight1.id, { paymentMethod: 'cash', cashReceived: 10000, paidAt: nightEveningTs });

  const oNight2 = await createOrder(db, { tableNumber: 3, createdAt: nightAfterMidnightTs });
  await addOrderItem(db, oNight2.id, kopi.id, 3); // 15.000
  await payOrder(db, oNight2.id, { paymentMethod: 'qris', paidAt: nightAfterMidnightTs });

  const oNextMorn = await createOrder(db, { tableNumber: 4, createdAt: nextMorningBoundaryTs });
  await addOrderItem(db, oNextMorn.id, kopi.id, 4); // 20.000
  await payOrder(db, oNextMorn.id, { paymentMethod: 'cash', cashReceived: 20000, paidAt: nextMorningBoundaryTs });

  const dec4 = { year: 2026, month: 12, day: 4 };
  const morningReport = await getDailyReport(db, getShiftUtcRange(dec4, 'morning'), { useOperationalDay: true });
  assert.equal(morningReport.totalRevenue, 5000);
  assert.equal(morningReport.paidTransactionCount, 1);

  const nightReport = await getDailyReport(db, getShiftUtcRange(dec4, 'night'), { useOperationalDay: true });
  assert.equal(nightReport.totalRevenue, 25000);
  assert.equal(nightReport.cashRevenue, 10000);
  assert.equal(nightReport.qrisRevenue, 15000);
  assert.equal(nightReport.paidTransactionCount, 2);

  // Operational 7-day range anchored on Dec 4 groups Dec 4 Morning + Dec 4 Night (including 02:30 Dec 5) under 2026-12-04.
  const weekly = getLastNDaysLocalRange(dec4, 7, SHIFT_MORNING_START_HOUR);
  const weeklyReport = await getDailyReport(db, weekly.range, { useOperationalDay: true });
  assert.equal(weeklyReport.totalRevenue, 30000);
  assert.deepEqual(
    weeklyReport.dailyBreakdown.map((d) => [d.dateKey, d.revenue, d.transactionCount]),
    [['2026-12-04', 30000, 3]]
  );
});

test('stock inventory deducts on order, blocks at 0, restores on reduce/cancel/delete, and syncs on paid edit', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  await assert.rejects(
    () => createProduct(db, { name: 'Kopi', price: 4000, category: 'Kopi', stock: -1 }),
    /bilangan bulat/
  );

  const surya = await createProduct(db, { name: 'Surya 12', price: 26000, category: 'Rokok', stock: 6 });
  const kopi = await createProduct(db, { name: 'Kopi Hitam', price: 4000, category: 'Kopi', stock: 10 });
  const kosong = await createProduct(db, { name: 'Kerupuk', price: 2000, category: 'Lainnya', stock: 0 });

  assert.equal((await listProducts(db, { lowStockOnly: true })).length, 1);
  assert.equal((await listProducts(db, { onlyAvailable: true })).length, 2);

  const o1 = await createOrder(db, { tableNumber: 1 });
  // Cannot add out-of-stock product or exceed remaining stock.
  await assert.rejects(() => addOrderItem(db, o1.id, kosong.id, 1), /sedang habis/);
  await assert.rejects(() => addOrderItem(db, o1.id, surya.id, 7), /Sisa stok Surya 12 hanya 6/);

  // Adding 2 Surya deducts stock 6 -> 4 (now <= 5 low stock!).
  let detail = await addOrderItem(db, o1.id, surya.id, 2);
  assert.equal((await getProductById(db, surya.id)).stock, 4);
  assert.equal((await listProducts(db, { lowStockOnly: true })).length, 2);

  // Increasing item qty 2 -> 5 deducts 3 more (4 -> 1).
  detail = await updateOrderItemQuantity(db, o1.id, detail.items[0].id, 5);
  assert.equal((await getProductById(db, surya.id)).stock, 1);

  // Marking 1 item free must NOT double-deduct or falsely return stock.
  detail = await makeOrderItemFree(db, o1.id, detail.items[0].id, 1);
  assert.equal((await getProductById(db, surya.id)).stock, 1);

  // Cancelling active order returns all 5 Surya back to stock (1 -> 6).
  await cancelOrder(db, o1.id);
  assert.equal((await getProductById(db, surya.id)).stock, 6);

  // Restock via setProductStock.
  await setProductStock(db, kosong.id, 12);
  assert.equal((await getProductById(db, kosong.id)).stock, 12);

  // Pay an order with 3 Kopi (10 -> 7), then edit paid order to 5 Kopi (7 -> 5) and +2 Kerupuk (12 -> 10).
  const o2 = await createOrder(db, { tableNumber: 2 });
  await addOrderItem(db, o2.id, kopi.id, 3);
  assert.equal((await getProductById(db, kopi.id)).stock, 7);
  await payOrder(db, o2.id, { paymentMethod: 'cash', cashReceived: 15000, paidAt: '2026-12-04T10:00:00.000Z' });
  assert.equal((await getProductById(db, kopi.id)).stock, 7);

  await updatePaidOrder(db, o2.id, {
    tableNumber: 2,
    paymentMethod: 'cash',
    cashReceived: 24000,
    items: [
      { productId: kopi.id, productName: kopi.name, unitPrice: kopi.price, quantity: 5 },
      { productId: kosong.id, productName: kosong.name, unitPrice: kosong.price, quantity: 2 },
    ],
  });
  assert.equal((await getProductById(db, kopi.id)).stock, 5);
  assert.equal((await getProductById(db, kosong.id)).stock, 10);

  // Deleting the paid order restores 5 Kopi (5 -> 10) and 2 Kerupuk (10 -> 12).
  await deleteOrder(db, o2.id);
  assert.equal((await getProductById(db, kopi.id)).stock, 10);
  assert.equal((await getProductById(db, kosong.id)).stock, 12);
});

test('equipment inventory tracks tools separately from cashier orders and supports add/reduce logs', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  await assert.rejects(
    () =>
      createEquipmentItem(db, {
        name: 'Gelas',
        category: 'Alat Minum',
        unit: 'pcs',
        quantity: -2,
      }),
    /bilangan bulat/
  );

  const gelas = await createEquipmentItem(db, {
    name: 'Gelas Kopi',
    category: 'Alat Minum',
    unit: 'pcs',
    quantity: 20,
    note: 'Rak depan',
  });
  const gas = await createEquipmentItem(db, {
    name: 'Tabung Gas',
    category: 'Alat Dapur',
    unit: 'tabung',
    quantity: 2,
  });

  assert.equal(gelas.quantity, 20);
  assert.equal(gelas.unit, 'pcs');
  assert.equal(gas.quantity, 2);

  // Initial stock > 0 records initial log.
  let gelasLogs = await listEquipmentLogs(db, gelas.id);
  assert.equal(gelasLogs.length, 1);
  assert.equal(gelasLogs[0].delta, 20);
  assert.equal(gelasLogs[0].balanceAfter, 20);
  assert.equal(gelasLogs[0].note, 'Stok awal');

  // Adding and reducing stock updates quantity and writes audit logs.
  const added = await adjustEquipmentStock(db, gelas.id, {
    delta: 5,
    note: 'Beli baru',
  });
  assert.equal(added.quantity, 25);

  const reduced = await adjustEquipmentStock(db, gelas.id, {
    delta: -3,
    note: 'Pecah 3',
  });
  assert.equal(reduced.quantity, 22);

  // Rejects zero delta and over-reduction below 0.
  await assert.rejects(
    () => adjustEquipmentStock(db, gelas.id, { delta: 0 }),
    /selain 0/
  );
  await assert.rejects(
    () => adjustEquipmentStock(db, gelas.id, { delta: -23 }),
    /melebihi sisa barang/
  );

  gelasLogs = await listEquipmentLogs(db, gelas.id);
  assert.equal(gelasLogs.length, 3);
  assert.deepEqual(
    gelasLogs.map((entry) => [entry.delta, entry.balanceAfter, entry.note]),
    [
      [-3, 22, 'Pecah 3'],
      [5, 25, 'Beli baru'],
      [20, 20, 'Stok awal'],
    ]
  );

  // Filtering and metadata updates keep quantity intact.
  await updateEquipmentItem(db, gas.id, {
    name: 'Tabung Gas 3kg',
    category: 'Alat Dapur',
    unit: 'tabung',
    note: 'Dekat kompor',
  });
  assert.equal((await getEquipmentItemById(db, gas.id)).quantity, 2);
  assert.equal((await listEquipmentItems(db, { category: 'Alat Dapur' })).length, 1);
  assert.equal((await listEquipmentItems(db, { search: 'gelas' })).length, 1);

  // Cashier orders and sales must NOT change equipment quantities.
  const kopi = await createProduct(db, {
    name: 'Kopi Hitam',
    price: 4000,
    category: 'Kopi',
    stock: 10,
  });
  const order = await createOrder(db, { tableNumber: 3 });
  await addOrderItem(db, order.id, kopi.id, 4);
  await payOrder(db, order.id, {
    paymentMethod: 'cash',
    cashReceived: 20000,
  });
  const orderCancel = await createOrder(db, { tableNumber: 4 });
  await addOrderItem(db, orderCancel.id, kopi.id, 1);
  await cancelOrder(db, orderCancel.id);

  assert.equal((await getEquipmentItemById(db, gelas.id)).quantity, 22);
  assert.equal((await getEquipmentItemById(db, gas.id)).quantity, 2);

  // Low-stock threshold: 0 means no reminder.
  const tabung = await createEquipmentItem(db, {
    name: 'Tabung Cadangan',
    category: 'Alat Dapur',
    unit: 'tabung',
    quantity: 2,
    minQuantity: 1,
  });
  assert.equal(isEquipmentLowStock(tabung), false);
  const tabungLow = await adjustEquipmentStock(db, tabung.id, { delta: -1 });
  assert.equal(isEquipmentLowStock(tabungLow), true);
  assert.equal((await listEquipmentItems(db, { lowStockOnly: true })).length, 1);
  assert.equal(isEquipmentLowStock(gelas), false);
  const tabungRaised = await updateEquipmentItem(db, tabung.id, { minQuantity: 0 });
  assert.equal(isEquipmentLowStock(tabungRaised), false);
  assert.equal((await listEquipmentItems(db, { lowStockOnly: true })).length, 0);
  await deleteEquipmentItem(db, tabung.id);

  // Cross-item history lists newest first and respects date range.
  const allLogs = await listAllEquipmentLogs(db);
  assert.equal(allLogs.length, 4);
  assert.equal(allLogs[0].equipmentName, 'Gelas Kopi');
  assert.equal(allLogs[0].unit, 'pcs');
  const emptyRange = await listAllEquipmentLogs(db, {
    range: { startIso: '2000-01-01T00:00:00.000Z', endIso: '2000-01-02T00:00:00.000Z' },
  });
  assert.equal(emptyRange.length, 0);

  // Deleting equipment removes item and cascades its logs.
  assert.equal(await deleteEquipmentItem(db, gas.id), true);
  assert.equal(await getEquipmentItemById(db, gas.id), null);
  assert.equal((await listEquipmentLogs(db, gas.id)).length, 0);
});

test('backup exports all data and restore replaces it atomically, rejecting invalid files', async () => {
  const source = createTestDb();
  await migrateDatabase(source);
  const kopi = await createProduct(source, { name: 'Kopi Hitam', price: 4000, category: 'Kopi', stock: 10 });
  const order = await createOrder(source, { tableNumber: 5 });
  await addOrderItem(source, order.id, kopi.id, 3);
  await payOrder(source, order.id, { paymentMethod: 'cash', cashReceived: 20000, paidAt: '2026-12-04T10:00:00.000Z' });
  const gelas = await createEquipmentItem(source, { name: 'Gelas', category: 'Alat Minum', unit: 'pcs', quantity: 5, minQuantity: 2 });
  await adjustEquipmentStock(source, gelas.id, { delta: -1, note: 'Pecah' });

  const text = serializeBackup(await createBackup(source, { warkopName: 'Warkop Uji' }));
  const parsed = parseBackup(text);
  assert.equal(parsed.settings.warkopName, 'Warkop Uji');

  // Restore into a database that already holds different data.
  const target = createTestDb();
  await migrateDatabase(target);
  await createProduct(target, { name: 'Data Lama', price: 1000, category: 'Lainnya', stock: 1 });
  await createEquipmentItem(target, { name: 'Alat Lama', category: 'Lainnya', unit: 'pcs', quantity: 9 });

  const summary = await restoreBackup(target, parsed);
  assert.deepEqual([summary.products, summary.orders, summary.equipmentItems], [1, 1, 1]);
  assert.equal((await listProducts(target)).map((p) => p.name).join(), 'Kopi Hitam');
  const restoredOrder = await getOrderById(target, order.id);
  assert.equal(restoredOrder.status, 'paid');
  assert.equal(restoredOrder.total, 12000);
  assert.equal(restoredOrder.items.length, 1);
  const restoredGelas = await getEquipmentItemById(target, gelas.id);
  assert.equal(restoredGelas.quantity, 4);
  assert.equal(restoredGelas.minQuantity, 2);
  assert.equal((await listEquipmentLogs(target, gelas.id)).length, 2);

  // New records keep working after restore (ids continue past restored rows).
  const next = await createProduct(target, { name: 'Teh', price: 3000, category: 'Minuman Lain', stock: 5 });
  assert.ok(next.id > kopi.id);

  // Invalid files are rejected before touching data.
  assert.throws(() => parseBackup('bukan json'), /bukan cadangan NotaKu/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'lain' })), /bukan cadangan NotaKu/);
  assert.throws(
    () => parseBackup(JSON.stringify({ ...parsed, schemaVersion: MIGRATIONS.length + 1 })),
    /versi aplikasi yang lebih baru/
  );

  // A row with an unknown column fails and rolls back, leaving current data intact.
  const corrupt = parseBackup(text);
  corrupt.tables.products[0].kolom_asing = 1;
  await assert.rejects(() => restoreBackup(target, corrupt), /kolom kolom_asing/);
  assert.equal((await listProducts(target)).length, 2);

  // Backups from older schemas (without min_quantity) restore with defaults.
  const old = parseBackup(text);
  old.schemaVersion = 5;
  old.tables.equipment_items.forEach((row) => delete row.min_quantity);
  await restoreBackup(target, old);
  assert.equal((await getEquipmentItemById(target, gelas.id)).minQuantity, 0);
});

test('expenses track daily cash vs qris spending and deduct cash expenses from shift drawer balance', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  await assert.rejects(
    () =>
      createExpense(db, {
        title: 'Es batu',
        category: 'Bahan Baku',
        amount: 0,
      }),
    /lebih dari 0/
  );
  await assert.rejects(
    () =>
      createExpense(db, {
        title: '   ',
        category: 'Bahan Baku',
        amount: 5000,
      }),
    /tidak boleh kosong/
  );

  // Create sales inside Morning Shift Dec 4 (07:00 - 19:00 local).
  const kopi = await createProduct(db, {
    name: 'Kopi Tubruk',
    price: 5000,
    category: 'Kopi',
    stock: 20,
  });
  const oCash = await createOrder(db, { tableNumber: 1 });
  await addOrderItem(db, oCash.id, kopi.id, 6); // Rp 30.000 cash
  const cashTime = new Date(2026, 11, 4, 10, 0, 0).toISOString();
  await payOrder(db, oCash.id, {
    paymentMethod: 'cash',
    cashReceived: 50000,
    paidAt: cashTime,
  });

  const oQris = await createOrder(db, { tableNumber: 2 });
  await addOrderItem(db, oQris.id, kopi.id, 4); // Rp 20.000 qris
  const qrisTime = new Date(2026, 11, 4, 12, 0, 0).toISOString();
  await payOrder(db, oQris.id, {
    paymentMethod: 'qris',
    paidAt: qrisTime,
  });

  // Record shift expenses: 15.000 from cash drawer, 10.000 from QRIS, plus 50.000 outside shift.
  const esBatu = await createExpense(db, {
    title: 'Es batu 2 kantong',
    category: 'Bahan Baku',
    amount: 15000,
    source: 'cash',
    note: 'Warung sebelah',
    createdAt: new Date(2026, 11, 4, 11, 0, 0).toISOString(),
  });
  const token = await createExpense(db, {
    title: 'Token listrik',
    category: 'Utilitas',
    amount: 10000,
    source: 'qris',
    createdAt: new Date(2026, 11, 4, 15, 0, 0).toISOString(),
  });
  const nextDayExpense = await createExpense(db, {
    title: 'Kopi bubuk',
    category: 'Bahan Baku',
    amount: 50000,
    source: 'cash',
    createdAt: new Date(2026, 11, 5, 9, 0, 0).toISOString(),
  });

  assert.equal((await listExpenses(db, { source: 'cash' })).length, 2);
  assert.equal((await listExpenses(db, { search: 'token' })).length, 1);

  const shiftRange = getShiftUtcRange({ year: 2026, month: 12, day: 4 }, 'morning');
  const shiftReport = await getDailyReport(db, shiftRange);
  assert.equal(shiftReport.totalRevenue, 50000);
  assert.equal(shiftReport.cashRevenue, 30000);
  assert.equal(shiftReport.qrisRevenue, 20000);
  assert.equal(shiftReport.cashExpenses, 15000);
  assert.equal(shiftReport.qrisExpenses, 10000);
  assert.equal(shiftReport.totalExpenses, 25000);
  assert.equal(shiftReport.netCashInDrawer, 15000); // 30.000 cash in - 15.000 cash out
  assert.equal(shiftReport.netTotal, 25000); // 50.000 revenue - 25.000 total expenses
  assert.equal(shiftReport.expenses.length, 2);

  // Updating expense updates net cash in drawer; deleting removes it.
  await updateExpense(db, esBatu.id, { amount: 20000 });
  const updatedReport = await getDailyReport(db, shiftRange);
  assert.equal(updatedReport.netCashInDrawer, 10000);

  await deleteExpense(db, token.id);
  await deleteExpense(db, nextDayExpense.id);
  assert.equal(await getExpenseById(db, token.id), null);

  // Backup also round-trips expenses cleanly.
  const backupFile = parseBackup(serializeBackup(await createBackup(db)));
  assert.equal(backupFile.tables.expenses.length, 1);
  const target = createTestDb();
  await migrateDatabase(target);
  const summary = await restoreBackup(target, backupFile);
  assert.equal(summary.expenses, 1);
  assert.equal((await listExpenses(target))[0].title, 'Es batu 2 kantong');
});

test('backup reminder triggers after 7 days or when never backed up with data', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');

  assert.deepEqual(
    getBackupReminderState(null, { hasData: false, now }),
    { needed: false, daysSince: null }
  );
  assert.deepEqual(
    getBackupReminderState(null, { hasData: true, now }),
    { needed: true, daysSince: null }
  );

  // 3 days since backup: no reminder yet.
  assert.deepEqual(
    getBackupReminderState('2026-12-07T10:00:00.000Z', { hasData: true, now }),
    { needed: false, daysSince: 3 }
  );

  // Exactly BACKUP_REMINDER_DAYS (7) elapsed: trigger reminder.
  const sevenDaysAgo = new Date(
    now.getTime() - BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
  assert.deepEqual(
    getBackupReminderState(sevenDaysAgo, { hasData: true, now }),
    { needed: true, daysSince: BACKUP_REMINDER_DAYS }
  );

  // Corrupted timestamp safely falls back to reminding when data exists.
  assert.deepEqual(
    getBackupReminderState('invalid-date', { hasData: true, now }),
    { needed: true, daysSince: null }
  );
});

test('cash deposits add drawer float without inflating sales revenue and sync with shift reports & backup', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  await assert.rejects(
    () => createCashDeposit(db, { title: 'Modal awal', amount: 0 }),
    /lebih dari 0/
  );
  await assert.rejects(
    () => createCashDeposit(db, { title: '  ', amount: 50000 }),
    /tidak boleh kosong/
  );

  const shiftTime = new Date(2026, 11, 4, 8, 30, 0).toISOString();
  const modalAwal = await createCashDeposit(db, {
    title: 'Modal awal laci',
    amount: 100000,
    note: 'Pecahan 5rb & 10rb',
    createdAt: shiftTime,
  });
  const topUp = await createCashDeposit(db, {
    title: 'Tambah uang kembalian',
    amount: 50000,
    createdAt: new Date(2026, 11, 4, 13, 0, 0).toISOString(),
  });
  const otherDay = await createCashDeposit(db, {
    title: 'Modal besok',
    amount: 200000,
    createdAt: new Date(2026, 11, 5, 8, 0, 0).toISOString(),
  });

  assert.equal((await listCashDeposits(db, { search: 'kembalian' })).length, 1);

  // Add Rp 30.000 cash sale and Rp 15.000 cash expense in the same Dec 4 Morning shift.
  const kopi = await createProduct(db, {
    name: 'Kopi Tubruk',
    price: 5000,
    category: 'Kopi',
    stock: 20,
  });
  const order = await createOrder(db, { tableNumber: 1 });
  await addOrderItem(db, order.id, kopi.id, 6);
  await payOrder(db, order.id, {
    paymentMethod: 'cash',
    cashReceived: 50000,
    paidAt: new Date(2026, 11, 4, 10, 0, 0).toISOString(),
  });
  await createExpense(db, {
    title: 'Es batu',
    category: 'Bahan Baku',
    amount: 15000,
    source: 'cash',
    createdAt: new Date(2026, 11, 4, 11, 0, 0).toISOString(),
  });

  const shiftRange = getShiftUtcRange({ year: 2026, month: 12, day: 4 }, 'morning');
  const report = await getDailyReport(db, shiftRange);
  assert.equal(report.totalRevenue, 30000);
  assert.equal(report.netTotal, 15000); // 30.000 revenue - 15.000 expense (deposits do not count as revenue!)
  assert.equal(report.cashDepositsTotal, 150000); // 100.000 + 50.000
  assert.equal(report.netCashInDrawer, 165000); // 150.000 modal + 30.000 cash in - 15.000 cash out
  assert.equal(report.cashDeposits.length, 2);

  await updateCashDeposit(db, modalAwal.id, { amount: 120000 });
  const afterUpdate = await getDailyReport(db, shiftRange);
  assert.equal(afterUpdate.netCashInDrawer, 185000);

  await deleteCashDeposit(db, topUp.id);
  await deleteCashDeposit(db, otherDay.id);
  assert.equal(await getCashDepositById(db, topUp.id), null);

  // Backup and restore preserve cash_deposits cleanly.
  const backup = parseBackup(serializeBackup(await createBackup(db)));
  assert.equal(backup.tables.cash_deposits.length, 1);
  const restoredDb = createTestDb();
  await migrateDatabase(restoredDb);
  const summary = await restoreBackup(restoredDb, backup);
  assert.equal(summary.cashDeposits, 1);
  assert.equal((await listCashDeposits(restoredDb))[0].amount, 120000);
});

test('cashier balance adjustments support both add and reduce across cash drawer and QRIS', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const shiftTime = new Date(2026, 11, 6, 9, 0, 0).toISOString();
  await createCashDeposit(db, {
    title: 'Modal awal laci',
    amount: 200000,
    direction: 'in',
    source: 'cash',
    createdAt: shiftTime,
  });
  await createCashDeposit(db, {
    title: 'Setor ke pemilik',
    amount: 50000,
    direction: 'out',
    source: 'cash',
    createdAt: new Date(2026, 11, 6, 14, 0, 0).toISOString(),
  });
  await createCashDeposit(db, {
    title: 'Modal QRIS awal',
    amount: 80000,
    direction: 'in',
    source: 'qris',
    createdAt: shiftTime,
  });
  await createCashDeposit(db, {
    title: 'Tarik saldo QRIS',
    amount: 30000,
    direction: 'out',
    source: 'qris',
    createdAt: new Date(2026, 11, 6, 15, 0, 0).toISOString(),
  });

  // Add Rp 40.000 QRIS sale and Rp 10.000 QRIS expense in same shift.
  const kopi = await createProduct(db, {
    name: 'Kopi Susu',
    price: 8000,
    category: 'Kopi',
    stock: 20,
  });
  const order = await createOrder(db, { tableNumber: 2 });
  await addOrderItem(db, order.id, kopi.id, 5);
  await payOrder(db, order.id, {
    paymentMethod: 'qris',
    paidAt: new Date(2026, 11, 6, 11, 0, 0).toISOString(),
  });
  await createExpense(db, {
    title: 'Token listrik',
    category: 'Utilitas',
    amount: 10000,
    source: 'qris',
    createdAt: new Date(2026, 11, 6, 12, 0, 0).toISOString(),
  });

  const shiftRange = getShiftUtcRange({ year: 2026, month: 12, day: 6 }, 'morning');
  const report = await getDailyReport(db, shiftRange);
  assert.equal(report.totalRevenue, 40000);
  assert.equal(report.netTotal, 30000); // 40.000 revenue - 10.000 expense
  assert.equal(report.cashDepositsIn, 200000);
  assert.equal(report.cashDepositsOut, 50000);
  assert.equal(report.cashDepositsTotal, 150000);
  assert.equal(report.netCashInDrawer, 150000); // 200k - 50k
  assert.equal(report.qrisDepositsIn, 80000);
  assert.equal(report.qrisDepositsOut, 30000);
  assert.equal(report.qrisDepositsTotal, 50000);
  assert.equal(report.netQrisBalance, 80000); // 50k net adjust + 40k qris sales - 10k qris expense
  assert.equal((await listCashDeposits(db, { direction: 'out' })).length, 2);
  assert.equal((await listCashDeposits(db, { source: 'qris' })).length, 2);

  // Backwards compatibility: v8 backup rows missing direction/source restore as in/cash.
  const v8Backup = parseBackup(serializeBackup(await createBackup(db)));
  v8Backup.schemaVersion = 8;
  v8Backup.tables.cash_deposits.forEach((row) => {
    delete row.direction;
    delete row.source;
  });
  const restored = createTestDb();
  await migrateDatabase(restored);
  await restoreBackup(restored, v8Backup);
  const restoredDeposits = await listCashDeposits(restored);
  assert.ok(restoredDeposits.every((d) => d.direction === 'in' && d.source === 'cash'));
});

test('report export formats CSV with BOM/escaping and HTML for PDF cleanly', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, {
    name: 'Kopi, "Spesial"',
    price: 5000,
    category: 'Kopi',
    stock: 20,
  });
  const order = await createOrder(db, { tableNumber: 4, note: 'Meja pojok' });
  await addOrderItem(db, order.id, kopi.id, 3);
  await payOrder(db, order.id, {
    paymentMethod: 'cash',
    cashReceived: 20000,
    paidAt: new Date(2026, 11, 7, 10, 0, 0).toISOString(),
  });
  await createCashDeposit(db, {
    title: 'Modal awal',
    amount: 100000,
    createdAt: new Date(2026, 11, 7, 8, 0, 0).toISOString(),
  });
  await createExpense(db, {
    title: 'Es batu',
    category: 'Bahan Baku',
    amount: 10000,
    source: 'cash',
    createdAt: new Date(2026, 11, 7, 11, 0, 0).toISOString(),
  });

  const shiftRange = getShiftUtcRange({ year: 2026, month: 12, day: 7 }, 'morning');
  const report = await getDailyReport(db, shiftRange);

  const filename = buildReportExportFilename('07 Des 2026 · Pagi', 'pdf');
  assert.equal(filename, 'notaku-laporan-07-des-2026-pagi.pdf');

  const csv = formatReportCsv(report, {
    warkopName: 'Warkop <Maju>',
    periodLabel: '07 Des 2026 · Pagi',
    subtitle: 'Shift Pagi',
    exportedAt: '2026-12-07T04:00:00.000Z',
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"Kopi, ""Spesial"""'));
  assert.ok(csv.includes('Saldo Laci Tunai Akhir,105000'));
  assert.ok(csv.includes('PENYESUAIAN SALDO KASIR'));
  assert.ok(csv.includes('KAS KELUAR & BELANJA'));
  assert.ok(csv.includes('TRANSAKSI LUNAS'));

  const html = formatReportPdfHtml(report, {
    warkopName: 'Warkop <Maju>',
    periodLabel: '07 Des 2026 · Pagi',
    exportedAt: '2026-12-07T04:00:00.000Z',
  });
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('Warkop &lt;Maju&gt; - Laporan Penjualan'));
  assert.ok(html.includes('Kopi, &quot;Spesial&quot;'));
  assert.ok(html.includes('Rp 105.000'));
});

test('shift closing counts cash denominations, tracks exact/over/short difference, formats WA text, and persists in backup', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const breakdown = {
    n100000: 1, // 100.000
    n50000: 1, // 50.000
    n20000: 1, // 20.000
    n10000: 1, // 10.000
    n5000: 1, // 5.000
    n2000: 2, // 4.000
    n1000: 1, // 1.000
    coinsAmount: 3500, // 3.500
  };
  assert.equal(calculatePhysicalCashTotal(breakdown), 193500);

  assert.equal(calculateCashDifference(193500, 193500).status, 'exact');
  assert.deepEqual(calculateCashDifference(195000, 193500), {
    diff: 1500,
    status: 'over',
    label: 'Lebih +Rp 1.500',
  });
  assert.deepEqual(calculateCashDifference(190000, 193500), {
    diff: -3500,
    status: 'short',
    label: 'Kurang -Rp 3.500',
  });

  // Create shift activity on Dec 8 morning: 100k modal + 100k cash sales - 10k cash expense = 190.000 expected.
  const kopi = await createProduct(db, {
    name: 'Kopi Tubruk',
    price: 10000,
    category: 'Kopi',
    stock: 30,
  });
  const order = await createOrder(db, { tableNumber: 1 });
  await addOrderItem(db, order.id, kopi.id, 10);
  await payOrder(db, order.id, {
    paymentMethod: 'cash',
    cashReceived: 100000,
    paidAt: new Date(2026, 11, 8, 10, 0, 0).toISOString(),
  });
  await createCashDeposit(db, {
    title: 'Modal awal laci',
    amount: 100000,
    createdAt: new Date(2026, 11, 8, 7, 30, 0).toISOString(),
  });
  await createExpense(db, {
    title: 'Es batu',
    category: 'Bahan Baku',
    amount: 10000,
    source: 'cash',
    createdAt: new Date(2026, 11, 8, 12, 0, 0).toISOString(),
  });

  const shiftDate = { year: 2026, month: 12, day: 8 };
  const shiftRange = getShiftUtcRange(shiftDate, 'morning');
  const report = await getDailyReport(db, shiftRange);
  assert.equal(report.netCashInDrawer, 190000);

  const saved = await saveShiftClosing(db, {
    shiftDate: '2026-12-08',
    shift: 'morning',
    expectedCash: report.netCashInDrawer,
    breakdown,
    cashierName: 'Budi',
    note: 'Receh aman untuk shift malam',
    closedAt: '2026-12-08T12:05:00.000Z',
  });
  assert.equal(saved.physicalCash, 193500);
  assert.equal(saved.difference, 3500);
  assert.equal(saved.cashierName, 'Budi');

  // Re-saving same shift date + shift upserts rather than duplicating.
  const updated = await saveShiftClosing(db, {
    shiftDate: '2026-12-08',
    shift: 'morning',
    expectedCash: 190000,
    breakdown: { ...breakdown, coinsAmount: 0 }, // 190.000 exact!
    cashierName: 'Budi',
    note: 'Hitung ulang pas',
    closedAt: '2026-12-08T12:10:00.000Z',
  });
  assert.equal(updated.physicalCash, 190000);
  assert.equal(updated.difference, 0);
  assert.equal((await listShiftClosings(db)).length, 1);

  const waText = formatShiftClosingWhatsAppText({
    warkopName: 'Warkop NotaKu',
    shiftDate,
    shift: 'morning',
    report,
    breakdown: updated.breakdown,
    physicalCash: updated.physicalCash,
    expectedCash: updated.expectedCash,
    cashierName: updated.cashierName,
    note: updated.note,
    closedAt: updated.closedAt,
  });
  assert.ok(waText.includes('*LAPORAN TUTUP SHIFT - Warkop NotaKu*'));
  assert.ok(waText.includes('Rp 100.000 x 1 = Rp 100.000'));
  assert.ok(waText.includes('*SELISIH : PAS (Rp 0)*'));
  assert.ok(waText.includes('Kasir   : Budi'));
  assert.ok(!waText.includes('\u2014'));

  // Backup and restore round-trips shift_closings cleanly.
  const backup = parseBackup(serializeBackup(await createBackup(db)));
  assert.equal(backup.tables.shift_closings.length, 1);
  const restored = createTestDb();
  await migrateDatabase(restored);
  await restoreBackup(restored, backup);
  const loaded = await getShiftClosing(restored, '2026-12-08', 'morning');
  assert.equal(loaded.physicalCash, 190000);
  assert.equal(loaded.note, 'Hitung ulang pas');

  assert.equal(await deleteShiftClosing(restored, loaded.id), true);
  assert.equal(await getShiftClosing(restored, '2026-12-08', 'morning'), null);
});

test('kasbon: move table order to customer debt, pay via Tunai/QRIS on another day, report & backup', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, {
    name: 'Kopi Tubruk',
    price: 5000,
    category: 'Kopi',
    stock: 10,
  });

  // Day 1: Meja 3 orders 2x Kopi Tubruk (Rp 10.000), stock becomes 8.
  const day1Date = { year: 2026, month: 12, day: 10 };
  const day1Iso = new Date(2026, 11, 10, 10, 0, 0, 0).toISOString();
  const order = await createOrder(db, {
    tableNumber: 3,
    note: 'Langganan bengkel',
  });
  await addOrderItem(db, order.id, kopi.id, 2);
  assert.equal((await getProductById(db, kopi.id)).stock, 8);

  // Move order to Kasbon: table 3 becomes free, stock stays 8, Day 1 drawer stays 0.
  const kasbon = await createKasbonFromOrder(db, order.id, {
    customerName: 'Pak Slamet',
    note: 'Bayar hari Jumat',
    createdAt: day1Iso,
  });
  assert.equal(kasbon.customerName, 'Pak Slamet');
  assert.equal(kasbon.totalAmount, 10000);
  assert.equal(kasbon.paidAmount, 0);
  assert.equal(kasbon.remainingAmount, 10000);
  assert.equal(kasbon.status, 'open');
  assert.equal(kasbon.itemsSummary, '2x Kopi Tubruk');
  assert.equal(kasbon.note, 'Bayar hari Jumat');

  assert.equal(await getActiveOrderByTable(db, 3), null);
  assert.equal((await getOrderById(db, order.id)).status, 'cancelled');
  assert.equal((await getProductById(db, kopi.id)).stock, 8);

  const day1Range = getShiftUtcRange(day1Date, 'morning');
  const day1Report = await getDailyReport(db, day1Range);
  assert.equal(day1Report.totalRevenue, 0);
  assert.equal(day1Report.netCashInDrawer, 0);
  assert.equal(day1Report.kasbonTotalPaid, 0);
  assert.equal(day1Report.openKasbonCount, 1);
  assert.equal(day1Report.openKasbonTotal, 10000);

  // Day 2: Partial payment Rp 4.000 via Tunai, then payoff Rp 6.000 via QRIS.
  const day2Date = { year: 2026, month: 12, day: 11 };
  const day2Pay1Iso = new Date(2026, 11, 11, 9, 0, 0, 0).toISOString();
  const day2Pay2Iso = new Date(2026, 11, 11, 11, 0, 0, 0).toISOString();

  const afterPartial = await payKasbon(db, kasbon.id, {
    amount: 4000,
    paymentMethod: 'cash',
    note: 'Cicil pertama',
    paidAt: day2Pay1Iso,
  });
  assert.equal(afterPartial.status, 'open');
  assert.equal(afterPartial.paidAmount, 4000);
  assert.equal(afterPartial.remainingAmount, 6000);
  assert.equal(afterPartial.paidAt, null);

  await assert.rejects(
    () =>
      payKasbon(db, kasbon.id, {
        amount: 7000,
        paymentMethod: 'cash',
        paidAt: day2Pay2Iso,
      }),
    /melebihi sisa kasbon/i
  );

  const afterFull = await payKasbon(db, kasbon.id, {
    amount: 6000,
    paymentMethod: 'qris',
    note: 'Pelunasan QRIS',
    paidAt: day2Pay2Iso,
  });
  assert.equal(afterFull.status, 'paid');
  assert.equal(afterFull.paidAmount, 10000);
  assert.equal(afterFull.remainingAmount, 0);
  assert.equal(afterFull.paidAt, day2Pay2Iso);

  await assert.rejects(
    () =>
      payKasbon(db, kasbon.id, {
        amount: 1000,
        paymentMethod: 'cash',
        paidAt: day2Pay2Iso,
      }),
    /sudah lunas/i
  );

  const payments = await listKasbonPayments(db, kasbon.id);
  assert.equal(payments.length, 2);

  const day2Range = getShiftUtcRange(day2Date, 'morning');
  const day2Report = await getDailyReport(db, day2Range);
  assert.equal(day2Report.totalRevenue, 0);
  assert.equal(day2Report.kasbonCashPaid, 4000);
  assert.equal(day2Report.kasbonQrisPaid, 6000);
  assert.equal(day2Report.kasbonTotalPaid, 10000);
  assert.equal(day2Report.netCashInDrawer, 4000);
  assert.equal(day2Report.netQrisBalance, 6000);
  assert.equal(day2Report.netTotal, 10000);
  assert.equal(day2Report.openKasbonCount, 0);
  assert.equal(day2Report.openKasbonTotal, 0);
  assert.equal(day2Report.kasbonPayments.length, 2);

  // Reports CSV / PDF / WhatsApp shift closing reflect kasbon repayment cleanly.
  const csv = formatReportCsv(day2Report, {
    warkopName: 'Warkop NotaKu',
    periodLabel: 'Shift Pagi',
    subtitle: '11 Des 2026',
  });
  assert.ok(csv.includes('Pelunasan Kasbon (Tunai),4000'));
  assert.ok(csv.includes('Pelunasan Kasbon (QRIS),6000'));

  const html = formatReportPdfHtml(day2Report, {
    warkopName: 'Warkop NotaKu',
    periodLabel: 'Shift Pagi',
    subtitle: '11 Des 2026',
  });
  assert.ok(html.includes('Pelunasan kasbon (Tunai)'));
  assert.ok(html.includes('Rp 4.000'));

  const waText = formatShiftClosingWhatsAppText({
    warkopName: 'Warkop NotaKu',
    shiftDate: day2Date,
    shift: 'morning',
    report: day2Report,
    breakdown: {
      n100000: 0,
      n50000: 0,
      n20000: 0,
      n10000: 0,
      n5000: 0,
      n2000: 2,
      n1000: 0,
      coinsAmount: 0,
    },
    physicalCash: 4000,
    expectedCash: day2Report.netCashInDrawer,
    cashierName: 'Rina',
    note: null,
    closedAt: day2Pay2Iso,
  });
  assert.ok(waText.includes('Bayar kasbon'));
  assert.ok(!waText.includes('\u2014'));

  // Manual kasbon creation, status & search filters.
  const manual = await createKasbon(db, {
    customerName: 'Mas Agus',
    totalAmount: 15000,
    itemsSummary: '1x Mie Goreng, 1x Es Teh',
    note: 'Ojek depan gang',
    createdAt: day2Pay2Iso,
  });
  assert.equal((await listKasbons(db, { status: 'open' })).length, 1);
  assert.equal((await listKasbons(db, { status: 'paid' })).length, 1);
  assert.equal((await listKasbons(db, { search: 'Slamet' })).length, 1);
  assert.equal((await listKasbons(db, { search: 'Ojek' })).length, 1);
  const openSummary = await getOpenKasbonSummary(db);
  assert.equal(openSummary.count, 1);
  assert.equal(openSummary.totalRemaining, 15000);

  // Backup and restore round-trips kasbons and kasbon_payments cleanly.
  const backup = parseBackup(serializeBackup(await createBackup(db)));
  assert.equal(backup.tables.kasbons.length, 2);
  assert.equal(backup.tables.kasbon_payments.length, 2);

  const restored = createTestDb();
  await migrateDatabase(restored);
  await restoreBackup(restored, backup);
  const restoredKasbon = await getKasbonById(restored, kasbon.id);
  assert.equal(restoredKasbon.status, 'paid');
  assert.equal((await listKasbonPayments(restored, kasbon.id)).length, 2);
  assert.equal((await getKasbonById(restored, manual.id)).customerName, 'Mas Agus');

  // Deleting a kasbon cascades its payments.
  assert.equal(await deleteKasbon(restored, kasbon.id), true);
  assert.equal(await getKasbonById(restored, kasbon.id), null);
  assert.equal((await listKasbonPayments(restored, kasbon.id)).length, 0);
});

test('listTopOrderedProducts ranks up to 6 most-ordered available items across paid, active, and kasbon orders', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const p1 = await createProduct(db, { name: 'Kopi Tubruk', price: 5000, category: 'Kopi', stock: 30 });
  const p2 = await createProduct(db, { name: 'Es Teh Manis', price: 4000, category: 'Minuman Lain', stock: 30 });
  const p3 = await createProduct(db, { name: 'Mie Goreng', price: 10000, category: 'Makanan', stock: 30 });
  const p4 = await createProduct(db, { name: 'Kopi Susu', price: 7000, category: 'Kopi', stock: 30 });
  const p5 = await createProduct(db, { name: 'Gorengan', price: 2000, category: 'Makanan', stock: 30 });
  const p6 = await createProduct(db, { name: 'Nutrisari', price: 5000, category: 'Minuman Lain', stock: 30 });
  const p7 = await createProduct(db, { name: 'Surya 12', price: 25000, category: 'Rokok', stock: 30 });
  const pOut = await createProduct(db, { name: 'Roti Bakar', price: 12000, category: 'Makanan', stock: 2 });

  // No orders yet -> empty list.
  assert.deepEqual(await listTopOrderedProducts(db), []);

  // Paid order: p2 x8, p1 x5, pOut x2 (depletes pOut stock to 0).
  const paidOrder = await createOrder(db, { tableNumber: 1 });
  await addOrderItem(db, paidOrder.id, p2.id, 8);
  await addOrderItem(db, paidOrder.id, p1.id, 5);
  await addOrderItem(db, paidOrder.id, pOut.id, 2);
  await payOrder(db, paidOrder.id, { paymentMethod: 'cash', cashReceived: 100000 });

  // Active order: p3 x6, p4 x4.
  const activeOrder = await createOrder(db, { tableNumber: 2 });
  await addOrderItem(db, activeOrder.id, p3.id, 6);
  await addOrderItem(db, activeOrder.id, p4.id, 4);

  // Kasbon order: p5 x3, p6 x2, p7 x1.
  const kasbonOrder = await createOrder(db, { tableNumber: 3 });
  await addOrderItem(db, kasbonOrder.id, p5.id, 3);
  await addOrderItem(db, kasbonOrder.id, p6.id, 2);
  await addOrderItem(db, kasbonOrder.id, p7.id, 1);
  await createKasbonFromOrder(db, kasbonOrder.id, { customerName: 'Pak Budi' });

  // Cancelled order (not kasbon) must NOT count toward popularity.
  const cancelledOrder = await createOrder(db, { tableNumber: 4 });
  await addOrderItem(db, cancelledOrder.id, p7.id, 20);
  await cancelOrder(db, cancelledOrder.id);

  // Default limit returns top 6 available items in descending qty order, excluding pOut (stock=0) and p7 (lowest).
  assert.equal(DEFAULT_FREQUENT_PRODUCTS_LIMIT, 6);
  const top6 = await listTopOrderedProducts(db);
  assert.deepEqual(
    top6.map((item) => [item.name, item.totalOrdered]),
    [
      ['Es Teh Manis', 8],
      ['Mie Goreng', 6],
      ['Kopi Tubruk', 5],
      ['Kopi Susu', 4],
      ['Gorengan', 3],
      ['Nutrisari', 2],
    ]
  );

  // Marking Es Teh Manis unavailable rotates Surya 12 into the top 6.
  await updateProduct(db, p2.id, { isAvailable: false });
  const afterUnavailable = await listTopOrderedProducts(db);
  assert.deepEqual(
    afterUnavailable.map((item) => item.name),
    ['Mie Goreng', 'Kopi Tubruk', 'Kopi Susu', 'Gorengan', 'Nutrisari', 'Surya 12']
  );

  // Custom limit works as expected.
  const top4 = await listTopOrderedProducts(db, 4);
  assert.equal(top4.length, 4);
  assert.equal(top4[0].name, 'Mie Goreng');
});

test('kas dan transaksi shift closing tracks Kas awal, Kas akhir, Selisih kas, Jumlah Setoran, carryover, and PDF/CSV/WA', async () => {
  const db = createTestDb();
  await migrateDatabase(db);

  const kopi = await createProduct(db, {
    name: 'Kopi Tubruk',
    price: 177000,
    category: 'Kopi',
    stock: 10,
  });
  const teh = await createProduct(db, {
    name: 'Es Teh',
    price: 12000,
    category: 'Minuman Lain',
    stock: 10,
  });

  // Shift morning on 2026-12-14: Tunai 177.000 + QRIS 12.000 = Penjualan shift 189.000, Belanja laci 76.000.
  const shiftDate = { year: 2026, month: 12, day: 14 };
  const paidTime = new Date(2026, 11, 14, 10, 0, 0).toISOString();

  const cashOrder = await createOrder(db, { tableNumber: 1 });
  await addOrderItem(db, cashOrder.id, kopi.id, 1);
  await payOrder(db, cashOrder.id, {
    paymentMethod: 'cash',
    cashReceived: 177000,
    paidAt: paidTime,
  });

  const qrisOrder = await createOrder(db, { tableNumber: 2 });
  await addOrderItem(db, qrisOrder.id, teh.id, 1);
  await payOrder(db, qrisOrder.id, {
    paymentMethod: 'qris',
    paidAt: paidTime,
  });

  await createExpense(db, {
    title: 'Belanja bahan warkop',
    category: 'Bahan Baku',
    amount: 76000,
    source: 'cash',
    createdAt: paidTime,
  });

  const range = getShiftUtcRange(shiftDate, 'morning');
  const report = await getDailyReport(db, range);
  assert.equal(report.totalRevenue, 189000);
  assert.equal(report.qrisRevenue, 12000);
  assert.equal(report.cashRevenue, 177000);
  assert.equal(report.cashExpenses, 76000);

  // Opening cash 955.500 -> Expected closing = 955.500 + 177.000 - 76.000 = 1.056.500.
  const openingCash = 955500;
  const expectedCash = calculateExpectedClosingCash({
    openingCash,
    cashRevenue: report.cashRevenue,
    kasbonCashPaid: report.kasbonCashPaid,
    cashExpenses: report.cashExpenses,
  });
  assert.equal(expectedCash, 1056500);

  // Direct Kas akhir entry + manual/actual QRIS Rp 25.000 (overrides 12.000 -> Penjualan shift = 177.000 + 25.000 = 202.000) + Jumlah Setoran Rp 100.000.
  const savedMorning = await saveShiftClosing(db, {
    shiftDate: '2026-12-14',
    shift: 'morning',
    openingCash,
    expectedCash,
    physicalCash: 1056500,
    nonCashAmount: 25000,
    depositAmount: 100000,
    breakdown: {
      n100000: 0,
      n50000: 0,
      n20000: 0,
      n10000: 0,
      n5000: 0,
      n2000: 0,
      n1000: 0,
      coinsAmount: 0,
    },
    cashierName: 'Rina',
    closedAt: '2026-12-14T12:00:00.000Z',
  });

  assert.equal(savedMorning.openingCash, 955500);
  assert.equal(savedMorning.physicalCash, 1056500);
  assert.equal(savedMorning.physicalCash - savedMorning.openingCash, 101000);
  assert.equal(savedMorning.nonCashAmount, 25000);
  assert.equal(savedMorning.depositAmount, 100000);
  assert.equal(savedMorning.difference, 0);

  // When nonCashAmount is null, falls back to report.qrisRevenue; when set, adds to cashRevenue for Penjualan shift.
  assert.deepEqual(calculateShiftSalesWithNonCash(report, null), {
    nonCashSales: 12000,
    shiftSales: 189000,
  });
  const adjustedSales = calculateShiftSalesWithNonCash(
    report,
    savedMorning.nonCashAmount
  );
  assert.deepEqual(adjustedSales, {
    nonCashSales: 25000,
    shiftSales: 202000,
  });

  // Night shift on same date picks up morning shift as previous closing (leftover = 956.500).
  const prevForNight = await getLatestShiftClosingBefore(db, '2026-12-14', 'night');
  assert.ok(prevForNight);
  assert.equal(prevForNight.id, savedMorning.id);
  assert.equal(prevForNight.physicalCash - prevForNight.depositAmount, 956500);

  // Morning shift on same date should not see itself as previous.
  assert.equal(await getLatestShiftClosingBefore(db, '2026-12-14', 'morning'), null);

  // WhatsApp text includes 1. KAS DAN TRANSAKSI with adjusted QRIS & Penjualan shift and zero em dashes.
  const waText = formatShiftClosingWhatsAppText({
    warkopName: 'Warkop NotaKu',
    shiftDate,
    shift: 'morning',
    report,
    breakdown: savedMorning.breakdown,
    openingCash: savedMorning.openingCash,
    physicalCash: savedMorning.physicalCash,
    expectedCash: savedMorning.expectedCash,
    nonCashAmount: savedMorning.nonCashAmount,
    depositAmount: savedMorning.depositAmount,
    cashierName: savedMorning.cashierName,
    closedAt: savedMorning.closedAt,
  });
  assert.ok(waText.includes('*1. KAS DAN TRANSAKSI*'));
  assert.ok(waText.includes('Kas awal            : Rp 955.500'));
  assert.ok(waText.includes('Kas akhir           : Rp 1.056.500'));
  assert.ok(waText.includes('Transaksi non-tunai : Rp 25.000'));
  assert.ok(waText.includes('Penjualan shift     : Rp 202.000'));
  assert.ok(waText.includes('Selisih kas         : Rp 101.000'));
  assert.ok(waText.includes('Jumlah setoran      : Rp 100.000'));
  assert.ok(waText.includes('Sisa kas laci       : Rp 956.500'));
  assert.ok(!waText.includes('\u2014'));

  // PDF HTML & CSV include 1. KAS DAN TRANSAKSI table with adjusted QRIS & Penjualan shift.
  const kasMeta = {
    warkopName: 'Warkop NotaKu',
    periodLabel: '14 Des 2026 · Pagi',
    shiftKasSummary: {
      openingCash: savedMorning.openingCash,
      closingCash: savedMorning.physicalCash,
      nonCashSales: adjustedSales.nonCashSales,
      shiftSales: adjustedSales.shiftSales,
      depositAmount: savedMorning.depositAmount,
      expectedCash: savedMorning.expectedCash,
    },
  };
  const csv = formatReportCsv(report, kasMeta);
  assert.ok(csv.includes('1. KAS DAN TRANSAKSI'));
  assert.ok(csv.includes('Kas awal,955500'));
  assert.ok(csv.includes('Kas akhir,1056500'));
  assert.ok(csv.includes('Transaksi non-tunai,25000'));
  assert.ok(csv.includes('Penjualan shift,202000'));
  assert.ok(csv.includes('Selisih kas,101000'));
  assert.ok(csv.includes('Jumlah Setoran,100000'));

  const html = formatReportPdfHtml(report, kasMeta);
  assert.ok(html.includes('1. KAS DAN TRANSAKSI'));
  assert.ok(html.includes('Rp 955.500'));
  assert.ok(html.includes('Rp 1.056.500'));
  assert.ok(html.includes('Rp 25.000'));
  assert.ok(html.includes('Rp 202.000'));
  assert.ok(html.includes('Rp 101.000'));
  assert.ok(html.includes('Jumlah Setoran'));

  // Backup and restore round-trips opening_cash, non_cash_amount, and deposit_amount.
  const backup = parseBackup(serializeBackup(await createBackup(db)));
  const restored = createTestDb();
  await migrateDatabase(restored);
  await restoreBackup(restored, backup);
  const loaded = await getShiftClosing(restored, '2026-12-14', 'morning');
  assert.equal(loaded.openingCash, 955500);
  assert.equal(loaded.physicalCash, 1056500);
  assert.equal(loaded.nonCashAmount, 25000);
  assert.equal(loaded.depositAmount, 100000);
});
