import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../app';
import { sequelize } from '../db/sequelize';
import { seed } from '../db/seed';
import { env } from '../config/env';
import { Partner, Product, ProductCategory } from '../models';

export const app = createApp();

/** Wipe all data (keeps schema) and seed admin + settings + expense categories. */
export async function resetData() {
  await sequelize.query(`
    TRUNCATE partner_settlements, expense_shares, expenses, expense_categories, partners,
      payments, order_status_history, order_items, orders, order_counters,
      product_price_history, products, product_categories, shop_settings, admins
    RESTART IDENTITY CASCADE`);
  await seed({ withSamples: false });
}

export async function makeProduct(overrides: Record<string, unknown> = {}) {
  const [cat] = await ProductCategory.findOrCreate({ where: { name: 'Test Category' }, defaults: { name: 'Test Category' } });
  return Product.create({
    categoryId: cat.id,
    name: 'Garam Doodh',
    price: '60.00',
    unitType: 'GLASS',
    unitLabel: 'per glass',
    trackStock: true,
    stockQuantity: '50',
    ...overrides,
  } as never);
}

export async function makePartners(names: string[], joiningDate = '2026-01-01') {
  const out = [];
  for (const name of names) out.push(await Partner.create({ name, joiningDate, isActive: true }));
  return out;
}

export async function adminAgent() {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: env.SEED_ADMIN_USERNAME, password: env.SEED_ADMIN_PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export const xhr = { 'X-Requested-With': 'XMLHttpRequest' };

export const orderBody = (items: { productId: number; quantity: number }[], extra: Record<string, unknown> = {}) => ({
  idempotencyKey: crypto.randomUUID(),
  customerName: 'Rahul Patel',
  customerMobile: '9876543210',
  items,
  ...extra,
});

export const closeDb = () => sequelize.close();
