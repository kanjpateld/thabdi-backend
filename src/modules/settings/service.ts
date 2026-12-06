import type { Transaction } from 'sequelize';
import type { PublicShop, SettingsUpdateInput, ShopSettings as ShopSettingsDto } from '../../common';
import { ShopSettings } from '../../models';
import { HttpError } from '../../lib/httpError';
import { deleteFile } from '../../lib/storage';

export async function getSettingsRow(t?: Transaction) {
  const row = await ShopSettings.findByPk(1, { transaction: t });
  if (!row) throw new HttpError(500, 'NOT_CONFIGURED', 'Shop settings missing. Run the database seeder.');
  return row;
}

export function toPublicShop(s: ShopSettings): PublicShop {
  return {
    shopName: s.shopName,
    shopNamePrefix: s.shopNamePrefix ?? null,
    tagline: s.tagline ?? null,
    taglineGu: s.taglineGu ?? null,
    promiseText: s.promiseText ?? null,
    promiseSubtext: s.promiseSubtext ?? null,
    highlights: s.highlights ?? [],
    trustLine: s.trustLine ?? null,
    logoUrl: s.logoUrl ?? null,
    contacts: s.contacts ?? [],
    address: s.address ?? null,
    addressGu: s.addressGu ?? null,
    mapUrl: s.mapUrl ?? null,
    currency: s.currency,
    currencySymbol: s.currencySymbol,
    orderingEnabled: s.orderingEnabled,
  };
}

export function toSettingsDto(s: ShopSettings): ShopSettingsDto {
  return {
    ...toPublicShop(s),
    timezone: s.timezone,
    orderPrefix: s.orderPrefix,
    publicOrderUrl: s.publicOrderUrl,
    defaultSplitType: s.defaultSplitType,
    logoPublicId: s.logoPublicId ?? null,
    updatedAt: s.updatedAt.toISOString(),
  };
}

export async function updateSettings(input: SettingsUpdateInput) {
  const row = await getSettingsRow();
  const oldLogo = row.logoPublicId;
  const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  await row.update(patch);
  if (input.logoPublicId !== undefined && oldLogo && oldLogo !== row.logoPublicId && !oldLogo.startsWith('local:brand/')) {
    await deleteFile(oldLogo);
  }
  return toSettingsDto(row);
}
