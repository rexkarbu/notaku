export type SQLiteParam = string | number | boolean | null;

export interface SQLiteRunResult {
  lastInsertRowId: number;
  changes: number;
}

export interface DatabaseExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SQLiteParam[]): Promise<SQLiteRunResult>;
  runAsync(source: string): Promise<SQLiteRunResult>;
  getFirstAsync<T>(source: string, params: SQLiteParam[]): Promise<T | null>;
  getFirstAsync<T>(source: string): Promise<T | null>;
  getAllAsync<T>(source: string, params: SQLiteParam[]): Promise<T[]>;
  getAllAsync<T>(source: string): Promise<T[]>;
}

export interface DatabaseSession extends DatabaseExecutor {
  isInTransactionAsync(): Promise<boolean>;
  withExclusiveTransactionAsync?(task: (txn: DatabaseExecutor) => Promise<void>): Promise<void>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export type OrderStatus = 'active' | 'paid' | 'cancelled';

export type PaymentMethod = 'cash' | 'qris';

export const LOW_STOCK_THRESHOLD = 5;
export const DEFAULT_STARTER_STOCK = 20;

export interface Product {
  id: number;
  name: string;
  price: number;
  category: string;
  stock: number;
  isAvailable: boolean;
}

export interface FrequentProduct extends Product {
  totalOrdered: number;
}

export interface CreateProductInput {
  name: string;
  price: number;
  category: string;
  stock?: number;
  isAvailable?: boolean;
}

export interface UpdateProductInput {
  name?: string;
  price?: number;
  category?: string;
  stock?: number;
  isAvailable?: boolean;
}

export interface ProductFilter {
  category?: string;
  onlyAvailable?: boolean;
  lowStockOnly?: boolean;
  search?: string;
}

export interface Order {
  id: number;
  tableNumber: number | null;
  note: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  createdAt: string;
  paidAt: string | null;
  updatedAt: string | null;
  total: number;
  cashReceived: number | null;
  changeAmount: number | null;
}

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number | null;
  productName: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderWithItems extends Order {
  items: OrderItem[];
}

export interface ActiveOrderSummary {
  orderId: number;
  tableNumber: number | null;
  note: string | null;
  total: number;
  itemCount: number;
  createdAt: string;
}

export interface CreateOrderInput {
  tableNumber: number | null;
  note?: string | null;
  createdAt?: string;
}

export interface OrderFilter {
  status?: OrderStatus;
  tableNumber?: number | null;
  paidFrom?: string;
  paidTo?: string;
  createdFrom?: string;
  createdTo?: string;
}

export interface PayOrderInput {
  cashReceived?: number;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
}

export interface SplitBillSelection {
  orderItemId: number;
  quantity: number;
}

export interface PaySplitBillInput {
  items: SplitBillSelection[];
  cashReceived?: number;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
}

export interface PaySplitBillResult {
  paidOrder: OrderWithItems;
  remainingOrder: OrderWithItems | null;
}

export interface UpdatePaidOrderItemInput {
  productId: number | null;
  productName: string;
  unitPrice: number;
  quantity: number;
}

export interface UpdatePaidOrderInput {
  tableNumber: number | null;
  note?: string | null;
  paymentMethod: PaymentMethod;
  cashReceived?: number;
  items: UpdatePaidOrderItemInput[];
  updatedAt?: string;
}

export interface DateRangeFilter {
  startIso: string;
  endIso: string;
}

export interface TopSellingProduct {
  productName: string;
  quantitySold: number;
  revenue: number;
}

export type ReportShift = 'morning' | 'night';

export type ReportPeriodMode = 'shift' | 'weekly' | 'monthly';

export interface DailyRevenueBucket {
  year: number;
  month: number;
  day: number;
  dateKey: string;
  revenue: number;
  cashRevenue: number;
  qrisRevenue: number;
  transactionCount: number;
}

export type ExpenseSource = 'cash' | 'qris';

export interface Expense {
  id: number;
  title: string;
  category: string;
  amount: number;
  source: ExpenseSource;
  note: string | null;
  createdAt: string;
}

export interface CreateExpenseInput {
  title: string;
  category: string;
  amount: number;
  source?: ExpenseSource;
  note?: string | null;
  createdAt?: string;
}

export interface UpdateExpenseInput {
  title?: string;
  category?: string;
  amount?: number;
  source?: ExpenseSource;
  note?: string | null;
  createdAt?: string;
}

export interface ExpenseFilter {
  category?: string;
  source?: ExpenseSource;
  range?: DateRangeFilter;
  search?: string;
}

export type CashDepositDirection = 'in' | 'out';

export interface CashDeposit {
  id: number;
  title: string;
  amount: number;
  direction: CashDepositDirection;
  source: ExpenseSource;
  note: string | null;
  createdAt: string;
}

export interface CreateCashDepositInput {
  title: string;
  amount: number;
  direction?: CashDepositDirection;
  source?: ExpenseSource;
  note?: string | null;
  createdAt?: string;
}

export interface UpdateCashDepositInput {
  title?: string;
  amount?: number;
  direction?: CashDepositDirection;
  source?: ExpenseSource;
  note?: string | null;
  createdAt?: string;
}

export interface CashDepositFilter {
  direction?: CashDepositDirection;
  source?: ExpenseSource;
  range?: DateRangeFilter;
  search?: string;
}

export interface DailyReport {
  totalRevenue: number;
  cashRevenue: number;
  cashTransactionCount: number;
  qrisRevenue: number;
  qrisTransactionCount: number;
  paidTransactionCount: number;
  cashDepositsTotal: number;
  cashDepositsIn: number;
  cashDepositsOut: number;
  qrisDepositsTotal: number;
  qrisDepositsIn: number;
  qrisDepositsOut: number;
  totalExpenses: number;
  cashExpenses: number;
  qrisExpenses: number;
  kasbonCashPaid: number;
  kasbonQrisPaid: number;
  kasbonTotalPaid: number;
  openKasbonCount: number;
  openKasbonTotal: number;
  netCashInDrawer: number;
  netQrisBalance: number;
  netTotal: number;
  cashDeposits: CashDeposit[];
  expenses: Expense[];
  kasbonPayments: KasbonPaymentEntry[];
  topProducts: TopSellingProduct[];
  dailyBreakdown: DailyRevenueBucket[];
  paidOrders: Order[];
  unpaidOrders: ActiveOrderSummary[];
  unpaidTotal: number;
}

export interface EquipmentItem {
  id: number;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  note: string | null;
  updatedAt: string;
}

export interface EquipmentLog {
  id: number;
  equipmentId: number;
  delta: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
}

export interface EquipmentLogEntry extends EquipmentLog {
  equipmentName: string;
  unit: string;
}

export interface CreateEquipmentInput {
  name: string;
  category: string;
  unit?: string;
  quantity?: number;
  minQuantity?: number;
  note?: string | null;
  updatedAt?: string;
}

export interface UpdateEquipmentInput {
  name?: string;
  category?: string;
  unit?: string;
  minQuantity?: number;
  note?: string | null;
  updatedAt?: string;
}

export interface EquipmentFilter {
  category?: string;
  search?: string;
  lowStockOnly?: boolean;
}

export interface AdjustEquipmentInput {
  delta: number;
  note?: string | null;
  createdAt?: string;
}

export function isEquipmentLowStock(
  item: Pick<EquipmentItem, 'quantity' | 'minQuantity'>
): boolean {
  return item.minQuantity > 0 && item.quantity <= item.minQuantity;
}

export interface CashCountBreakdown {
  n100000: number;
  n50000: number;
  n20000: number;
  n10000: number;
  n5000: number;
  n2000: number;
  n1000: number;
  coinsAmount: number;
}

export interface ShiftClosing {
  id: number;
  shiftDate: string;
  shift: ReportShift;
  openingCash: number;
  expectedCash: number;
  physicalCash: number;
  difference: number;
  nonCashAmount: number | null;
  depositAmount: number;
  breakdown: CashCountBreakdown;
  cashierName: string | null;
  note: string | null;
  closedAt: string;
}

export interface SaveShiftClosingInput {
  shiftDate: string;
  shift: ReportShift;
  openingCash?: number;
  expectedCash: number;
  physicalCash?: number;
  nonCashAmount?: number | null;
  depositAmount?: number;
  breakdown: CashCountBreakdown;
  cashierName?: string | null;
  note?: string | null;
  closedAt?: string;
}

export type KasbonStatus = 'open' | 'paid';

export interface Kasbon {
  id: number;
  orderId: number | null;
  customerName: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: KasbonStatus;
  itemsSummary: string | null;
  note: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface KasbonPayment {
  id: number;
  kasbonId: number;
  amount: number;
  paymentMethod: PaymentMethod;
  note: string | null;
  paidAt: string;
}

export interface KasbonPaymentEntry extends KasbonPayment {
  customerName: string;
}

export interface CreateKasbonInput {
  customerName: string;
  totalAmount: number;
  itemsSummary?: string | null;
  note?: string | null;
  createdAt?: string;
}

export interface CreateKasbonFromOrderInput {
  customerName: string;
  note?: string | null;
  createdAt?: string;
}

export interface PayKasbonInput {
  amount: number;
  paymentMethod: PaymentMethod;
  note?: string | null;
  paidAt?: string;
}

export interface KasbonFilter {
  status?: KasbonStatus;
  search?: string;
}
