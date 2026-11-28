import type {
  ActiveOrderSummary,
  DailyReport,
  DatabaseExecutor,
  DateRangeFilter,
  Order,
  OrderStatus,
  TopSellingProduct,
} from '../types/database';

interface OrderRow {
  id: number;
  table_number: number | null;
  note: string | null;
  status: OrderStatus;
  created_at: string;
  paid_at: string | null;
  total: number;
  cash_received: number | null;
  change_amount: number | null;
}

interface TopProductRow {
  product_name: string;
  quantity_sold: number;
  revenue: number;
}

interface ActiveOrderSummaryRow {
  order_id: number;
  table_number: number | null;
  note: string | null;
  total: number;
  item_count: number;
  created_at: string;
}

function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    tableNumber: row.table_number,
    note: row.note,
    status: row.status,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    total: row.total,
    cashReceived: row.cash_received,
    changeAmount: row.change_amount,
  };
}

export async function getDailyReport(
  db: DatabaseExecutor,
  range: DateRangeFilter
): Promise<DailyReport> {
  const [paidRows, topProductRows, unpaidRows] = await Promise.all([
    db.getAllAsync<OrderRow>(
      `SELECT id, table_number, note, status, created_at, paid_at, total, cash_received, change_amount
       FROM orders
       WHERE status = 'paid' AND paid_at >= ? AND paid_at < ?
       ORDER BY paid_at DESC, id DESC`,
      [range.startIso, range.endIso]
    ),
    db.getAllAsync<TopProductRow>(
      `SELECT
         oi.product_name AS product_name,
         CAST(COALESCE(SUM(oi.quantity), 0) AS INTEGER) AS quantity_sold,
         CAST(COALESCE(SUM(oi.unit_price * oi.quantity), 0) AS INTEGER) AS revenue
       FROM order_items oi
       INNER JOIN orders o ON o.id = oi.order_id
       WHERE o.status = 'paid' AND o.paid_at >= ? AND o.paid_at < ?
       GROUP BY oi.product_name
       ORDER BY quantity_sold DESC, revenue DESC, oi.product_name ASC`,
      [range.startIso, range.endIso]
    ),
    db.getAllAsync<ActiveOrderSummaryRow>(
      `SELECT
         o.id AS order_id,
         o.table_number,
         o.note,
         o.total,
         CAST(COALESCE(SUM(oi.quantity), 0) AS INTEGER) AS item_count,
         o.created_at
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.status = 'active' AND o.created_at >= ? AND o.created_at < ?
       GROUP BY o.id
       ORDER BY o.created_at DESC, o.id DESC`,
      [range.startIso, range.endIso]
    ),
  ]);

  const paidOrders = paidRows.map(mapOrder);
  const totalRevenue = paidOrders.reduce((sum, order) => sum + order.total, 0);

  const topProducts: TopSellingProduct[] = topProductRows.map((row) => ({
    productName: row.product_name,
    quantitySold: row.quantity_sold,
    revenue: row.revenue,
  }));

  const unpaidOrders: ActiveOrderSummary[] = unpaidRows.map((row) => ({
    orderId: row.order_id,
    tableNumber: row.table_number,
    note: row.note,
    total: row.total,
    itemCount: row.item_count,
    createdAt: row.created_at,
  }));

  const unpaidTotal = unpaidOrders.reduce((sum, order) => sum + order.total, 0);

  return {
    totalRevenue,
    paidTransactionCount: paidOrders.length,
    topProducts,
    paidOrders,
    unpaidOrders,
    unpaidTotal,
  };
}
