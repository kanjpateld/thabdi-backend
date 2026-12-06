import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, adminAgent, closeDb, makeProduct, orderBody, resetData, xhr } from './helpers';
import { Order, OrderItem, Product } from '../models';
import { ShopSettings } from '../models';

beforeEach(resetData);
afterAll(closeDb);

const place = (body: object, deviceToken?: string) => {
  const r = request(app).post('/api/public/orders').send(body);
  return deviceToken ? r.set('X-Device-Token', deviceToken) : r;
};

describe('placing orders (customer, no login)', () => {
  it('creates a PENDING order with server totals, server time and a unique order number', async () => {
    const p = await makeProduct();
    const before = Date.now();
    const res = await place(orderBody([{ productId: p.id, quantity: 2 }], { placedAt: '2001-01-01T00:00:00Z', expectedTotal: '120.00' }));
    expect(res.status).toBe(201);
    const o = res.body.data.order;
    expect(o.orderNumber).toMatch(/^ORD-\d{8}-001$/);
    expect(o.totalAmount).toBe('120.00');
    expect(o.status).toBe('PENDING');
    expect(o.paymentStatus).toBe('UNPAID');
    expect(o.customerMobileMasked).toBe('98XXXXX210');
    // client-sent time is ignored
    expect(new Date(o.placedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(res.body.data.deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // stock decremented
    expect((await Product.findByPk(p.id))!.stockQuantity).toBe('48.000');
  });

  it('ignores client prices and rejects a stale cart with PRICE_CHANGED', async () => {
    const p = await makeProduct({ price: '65.00' });
    const res = await place(orderBody([{ productId: p.id, quantity: 1 }], { expectedTotal: '60.00' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PRICE_CHANGED');
    expect(res.body.error.details.prices[0].price).toBe('65.00');
    expect(await Order.count()).toBe(0);
  });

  it('is idempotent: the same submission twice creates one order', async () => {
    const p = await makeProduct();
    const body = orderBody([{ productId: p.id, quantity: 1 }]);
    const [a, b] = await Promise.all([place(body), place(body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.data.order.orderNumber).toBe(b.body.data.order.orderNumber);
    expect(await Order.count()).toBe(1);
    expect((await Product.findByPk(p.id))!.stockQuantity).toBe('49.000');
  });

  it('generates unique sequential order numbers under concurrency', async () => {
    const p = await makeProduct({ stockQuantity: '500' });
    const results = await Promise.all(Array.from({ length: 12 }, () => place(orderBody([{ productId: p.id, quantity: 1 }]))));
    expect(results.every((r) => r.status === 201)).toBe(true);
    const numbers = results.map((r) => r.body.data.order.orderNumber).sort();
    expect(new Set(numbers).size).toBe(12);
    expect(numbers.map((n: string) => n.slice(-3))).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(3, '0')));
  });

  it('rejects out-of-stock, unavailable products and closed ordering', async () => {
    const p = await makeProduct({ stockQuantity: '1' });
    let res = await place(orderBody([{ productId: p.id, quantity: 2 }]));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('OUT_OF_STOCK');

    await p.update({ isAvailable: false });
    res = await place(orderBody([{ productId: p.id, quantity: 1 }]));
    expect(res.body.error.code).toBe('ITEM_UNAVAILABLE');

    await p.update({ isAvailable: true });
    await ShopSettings.update({ orderingEnabled: false }, { where: { id: 1 } });
    res = await place(orderBody([{ productId: p.id, quantity: 1 }]));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORDERING_CLOSED');
  });

  it('validates input on the backend', async () => {
    const p = await makeProduct();
    const res = await place({ ...orderBody([{ productId: p.id, quantity: 1 }]), customerMobile: '12345' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const res2 = await place({ ...orderBody([{ productId: p.id, quantity: 1.5 }]) });
    expect(res2.status).toBe(400);
  });

  it('keeps the price snapshot on old orders after a price change', async () => {
    const p = await makeProduct();
    const res = await place(orderBody([{ productId: p.id, quantity: 1 }]));
    const agent = await adminAgent();
    await agent.patch(`/api/admin/products/${p.id}/price`).set(xhr).send({ price: '75', reason: 'test' }).expect(200);
    const item = await OrderItem.findOne({ where: { productName: 'Garam Doodh' } });
    expect(item!.unitPrice).toBe('60.00');
    const lookup = await request(app)
      .post('/api/public/orders/lookup')
      .send({ orderNumber: res.body.data.order.orderNumber, mobile: '9876543210' });
    expect(lookup.body.data.totalAmount).toBe('60.00');
    const history = await agent.get(`/api/admin/products/${p.id}/price-history`);
    expect(history.body.data[0]).toMatchObject({ oldPrice: '60.00', newPrice: '75.00', reason: 'test' });
  });
});

describe('customer tracking without login', () => {
  it('returns only this browser’s orders and never lists by mobile alone', async () => {
    const p = await makeProduct();
    const a = await place(orderBody([{ productId: p.id, quantity: 1 }]));
    const tokenA = a.body.data.deviceToken;
    await place(orderBody([{ productId: p.id, quantity: 1 }], { customerName: 'Someone Else' })); // other device, same mobile

    const mine = await request(app).get('/api/public/orders/mine').set('X-Device-Token', tokenA);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].orderNumber).toBe(a.body.data.order.orderNumber);

    // reusing the token keeps orders together
    await place(orderBody([{ productId: p.id, quantity: 1 }]), tokenA);
    const mine2 = await request(app).get('/api/public/orders/mine').set('X-Device-Token', tokenA);
    expect(mine2.body.data).toHaveLength(2);

    const none = await request(app).get('/api/public/orders/mine');
    expect(none.body.data).toEqual([]);

    const wrong = await request(app)
      .post('/api/public/orders/lookup')
      .send({ orderNumber: a.body.data.order.orderNumber, mobile: '9000000000' });
    expect(wrong.status).toBe(404);
  });
});

describe('admin order workflow', () => {
  it('requires authentication', async () => {
    await request(app).get('/api/admin/orders').expect(401);
  });

  it('enforces status transitions, restores stock on cancel and records history', async () => {
    const p = await makeProduct();
    const res = await place(orderBody([{ productId: p.id, quantity: 3 }]));
    const id = (await Order.findOne())!.id;
    const agent = await adminAgent();

    await agent.patch(`/api/admin/orders/${id}/status`).set(xhr).send({ status: 'IN_PROGRESS' }).expect(200);
    await agent.patch(`/api/admin/orders/${id}/status`).set(xhr).send({ status: 'COMPLETED' }).expect(200);
    const reopenNoNote = await agent.patch(`/api/admin/orders/${id}/status`).set(xhr).send({ status: 'IN_PROGRESS' });
    expect(reopenNoNote.status).toBe(400);
    await agent.patch(`/api/admin/orders/${id}/status`).set(xhr).send({ status: 'IN_PROGRESS', note: 'Customer wants more' }).expect(200);

    const cancel = await agent.post(`/api/admin/orders/${id}/cancel`).set(xhr).send({ reason: 'Customer left' });
    expect(cancel.body.data.status).toBe('CANCELLED');
    expect((await Product.findByPk(p.id))!.stockQuantity).toBe('50.000');
    const again = await agent.patch(`/api/admin/orders/${id}/status`).set(xhr).send({ status: 'PENDING' });
    expect(again.status).toBe(422);
    expect(again.body.error.code).toBe('INVALID_TRANSITION');

    const detail = await agent.get(`/api/admin/orders/${id}`);
    const types = detail.body.data.history.map((h: { changeType: string; toValue: string }) => `${h.changeType}:${h.toValue}`);
    expect(types).toEqual(['CREATED:PENDING', 'STATUS:IN_PROGRESS', 'STATUS:COMPLETED', 'STATUS:IN_PROGRESS', 'STATUS:CANCELLED']);

    // customer sees the update
    const lookup = await request(app).post('/api/public/orders/lookup').send({ orderNumber: res.body.data.order.orderNumber, mobile: '9876543210' });
    expect(lookup.body.data.status).toBe('CANCELLED');
  });

  it('derives payment status from payments and blocks overpayment', async () => {
    const p = await makeProduct();
    await place(orderBody([{ productId: p.id, quantity: 2 }])); // 120
    const id = (await Order.findOne())!.id;
    const agent = await adminAgent();

    let r = await agent.post(`/api/admin/orders/${id}/payments`).set(xhr).send({ amount: '50', method: 'CASH' });
    expect(r.body.data.paymentStatus).toBe('PARTIALLY_PAID');
    r = await agent.post(`/api/admin/orders/${id}/payments`).set(xhr).send({ amount: '100', method: 'CASH' });
    expect(r.status).toBe(400);
    r = await agent.post(`/api/admin/orders/${id}/mark-paid`).set(xhr).send({ method: 'UPI' });
    expect(r.body.data).toMatchObject({ paymentStatus: 'PAID', amountPaid: '120.00', balanceDue: '0.00' });

    const paymentId = r.body.data.payments[0].id;
    r = await agent.post(`/api/admin/payments/${paymentId}/void`).set(xhr).send({ reason: 'Entered twice' });
    expect(r.body.data).toMatchObject({ paymentStatus: 'PARTIALLY_PAID', amountPaid: '70.00' });
  });

  it('edits an order keeping old snapshot prices and adjusting stock', async () => {
    const p1 = await makeProduct();
    const p2 = await makeProduct({ name: 'Khajur Doodh', price: '70.00' });
    await place(orderBody([{ productId: p1.id, quantity: 1 }]));
    const id = (await Order.findOne())!.id;
    await p1.update({ price: '99.00' });
    const agent = await adminAgent();
    const r = await agent
      .put(`/api/admin/orders/${id}`)
      .set(xhr)
      .send({ items: [{ productId: p1.id, quantity: 2 }, { productId: p2.id, quantity: 1 }], note: 'added khajur' });
    expect(r.status).toBe(200);
    expect(r.body.data.totalAmount).toBe('190.00'); // 2 x 60 (snapshot) + 70
    expect((await Product.findByPk(p1.id))!.stockQuantity).toBe('48.000');
    expect((await Product.findByPk(p2.id))!.stockQuantity).toBe('49.000');
    expect(r.body.data.history.at(-1).changeType).toBe('EDIT');
  });

  it('rejects state-changing admin requests without X-Requested-With', async () => {
    const agent = await adminAgent();
    await agent.post('/api/admin/product-categories').send({ name: 'Sweets' }).expect(403);
  });
});

describe('reports', () => {
  it('excludes cancelled orders from sales and counts collections separately', async () => {
    const p = await makeProduct();
    await place(orderBody([{ productId: p.id, quantity: 1 }])); // 60
    await place(orderBody([{ productId: p.id, quantity: 2 }])); // 120
    const [o1, o2] = await Order.findAll({ order: [['id', 'ASC']] });
    const agent = await adminAgent();
    await agent.post(`/api/admin/orders/${o1.id}/payments`).set(xhr).send({ amount: '20', method: 'CASH' });
    await agent.patch(`/api/admin/orders/${o1.id}/status`).set(xhr).send({ status: 'COMPLETED' });
    await agent.post(`/api/admin/orders/${o2.id}/cancel`).set(xhr).send({ reason: 'No show' });

    const s = (await agent.get('/api/admin/dashboard/summary?preset=today')).body.data;
    expect(s).toMatchObject({
      totalOrders: 1,
      completedOrders: 1,
      cancelledOrders: 1,
      sales: '60.00',
      completedSales: '60.00',
      collected: '20.00',
      pendingPayment: '40.00',
      itemsSold: '1',
    });

    const csv = await agent.get('/api/admin/reports/export?type=orders&format=csv&preset=today');
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('Cancelled');
  });
});
