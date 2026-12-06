import { Router } from 'express';
import { z } from 'zod';
import {
  dateRangeQuerySchema,
  expenseCategorySchema,
  expenseListQuerySchema,
  expenseSchema,
  expenseUpdateSchema,
  idParamSchema,
  partnerSchema,
  partnerStatusSchema,
  partnerUpdateSchema,
  settlementSchema,
  splitPreviewSchema,
  voidSchema,
  dateOnlySchema,
} from '../../common';
import { body, params, query, validate } from '../../middlewares/validate';
import { adminId } from '../../middlewares/auth';
import { resolveRange } from '../../lib/time';
import * as svc from './service';

// ---------- partners ----------
export const partnerRoutes = Router();

const partnerListQuery = z.object({ status: z.enum(['active', 'inactive', 'all']).default('all') });
partnerRoutes.get('/', validate(partnerListQuery, 'query'), async (req, res) => {
  res.json({ data: await svc.listPartners(query(req, partnerListQuery).status) });
});
partnerRoutes.post('/', validate(partnerSchema), async (req, res) => {
  res.status(201).json({ data: await svc.createPartner(body(req, partnerSchema)) });
});
partnerRoutes.get('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  res.json({ data: await svc.getPartnerDetail(params(req, idParamSchema).id) });
});
partnerRoutes.put('/:id', validate(idParamSchema, 'params'), validate(partnerUpdateSchema), async (req, res) => {
  res.json({ data: await svc.updatePartner(params(req, idParamSchema).id, body(req, partnerUpdateSchema)) });
});
partnerRoutes.patch('/:id/status', validate(idParamSchema, 'params'), validate(partnerStatusSchema), async (req, res) => {
  res.json({ data: await svc.setPartnerStatus(params(req, idParamSchema).id, body(req, partnerStatusSchema).isActive) });
});

// ---------- expense categories ----------
export const expenseCategoryRoutes = Router();

expenseCategoryRoutes.get('/', async (_req, res) => {
  res.json({ data: await svc.listExpenseCategories() });
});
expenseCategoryRoutes.post('/', validate(expenseCategorySchema), async (req, res) => {
  res.status(201).json({ data: await svc.createExpenseCategory(body(req, expenseCategorySchema)) });
});
expenseCategoryRoutes.put('/:id', validate(idParamSchema, 'params'), validate(expenseCategorySchema.partial()), async (req, res) => {
  res.json({ data: await svc.updateExpenseCategory(params(req, idParamSchema).id, body(req, expenseCategorySchema.partial())) });
});
expenseCategoryRoutes.delete('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  await svc.deleteExpenseCategory(params(req, idParamSchema).id);
  res.status(204).end();
});

// ---------- expenses ----------
export const expenseRoutes = Router();

expenseRoutes.get('/', validate(expenseListQuerySchema, 'query'), async (req, res) => {
  const q = query(req, expenseListQuerySchema);
  res.json(await svc.listExpenses({ ...q, paidByPartnerId: q.paidBy }));
});
expenseRoutes.post('/preview-split', validate(splitPreviewSchema), async (req, res) => {
  res.json({ data: await svc.previewSplit(body(req, splitPreviewSchema)) });
});
expenseRoutes.post('/', validate(expenseSchema), async (req, res) => {
  res.status(201).json({ data: await svc.createExpense(body(req, expenseSchema), adminId(req)) });
});
expenseRoutes.get('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  res.json({ data: await svc.getExpense(params(req, idParamSchema).id) });
});
expenseRoutes.put('/:id', validate(idParamSchema, 'params'), validate(expenseUpdateSchema), async (req, res) => {
  res.json({ data: await svc.updateExpense(params(req, idParamSchema).id, body(req, expenseUpdateSchema)) });
});
expenseRoutes.post('/:id/void', validate(idParamSchema, 'params'), validate(voidSchema), async (req, res) => {
  res.json({ data: await svc.voidExpense(params(req, idParamSchema).id, body(req, voidSchema).reason) });
});

// ---------- settlements ----------
export const settlementRoutes = Router();

const settlementListQuery = z.object({
  partnerId: z.coerce.number().int().positive().optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  includeVoid: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
settlementRoutes.get('/', validate(settlementListQuery, 'query'), async (req, res) => {
  res.json({ data: await svc.listSettlements(query(req, settlementListQuery)) });
});
settlementRoutes.get('/suggestions', async (_req, res) => {
  res.json({ data: await svc.settlementSuggestions() });
});
settlementRoutes.post('/', validate(settlementSchema), async (req, res) => {
  res.status(201).json({ data: await svc.createSettlement(body(req, settlementSchema), adminId(req)) });
});
settlementRoutes.post('/:id/void', validate(idParamSchema, 'params'), validate(voidSchema), async (req, res) => {
  res.json({ data: await svc.voidSettlement(params(req, idParamSchema).id, body(req, voidSchema).reason) });
});

// ---------- partner finance dashboard ----------
export const partnerFinanceRoutes = Router();

partnerFinanceRoutes.get('/summary', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  res.json({ data: await svc.financeSummary(resolveRange(query(req, dateRangeQuerySchema), 'this_month')) });
});
partnerFinanceRoutes.get('/categories', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  res.json({ data: await svc.categoryBreakdown(resolveRange(query(req, dateRangeQuerySchema), 'this_month')) });
});
partnerFinanceRoutes.get('/trend', validate(dateRangeQuerySchema, 'query'), async (req, res) => {
  res.json({ data: await svc.expenseTrend(resolveRange(query(req, dateRangeQuerySchema), 'this_month')) });
});
