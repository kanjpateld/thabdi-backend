import { QueryTypes } from 'sequelize';
import ExcelJS from 'exceljs';
import type {
  DailyReport,
  DailyReportRow,
  DashboardCharts,
  DateRange,
  OrderStatus,
  ProductSalesRow,
  SalesSummary,
} from '../../common';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../common';
import { sequelize } from '../../db/sequelize';
import { money, qtyPlain } from '../../lib/money';
import { listOrders } from '../orders/service';
import dayjs from 'dayjs';
import { TZ } from '../../lib/time';

/**
 * Metric definitions live in PROJECT_CONTEXT.md §6.7. In short:
 *  - Sales = non-cancelled orders' totals (by order business_date)
 *  - Completed sales = COMPLETED orders' totals
 *  - Collected = payments - refunds by payment business_date (cash basis, separate from revenue)
 *  - Pending payment = total - paid on non-cancelled orders in range
 */

const select = <T extends object>(sql: string, replacements: Record<string, unknown>) =>
  sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT });

export async function salesSummary(range: DateRange): Promise<SalesSummary> {
  const [o] = await select<{
    total_orders: number;
    pending: number;
    in_progress: number;
    completed: number;
    cancelled: number;
    sales: string;
    completed_sales: string;
    pending_payment: string;
    milk_litres: string;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE status <> 'CANCELLED')::int AS total_orders,
       COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::int AS in_progress,
       COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
       COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled,
       COALESCE(SUM(total_amount) FILTER (WHERE status <> 'CANCELLED'), 0)::text AS sales,
       COALESCE(SUM(total_amount) FILTER (WHERE status = 'COMPLETED'), 0)::text AS completed_sales,
       COALESCE(SUM(GREATEST(total_amount - amount_paid, 0)) FILTER (WHERE status <> 'CANCELLED'), 0)::text AS pending_payment,
       COALESCE(SUM(total_milk_litres) FILTER (WHERE status <> 'CANCELLED'), 0)::text AS milk_litres
     FROM orders WHERE business_date BETWEEN :from AND :to`,
    range,
  );
  const [items] = await select<{ items: string }>(
    `SELECT COALESCE(SUM(oi.quantity), 0)::text AS items
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status <> 'CANCELLED' AND o.business_date BETWEEN :from AND :to`,
    range,
  );
  const [pay] = await select<{ collected: string }>(
    `SELECT COALESCE(SUM(CASE WHEN type = 'PAYMENT' THEN amount ELSE -amount END), 0)::text AS collected
       FROM payments WHERE NOT is_void AND business_date BETWEEN :from AND :to`,
    range,
  );
  return {
    range,
    totalOrders: o.total_orders,
    pendingOrders: o.pending,
    inProgressOrders: o.in_progress,
    completedOrders: o.completed,
    cancelledOrders: o.cancelled,
    sales: money(o.sales),
    completedSales: money(o.completed_sales),
    collected: money(pay.collected),
    pendingPayment: money(o.pending_payment),
    milkLitres: qtyPlain(o.milk_litres),
    itemsSold: qtyPlain(items.items),
  };
}

export async function dailyReport(range: DateRange): Promise<DailyReport> {
  const rows = await select<{
    date: string;
    orders: number;
    cancelled: number;
    items: string;
    milk: string;
    sales: string;
    completed_sales: string;
    collected: string;
    pending: string;
  }>(
    `WITH days AS (
        SELECT d::date AS date FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') d
      ),
      o AS (
        SELECT business_date AS date,
               COUNT(*) FILTER (WHERE status <> 'CANCELLED') AS orders,
               COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
               SUM(total_milk_litres) FILTER (WHERE status <> 'CANCELLED') AS milk,
               SUM(total_amount) FILTER (WHERE status <> 'CANCELLED') AS sales,
               SUM(total_amount) FILTER (WHERE status = 'COMPLETED') AS completed_sales,
               SUM(GREATEST(total_amount - amount_paid, 0)) FILTER (WHERE status <> 'CANCELLED') AS pending
          FROM orders WHERE business_date BETWEEN :from AND :to GROUP BY business_date
      ),
      i AS (
        SELECT o.business_date AS date, SUM(oi.quantity) AS items
          FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.status <> 'CANCELLED' AND o.business_date BETWEEN :from AND :to GROUP BY o.business_date
      ),
      p AS (
        SELECT business_date AS date, SUM(CASE WHEN type = 'PAYMENT' THEN amount ELSE -amount END) AS collected
          FROM payments WHERE NOT is_void AND business_date BETWEEN :from AND :to GROUP BY business_date
      )
      SELECT to_char(days.date, 'YYYY-MM-DD') AS date,
             COALESCE(o.orders, 0)::int AS orders,
             COALESCE(o.cancelled, 0)::int AS cancelled,
             COALESCE(i.items, 0)::text AS items,
             COALESCE(o.milk, 0)::text AS milk,
             COALESCE(o.sales, 0)::text AS sales,
             COALESCE(o.completed_sales, 0)::text AS completed_sales,
             COALESCE(p.collected, 0)::text AS collected,
             COALESCE(o.pending, 0)::text AS pending
        FROM days
        LEFT JOIN o ON o.date = days.date
        LEFT JOIN i ON i.date = days.date
        LEFT JOIN p ON p.date = days.date
       ORDER BY days.date DESC`,
    range,
  );

  const mapped: DailyReportRow[] = rows.map((r) => ({
    date: r.date,
    orders: r.orders,
    cancelledOrders: r.cancelled,
    itemsSold: qtyPlain(r.items),
    milkLitres: qtyPlain(r.milk),
    sales: money(r.sales),
    completedSales: money(r.completed_sales),
    collected: money(r.collected),
    pendingPayment: money(r.pending),
  }));
  const s = await salesSummary(range);
  return {
    range,
    rows: mapped,
    totals: {
      orders: s.totalOrders,
      cancelledOrders: s.cancelledOrders,
      itemsSold: s.itemsSold,
      milkLitres: s.milkLitres,
      sales: s.sales,
      completedSales: s.completedSales,
      collected: s.collected,
      pendingPayment: s.pendingPayment,
    },
  };
}

export async function productSales(range: DateRange, limit?: number): Promise<ProductSalesRow[]> {
  const rows = await select<{
    product_id: number;
    product_name: string;
    orders: number;
    quantity: string;
    milk: string;
    revenue: string;
  }>(
    `SELECT oi.product_id,
            (ARRAY_AGG(oi.product_name ORDER BY o.placed_at DESC))[1] AS product_name,
            COUNT(DISTINCT o.id)::int AS orders,
            SUM(oi.quantity)::text AS quantity,
            SUM(oi.milk_litres)::text AS milk,
            SUM(oi.line_total)::text AS revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status <> 'CANCELLED' AND o.business_date BETWEEN :from AND :to
      GROUP BY oi.product_id
      ORDER BY SUM(oi.line_total) DESC
      ${limit ? 'LIMIT :limit' : ''}`,
    { ...range, limit },
  );
  return rows.map((r) => ({
    productId: r.product_id,
    productName: r.product_name,
    orders: r.orders,
    quantity: qtyPlain(r.quantity),
    milkLitres: qtyPlain(r.milk),
    revenue: money(r.revenue),
  }));
}

export async function dashboardCharts(range: DateRange): Promise<DashboardCharts> {
  // Charts need a meaningful window: for a single day show the last 7 days ending on it.
  const chartRange =
    range.from === range.to ? { from: dayjs(range.to).subtract(6, 'day').format('YYYY-MM-DD'), to: range.to } : range;
  const daily = await dailyReport(chartRange);
  const statusRows = await select<{ status: OrderStatus; count: number }>(
    `SELECT status, COUNT(*)::int AS count FROM orders WHERE business_date BETWEEN :from AND :to GROUP BY status`,
    range,
  );
  const statuses: OrderStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
  return {
    daily: daily.rows
      .slice()
      .reverse()
      .map((r) => ({ date: r.date, sales: Number(r.sales), collected: Number(r.collected), orders: r.orders })),
    statusSplit: statuses.map((s) => ({ status: s, count: statusRows.find((r) => r.status === s)?.count ?? 0 })),
    topProducts: await productSales(range, 5),
  };
}

export async function dayReport(date: string) {
  const range = { from: date, to: date };
  const [summary, orders, products] = await Promise.all([
    salesSummary(range),
    listOrders({ page: 1, pageSize: 200, from: date, to: date, sort: 'oldest' }),
    productSales(range),
  ]);
  return { date, summary, orders: orders.data, products };
}

// ---------- export ----------
export type ExportType = 'daily' | 'products' | 'orders';

async function exportRows(type: ExportType, range: DateRange): Promise<{ columns: { header: string; key: string; width?: number }[]; rows: object[] }> {
  if (type === 'daily') {
    const r = await dailyReport(range);
    return {
      columns: [
        { header: 'Date', key: 'date', width: 12 },
        { header: 'Orders', key: 'orders' },
        { header: 'Cancelled', key: 'cancelledOrders' },
        { header: 'Items Sold', key: 'itemsSold' },
        { header: 'Milk (L)', key: 'milkLitres' },
        { header: 'Sales (₹)', key: 'sales', width: 12 },
        { header: 'Completed Sales (₹)', key: 'completedSales', width: 18 },
        { header: 'Collected (₹)', key: 'collected', width: 14 },
        { header: 'Pending Payment (₹)', key: 'pendingPayment', width: 18 },
      ],
      rows: [...r.rows.slice().reverse(), { date: 'TOTAL', ...r.totals }],
    };
  }
  if (type === 'products') {
    const rows = await productSales(range);
    return {
      columns: [
        { header: 'Product', key: 'productName', width: 28 },
        { header: 'Orders', key: 'orders' },
        { header: 'Quantity', key: 'quantity' },
        { header: 'Milk (L)', key: 'milkLitres' },
        { header: 'Revenue (₹)', key: 'revenue', width: 14 },
      ],
      rows,
    };
  }
  const all: object[] = [];
  for (let page = 1; ; page++) {
    const res = await listOrders({ page, pageSize: 200, from: range.from, to: range.to, sort: 'oldest' });
    for (const o of res.data) {
      const d = dayjs(o.placedAt).tz(TZ);
      all.push({
        orderNumber: o.orderNumber,
        date: d.format('YYYY-MM-DD'),
        time: d.format('hh:mm A'),
        customerName: o.customerName,
        customerMobile: o.customerMobile,
        items: o.itemsSummary,
        totalQuantity: o.totalQuantity,
        totalAmount: o.totalAmount,
        amountPaid: o.amountPaid,
        status: ORDER_STATUS_LABELS[o.status],
        paymentStatus: PAYMENT_STATUS_LABELS[o.paymentStatus],
      });
    }
    if (page * 200 >= res.meta.total) break;
  }
  return {
    columns: [
      { header: 'Order No', key: 'orderNumber', width: 18 },
      { header: 'Date', key: 'date', width: 12 },
      { header: 'Time', key: 'time', width: 10 },
      { header: 'Customer', key: 'customerName', width: 20 },
      { header: 'Mobile', key: 'customerMobile', width: 12 },
      { header: 'Items', key: 'items', width: 40 },
      { header: 'Qty', key: 'totalQuantity' },
      { header: 'Total (₹)', key: 'totalAmount', width: 12 },
      { header: 'Paid (₹)', key: 'amountPaid', width: 12 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Payment', key: 'paymentStatus', width: 14 },
    ],
    rows: all,
  };
}

const NUMERIC_KEYS = new Set([
  'orders', 'cancelledOrders', 'itemsSold', 'milkLitres', 'sales', 'completedSales', 'collected',
  'pendingPayment', 'quantity', 'revenue', 'totalQuantity', 'totalAmount', 'amountPaid',
]);

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // prevent CSV/formula injection
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export async function buildExport(type: ExportType, range: DateRange, format: 'xlsx' | 'csv') {
  const { columns, rows } = await exportRows(type, range);
  const filename = `kathiyawadi-${type}-${range.from}_to_${range.to}.${format}`;

  if (format === 'csv') {
    const lines = [columns.map((c) => csvCell(c.header)).join(',')];
    for (const r of rows as Record<string, unknown>[]) lines.push(columns.map((c) => csvCell(r[c.key])).join(","));
    return { filename, contentType: 'text/csv; charset=utf-8', buffer: Buffer.from('﻿' + lines.join('\r\n'), 'utf8') };
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kathiyawadi Doodh Thabdi';
  const ws = wb.addWorksheet(type === 'daily' ? 'Daily Sales' : type === 'products' ? 'Product Sales' : 'Orders');
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 12 }));
  for (const r of rows as Record<string, unknown>[]) {
    const converted = Object.fromEntries(
      Object.entries(r).map(([k, v]) => [k, NUMERIC_KEYS.has(k) && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v]),
    );
    ws.addRow(converted);
  }
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFF9EE' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5D2A15' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    filename,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer,
  };
}
