import { runTransaction } from '../db/migrations';
import {
  DEFAULT_STARTER_STOCK,
  LOW_STOCK_THRESHOLD,
  type CreateProductInput,
  type DatabaseExecutor,
  type DatabaseSession,
  type Product,
  type ProductFilter,
  type SQLiteParam,
  type UpdateProductInput,
} from '../types/database';
import {
  assertIntegerRupiah,
  assertNonEmptyText,
  assertNonNegativeInteger,
  assertPositiveInteger,
  escapeLikePattern,
} from './validation';

interface ProductRow {
  id: number;
  name: string;
  price: number;
  category: string;
  stock: number;
  is_available: number;
}

const PRODUCT_SELECT = 'SELECT id, name, price, category, stock, is_available FROM products';

function mapProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    category: row.category,
    stock: row.stock,
    isAvailable: row.is_available === 1,
  };
}

export async function createProduct(
  db: DatabaseExecutor,
  input: CreateProductInput
): Promise<Product> {
  const name = assertNonEmptyText(input.name, 'Nama produk');
  const category = assertNonEmptyText(input.category, 'Kategori');
  const price = assertIntegerRupiah(input.price, 'Harga produk');
  const isAvailable = input.isAvailable ?? true;
  const stock =
    input.stock !== undefined
      ? assertNonNegativeInteger(input.stock, 'Stok produk')
      : isAvailable
        ? DEFAULT_STARTER_STOCK
        : 0;

  const result = await db.runAsync(
    'INSERT INTO products (name, price, category, stock, is_available) VALUES (?, ?, ?, ?, ?)',
    [name, price, category, stock, isAvailable ? 1 : 0]
  );

  const created = await getProductById(db, result.lastInsertRowId);
  if (!created) {
    throw new Error('Gagal membaca produk yang baru dibuat.');
  }
  return created;
}

export async function getProductById(
  db: DatabaseExecutor,
  id: number
): Promise<Product | null> {
  const validId = assertPositiveInteger(id, 'ID produk');
  const row = await db.getFirstAsync<ProductRow>(
    `${PRODUCT_SELECT} WHERE id = ?`,
    [validId]
  );
  return row ? mapProduct(row) : null;
}

export async function listProducts(
  db: DatabaseExecutor,
  filter?: ProductFilter
): Promise<Product[]> {
  const clauses: string[] = [];
  const params: SQLiteParam[] = [];

  if (filter?.category !== undefined) {
    clauses.push('category = ?');
    params.push(filter.category.trim());
  }

  if (filter?.onlyAvailable) {
    clauses.push('is_available = 1 AND stock > 0');
  }

  if (filter?.lowStockOnly) {
    clauses.push(`stock <= ${LOW_STOCK_THRESHOLD}`);
  }

  const search = filter?.search?.trim();
  if (search) {
    clauses.push("name LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLikePattern(search)}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.getAllAsync<ProductRow>(
    `${PRODUCT_SELECT}
     ${where}
     ORDER BY category ASC, name ASC, id ASC`,
    params
  );

  return rows.map(mapProduct);
}

export async function listCategories(db: DatabaseExecutor): Promise<string[]> {
  const rows = await db.getAllAsync<{ category: string }>(
    'SELECT DISTINCT category FROM products ORDER BY category ASC'
  );
  return rows.map((row) => row.category);
}

export async function updateProduct(
  db: DatabaseExecutor,
  id: number,
  input: UpdateProductInput
): Promise<Product> {
  const validId = assertPositiveInteger(id, 'ID produk');
  const sets: string[] = [];
  const params: SQLiteParam[] = [];

  if (input.name !== undefined) {
    sets.push('name = ?');
    params.push(assertNonEmptyText(input.name, 'Nama produk'));
  }

  if (input.price !== undefined) {
    sets.push('price = ?');
    params.push(assertIntegerRupiah(input.price, 'Harga produk'));
  }

  if (input.category !== undefined) {
    sets.push('category = ?');
    params.push(assertNonEmptyText(input.category, 'Kategori'));
  }

  if (input.stock !== undefined) {
    sets.push('stock = ?');
    params.push(assertNonNegativeInteger(input.stock, 'Stok produk'));
  }

  if (input.isAvailable !== undefined) {
    sets.push('is_available = ?');
    params.push(input.isAvailable ? 1 : 0);
  }

  if (sets.length > 0) {
    params.push(validId);
    const result = await db.runAsync(
      `UPDATE products SET ${sets.join(', ')} WHERE id = ?`,
      params
    );
    if (result.changes === 0) {
      throw new Error('Produk tidak ditemukan.');
    }
  }

  const updated = await getProductById(db, validId);
  if (!updated) {
    throw new Error('Produk tidak ditemukan.');
  }
  return updated;
}

export async function setProductStock(
  db: DatabaseSession,
  id: number,
  stock: number
): Promise<Product> {
  const validId = assertPositiveInteger(id, 'ID produk');
  const validStock = assertNonNegativeInteger(stock, 'Stok produk');

  return runTransaction(db, async (tx) => {
    const result = await tx.runAsync('UPDATE products SET stock = ? WHERE id = ?', [
      validStock,
      validId,
    ]);
    if (result.changes === 0) {
      throw new Error('Produk tidak ditemukan.');
    }
    const updated = await getProductById(tx, validId);
    if (!updated) {
      throw new Error('Produk tidak ditemukan.');
    }
    return updated;
  });
}

export async function deleteProduct(db: DatabaseExecutor, id: number): Promise<boolean> {
  const validId = assertPositiveInteger(id, 'ID produk');
  const result = await db.runAsync('DELETE FROM products WHERE id = ?', [validId]);
  return result.changes > 0;
}
