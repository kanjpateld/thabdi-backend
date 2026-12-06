import { z } from 'zod';
import { PAYMENT_METHODS, SPLIT_TYPES } from '../enums';
import { dateOnlySchema, idSchema, optionalMobileSchema, optionalText, positiveMoneySchema } from './common';

export const partnerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(100),
  mobile: optionalMobileSchema,
  joiningDate: dateOnlySchema,
  isActive: z.boolean().default(true),
  notes: optionalText(1000),
});
export type PartnerInput = z.infer<typeof partnerSchema>;
export const partnerUpdateSchema = partnerSchema.partial();
export const partnerStatusSchema = z.object({ isActive: z.boolean() });

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(100000).default(0),
});
export type ExpenseCategoryInput = z.infer<typeof expenseCategorySchema>;

const splitFields = {
  splitType: z.enum(SPLIT_TYPES),
  partnerIds: z.array(idSchema).max(100).optional(),
};

const selectedNeedsPartners = (v: { splitType?: string; partnerIds?: number[] }) =>
  v.splitType !== 'SELECTED' || (v.partnerIds && v.partnerIds.length > 0);

export const expenseSchema = z
  .object({
    title: z.string().trim().min(2, 'Title is required').max(150),
    amount: positiveMoneySchema,
    paidByPartnerId: idSchema,
    categoryId: idSchema,
    expenseDate: dateOnlySchema,
    description: optionalText(2000),
    receiptUrl: optionalText(500),
    receiptPublicId: optionalText(255),
    ...splitFields,
  })
  .refine(selectedNeedsPartners, { path: ['partnerIds'], message: 'Select at least one partner' });
export type ExpenseInput = z.infer<typeof expenseSchema>;

export const expenseUpdateSchema = z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
    amount: positiveMoneySchema.optional(),
    paidByPartnerId: idSchema.optional(),
    categoryId: idSchema.optional(),
    expenseDate: dateOnlySchema.optional(),
    description: optionalText(2000),
    receiptUrl: optionalText(500),
    receiptPublicId: optionalText(255),
    splitType: z.enum(SPLIT_TYPES).optional(),
    partnerIds: z.array(idSchema).max(100).optional(),
  })
  .refine(selectedNeedsPartners, { path: ['partnerIds'], message: 'Select at least one partner' });
export type ExpenseUpdateInput = z.infer<typeof expenseUpdateSchema>;

export const splitPreviewSchema = z
  .object({
    amount: positiveMoneySchema,
    expenseDate: dateOnlySchema,
    paidByPartnerId: idSchema.optional(),
    ...splitFields,
  })
  .refine(selectedNeedsPartners, { path: ['partnerIds'], message: 'Select at least one partner' });
export type SplitPreviewInput = z.infer<typeof splitPreviewSchema>;

export const expenseListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  search: z.string().trim().max(100).optional(),
  categoryId: idSchema.optional(),
  paidBy: idSchema.optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  includeVoid: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const settlementSchema = z
  .object({
    fromPartnerId: idSchema,
    toPartnerId: idSchema,
    amount: positiveMoneySchema,
    settlementDate: dateOnlySchema,
    paymentMethod: z.enum(PAYMENT_METHODS),
    notes: optionalText(500),
  })
  .refine((v) => v.fromPartnerId !== v.toPartnerId, {
    path: ['toPartnerId'],
    message: 'From and To partner must be different',
  });
export type SettlementInput = z.infer<typeof settlementSchema>;
