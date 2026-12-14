import type { DatabaseExecutor, DatabaseSession } from '../types/database';

export const DATABASE_NAME = 'notaku.db';
export const MIN_TABLE_NUMBER = 1;
export const MAX_TABLE_NUMBER = 18;

export interface Migration {
  version: number;
  up: (db: DatabaseExecutor) => Promise<void>;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL CHECK (length(trim(name)) > 0),
          price INTEGER NOT NULL CHECK (typeof(price) = 'integer' AND price >= 0),
          category TEXT NOT NULL CHECK (length(trim(category)) > 0),
          is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1))
        );

        CREATE INDEX IF NOT EXISTS idx_products_category_name
          ON products (category, name);

        CREATE TABLE IF NOT EXISTS orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          table_number INTEGER CHECK (
            table_number IS NULL OR (typeof(table_number) = 'integer' AND table_number BETWEEN 1 AND 18)
          ),
          note TEXT,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid', 'cancelled')),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          paid_at TEXT,
          total INTEGER NOT NULL DEFAULT 0 CHECK (typeof(total) = 'integer' AND total >= 0),
          cash_received INTEGER CHECK (
            cash_received IS NULL OR (typeof(cash_received) = 'integer' AND cash_received >= 0)
          ),
          change_amount INTEGER CHECK (
            change_amount IS NULL OR (typeof(change_amount) = 'integer' AND change_amount >= 0)
          ),
          CHECK (
            (
              status = 'paid'
              AND paid_at IS NOT NULL
              AND cash_received IS NOT NULL
              AND change_amount IS NOT NULL
              AND cash_received >= total
              AND change_amount = cash_received - total
            )
            OR (
              status IN ('active', 'cancelled')
              AND paid_at IS NULL
              AND cash_received IS NULL
              AND change_amount IS NULL
            )
          )
        );

        -- Enforce at most one active order per physical table (1-18); takeaway (NULL) may have many.
        CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_one_active_per_table
          ON orders (table_number)
          WHERE status = 'active' AND table_number IS NOT NULL;

        CREATE INDEX IF NOT EXISTS idx_orders_status_paid_at
          ON orders (status, paid_at);

        CREATE TABLE IF NOT EXISTS order_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          -- Preserve historical receipts and reports when a product is deleted from the catalog.
          product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
          product_name TEXT NOT NULL CHECK (length(trim(product_name)) > 0),
          unit_price INTEGER NOT NULL CHECK (typeof(unit_price) = 'integer' AND unit_price >= 0),
          quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity > 0)
        );

        CREATE INDEX IF NOT EXISTS idx_order_items_order_id
          ON order_items (order_id);
      `);
    },
  },
  {
    version: 2,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE orders
          ADD COLUMN payment_method TEXT CHECK (
            payment_method IS NULL OR payment_method IN ('cash', 'qris')
          );

        UPDATE orders
          SET payment_method = 'cash'
          WHERE status = 'paid' AND payment_method IS NULL;
      `);
    },
  },
  {
    version: 3,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE orders
          ADD COLUMN updated_at TEXT;
      `);
    },
  },
  {
    version: 4,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE products
          ADD COLUMN stock INTEGER NOT NULL DEFAULT 0 CHECK (
            typeof(stock) = 'integer' AND stock >= 0
          );

        UPDATE products
          SET stock = CASE WHEN is_available = 1 THEN 20 ELSE 0 END;
      `);
    },
  },
  {
    version: 5,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS equipment_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL CHECK (length(trim(name)) > 0),
          category TEXT NOT NULL CHECK (length(trim(category)) > 0),
          unit TEXT NOT NULL DEFAULT 'pcs' CHECK (length(trim(unit)) > 0),
          quantity INTEGER NOT NULL DEFAULT 0 CHECK (
            typeof(quantity) = 'integer' AND quantity >= 0
          ),
          note TEXT,
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_equipment_category_name
          ON equipment_items (category, name);

        CREATE TABLE IF NOT EXISTS equipment_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          equipment_id INTEGER NOT NULL REFERENCES equipment_items(id) ON DELETE CASCADE,
          delta INTEGER NOT NULL CHECK (typeof(delta) = 'integer' AND delta != 0),
          balance_after INTEGER NOT NULL CHECK (
            typeof(balance_after) = 'integer' AND balance_after >= 0
          ),
          note TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_equipment_logs_item_id
          ON equipment_logs (equipment_id, id DESC);
      `);
    },
  },
  {
    version: 6,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE equipment_items
          ADD COLUMN min_quantity INTEGER NOT NULL DEFAULT 0 CHECK (
            typeof(min_quantity) = 'integer' AND min_quantity >= 0
          );
      `);
    },
  },
  {
    version: 7,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS expenses (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          category TEXT NOT NULL CHECK (length(trim(category)) > 0),
          amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
          source TEXT NOT NULL DEFAULT 'cash' CHECK (source IN ('cash', 'qris')),
          note TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_expenses_created_at
          ON expenses (created_at DESC, id DESC);
      `);
    },
  },
  {
    version: 8,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS cash_deposits (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
          note TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_cash_deposits_created_at
          ON cash_deposits (created_at DESC, id DESC);
      `);
    },
  },
  {
    version: 9,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE cash_deposits
          ADD COLUMN direction TEXT NOT NULL DEFAULT 'in' CHECK (direction IN ('in', 'out'));
        ALTER TABLE cash_deposits
          ADD COLUMN source TEXT NOT NULL DEFAULT 'cash' CHECK (source IN ('cash', 'qris'));
      `);
    },
  },
  {
    version: 10,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS shift_closings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          shift_date TEXT NOT NULL CHECK (length(trim(shift_date)) > 0),
          shift TEXT NOT NULL CHECK (shift IN ('morning', 'night')),
          expected_cash INTEGER NOT NULL CHECK (typeof(expected_cash) = 'integer'),
          physical_cash INTEGER NOT NULL CHECK (typeof(physical_cash) = 'integer' AND physical_cash >= 0),
          difference INTEGER NOT NULL CHECK (typeof(difference) = 'integer'),
          breakdown_json TEXT NOT NULL,
          cashier_name TEXT,
          note TEXT,
          closed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (shift_date, shift)
        );

        CREATE INDEX IF NOT EXISTS idx_shift_closings_closed_at
          ON shift_closings (closed_at DESC, id DESC);
      `);
    },
  },
  {
    version: 11,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS kasbons (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL CHECK (length(trim(customer_name)) > 0),
          total_amount INTEGER NOT NULL CHECK (typeof(total_amount) = 'integer' AND total_amount > 0),
          paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (
            typeof(paid_amount) = 'integer' AND paid_amount >= 0 AND paid_amount <= total_amount
          ),
          status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid')),
          items_summary TEXT,
          note TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          paid_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_kasbons_status_created
          ON kasbons (status, created_at DESC, id DESC);

        CREATE TABLE IF NOT EXISTS kasbon_payments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kasbon_id INTEGER NOT NULL REFERENCES kasbons(id) ON DELETE CASCADE,
          amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
          payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'qris')),
          note TEXT,
          paid_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_kasbon_payments_paid_at
          ON kasbon_payments (paid_at DESC, id DESC);

        CREATE INDEX IF NOT EXISTS idx_kasbon_payments_kasbon_id
          ON kasbon_payments (kasbon_id, id DESC);
      `);
    },
  },
  {
    version: 12,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE shift_closings
          ADD COLUMN opening_cash INTEGER NOT NULL DEFAULT 0 CHECK (typeof(opening_cash) = 'integer' AND opening_cash >= 0);
        ALTER TABLE shift_closings
          ADD COLUMN deposit_amount INTEGER NOT NULL DEFAULT 0 CHECK (typeof(deposit_amount) = 'integer' AND deposit_amount >= 0);
      `);
    },
  },
  {
    version: 13,
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE shift_closings
          ADD COLUMN non_cash_amount INTEGER CHECK (
            non_cash_amount IS NULL OR (typeof(non_cash_amount) = 'integer' AND non_cash_amount >= 0)
          );
      `);
    },
  },
];

export async function runTransaction<T>(
  db: DatabaseSession,
  task: (tx: DatabaseExecutor) => Promise<T>
): Promise<T> {
  if (await db.isInTransactionAsync()) {
    return task(db);
  }

  let result!: T;
  if (typeof db.withExclusiveTransactionAsync === 'function') {
    await db.withExclusiveTransactionAsync(async (txn) => {
      result = await task(txn);
    });
  } else {
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
  }
  return result;
}

export async function migrateDatabase(db: DatabaseSession): Promise<void> {
  // WAL mode cannot be changed inside a transaction in SQLite.
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const currentVersion = row?.user_version ?? 0;

  const pending = MIGRATIONS.filter((migration) => migration.version > currentVersion).sort(
    (a, b) => a.version - b.version
  );

  if (pending.length === 0) {
    return;
  }

  await runTransaction(db, async (tx) => {
    for (const migration of pending) {
      await migration.up(tx);
      await tx.execAsync(`PRAGMA user_version = ${migration.version};`);
    }
  });
}
