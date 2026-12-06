import { z } from 'zod';
import { DATE_PRESETS } from '../enums';

/** Money as a decimal string with up to 2 decimals. Accepts numbers or strings. */
export const moneySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,7}(\.\d{1,2})?$/.test(v), { message: 'Enter a valid amount (max 2 decimals)' });

export const positiveMoneySchema = moneySchema.refine((v) => Number(v) > 0, { message: 'Amount must be greater than 0' });

/** Quantity with up to 3 decimals. */
export const quantitySchema = z.coerce
  .number({ invalid_type_error: 'Enter a valid quantity' })
  .positive('Quantity must be greater than 0')
  .max(10000, 'Quantity is too large')
  .refine((v) => Number.isFinite(v) && Math.round(v * 1000) === v * 1000, { message: 'Max 3 decimals' });

export const mobileSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number');

export const optionalMobileSchema = z
  .union([mobileSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid date' });

export const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((v) => (v ? v : null));

export const idSchema = z.coerce.number().int().positive();
export const idParamSchema = z.object({ id: idSchema });

export const dateRangeQuerySchema = z.object({
  preset: z.enum(DATE_PRESETS).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});
export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

export const voidSchema = z.object({ reason: z.string().trim().min(3, 'Reason is required').max(300) });
