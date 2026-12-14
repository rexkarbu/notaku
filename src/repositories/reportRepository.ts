import type {
  ActiveOrderSummary,
  DailyReport,
  DailyRevenueBucket,
  DatabaseExecutor,
  DateRangeFilter,
  TopSellingProduct,
} from '../types/database';
import {
  getOperationalShift,
  getTodayLocalDate,
  toLocalDateKey,
} from '../utils/format';
import { listCashDeposits } from './cashDepositRepository';
import { listExpenses } from './expenseRepository';
import {
  getOpenKasbonSummary,
  listKasbonPaymentsInRange,
} from './kasbonRepository';
import { ORDER_SELECT, type OrderRow, mapOrder } from './orderRepository';

export interface ReportQueryOptions {
  useOperationalDay?: boolean;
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

export async function getDailyReport(
  db: DatabaseExecutor,
  range: DateRangeFilter,
  options?: ReportQueryOptions
): Promise<DailyReport> {
  const paidRows = await db.getAllAsync<OrderRow>(
    `${ORDER_SELECT}
     WHERE status = 'paid' AND paid_at >= ? AND paid_at < ?
     ORDER BY paid_at DESC, id DESC`,
    [range.startIso, range.endIso]
  );
  const topProductRows = await db.getAllAsync<TopProductRow>(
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
  );
  const unpaidRows = await db.getAllAsync<ActiveOrderSummaryRow>(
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
  );

  const paidOrders = paidRows.map(mapOrder);

  let totalRevenue = 0;
  let cashRevenue = 0;
  let cashTransactionCount = 0;
  let qrisRevenue = 0;
  let qrisTransactionCount = 0;
  const bucketMap = new Map<string, DailyRevenueBucket>();

  for (const order of paidOrders) {
    totalRevenue += order.total;
    const isQris = order.paymentMethod === 'qris';
    if (isQris) {
      qrisRevenue += order.total;
      qrisTransactionCount += 1;
    } else {
      cashRevenue += order.total;
      cashTransactionCount += 1;
    }

    const paidDate = new Date(order.paidAt ?? order.createdAt);
    if (!Number.isNaN(paidDate.getTime())) {
      const localParts = options?.useOperationalDay
        ? getOperationalShift(paidDate).date
        : getTodayLocalDate(paidDate);
      const dateKey = toLocalDateKey(localParts);
      const existing = bucketMap.get(dateKey);
      if (existing) {
        existing.revenue += order.total;
        existing.cashRevenue += isQris ? 0 : order.total;
        existing.qrisRevenue += isQris ? order.total : 0;
        existing.transactionCount += 1;
      } else {
        bucketMap.set(dateKey, {
          year: localParts.year,
          month: localParts.month,
          day: localParts.day,
          dateKey,
          revenue: order.total,
          cashRevenue: isQris ? 0 : order.total,
          qrisRevenue: isQris ? order.total : 0,
          transactionCount: 1,
        });
      }
    }
  }

  const dailyBreakdown = Array.from(bucketMap.values()).sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey)
  );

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

  const [expenses, cashDeposits, kasbonPayments, openKasbon] =
    await Promise.all([
      listExpenses(db, { range }),
      listCashDeposits(db, { range }),
      listKasbonPaymentsInRange(db, range),
      getOpenKasbonSummary(db),
    ]);
  let kasbonCashPaid = 0;
  let kasbonQrisPaid = 0;
  for (const payment of kasbonPayments) {
    if (payment.paymentMethod === 'qris') {
      kasbonQrisPaid += payment.amount;
    } else {
      kasbonCashPaid += payment.amount;
    }
  }
  const kasbonTotalPaid = kasbonCashPaid + kasbonQrisPaid;
  let totalExpenses = 0;
  let cashExpenses = 0;
  let qrisExpenses = 0;
  for (const expense of expenses) {
    totalExpenses += expense.amount;
    if (expense.source === 'qris') {
      qrisExpenses += expense.amount;
    } else {
      cashExpenses += expense.amount;
    }
  }
  let cashDepositsTotal = 0;
  let cashDepositsIn = 0;
  let cashDepositsOut = 0;
  let qrisDepositsTotal = 0;
  let qrisDepositsIn = 0;
  let qrisDepositsOut = 0;
  for (const deposit of cashDeposits) {
    const isOut = deposit.direction === 'out';
    if (deposit.source === 'qris') {
      if (isOut) {
        qrisDepositsOut += deposit.amount;
        qrisDepositsTotal -= deposit.amount;
      } else {
        qrisDepositsIn += deposit.amount;
        qrisDepositsTotal += deposit.amount;
      }
    } else if (isOut) {
      cashDepositsOut += deposit.amount;
      cashDepositsTotal -= deposit.amount;
    } else {
      cashDepositsIn += deposit.amount;
      cashDepositsTotal += deposit.amount;
    }
  }

  return {
    totalRevenue,
    cashRevenue,
    cashTransactionCount,
    qrisRevenue,
    qrisTransactionCount,
    paidTransactionCount: paidOrders.length,
    cashDepositsTotal,
    cashDepositsIn,
    cashDepositsOut,
    qrisDepositsTotal,
    qrisDepositsIn,
    qrisDepositsOut,
    totalExpenses,
    cashExpenses,
    qrisExpenses,
    kasbonCashPaid,
    kasbonQrisPaid,
    kasbonTotalPaid,
    openKasbonCount: openKasbon.count,
    openKasbonTotal: openKasbon.totalRemaining,
    netCashInDrawer:
      cashDepositsTotal + cashRevenue + kasbonCashPaid - cashExpenses,
    netQrisBalance:
      qrisDepositsTotal + qrisRevenue + kasbonQrisPaid - qrisExpenses,
    netTotal: totalRevenue + kasbonTotalPaid - totalExpenses,
    cashDeposits,
    expenses,
    kasbonPayments,
    topProducts,
    dailyBreakdown,
    paidOrders,
    unpaidOrders,
    unpaidTotal,
  };
}
