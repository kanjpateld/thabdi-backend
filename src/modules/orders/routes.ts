import { Router } from 'express';
import {
  adminOrderCreateSchema,
  idParamSchema,
  markPaidSchema,
  orderCancelSchema,
  orderEditSchema,
  orderListQuerySchema,
  orderStatusChangeSchema,
  paymentCreateSchema,
  voidSchema,
} from '../../common';
import { body, params, query, validate } from '../../middlewares/validate';
import { adminId } from '../../middlewares/auth';
import * as svc from './service';

export const orderRoutes = Router();

orderRoutes.get('/', validate(orderListQuerySchema, 'query'), async (req, res) => {
  res.json(await svc.listOrders(query(req, orderListQuerySchema)));
});

orderRoutes.post('/', validate(adminOrderCreateSchema), async (req, res) => {
  res.status(201).json({ data: await svc.createAdminOrder(body(req, adminOrderCreateSchema), adminId(req)) });
});

orderRoutes.get('/:id', validate(idParamSchema, 'params'), async (req, res) => {
  res.json({ data: await svc.getOrderDetail(params(req, idParamSchema).id) });
});

orderRoutes.put('/:id', validate(idParamSchema, 'params'), validate(orderEditSchema), async (req, res) => {
  res.json({ data: await svc.editOrder(params(req, idParamSchema).id, body(req, orderEditSchema), adminId(req)) });
});

orderRoutes.patch('/:id/status', validate(idParamSchema, 'params'), validate(orderStatusChangeSchema), async (req, res) => {
  res.json({ data: await svc.changeStatus(params(req, idParamSchema).id, body(req, orderStatusChangeSchema), adminId(req)) });
});

orderRoutes.post('/:id/cancel', validate(idParamSchema, 'params'), validate(orderCancelSchema), async (req, res) => {
  const { reason } = body(req, orderCancelSchema);
  res.json({
    data: await svc.changeStatus(params(req, idParamSchema).id, { status: 'CANCELLED', cancelReason: reason, note: null }, adminId(req)),
  });
});

orderRoutes.get('/:id/history', validate(idParamSchema, 'params'), async (req, res) => {
  res.json({ data: await svc.getOrderHistory(params(req, idParamSchema).id) });
});

orderRoutes.post('/:id/payments', validate(idParamSchema, 'params'), validate(paymentCreateSchema), async (req, res) => {
  res.status(201).json({ data: await svc.addPayment(params(req, idParamSchema).id, body(req, paymentCreateSchema), adminId(req)) });
});

orderRoutes.post('/:id/mark-paid', validate(idParamSchema, 'params'), validate(markPaidSchema), async (req, res) => {
  res.json({ data: await svc.markPaid(params(req, idParamSchema).id, body(req, markPaidSchema), adminId(req)) });
});

export const paymentRoutes = Router();

paymentRoutes.post('/:id/void', validate(idParamSchema, 'params'), validate(voidSchema), async (req, res) => {
  res.json({ data: await svc.voidPayment(params(req, idParamSchema).id, body(req, voidSchema).reason, adminId(req)) });
});
