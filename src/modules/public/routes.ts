import { Router } from 'express';
import { orderLookupSchema, orderTrackSchema, placeOrderSchema } from '../../common';
import { body, validate } from '../../middlewares/validate';
import { lookupLimiter, placeOrderLimiter } from '../../middlewares/rateLimiters';
import { getPublicMenu } from '../catalog/service';
import { getSettingsRow, toPublicShop } from '../settings/service';
import * as orders from '../orders/service';

export const publicRoutes = Router();

publicRoutes.get('/shop', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ data: toPublicShop(await getSettingsRow()) });
});

publicRoutes.get('/menu', async (_req, res) => {
  // Short cache so price changes reach customers quickly (PROJECT_CONTEXT §6.10).
  res.set('Cache-Control', 'public, max-age=15');
  res.json({ data: await getPublicMenu() });
});

publicRoutes.post('/orders', placeOrderLimiter, validate(placeOrderSchema), async (req, res) => {
  const result = await orders.placeCustomerOrder(body(req, placeOrderSchema), req.get('X-Device-Token'));
  res.status(result.duplicate ? 200 : 201).json({ data: result });
});

publicRoutes.get('/orders/mine', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ data: await orders.ordersForDevice(req.get('X-Device-Token')) });
});

publicRoutes.post('/orders/lookup', lookupLimiter, validate(orderLookupSchema), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ data: await orders.lookupOrder(body(req, orderLookupSchema)) });
});

publicRoutes.post('/orders/track', validate(orderTrackSchema), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ data: await orders.trackOrders(body(req, orderTrackSchema).lookups, req.get('X-Device-Token')) });
});
