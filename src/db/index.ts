export { getDatabase } from './client';
export {
  DATABASE_NAME,
  MAX_TABLE_NUMBER,
  MIGRATIONS,
  MIN_TABLE_NUMBER,
  migrateDatabase,
  runTransaction,
  type Migration,
} from './migrations';
export { SAMPLE_PRODUCTS, seedSampleProducts } from './seed';
