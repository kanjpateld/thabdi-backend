import { z } from 'zod';
import { BULK_PRICE_MODES, UNIT_TYPES } from '../enums';
import { idSchema, moneySchema, optionalText } from './common';

const optionalQty = z
  .union([z.coerce.number().min(0).max(100000), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' || v === undefined || v === null ? null : v));

export const productSchema = z.object({
  categoryId: idSchema,
  name: z.string().trim().min(2, 'Name is required').max(120),
  nameGu: optionalText(120),
  description: optionalText(1000),
  isFeatured: z.boolean().default(false),
  imageUrl: optionalText(500),
  imagePublicId: optionalText(255),
  price: moneySchema,
  priceChangeReason: optionalText(200),
  unitType: z.enum(UNIT_TYPES),
  unitLabel: z.string().trim().min(1, 'Unit label is required').max(40),
  litresPerUnit: optionalQty,
  qtyStep: z.coerce.number().positive().max(1000).default(1),
  minQty: z.coerce.number().positive().max(1000).default(1),
  maxQty: optionalQty,
  trackStock: z.boolean().default(true),
  stockQuantity: z.coerce.number().min(0).max(1000000).default(0),
  lowStockThreshold: optionalQty,
  isAvailable: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(100000).default(0),
});
export type ProductInput = z.infer<typeof productSchema>;
export const productUpdateSchema = productSchema.partial();

export const priceChangeSchema = z.object({
  price: moneySchema,
  reason: optionalText(200),
});
export type PriceChangeInput = z.infer<typeof priceChangeSchema>;

export const bulkPriceSchema = z
  .object({
    productIds: z.array(idSchema).max(500).optional(),
    categoryId: idSchema.optional(),
    mode: z.enum(BULK_PRICE_MODES),
    value: moneySchema,
    reason: optionalText(200),
  })
  .refine((v) => (v.productIds && v.productIds.length > 0) || v.categoryId, {
    message: 'Select products or a category',
    path: ['productIds'],
  })
  .refine((v) => !v.mode.endsWith('percent') || Number(v.value) <= 500, {
    message: 'Percentage is too large',
    path: ['value'],
  });
export type BulkPriceInput = z.infer<typeof bulkPriceSchema>;

export const stockUpdateSchema = z.object({
  mode: z.enum(['set', 'add', 'subtract']),
  quantity: z.coerce.number().min(0).max(1000000),
});

export const availabilitySchema = z.object({ isAvailable: z.boolean() });
export const reorderSchema = z.object({ ids: z.array(idSchema).min(1).max(1000) });

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80),
  sortOrder: z.coerce.number().int().min(0).max(100000).default(0),
  isActive: z.boolean().default(true),
});
export type CategoryInput = z.infer<typeof categorySchema>;
