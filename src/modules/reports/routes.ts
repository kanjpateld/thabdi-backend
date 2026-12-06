import { Router } from 'express';
import { z } from 'zod';
import { dateOnlySchema, dateRangeQuerySchema } from '../../common';
import { params, query, validate } from '../../middlewares/validate';
import { resolveRange } from '../../lib/time';
import * as svc from './service';
import { listOrders } from '../orders/service';

export const dashboardRoutes = Router();

dashboardRoutes.get('/summary', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  res.json({ data: await svc.salesSummary(resolveRange(query(req, dateRangeQuerySchema))) });
});

dashboardRoutes.get('/charts', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  res.json({ data: await svc.dashboardCharts(resolveRange(query(req, dateRangeQuerySchema))) });
});

dashboardRoutes.get('/recent-orders', async (_req, res) => {
  const r = await listOrders({ page: 1, pageSize: 10, sort: 'newest' });
  res.json({ data: r.data });
});

export const reportRoutes = Router();

reportRoutes.get('/daily', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  res.json({ data: await svc.dailyReport(resolveRange(query(req, dateRangeQuerySchema), 'last_7_days')) });
});

reportRoutes.get('/products', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  const range = resolveRange(query(req, dateRangeQuerySchema), 'last_7_days');
  res.json({ data: { range, rows: await svc.productSales(range) } });
});

const dayParams = z.object({ date: dateOnlySchema });
reportRoutes.get('/day/:date', validate(dayParams, 'params'), async (req, res) => {
  res.json({ data: await svc.dayReport(params(req, dayParams).date) });
});

const exportQuery = dateRangeQuerySchema.extend({
  type: z.enum(['daily', 'products', 'orders']).default('daily'),
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
});
reportRoutes.get('/export', validate(exportQuery, 'query'), async (req, res) => {
  const q = query(req, exportQuery);
  const file = await svc.buildExport(q.type, resolveRange(q, 'last_7_days'), q.format);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file.buffer);
});
