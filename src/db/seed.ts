import { runTransaction } from './migrations';
import type { CreateProductInput, DatabaseSession } from '../types/database';

export const SAMPLE_PRODUCTS: readonly CreateProductInput[] = [
  { name: 'Kopi Hitam', price: 4000, category: 'Kopi', isAvailable: true },
  { name: 'Kopi Susu', price: 6000, category: 'Kopi', isAvailable: true },
  { name: 'Kopi Tubruk', price: 5000, category: 'Kopi', isAvailable: true },
  { name: 'Es Teh Manis', price: 3000, category: 'Minuman Lain', isAvailable: true },
  { name: 'Es Jeruk', price: 5000, category: 'Minuman Lain', isAvailable: true },
  { name: 'Indomie Goreng', price: 8000, category: 'Makanan', isAvailable: true },
  { name: 'Indomie Kuah Telur', price: 11000, category: 'Makanan', isAvailable: true },
  { name: 'Gorengan', price: 2000, category: 'Makanan', isAvailable: true },
  { name: 'Surya 12', price: 26000, category: 'Rokok', isAvailable: true },
  { name: 'Sampoerna Mild 16', price: 35000, category: 'Rokok', isAvailable: false },
  { name: 'Kerupuk', price: 2000, category: 'Lainnya', isAvailable: true },
  { name: 'Tisu Saku', price: 3000, category: 'Lainnya', isAvailable: true },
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
      await tx.runAsync(
        'INSERT INTO products (name, price, category, is_available) VALUES (?, ?, ?, ?)',
        [item.name, item.price, item.category, item.isAvailable === false ? 0 : 1]
      );
    }

    return true;
  });
}
