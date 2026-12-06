import { Op, QueryTypes, UniqueConstraintError, type Transaction, type WhereOptions } from 'sequelize';
import crypto from 'node:crypto';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TRANSITIONS,
  isEditableOrderStatus,
  type AdminOrderCreateInput,
  type AdminOrderDetail,
  type AdminOrderListItem,
  type MarkPaidInput,
  type OrderEditInput,
  type OrderListQuery,
  type OrderLookupInput,
  type OrderSource,
  type OrderStatus,
  type OrderStatusChangeInput,
  type PaymentCreateInput,
  type PaymentStatus,
  type PlaceOrderInput,
  type PublicOrder,
} from '../../common';
import { sequelize } from '../../db/sequelize';
import { Admin, Order, OrderItem, OrderStatusHistory, Payment, Product } from '../../models';
import { D, money, qty, qtyPlain, type Decimal, type Numeric } from '../../lib/money';
import { HttpError, badRequest, conflict, notFound, unprocessable } from '../../lib/httpError';
import { businessDateOf } from '../../lib/time';
import { isValidDeviceToken, maskMobile, randomToken, sha256 } from '../../lib/tokens';
import { getSettingsRow } from '../settings/service';

// ======================================================================
// helpers
// ======================================================================

export function derivePaymentStatus(total: Numeric, paid: Numeric): PaymentStatus {
  const p = D(paid);
  if (p.lte(0)) return 'UNPAID';
  if (p.lt(D(total))) return 'PARTIALLY_PAID';
  return 'PAID';
}

async function nextOrderNumber(t: Transaction, businessDate: string, prefix: string) {
  const rows = await sequelize.query<{ last_seq: number }>(
    `INSERT INTO order_counters (business_date, last_seq) VALUES (:d, 1)
     ON CONFLICT (business_date) DO UPDATE SET last_seq = order_counters.last_seq + 1
     RETURNING last_seq`,
    { replacements: { d: businessDate }, type: QueryTypes.SELECT, transaction: t },
  );
  const seq = rows[0].last_seq;
  return `${prefix}-${businessDate.replaceAll('-', '')}-${String(seq).padStart(3, '0')}`;
}

interface PricedLine {
  product: Product;
  productId: number;
  productName: string;
  unitLabel: string;
  unitPrice: string;
  quantity: Decimal;
  lineTotal: Decimal;
  litresPerUnit: string | null;
  milkLitres: Decimal;
}

function priceLine(product: Product, quantity: Decimal, unitPrice?: string): PricedLine {
  const price = unitPrice ?? product.price;
  const litres = product.litresPerUnit ?? null;
  return {
    product,
    productId: product.id,
    productName: product.name,
    unitLabel: product.unitLabel,
    unitPrice: money(price),
    quantity,
    lineTotal: D(price).mul(quantity).toDecimalPlaces(2),
    litresPerUnit: litres === null ? null : qty(litres),
    milkLitres: litres === null ? D(0) : D(litres).mul(quantity).toDecimalPlaces(3),
  };
}

function validateQuantity(product: Product, quantity: Decimal) {
  if (quantity.lt(D(product.minQty))) {
    throw badRequest(`Minimum quantity for ${product.name} is ${qtyPlain(product.minQty)}`);
  }
  if (product.maxQty !== null && quantity.gt(D(product.maxQty))) {
    throw badRequest(`Maximum quantity for ${product.name} is ${qtyPlain(product.maxQty)}`);
  }
  if (!quantity.mod(D(product.qtyStep)).isZero()) {
    throw badRequest(`Quantity for ${product.name} must be in steps of ${qtyPlain(product.qtyStep)}`);
  }
}

async function lockProducts(ids: number[], t: Transaction, paranoid = true) {
  const products = await Product.findAll({
    where: { id: ids },
    lock: t.LOCK.UPDATE,
    transaction: t,
    paranoid,
    order: [['id', 'ASC']], // consistent lock order avoids deadlocks
  });
  return new Map(products.map((p) => [p.id, p]));
}

async function adjustStock(product: Product, delta: Decimal, t: Transaction) {
  // delta > 0 => consume stock; delta < 0 => restore stock
  if (!product.trackStock || delta.isZero()) return;
  const next = D(product.stockQuantity).minus(delta);
  if (next.isNegative()) {
    throw conflict(`Only ${qtyPlain(product.stockQuantity)} left for ${product.name}`, 'OUT_OF_STOCK', {
      productIds: [product.id],
    });
  }
  await product.update({ stockQuantity: qty(next) }, { transaction: t });
}

