import type { DailyReport, DailyRevenueBucket } from '../types/database';
import {
  formatDateTimeId,
  formatPaymentMethodLabel,
  formatRupiah,
} from './format';

export interface ShiftKasExportSummary {
  openingCash: number;
  closingCash: number | null;
  nonCashSales?: number;
  shiftSales?: number;
  depositAmount: number;
  expectedCash: number;
}

export interface ReportExportMeta {
  warkopName: string;
  periodLabel: string;
  subtitle?: string;
  exportedAt?: string;
  dailyRows?: DailyRevenueBucket[];
  shiftKasSummary?: ShiftKasExportSummary | null;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(escapeCsvCell).join(',');
}

function escapeHtml(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildReportExportFilename(
  periodLabel: string,
  extension: 'pdf' | 'csv',
  now = new Date()
): string {
  const slug = periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const base = slug.length > 0 ? slug : `${y}${m}${d}`;
  return `notaku-laporan-${base}.${extension}`;
}

export function formatReportCsv(
  report: DailyReport,
  meta: ReportExportMeta
): string {
  const exportedAt = meta.exportedAt ?? new Date().toISOString();
  const lines: string[] = [];

  lines.push(csvRow(['RINGKASAN LAPORAN']));
  lines.push(csvRow(['Warkop', meta.warkopName]));
  lines.push(csvRow(['Periode', meta.periodLabel]));
  if (meta.subtitle) {
    lines.push(csvRow(['Rentang', meta.subtitle]));
  }
  lines.push(csvRow(['Diekspor pada', formatDateTimeId(exportedAt)]));
  if (meta.shiftKasSummary) {
    const kas = meta.shiftKasSummary;
    const nonCashSales = kas.nonCashSales ?? report.qrisRevenue;
    const shiftSales = kas.shiftSales ?? report.totalRevenue;
    const cashChange =
      kas.closingCash !== null ? kas.closingCash - kas.openingCash : '';
    lines.push('');
    lines.push(csvRow(['1. KAS DAN TRANSAKSI']));
    lines.push(csvRow(['Kas awal', kas.openingCash]));
    lines.push(
      csvRow(['Kas akhir', kas.closingCash !== null ? kas.closingCash : ''])
    );
    lines.push(csvRow(['Transaksi non-tunai', nonCashSales]));
    lines.push(csvRow(['Penjualan shift', shiftSales]));
    lines.push(csvRow(['Selisih kas', cashChange]));
    lines.push(
      csvRow([
        'Jumlah Setoran',
        kas.depositAmount > 0 ? kas.depositAmount : '',
      ])
    );
    lines.push('');
  }
  lines.push(csvRow(['Total Penjualan (Lunas)', report.totalRevenue]));
  lines.push(csvRow(['Tunai Masuk (Lunas)', report.cashRevenue]));
  lines.push(csvRow(['Transaksi Tunai', report.cashTransactionCount]));
  lines.push(csvRow(['QRIS Masuk (Lunas)', report.qrisRevenue]));
  lines.push(csvRow(['Transaksi QRIS', report.qrisTransactionCount]));
  lines.push(csvRow(['Total Transaksi Lunas', report.paidTransactionCount]));
  lines.push(csvRow(['Pelunasan Kasbon (Tunai)', report.kasbonCashPaid]));
  lines.push(csvRow(['Pelunasan Kasbon (QRIS)', report.kasbonQrisPaid]));
  lines.push(csvRow(['Piutang Kasbon Aktif', report.openKasbonTotal]));
  lines.push(csvRow(['Penyesuaian Saldo Laci', report.cashDepositsTotal]));
  lines.push(csvRow(['Penyesuaian Saldo QRIS', report.qrisDepositsTotal]));
  lines.push(csvRow(['Belanja dari Laci Tunai', report.cashExpenses]));
  lines.push(csvRow(['Belanja dari QRIS', report.qrisExpenses]));
  lines.push(csvRow(['Total Belanja', report.totalExpenses]));
  lines.push(csvRow(['Saldo Laci Tunai Akhir', report.netCashInDrawer]));
  lines.push(csvRow(['Saldo QRIS / Rekening Akhir', report.netQrisBalance]));
  lines.push(csvRow(['Omzet Dikurangi Belanja', report.netTotal]));

  const dailyRows = meta.dailyRows ?? report.dailyBreakdown;
  if (dailyRows.length > 0) {
    lines.push('');
    lines.push(csvRow(['RINCIAN PER HARI']));
    lines.push(csvRow(['Tanggal', 'Transaksi', 'Tunai', 'QRIS', 'Total Omzet']));
    for (const row of dailyRows) {
      lines.push(
        csvRow([
          row.dateKey,
          row.transactionCount,
          row.cashRevenue,
          row.qrisRevenue,
          row.revenue,
        ])
      );
    }
  }

  lines.push('');
  lines.push(csvRow(['PRODUK TERLARIS']));
  lines.push(csvRow(['Peringkat', 'Produk', 'Jumlah Terjual', 'Total Pendapatan']));
  report.topProducts.forEach((product, idx) => {
    lines.push(
      csvRow([idx + 1, product.productName, product.quantitySold, product.revenue])
    );
  });

  lines.push('');
  lines.push(csvRow(['PENYESUAIAN SALDO KASIR']));
  lines.push(csvRow(['Waktu', 'Arah', 'Sumber', 'Keterangan', 'Nominal', 'Catatan']));
  for (const deposit of report.cashDeposits) {
    lines.push(
      csvRow([
        formatDateTimeId(deposit.createdAt),
        deposit.direction === 'out' ? 'Kurangi (-)' : 'Tambah (+)',
        deposit.source === 'qris' ? 'QRIS' : 'Laci Tunai',
        deposit.title,
        deposit.direction === 'out' ? -deposit.amount : deposit.amount,
        deposit.note ?? '',
      ])
    );
  }

  lines.push('');
  lines.push(csvRow(['KAS KELUAR & BELANJA']));
  lines.push(csvRow(['Waktu', 'Kategori', 'Sumber', 'Keperluan', 'Nominal', 'Catatan']));
  for (const expense of report.expenses) {
    lines.push(
      csvRow([
        formatDateTimeId(expense.createdAt),
        expense.category,
        expense.source === 'qris' ? 'QRIS' : 'Laci Tunai',
        expense.title,
        expense.amount,
        expense.note ?? '',
      ])
    );
  }

  lines.push('');
  lines.push(csvRow(['TRANSAKSI LUNAS']));
  lines.push(
    csvRow(['No Nota', 'Waktu Lunas', 'Pesanan', 'Metode', 'Total', 'Catatan', 'Status'])
  );
  for (const order of report.paidOrders) {
    lines.push(
      csvRow([
        order.id,
        formatDateTimeId(order.paidAt ?? order.createdAt),
        order.tableNumber !== null
          ? `Meja ${order.tableNumber}`
          : `Bawa Pulang #${order.id}`,
        formatPaymentMethodLabel(order.paymentMethod),
        order.total,
        order.note ?? '',
        order.updatedAt ? 'Diedit' : 'Normal',
      ])
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function formatReportPdfHtml(
  report: DailyReport,
  meta: ReportExportMeta
): string {
  const exportedAt = meta.exportedAt ?? new Date().toISOString();
  const dailyRows = meta.dailyRows ?? report.dailyBreakdown;

  const dailySection =
    dailyRows.length > 0
      ? `
        <h2>Rincian Per Hari</h2>
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th class="num">Transaksi</th>
              <th class="num">Tunai</th>
              <th class="num">QRIS</th>
              <th class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            ${dailyRows
              .map(
                (row) => `
              <tr>
                <td>${escapeHtml(row.dateKey)}</td>
                <td class="num">${row.transactionCount}</td>
                <td class="num">${escapeHtml(formatRupiah(row.cashRevenue))}</td>
                <td class="num">${escapeHtml(formatRupiah(row.qrisRevenue))}</td>
                <td class="num"><strong>${escapeHtml(formatRupiah(row.revenue))}</strong></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const productsRows =
    report.topProducts.length > 0
      ? report.topProducts
          .map(
            (product, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeHtml(product.productName)}</td>
            <td class="num">${product.quantitySold}</td>
            <td class="num">${escapeHtml(formatRupiah(product.revenue))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="empty">Belum ada produk terjual di periode ini.</td></tr>`;

  const depositRows =
    report.cashDeposits.length > 0
      ? report.cashDeposits
          .map((deposit) => {
            const isOut = deposit.direction === 'out';
            const cls = isOut ? 'neg' : 'pos';
            const sign = isOut ? '-' : '+';
            return `
          <tr>
            <td>${escapeHtml(formatDateTimeId(deposit.createdAt))}</td>
            <td>${escapeHtml(deposit.title)}${deposit.note ? ` <span class="muted">(${escapeHtml(deposit.note)})</span>` : ''}</td>
            <td>${deposit.source === 'qris' ? 'QRIS' : 'Laci Tunai'}</td>
            <td class="num ${cls}">${sign}${escapeHtml(formatRupiah(deposit.amount))}</td>
          </tr>`;
          })
          .join('')
      : `<tr><td colspan="4" class="empty">Tidak ada perubahan saldo kasir di periode ini.</td></tr>`;

  const expenseRows =
    report.expenses.length > 0
      ? report.expenses
          .map(
            (expense) => `
          <tr>
            <td>${escapeHtml(formatDateTimeId(expense.createdAt))}</td>
            <td>${escapeHtml(expense.title)}${expense.note ? ` <span class="muted">(${escapeHtml(expense.note)})</span>` : ''}</td>
            <td>${escapeHtml(expense.category)}</td>
            <td>${expense.source === 'qris' ? 'QRIS' : 'Laci Tunai'}</td>
            <td class="num neg">-${escapeHtml(formatRupiah(expense.amount))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="5" class="empty">Tidak ada pengeluaran di periode ini.</td></tr>`;

  const orderRows =
    report.paidOrders.length > 0
      ? report.paidOrders
          .map(
            (order) => `
          <tr>
            <td>#${order.id}</td>
            <td>${escapeHtml(formatDateTimeId(order.paidAt ?? order.createdAt))}</td>
            <td>${escapeHtml(
              order.tableNumber !== null
                ? `Meja ${order.tableNumber}`
                : 'Bawa Pulang'
            )}${order.updatedAt ? ' <span class="badge">Diedit</span>' : ''}</td>
            <td>${escapeHtml(formatPaymentMethodLabel(order.paymentMethod))}</td>
            <td class="num">${escapeHtml(formatRupiah(order.total))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="5" class="empty">Belum ada transaksi lunas di periode ini.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan NotaKu - ${escapeHtml(meta.periodLabel)}</title>
  <style>
    @page { margin: 16mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #17222D;
      font-size: 12px;
      line-height: 1.45;
      margin: 0;
    }
    .header {
      border-bottom: 2px solid #1B3A5C;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .brand {
      font-size: 18px;
      font-weight: 800;
      color: #1B3A5C;
      margin: 0 0 4px 0;
    }
    .meta {
      color: #5F6B76;
      font-size: 11px;
      margin: 2px 0;
    }
    .kpi-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 8px;
      margin: 0 -8px 14px -8px;
    }
    .kpi-card {
      display: table-cell;
      border: 1px solid #D5DBE0;
      border-radius: 8px;
      padding: 10px 12px;
      background: #F9FAFB;
      vertical-align: top;
    }
    .kpi-label {
      font-size: 11px;
      color: #5F6B76;
      margin-bottom: 4px;
    }
    .kpi-value {
      font-size: 16px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: #17222D;
    }
    h2 {
      font-size: 14px;
      color: #1B3A5C;
      margin: 18px 0 8px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    th, td {
      border-bottom: 1px solid #D5DBE0;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #F3F5F6;
      color: #1B3A5C;
      font-weight: 700;
      font-size: 11px;
    }
    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .pos { color: #1F7A4D; font-weight: 700; }
    .neg { color: #B3392F; font-weight: 700; }
    .muted { color: #5F6B76; }
    .empty { color: #5F6B76; text-align: center; padding: 10px; }
    .badge {
      display: inline-block;
      background: #E8A91D;
      color: #17222D;
      font-size: 10px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .total-row td {
      font-weight: 700;
      background: #F3F5F6;
    }
    .kas-title {
      font-size: 13px;
      font-weight: 800;
      color: #B46A00;
      margin: 14px 0 6px 0;
      letter-spacing: 0.3px;
    }
    .kas-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    .kas-table th {
      background: #1B3A5C;
      color: #FFFFFF;
      border: 1px solid #1B3A5C;
      padding: 7px 8px;
      font-size: 11px;
    }
    .kas-table td {
      border: 1px solid #8A96A3;
      padding: 7px 8px;
      font-size: 12px;
      background: #FFFFFF;
    }
    .deposit-label {
      color: #B3392F;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="header">
    <p class="brand">${escapeHtml(meta.warkopName)} - Laporan Penjualan</p>
    <p class="meta">Periode: <strong>${escapeHtml(meta.periodLabel)}</strong>${meta.subtitle ? ` (${escapeHtml(meta.subtitle)})` : ''}</p>
    <p class="meta">Dicetak: ${escapeHtml(formatDateTimeId(exportedAt))}</p>
  </div>

  ${
    meta.shiftKasSummary
      ? (() => {
          const kas = meta.shiftKasSummary;
          const nonCashSales = kas.nonCashSales ?? report.qrisRevenue;
          const shiftSales = kas.shiftSales ?? report.totalRevenue;
          const cashChange =
            kas.closingCash !== null ? kas.closingCash - kas.openingCash : null;
          const cashChangeLabel =
            cashChange === null
              ? '-'
              : cashChange < 0
                ? `-${formatRupiah(Math.abs(cashChange))}`
                : formatRupiah(cashChange);
          return `
  <h2 class="kas-title">1. KAS DAN TRANSAKSI</h2>
  <table class="kas-table">
    <thead>
      <tr>
        <th>Keterangan</th>
        <th class="num">Jumlah</th>
        <th>Keterangan</th>
        <th class="num">Jumlah</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Kas awal</td>
        <td class="num"><strong>${escapeHtml(formatRupiah(kas.openingCash))}</strong></td>
        <td>Penjualan shift</td>
        <td class="num"><strong>${escapeHtml(formatRupiah(shiftSales))}</strong></td>
      </tr>
      <tr>
        <td>Kas akhir</td>
        <td class="num"><strong>${kas.closingCash !== null ? escapeHtml(formatRupiah(kas.closingCash)) : 'Belum diisi'}</strong></td>
        <td>Selisih kas</td>
        <td class="num"><strong>${escapeHtml(cashChangeLabel)}</strong></td>
      </tr>
      <tr>
        <td>Transaksi non-tunai</td>
        <td class="num"><strong>${escapeHtml(formatRupiah(nonCashSales))}</strong></td>
        <td class="deposit-label">Jumlah Setoran</td>
        <td class="num deposit-label">${kas.depositAmount > 0 ? escapeHtml(formatRupiah(kas.depositAmount)) : '-'}</td>
      </tr>
    </tbody>
  </table>`;
        })()
      : ''
  }

  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Total Penjualan (Lunas)</div>
      <div class="kpi-value">${escapeHtml(formatRupiah(report.totalRevenue))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Tunai (${report.cashTransactionCount} transaksi)</div>
      <div class="kpi-value pos">${escapeHtml(formatRupiah(report.cashRevenue))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">QRIS (${report.qrisTransactionCount} transaksi)</div>
      <div class="kpi-value">${escapeHtml(formatRupiah(report.qrisRevenue))}</div>
    </div>
  </div>

  <h2>Saldo Kasir &amp; Kas Keluar</h2>
  <table>
    <tbody>
      <tr>
        <td>Penyesuaian saldo laci (modal / ambil)</td>
        <td class="num ${report.cashDepositsTotal < 0 ? 'neg' : 'pos'}">${report.cashDepositsTotal < 0 ? '-' : '+'}${escapeHtml(formatRupiah(Math.abs(report.cashDepositsTotal)))}</td>
      </tr>
      <tr>
        <td>Tunai masuk dari penjualan</td>
        <td class="num pos">+${escapeHtml(formatRupiah(report.cashRevenue))}</td>
      </tr>
      ${
        report.kasbonCashPaid > 0
          ? `<tr><td>Pelunasan kasbon (Tunai)</td><td class="num pos">+${escapeHtml(formatRupiah(report.kasbonCashPaid))}</td></tr>`
          : ''
      }
      <tr>
        <td>Belanja dari laci tunai</td>
        <td class="num neg">-${escapeHtml(formatRupiah(report.cashExpenses))}</td>
      </tr>
      <tr class="total-row">
        <td>Saldo Laci Tunai Akhir</td>
        <td class="num ${report.netCashInDrawer < 0 ? 'neg' : 'pos'}">${escapeHtml(formatRupiah(report.netCashInDrawer))}</td>
      </tr>
      <tr class="total-row">
        <td>Saldo QRIS / Rekening Akhir</td>
        <td class="num ${report.netQrisBalance < 0 ? 'neg' : ''}">${escapeHtml(formatRupiah(report.netQrisBalance))}</td>
      </tr>
      <tr>
        <td>Omzet dikurangi semua belanja</td>
        <td class="num"><strong>${escapeHtml(formatRupiah(report.netTotal))}</strong></td>
      </tr>
    </tbody>
  </table>

  ${dailySection}

  <h2>Produk Terlaris</h2>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Produk</th>
        <th class="num">Terjual</th>
        <th class="num">Pendapatan</th>
      </tr>
    </thead>
    <tbody>${productsRows}</tbody>
  </table>

  <h2>Penyesuaian Saldo Kasir</h2>
  <table>
    <thead>
      <tr>
        <th>Waktu</th>
        <th>Keterangan</th>
        <th>Saldo</th>
        <th class="num">Nominal</th>
      </tr>
    </thead>
    <tbody>${depositRows}</tbody>
  </table>

  <h2>Kas Keluar &amp; Belanja</h2>
  <table>
    <thead>
      <tr>
        <th>Waktu</th>
        <th>Keperluan</th>
        <th>Kategori</th>
        <th>Sumber</th>
        <th class="num">Nominal</th>
      </tr>
    </thead>
    <tbody>${expenseRows}</tbody>
  </table>

  <h2>Transaksi Lunas (${report.paidOrders.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Nota</th>
        <th>Waktu</th>
        <th>Pesanan</th>
        <th>Metode</th>
        <th class="num">Total</th>
      </tr>
    </thead>
    <tbody>${orderRows}</tbody>
  </table>
</body>
</html>`;
}
