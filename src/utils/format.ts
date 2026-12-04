import type {
  DateRangeFilter,
  OrderWithItems,
  PaymentMethod,
  ReportShift,
} from '../types/database';

export interface LocalDateParts {
  year: number;
  month: number;
  day: number;
}

export const SHIFT_MORNING_START_HOUR = 7;
export const SHIFT_NIGHT_START_HOUR = 19;

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const MONTH_LONG_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const WEEKDAY_SHORT_ID = [
  'Min',
  'Sen',
  'Sel',
  'Rab',
  'Kam',
  'Jum',
  'Sab',
] as const;

export function getTodayLocalDate(now = new Date()): LocalDateParts {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

export function shiftLocalDate(
  date: LocalDateParts,
  deltaDays: number
): LocalDateParts {
  const shifted = new Date(date.year, date.month - 1, date.day + deltaDays);
  return getTodayLocalDate(shifted);
}

export function isSameLocalDate(a: LocalDateParts, b: LocalDateParts): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function compareLocalDate(a: LocalDateParts, b: LocalDateParts): number {
  if (a.year !== b.year) {
    return a.year - b.year;
  }
  if (a.month !== b.month) {
    return a.month - b.month;
  }
  return a.day - b.day;
}

export function getLocalDayUtcRange(date: LocalDateParts): DateRangeFilter {
  const start = new Date(date.year, date.month - 1, date.day, 0, 0, 0, 0);
  const end = new Date(date.year, date.month - 1, date.day + 1, 0, 0, 0, 0);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

export function getOperationalShift(now = new Date()): {
  date: LocalDateParts;
  shift: ReportShift;
} {
  const hour = now.getHours();
  const calendarToday = getTodayLocalDate(now);
  if (hour >= SHIFT_MORNING_START_HOUR && hour < SHIFT_NIGHT_START_HOUR) {
    return { date: calendarToday, shift: 'morning' };
  }
  if (hour >= SHIFT_NIGHT_START_HOUR) {
    return { date: calendarToday, shift: 'night' };
  }
  return { date: shiftLocalDate(calendarToday, -1), shift: 'night' };
}

export function getPreviousShift(
  date: LocalDateParts,
  shift: ReportShift
): { date: LocalDateParts; shift: ReportShift } {
  if (shift === 'night') {
    return { date, shift: 'morning' };
  }
  return { date: shiftLocalDate(date, -1), shift: 'night' };
}

export function getShiftUtcRange(
  date: LocalDateParts,
  shift: ReportShift
): DateRangeFilter {
  if (shift === 'morning') {
    const start = new Date(
      date.year,
      date.month - 1,
      date.day,
      SHIFT_MORNING_START_HOUR,
      0,
      0,
      0
    );
    const end = new Date(
      date.year,
      date.month - 1,
      date.day,
      SHIFT_NIGHT_START_HOUR,
      0,
      0,
      0
    );
    return {
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    };
  }

  const nextDate = shiftLocalDate(date, 1);
  const start = new Date(
    date.year,
    date.month - 1,
    date.day,
    SHIFT_NIGHT_START_HOUR,
    0,
    0,
    0
  );
  const end = new Date(
    nextDate.year,
    nextDate.month - 1,
    nextDate.day,
    SHIFT_MORNING_START_HOUR,
    0,
    0,
    0
  );
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

export function getLastNDaysLocalRange(
  anchorDate: LocalDateParts,
  days: number,
  dayStartHour = 0
): {
  startDate: LocalDateParts;
  endDate: LocalDateParts;
  range: DateRangeFilter;
} {
  const safeDays = Math.max(1, Math.trunc(days));
  const startDate = shiftLocalDate(anchorDate, -(safeDays - 1));
  const afterEndDate = shiftLocalDate(anchorDate, 1);
  const start = new Date(
    startDate.year,
    startDate.month - 1,
    startDate.day,
    dayStartHour,
    0,
    0,
    0
  );
  const end = new Date(
    afterEndDate.year,
    afterEndDate.month - 1,
    afterEndDate.day,
    dayStartHour,
    0,
    0,
    0
  );
  return {
    startDate,
    endDate: anchorDate,
    range: {
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    },
  };
}

export function getLocalMonthUtcRange(
  year: number,
  month: number,
  dayStartHour = 0
): {
  startDate: LocalDateParts;
  endDate: LocalDateParts;
  range: DateRangeFilter;
} {
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDate: LocalDateParts = { year, month, day: 1 };
  const endDate: LocalDateParts = { year, month, day: daysInMonth };
  const start = new Date(year, month - 1, 1, dayStartHour, 0, 0, 0);
  const end = new Date(year, month, 1, dayStartHour, 0, 0, 0);
  return {
    startDate,
    endDate,
    range: {
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    },
  };
}

export function toLocalDateKey(date: LocalDateParts): string {
  const monthStr = String(date.month).padStart(2, '0');
  const dayStr = String(date.day).padStart(2, '0');
  return `${date.year}-${monthStr}-${dayStr}`;
}

export function formatLocalDateShort(date: LocalDateParts): string {
  const monthLabel = MONTH_SHORT_ID[date.month - 1] ?? '';
  return `${date.day} ${monthLabel} ${date.year}`;
}

export function formatShiftLabel(shift: ReportShift): string {
  return shift === 'morning' ? 'Shift Pagi' : 'Shift Malam';
}

export function formatShiftWindow(
  date: LocalDateParts,
  shift: ReportShift
): string {
  const startMonth = MONTH_SHORT_ID[date.month - 1] ?? '';
  if (shift === 'morning') {
    return `${date.day} ${startMonth}, 07:00 - 19:00`;
  }
  const nextDate = shiftLocalDate(date, 1);
  const endMonth = MONTH_SHORT_ID[nextDate.month - 1] ?? '';
  return `${date.day} ${startMonth} 19:00 - ${nextDate.day} ${endMonth} 07:00`;
}

export function formatLocalDateWithWeekday(date: LocalDateParts): string {
  const jsDate = new Date(date.year, date.month - 1, date.day);
  const weekdayLabel = WEEKDAY_SHORT_ID[jsDate.getDay()] ?? '';
  const monthLabel = MONTH_SHORT_ID[date.month - 1] ?? '';
  return `${weekdayLabel}, ${date.day} ${monthLabel}`;
}

export function formatDateRangeShort(
  start: LocalDateParts,
  end: LocalDateParts
): string {
  const startMonth = MONTH_SHORT_ID[start.month - 1] ?? '';
  const endMonth = MONTH_SHORT_ID[end.month - 1] ?? '';
  if (start.year === end.year && start.month === end.month) {
    return `${start.day} - ${end.day} ${endMonth} ${end.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${startMonth} - ${end.day} ${endMonth} ${end.year}`;
  }
  return `${formatLocalDateShort(start)} - ${formatLocalDateShort(end)}`;
}

export function formatMonthYearId(year: number, month: number): string {
  const monthLabel = MONTH_LONG_ID[month - 1] ?? '';
  return `${monthLabel} ${year}`;
}

export function formatRupiah(amount: number): string {
  if (!Number.isFinite(amount)) {
    return 'Rp 0';
  }
  const value = Math.trunc(amount);
  const sign = value < 0 ? '-' : '';
  const digits = Math.abs(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp ${digits}`;
}

export function formatThousands(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '0';
  }
  const value = Math.max(0, Math.trunc(amount));
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseRupiahInput(raw: string): number | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0) {
    return null;
  }
  const parsed = Number(digits);
  if (!Number.isSafeInteger(parsed)) {
    return null;
  }
  return parsed;
}

export function formatTimeHHmm(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatDateTimeId(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  return `${day}/${month}/${year} ${formatTimeHHmm(isoString)}`;
}

export function formatPaymentMethodLabel(
  method: PaymentMethod | null | undefined
): string {
  return method === 'qris' ? 'QRIS' : 'Tunai';
}

export function formatReceiptText(
  order: OrderWithItems,
  warkopName: string
): string {
  const divider = '--------------------------------';
  const targetLabel =
    order.tableNumber !== null ? `Meja ${order.tableNumber}` : 'Bawa Pulang';
  const methodLabel = formatPaymentMethodLabel(order.paymentMethod);
  const timestamp = formatDateTimeId(order.paidAt ?? order.createdAt);

  const lines: string[] = [
    warkopName,
    divider,
    `Tanggal : ${timestamp}`,
    `Pesanan : ${targetLabel}`,
    `Metode  : ${methodLabel}`,
  ];

  if (order.note) {
    lines.push(`Catatan : ${order.note}`);
  }
  if (order.updatedAt) {
    lines.push(`Status  : Diedit (${formatDateTimeId(order.updatedAt)})`);
  }

  lines.push(divider);

  for (const item of order.items) {
    lines.push(item.productName);
    if (item.unitPrice === 0) {
      lines.push(`  ${item.quantity} x Gratis = Rp 0`);
    } else {
      const subtotal = formatRupiah(item.unitPrice * item.quantity);
      lines.push(`  ${item.quantity} x ${formatRupiah(item.unitPrice)} = ${subtotal}`);
    }
  }

  lines.push(divider);
  lines.push(`Total     : ${formatRupiah(order.total)}`);
  if (order.paymentMethod === 'qris') {
    lines.push(`Bayar     : ${formatRupiah(order.cashReceived ?? order.total)} (QRIS)`);
  } else {
    lines.push(`Tunai     : ${formatRupiah(order.cashReceived ?? 0)}`);
    lines.push(`Kembalian : ${formatRupiah(order.changeAmount ?? 0)}`);
  }
  lines.push(divider);
  lines.push('Terima kasih sudah mampir!');

  return lines.join('\n');
}