const orderIncludes = [{ model: OrderItem, as: 'items' }];

// ======================================================================
// serializers
// ======================================================================

export function toPublicOrder(o: Order): PublicOrder {
  return {
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    customerMobileMasked: maskMobile(o.customerMobile),
    placedAt: o.placedAt.toISOString(),
    businessDate: o.businessDate,
    items: (o.items ?? [])
      .slice()
      .sort((a, b) => Number(a.id) - Number(b.id))
      .map((i) => ({
        productName: i.productName,
        unitLabel: i.unitLabel,
        unitPrice: money(i.unitPrice),
        quantity: qtyPlain(i.quantity),
        lineTotal: money(i.lineTotal),
      })),
    subtotal: money(o.subtotal),
    discountAmount: money(o.discountAmount),
    totalAmount: money(o.totalAmount),
    amountPaid: money(o.amountPaid),
    status: o.status,
    paymentStatus: o.paymentStatus,
    customerNote: o.customerNote ?? null,
  };
}

function itemsSummary(items: OrderItem[]) {
  return items
    .slice()
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((i) => `${i.productName} × ${qtyPlain(i.quantity)}`)
    .join(', ');
}

function toListItem(o: Order): AdminOrderListItem {
  const items = o.items ?? [];
  return {
    id: Number(o.id),
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    customerMobile: o.customerMobile,
    placedAt: o.placedAt.toISOString(),
    businessDate: o.businessDate,
    itemsSummary: itemsSummary(items),
    totalQuantity: qtyPlain(items.reduce((acc, i) => acc.plus(D(i.quantity)), D(0))),
    itemCount: items.length,
    totalAmount: money(o.totalAmount),
    amountPaid: money(o.amountPaid),
    status: o.status,
    paymentStatus: o.paymentStatus,
    source: o.source,
  };
}

function toDetail(o: Order): AdminOrderDetail {
  return {
    id: Number(o.id),
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    customerMobile: o.customerMobile,
    customerNote: o.customerNote ?? null,
    adminNote: o.adminNote ?? null,
    placedAt: o.placedAt.toISOString(),
    businessDate: o.businessDate,
    subtotal: money(o.subtotal),
    discountAmount: money(o.discountAmount),
    totalAmount: money(o.totalAmount),
    amountPaid: money(o.amountPaid),
    balanceDue: money(D(o.totalAmount).minus(D(o.amountPaid))),
    totalMilkLitres: qtyPlain(o.totalMilkLitres),
    status: o.status,
    paymentStatus: o.paymentStatus,
    source: o.source,
    completedAt: o.completedAt?.toISOString() ?? null,
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    cancelReason: o.cancelReason ?? null,
    items: (o.items ?? [])
      .slice()
      .sort((a, b) => Number(a.id) - Number(b.id))
      .map((i) => ({
        id: Number(i.id),
        productId: i.productId,
        productName: i.productName,
        unitLabel: i.unitLabel,
        unitPrice: money(i.unitPrice),
        quantity: qtyPlain(i.quantity),
        lineTotal: money(i.lineTotal),
        milkLitres: qtyPlain(i.milkLitres),
      })),
    payments: (o.payments ?? [])
      .slice()
      .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime())
      .map((p) => ({
        id: Number(p.id),
        type: p.type,
        amount: money(p.amount),
        method: p.method,
        reference: p.reference ?? null,
        note: p.note ?? null,
        receivedAt: p.receivedAt.toISOString(),
        recordedBy: p.recordedBy?.name ?? null,
        isVoid: p.isVoid,
        voidedAt: p.voidedAt?.toISOString() ?? null,
        voidReason: p.voidReason ?? null,
      })),
    history: (o.history ?? [])
      .slice()
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || Number(a.id) - Number(b.id))
      .map((h) => ({
        id: Number(h.id),
        changeType: h.changeType,
        fromValue: h.fromValue ?? null,
        toValue: h.toValue ?? null,
        details: h.details ?? null,
        note: h.note ?? null,
        changedBy: h.changedBy?.name ?? (h.changedByAdminId ? 'Admin' : 'Customer'),
        createdAt: h.createdAt.toISOString(),
      })),
  };
}

