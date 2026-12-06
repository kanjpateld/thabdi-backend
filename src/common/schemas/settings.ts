import { z } from 'zod';
import { SPLIT_TYPES } from '../enums';
import { mobileSchema, optionalText } from './common';

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  phone: mobileSchema,
});

export const settingsUpdateSchema = z.object({
  shopName: z.string().trim().min(2).max(120).optional(),
  shopNamePrefix: optionalText(60),
  tagline: optionalText(200),
  taglineGu: optionalText(200),
  promiseText: optionalText(200),
  promiseSubtext: optionalText(200),
  highlights: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  trustLine: optionalText(200),
  logoUrl: optionalText(500),
  logoPublicId: optionalText(255),
  contacts: z.array(contactSchema).max(5).optional(),
  address: optionalText(500),
  addressGu: optionalText(500),
  mapUrl: z
    .union([z.string().trim().url().max(500), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null)),
  orderingEnabled: z.boolean().optional(),
  orderPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,10}$/, '2-10 letters')
    .optional(),
  publicOrderUrl: z.string().trim().url('Enter a valid URL').max(300).optional(),
  defaultSplitType: z.enum(SPLIT_TYPES).optional(),
});
export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;
