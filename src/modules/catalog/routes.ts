import { Router } from 'express';
import { z } from 'zod';
import {
  availabilitySchema,
  bulkPriceSchema,
  categorySchema,
  idParamSchema,
  priceChangeSchema,
  productSchema,
  productUpdateSchema,
  reorderSchema,
  stockUpdateSchema,
} from '../../common';
import { body, params, query, validate } from '../../middlewares/validate';
import { adminId } from '../../middlewares/auth';
import * as svc from './service';

export const productRoutes = Router();

const listQuery = z.object({
  search: z.string().trim().max(100).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  available: z.enum(['true', 'false']).optional(),
});

productRoutes.get('/', validate(listQuery, 'query'), async (req, res) => {
  const data = await svc.listProducts(query(req, listQuery));
  res.json({ data, meta: { page: 1, pageSize: data.length, total: data.length } });
});

productRoutes.post('/', validate(productSchema), async (req, res) => {
  res.status(201).json({ data: await svc.createProduct(body(req, productSchema), adminId(req)) });
});

productRoutes.post('/bulk-price/preview', validate(bulkPriceSchema), async (req, res) => {
  res.json({ data: await svc.bulkPricePreview(body(req, bulkPriceSchema)) });
});

productRoutes.post('/bulk-price', validate(bulkPriceSchema), async (req, res) => {
  res.json({ data: await svc.bulkPriceApply(body(req, bulkPriceSchema), adminId(req)) });
});

productRoutes.patch('/reorder', validate(reorderSchema), async (req, res) => {
  await svc.reorderProducts(body(req, reorderSchema).ids);
  res.json({ data: { ok: true } });
});

productRoutes.get('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  res.json({ data: svc.toAdminProduct(await svc.getProduct(params(req, idParamSchema).id)) });
});

productRoutes.put('/:id', validate(idParamSchema, 'params'), validate(productUpdateSchema), async (req, res) => {
  res.json({ data: await svc.updateProduct(params(req, idParamSchema).id, body(req, productUpdateSchema), adminId(req)) });
});

productRoutes.patch('/:id/price', validate(idParamSchema, 'params'), validate(priceChangeSchema), async (req, res) => {
  const b = body(req, priceChangeSchema);
  res.json({ data: await svc.changePrice(params(req, idParamSchema).id, b.price, b.reason, adminId(req)) });
});

productRoutes.get('/:id/price-history', validate(idParamSchema, 'params'), async (req, res) => {
  res.json({ data: await svc.priceHistory(params(req, idParamSchema).id) });
});

productRoutes.patch('/:id/availability', validate(idParamSchema, 'params'), validate(availabilitySchema), async (req, res) => {
  res.json({ data: await svc.setAvailability(params(req, idParamSchema).id, body(req, availabilitySchema).isAvailable) });
});

productRoutes.patch('/:id/stock', validate(idParamSchema, 'params'), validate(stockUpdateSchema), async (req, res) => {
  const b = body(req, stockUpdateSchema);
  res.json({ data: await svc.updateStock(params(req, idParamSchema).id, b.mode, b.quantity) });
});

productRoutes.delete('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  await svc.deleteProduct(params(req, idParamSchema).id);
  res.status(204).end();
});

export const categoryRoutes = Router();

categoryRoutes.get('/', async (_req, res) => {
  res.json({ data: await svc.listCategories() });
});
categoryRoutes.post('/', validate(categorySchema), async (req, res) => {
  res.status(201).json({ data: await svc.createCategory(body(req, categorySchema)) });
});
categoryRoutes.put('/:id', validate(idParamSchema, 'params'), validate(categorySchema.partial()), async (req, res) => {
  res.json({ data: await svc.updateCategory(params(req, idParamSchema).id, body(req, categorySchema.partial())) });
});
categoryRoutes.delete('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  await svc.deleteCategory(params(req, idParamSchema).id);
  res.status(204).end();
});
