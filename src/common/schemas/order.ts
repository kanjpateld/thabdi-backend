import { z } from 'zod';
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES, PAYMENT_TYPES } from '../enums';
import {
  dateOnlySchema,
  idSchema,
  mobileSchema,
  moneySchema,
  optionalText,
  positiveMoneySchema,
  quantitySchema,
} from './common';

export const orderItemInputSchema = z.object({
  productId: idSchema,
  quantity: quantitySchema,
});

const itemsSchema = z
  .array(orderItemInputSchema)
  .min(1, 'Add at least one item')
  .max(30, 'Too many items')
  .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, {
    message: 'Duplicate products in order',
  });

export const customerNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your name')
  .max(80, 'Name is too long')
  .regex(/^[\p{L}\p{M} .'-]+$/u, 'Name can contain letters and spaces only');

export const placeOrderSchema = z.object({
  idempotencyKey: z.string().uuid(),
  customerName: customerNameSchema,
  customerMobile: mobileSchema,
  customerNote: optionalText(300),
  items: itemsSchema,
  expectedTotal: moneySchema.optional(),
});
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const orderLookupSchema = z.object({
  orderNumber: z.string().trim().toUpperCase().min(5).max(30),
  mobile: mobileSchema,
});
export type OrderLookupInput = z.infer<typeof orderLookupSchema>;

export const orderTrackSchema = z.object({
  lookups: z.array(orderLookupSchema).max(20).default([]),
});

export const adminOrderCreateSchema = z.object({
  customerName: customerNameSchema,
  customerMobile: mobileSchema,
  items: itemsSchema,
  discountAmount: moneySchema.optional(),
  adminNote: optionalText(1000),
});
export type AdminOrderCreateInput = z.infer<typeof adminOrderCreateSchema>;

export const orderEditSchema = z.object({
  customerName: customerNameSchema.optional(),
  customerMobile: mobileSchema.optional(),
  items: itemsSchema,
  discountAmount: moneySchema.optional(),
  adminNote: optionalText(1000),
  note: optionalText(500),
});
export type OrderEditInput = z.infer<typeof orderEditSchema>;

export const orderStatusChangeSchema = z
  .object({
    status: z.enum(ORDER_STATUSES),
    note: optionalText(500),
    cancelReason: optionalText(300),
  })
  .refine((v) => v.status !== 'CANCELLED' || (v.cancelReason && v.cancelReason.length >= 3), {
    path: ['cancelReason'],
    message: 'Cancel reason is required',
  });
export type OrderStatusChangeInput = z.infer<typeof orderStatusChangeSchema>;

export const orderCancelSchema = z.object({ reason: z.string().trim().min(3, 'Reason is required').max(300) });

export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  sort: z.enum(['newest', 'oldest', 'amount_desc', 'amount_asc']).default('newest'),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

export const paymentCreateSchema = z.object({
  type: z.enum(PAYMENT_TYPES).default('PAYMENT'),
  amount: positiveMoneySchema,
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(100),
  note: optionalText(300),
});
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

export const markPaidSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(100),
});
export type MarkPaidInput = z.infer<typeof markPaidSchema>;