// ======================================================================
// order creation (customer QR + admin walk-in)
// ======================================================================

interface CreateOrderArgs {
  idempotencyKey: string;
  customerName: string;
  customerMobile: string;
  customerNote?: string | null;
  adminNote?: string | null;
  items: { productId: number; quantity: number }[];
  expectedTotal?: string;
  discountAmount?: string;
  source: OrderSource;
  deviceTokenHash: string | null;
  adminId: number | null;
}

async function createOrderCore(args: CreateOrderArgs): Promise<{ order: Order; duplicate: boolean }> {
  const existing = await Order.findOne({ where: { idempotencyKey: args.idempotencyKey }, include: orderIncludes });
  if (existing) return { order: existing, duplicate: true };

  try {
    const order = await sequelize.transaction(async (t) => {
      const settings = await getSettingsRow(t);
      if (args.source === 'QR' && !settings.orderingEnabled) {
        throw new HttpError(403, 'ORDERING_CLOSED', 'Online ordering is closed right now. Please order at the counter.');
      }

      const products = await lockProducts(
        args.items.map((i) => i.productId),
        t,
      );

      const lines: PricedLine[] = [];
      const outOfStock: number[] = [];
      for (const item of args.items) {
        const p = products.get(item.productId);
        if (!p || (args.source === 'QR' && !p.isAvailable)) {
          throw conflict('Some items are no longer available. Please review your cart.', 'ITEM_UNAVAILABLE', {
            productIds: [item.productId],
          });
        }
        const quantity = D(item.quantity);
        validateQuantity(p, quantity);
        if (p.trackStock && D(p.stockQuantity).lt(quantity)) outOfStock.push(p.id);
        lines.push(priceLine(p, quantity));
      }
      if (outOfStock.length) {
        throw conflict('Some items are out of stock or have limited quantity.', 'OUT_OF_STOCK', {
          productIds: outOfStock,
          available: outOfStock.map((id) => ({ productId: id, availableQty: qtyPlain(products.get(id)!.stockQuantity) })),
        });
      }

      const subtotal = lines.reduce((acc, l) => acc.plus(l.lineTotal), D(0));
      const discount = D(args.discountAmount ?? 0);
      if (discount.gt(subtotal)) throw badRequest('Discount cannot exceed the order subtotal');
      const total = subtotal.minus(discount);

      if (args.expectedTotal !== undefined && !D(args.expectedTotal).eq(total)) {
        throw conflict('Prices have changed since you added items. Please review your cart.', 'PRICE_CHANGED', {
          total: money(total),
          prices: lines.map((l) => ({ productId: l.productId, price: l.unitPrice })),
        });
      }

      for (const l of lines) await adjustStock(l.product, l.quantity, t);

      const placedAt = new Date(); // server clock, never the client's
      const businessDate = businessDateOf(placedAt);
      const orderNumber = await nextOrderNumber(t, businessDate, settings.orderPrefix);

      const created = await Order.create(
        {
          orderNumber,
          customerName: args.customerName,
          customerMobile: args.customerMobile,
          deviceTokenHash: args.deviceTokenHash,
          idempotencyKey: args.idempotencyKey,
          subtotal: money(subtotal),
          discountAmount: money(discount),
          totalAmount: money(total),
          amountPaid: '0.00',
          totalMilkLitres: qty(lines.reduce((acc, l) => acc.plus(l.milkLitres), D(0))),
          status: 'PENDING',
          paymentStatus: 'UNPAID',
          source: args.source,
          customerNote: args.customerNote ?? null,
          adminNote: args.adminNote ?? null,
          placedAt,
          businessDate,
        },
        { transaction: t },
      );

      await OrderItem.bulkCreate(
        lines.map((l) => ({
          orderId: created.id,
          productId: l.productId,
          productName: l.productName,
          unitLabel: l.unitLabel,
          unitPrice: l.unitPrice,
          quantity: qty(l.quantity),
          lineTotal: money(l.lineTotal),
          litresPerUnit: l.litresPerUnit,
          milkLitres: qty(l.milkLitres),
        })),
        { transaction: t },
      );

      await OrderStatusHistory.create(
        {
          orderId: created.id,
          changeType: 'CREATED',
          fromValue: null,
          toValue: 'PENDING',
          note: args.source === 'QR' ? 'Order placed by customer (QR)' : 'Order created by admin',
          changedByAdminId: args.adminId,
        },
        { transaction: t },
      );

      return created;
    });
    await order.reload({ include: orderIncludes });
    return { order, duplicate: false };
  } catch (err) {
    // Two identical submissions racing: the unique idempotency key lets exactly one win.
    if (err instanceof UniqueConstraintError && err.errors.some((e) => e.path === 'idempotency_key' || e.path === 'idempotencyKey')) {
      const winner = await Order.findOne({ where: { idempotencyKey: args.idempotencyKey }, include: orderIncludes });
      if (winner) return { order: winner, duplicate: true };
    }
    throw err;
  }
}

