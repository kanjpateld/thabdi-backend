import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, adminAgent, closeDb, makeProduct, resetData, xhr } from './helpers';
import { env } from '../config/env';

beforeEach(resetData);
afterAll(closeDb);

describe('admin auth', () => {
  it('rejects wrong passwords with a generic message', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: env.SEED_ADMIN_USERNAME, password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid username or password');
  });

  it('sets an httpOnly cookie and protects /me', async () => {
    await request(app).get('/api/auth/me').expect(401);
    const agent = await adminAgent();
    const me = await agent.get('/api/auth/me');
    expect(me.body.data.username).toBe(env.SEED_ADMIN_USERNAME);
  });

  it('changing the password invalidates older sessions', async () => {
    const old = await adminAgent();
    await new Promise((r) => setTimeout(r, 2100)); // JWT iat has 1s resolution
    const current = await adminAgent();
    await current
      .put('/api/auth/password')
      .set(xhr)
      .send({ currentPassword: env.SEED_ADMIN_PASSWORD, newPassword: 'NewPass123' })
      .expect(200);
    await old.get('/api/auth/me').expect(401);
    await current.get('/api/auth/me').expect(200);
  });
});

describe('menu & price management', () => {
  it('shows only available products on the public menu', async () => {
    await makeProduct({ name: 'Visible' });
    await makeProduct({ name: 'Hidden', isAvailable: false });
    const res = await request(app).get('/api/public/menu');
    const names = res.body.data.categories.flatMap((c: { products: { name: string }[] }) => c.products.map((p) => p.name));
    expect(names).toEqual(['Visible']);
  });

  it('bulk price update previews then applies atomically with history', async () => {
    const a = await makeProduct({ name: 'A', price: '60.00' });
    await makeProduct({ name: 'B', price: '40.00' });
    const agent = await adminAgent();
    const body = { categoryId: a.categoryId, mode: 'increase_percent', value: '10', reason: 'Milk rate' };
    const preview = await agent.post('/api/admin/products/bulk-price/preview').set(xhr).send(body);
    expect(preview.body.data.map((r: { newPrice: string }) => r.newPrice)).toEqual(['66.00', '44.00']);

    const bad = await agent
      .post('/api/admin/products/bulk-price')
      .set(xhr)
      .send({ categoryId: a.categoryId, mode: 'decrease_amount', value: '50' });
    expect(bad.status).toBe(400);
    const unchanged = await request(app).get('/api/public/menu');
    expect(unchanged.body.data.categories[0].products.map((p: { price: string }) => p.price)).toEqual(['60.00', '40.00']);

    await agent.post('/api/admin/products/bulk-price').set(xhr).send(body).expect(200);
    const menu = await request(app).get('/api/public/menu');
    expect(menu.body.data.categories[0].products.map((p: { price: string }) => p.price)).toEqual(['66.00', '44.00']);
    const hist = await agent.get(`/api/admin/products/${a.id}/price-history`);
    expect(hist.body.data[0]).toMatchObject({ oldPrice: '60.00', newPrice: '66.00', reason: 'Milk rate' });
  });

  it('updating a product price via PUT also writes history', async () => {
    const p = await makeProduct();
    const agent = await adminAgent();
    await agent.put(`/api/admin/products/${p.id}`).set(xhr).send({ price: '62.50', priceChangeReason: 'adjust' }).expect(200);
    const hist = await agent.get(`/api/admin/products/${p.id}/price-history`);
    expect(hist.body.data[0]).toMatchObject({ oldPrice: '60.00', newPrice: '62.50', reason: 'adjust' });
  });
});
