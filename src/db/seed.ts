import { runTransaction } from './migrations';
import {
  DEFAULT_STARTER_STOCK,
  type CreateProductInput,
  type DatabaseSession,
} from '../types/database';

export const SAMPLE_PRODUCTS: readonly CreateProductInput[] = [
  { name: 'Kopi Hitam', price: 4000, category: 'Kopi', stock: 20, isAvailable: true },
  { name: 'Kopi Susu', price: 6000, category: 'Kopi', stock: 20, isAvailable: true },
  { name: 'Kopi Tubruk', price: 5000, category: 'Kopi', stock: 20, isAvailable: true },
  { name: 'Es Teh Manis', price: 3000, category: 'Minuman Lain', stock: 20, isAvailable: true },
  { name: 'Es Jeruk', price: 5000, category: 'Minuman Lain', stock: 20, isAvailable: true },
  { name: 'Indomie Goreng', price: 8000, category: 'Makanan', stock: 20, isAvailable: true },
  { name: 'Indomie Kuah Telur', price: 11000, category: 'Makanan', stock: 20, isAvailable: true },
  { name: 'Gorengan', price: 2000, category: 'Makanan', stock: 20, isAvailable: true },
  { name: 'Surya 12', price: 26000, category: 'Rokok', stock: 20, isAvailable: true },
  { name: 'Sampoerna Mild 16', price: 35000, category: 'Rokok', stock: 0, isAvailable: false },
  { name: 'Kerupuk', price: 2000, category: 'Lainnya', stock: 20, isAvailable: true },
  { name: 'Tisu Saku', price: 3000, category: 'Lainnya', stock: 20, isAvailable: true },
];

export async function seedSampleProducts(db: DatabaseSession): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const productCount = await tx.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM products'
    );
    if ((productCount?.count ?? 0) > 0) {
      return false;
    }

    // Do not repopulate samples if the store already has past order item records.
    const itemCount = await tx.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM order_items'
    );
    if ((itemCount?.count ?? 0) > 0) {
      return false;
    }

    for (const item of SAMPLE_PRODUCTS) {
      const available = item.isAvailable !== false;
      const initialStock = item.stock ?? (available ? DEFAULT_STARTER_STOCK : 0);
      await tx.runAsync(
        'INSERT INTO products (name, price, category, stock, is_available) VALUES (?, ?, ?, ?, ?)',
        [item.name, item.price, item.category, initialStock, available ? 1 : 0]
      );
    }

    return true;
  });
}