export async function placeCustomerOrder(input: PlaceOrderInput, deviceTokenHeader: string | undefined) {
  const deviceToken = isValidDeviceToken(deviceTokenHeader) ? deviceTokenHeader : randomToken(32);
  const { order, duplicate } = await createOrderCore({
    idempotencyKey: input.idempotencyKey,
    customerName: input.customerName,
    customerMobile: input.customerMobile,
    customerNote: input.customerNote,
    items: input.items,
    expectedTotal: input.expectedTotal,
    source: 'QR',
    deviceTokenHash: sha256(deviceToken),
    adminId: null,
  });
  return { order: toPublicOrder(order), deviceToken, duplicate };
}

export async function createAdminOrder(input: AdminOrderCreateInput, adminId: number) {
  const { order } = await createOrderCore({
    idempotencyKey: crypto.randomUUID(),
    customerName: input.customerName,
    customerMobile: input.customerMobile,
    adminNote: input.adminNote,
    items: input.items,
    discountAmount: input.discountAmount,
    source: 'ADMIN',
    deviceTokenHash: null,
    adminId,
  });
  return getOrderDetail(Number(order.id));
}

// ======================================================================
// customer tracking (no login)
// ======================================================================

export async function ordersForDevice(deviceToken: string | undefined): Promise<PublicOrder[]> {
  if (!isValidDeviceToken(deviceToken)) return [];
  const orders = await Order.findAll({
    where: { deviceTokenHash: sha256(deviceToken) },
    include: orderIncludes,
    order: [['placedAt', 'DESC']],
    limit: 50,
  });
  return orders.map(toPublicOrder);
}

export async function lookupOrder(input: OrderLookupInput): Promise<PublicOrder> {
  const order = await Order.findOne({
    where: { orderNumber: input.orderNumber, customerMobile: input.mobile },
    include: orderIncludes,
  });
  // Generic message: never reveal which of the two fields was wrong.
  if (!order) throw notFound('Order');
  return toPublicOrder(order);
}

export async function trackOrders(lookups: OrderLookupInput[], deviceToken: string | undefined): Promise<PublicOrder[]> {
  const byNumber = new Map<string, PublicOrder>();
  for (const o of await ordersForDevice(deviceToken)) byNumber.set(o.orderNumber, o);

  const pending = lookups.filter((l) => !byNumber.has(l.orderNumber));
  if (pending.length) {
    const rows = await Order.findAll({
      where: { [Op.or]: pending.map((l) => ({ orderNumber: l.orderNumber, customerMobile: l.mobile })) },
      include: orderIncludes,
    });
    for (const o of rows) byNumber.set(o.orderNumber, toPublicOrder(o));
  }
  return [...byNumber.values()].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
}

// ======================================================================
// admin: list & detail
// ======================================================================

export async function listOrders(q: OrderListQuery) {
  const where: WhereOptions<Order> = {};
  const and: WhereOptions<Order>[] = [];
  if (q.status) and.push({ status: q.status });
  if (q.paymentStatus) and.push({ paymentStatus: q.paymentStatus });
  if (q.from) and.push({ businessDate: { [Op.gte]: q.from } });
  if (q.to) and.push({ businessDate: { [Op.lte]: q.to } });
  if (q.search) {
    const s = `%${q.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    and.push({
      [Op.or]: [
        { orderNumber: { [Op.iLike]: s } },
        { customerName: { [Op.iLike]: s } },
        { customerMobile: { [Op.iLike]: s } },
      ],
    });
  }
  if (and.length) Object.assign(where, { [Op.and]: and });

  const order: [string, 'ASC' | 'DESC'][] =
    q.sort === 'oldest'
      ? [['placedAt', 'ASC']]
      : q.sort === 'amount_desc'
        ? [['totalAmount', 'DESC'], ['placedAt', 'DESC']]
        : q.sort === 'amount_asc'
          ? [['totalAmount', 'ASC'], ['placedAt', 'DESC']]
          : [['placedAt', 'DESC']];

  const { rows, count } = await Order.findAndCountAll({
    where,
    order,
    limit: q.pageSize,
    offset: (q.page - 1) * q.pageSize,
    distinct: true,
  });
  const ids = rows.map((r) => r.id);
  const items = ids.length ? await OrderItem.findAll({ where: { orderId: ids } }) : [];
  const byOrder = new Map<string, OrderItem[]>();
  for (const i of items) {
    const k = String(i.orderId);
    byOrder.set(k, [...(byOrder.get(k) ?? []), i]);
  }
  for (const r of rows) r.items = byOrder.get(String(r.id)) ?? [];

  return { data: rows.map(toListItem), meta: { page: q.page, pageSize: q.pageSize, total: count } };
}

async function loadFullOrder(id: number, t?: Transaction) {
  const order = await Order.findByPk(id, {
    include: [
      { model: OrderItem, as: 'items' },
      { model: Payment, as: 'payments', include: [{ model: Admin, as: 'recordedBy', attributes: ['id', 'name'] }] },
      { model: OrderStatusHistory, as: 'history', include: [{ model: Admin, as: 'changedBy', attributes: ['id', 'name'] }] },
    ],
    transaction: t,
  });
  if (!order) throw notFound('Order');
  return order;
}

export async function getOrderDetail(id: number) {
  return toDetail(await loadFullOrder(id));
}

export async function getOrderHistory(id: number) {
  return toDetail(await loadFullOrder(id)).history;
}

async function lockOrder(id: number, t: Transaction) {
  const order = await Order.findByPk(id, { lock: t.LOCK.UPDATE, transaction: t });
  if (!order) throw notFound('Order');
  return order;
}

// ======================================================================
// admin: status workflow
// ======================================================================

export async function changeStatus(id: number, input: OrderStatusChangeInput, adminId: number) {
  await sequelize.transaction(async (t) => {
    const order = await lockOrder(id, t);
    const from = order.status as OrderStatus;
    const to: OrderStatus = input.status;
    if (from === to) throw unprocessable(`Order is already ${ORDER_STATUS_LABELS[to]}`, 'INVALID_TRANSITION');
    if (!ORDER_STATUS_TRANSITIONS[from].includes(to)) {
      throw unprocessable(
        `Cannot change status from ${ORDER_STATUS_LABELS[from]} to ${ORDER_STATUS_LABELS[to]}`,
        'INVALID_TRANSITION',
      );
    }
    if (from === 'COMPLETED' && (!input.note || input.note.length < 3)) {
      throw badRequest('A note is required to re-open a completed order');
    }

    const patch: Partial<Order> = { status: to };
    if (to === 'COMPLETED') patch.completedAt = new Date();
    if (from === 'COMPLETED') patch.completedAt = null;
    if (to === 'CANCELLED') {
      patch.cancelledAt = new Date();
      patch.cancelReason = input.cancelReason ?? null;
      // restore stock for every line
      const items = await OrderItem.findAll({ where: { orderId: order.id }, transaction: t });
      const products = await lockProducts(
        items.map((i) => i.productId),
        t,
        false,
      );
      for (const i of items) {
        const p = products.get(i.productId);
        if (p) await adjustStock(p, D(i.quantity).neg(), t);
      }
    }
    await order.update(patch, { transaction: t });
    await OrderStatusHistory.create(
      {
        orderId: order.id,
        changeType: 'STATUS',
        fromValue: from,
        toValue: to,
        note: to === 'CANCELLED' ? input.cancelReason ?? null : input.note ?? null,
        changedByAdminId: adminId,
      },
      { transaction: t },
    );
  });
  return getOrderDetail(id);
}

// ======================================================================
// admin: edit order
// ======================================================================

export async function editOrder(id: number, input: OrderEditInput, adminId: number) {
  await sequelize.transaction(async (t) => {
    const order = await lockOrder(id, t);
    if (!isEditableOrderStatus(order.status as OrderStatus)) {
      throw unprocessable(`A ${ORDER_STATUS_LABELS[order.status as OrderStatus]} order cannot be edited`, 'NOT_EDITABLE');
    }
    const oldItems = await OrderItem.findAll({ where: { orderId: order.id }, transaction: t });
    const oldByProduct = new Map(oldItems.map((i) => [i.productId, i]));
    const allIds = [...new Set([...oldItems.map((i) => i.productId), ...input.items.map((i) => i.productId)])];
    const products = await lockProducts(allIds, t, false);

    const newLines: PricedLine[] = [];
    for (const item of input.items) {
      const p = products.get(item.productId);
      const old = oldByProduct.get(item.productId);
      if (!p || (!old && p.deletedAt)) throw badRequest('One of the selected products no longer exists');
      const quantity = D(item.quantity);
      if (!old) validateQuantity(p, quantity);
      // Existing lines keep their snapshot price & name; new lines use the current price.
      const line = priceLine(p, quantity, old ? old.unitPrice : undefined);
      if (old) {
        line.productName = old.productName;
        line.unitLabel = old.unitLabel;
        line.litresPerUnit = old.litresPerUnit === null ? null : qty(old.litresPerUnit);
        line.milkLitres = old.litresPerUnit === null ? D(0) : D(old.litresPerUnit).mul(quantity).toDecimalPlaces(3);
      }
      newLines.push(line);
    }

    // Stock: apply the difference per product.
    for (const pid of allIds) {
      const p = products.get(pid);
      if (!p) continue;
      const oldQty = oldByProduct.has(pid) ? D(oldByProduct.get(pid)!.quantity) : D(0);
      const newQty = newLines.find((l) => l.productId === pid)?.quantity ?? D(0);
      await adjustStock(p, newQty.minus(oldQty), t);
    }

    const subtotal = newLines.reduce((acc, l) => acc.plus(l.lineTotal), D(0));
    const discount = D(input.discountAmount ?? order.discountAmount);
    if (discount.gt(subtotal)) throw badRequest('Discount cannot exceed the order subtotal');
    const total = subtotal.minus(discount);
    if (total.lt(D(order.amountPaid))) {
      throw conflict(
        `New total ₹${money(total)} is less than the amount already paid ₹${money(order.amountPaid)}. Record a refund first.`,
        'REFUND_REQUIRED',
      );
    }

    const before = {
      customerName: order.customerName,
      customerMobile: order.customerMobile,
      items: oldItems.map((i) => ({ productName: i.productName, quantity: qtyPlain(i.quantity), unitPrice: money(i.unitPrice) })),
      discountAmount: money(order.discountAmount),
      totalAmount: money(order.totalAmount),
    };

    await OrderItem.destroy({ where: { orderId: order.id }, transaction: t });
    await OrderItem.bulkCreate(
      newLines.map((l) => ({
        orderId: order.id,
        productId: l.productId,
        productName: l.productName,
        unitLabel: l.unitLabel,
        unitPrice: l.unitPrice,
        quantity: qty(l.quantity),
        lineTotal: money(l.lineTotal),
        litresPerUnit: l.litresPerUnit,
        milkLitres: qty(l.milkLitres),
      })),
      { transaction: t },
    );

    const oldPaymentStatus = order.paymentStatus;
    const paymentStatus = derivePaymentStatus(total, order.amountPaid);
    await order.update(
      {
        customerName: input.customerName ?? order.customerName,
        customerMobile: input.customerMobile ?? order.customerMobile,
        adminNote: input.adminNote !== undefined ? input.adminNote : order.adminNote,
        subtotal: money(subtotal),
        discountAmount: money(discount),
        totalAmount: money(total),
        totalMilkLitres: qty(newLines.reduce((acc, l) => acc.plus(l.milkLitres), D(0))),
        paymentStatus,
      },
      { transaction: t },
    );

    const after = {
      customerName: order.customerName,
      customerMobile: order.customerMobile,
      items: newLines.map((l) => ({ productName: l.productName, quantity: qtyPlain(l.quantity), unitPrice: l.unitPrice })),
      discountAmount: money(discount),
      totalAmount: money(total),
    };

    await OrderStatusHistory.create(
      {
        orderId: order.id,
        changeType: 'EDIT',
        fromValue: before.totalAmount,
        toValue: after.totalAmount,
        details: { before, after },
        note: input.note ?? null,
        changedByAdminId: adminId,
      },
      { transaction: t },
    );
    if (oldPaymentStatus !== paymentStatus) {
      await OrderStatusHistory.create(
        {
          orderId: order.id,
          changeType: 'PAYMENT',
          fromValue: oldPaymentStatus,
          toValue: paymentStatus,
          note: 'Payment status recalculated after order edit',
          changedByAdminId: adminId,
        },
        { transaction: t },
      );
    }
  });
  return getOrderDetail(id);
}

// ======================================================================
// admin: payments
// ======================================================================

async function recalcPaid(order: Order, t: Transaction) {
  const [row] = await sequelize.query<{ paid: string }>(
    `SELECT COALESCE(SUM(CASE WHEN type = 'PAYMENT' THEN amount ELSE -amount END), 0)::text AS paid
       FROM payments WHERE order_id = :id AND NOT is_void`,
    { replacements: { id: order.id }, type: QueryTypes.SELECT, transaction: t },
  );
  return D(row.paid);
}

async function applyPaymentChange(
  order: Order,
  t: Transaction,
  adminId: number,
  details: Record<string, unknown>,
  note: string | null,
) {
  const paid = await recalcPaid(order, t);
  if (paid.isNegative()) throw badRequest('Refunds cannot exceed the amount paid');
  if (paid.gt(D(order.totalAmount))) throw badRequest('Payments cannot exceed the order total');
  const from = order.paymentStatus;
  const to = derivePaymentStatus(order.totalAmount, paid);
  await order.update({ amountPaid: money(paid), paymentStatus: to }, { transaction: t });
  await OrderStatusHistory.create(
    {
      orderId: order.id,
      changeType: 'PAYMENT',
      fromValue: from,
      toValue: to,
      details: { ...details, amountPaid: money(paid) },
      note,
      changedByAdminId: adminId,
    },
    { transaction: t },
  );
}

export async function addPayment(orderId: number, input: PaymentCreateInput, adminId: number) {
  await sequelize.transaction(async (t) => {
    const order = await lockOrder(orderId, t);
    const amount = D(input.amount);
    if (input.type === 'PAYMENT') {
      if (order.status === 'CANCELLED') throw unprocessable('Cannot take a payment on a cancelled order', 'ORDER_CANCELLED');
      const due = D(order.totalAmount).minus(D(order.amountPaid));
      if (amount.gt(due)) throw badRequest(`Amount exceeds the balance due (₹${money(due)})`);
    } else if (amount.gt(D(order.amountPaid))) {
      throw badRequest(`Refund exceeds the amount paid (₹${money(order.amountPaid)})`);
    }
    const receivedAt = new Date();
    const payment = await Payment.create(
      {
        orderId: order.id,
        type: input.type,
        amount: money(amount),
        method: input.method,
        reference: input.reference ?? null,
        note: input.note ?? null,
        receivedAt,
        businessDate: businessDateOf(receivedAt),
        recordedByAdminId: adminId,
      },
      { transaction: t },
    );
    await applyPaymentChange(
      order,
      t,
      adminId,
      { action: input.type === 'PAYMENT' ? 'PAYMENT_RECORDED' : 'REFUND_RECORDED', paymentId: Number(payment.id), amount: money(amount), method: input.method },
      input.note ?? null,
    );
  });
  return getOrderDetail(orderId);
}

export async function markPaid(orderId: number, input: MarkPaidInput, adminId: number) {
  const order = await Order.findByPk(orderId);
  if (!order) throw notFound('Order');
  const due = D(order.totalAmount).minus(D(order.amountPaid));
  if (due.lte(0)) throw conflict('Order is already fully paid', 'ALREADY_PAID');
  return addPayment(
    orderId,
    { type: 'PAYMENT', amount: money(due), method: input.method, reference: input.reference ?? null, note: 'Marked as paid' },
    adminId,
  );
}

export async function voidPayment(paymentId: number, reason: string, adminId: number) {
  const payment = await Payment.findByPk(paymentId);
  if (!payment) throw notFound('Payment');
  const orderId = Number(payment.orderId);
  await sequelize.transaction(async (t) => {
    const order = await lockOrder(orderId, t);
    const p = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!p) throw notFound('Payment');
    if (p.isVoid) throw conflict('Payment is already void');
    await p.update({ isVoid: true, voidedAt: new Date(), voidedByAdminId: adminId, voidReason: reason }, { transaction: t });
    await applyPaymentChange(
      order,
      t,
      adminId,
      { action: 'PAYMENT_VOIDED', paymentId, amount: money(p.amount), type: p.type },
      reason,
    );
  });
  return getOrderDetail(orderId);
}
