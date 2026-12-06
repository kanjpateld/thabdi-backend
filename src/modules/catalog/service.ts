import { Op, type Transaction, type WhereOptions } from 'sequelize';
import type {
  AdminProduct,
  BulkPriceInput,
  BulkPricePreviewRow,
  CategoryInput,
  MenuProduct,
  PriceHistoryEntry,
  ProductCategory as ProductCategoryDto,
  ProductInput,
  PublicMenu,
  StockStatus,
} from '../../common';
import { sequelize } from '../../db/sequelize';
import { Admin, Product, ProductCategory, ProductPriceHistory, OrderItem } from '../../models';
import { D, money, qty } from '../../lib/money';
import { badRequest, conflict, notFound } from '../../lib/httpError';
import { deleteFile } from '../../lib/storage';

// ---------- serializers ----------
export function stockStatusOf(p: Product): StockStatus {
  if (!p.trackStock) return 'AVAILABLE';
  const stock = D(p.stockQuantity);
  if (stock.lte(0) || stock.lt(D(p.minQty))) return 'OUT_OF_STOCK';
  if (p.lowStockThreshold !== null && p.lowStockThreshold !== undefined && stock.lte(D(p.lowStockThreshold))) return 'LOW_STOCK';
  return 'IN_STOCK';
}

const optQty = (v: string | null | undefined) => (v === null || v === undefined ? null : D(v).toString());

export function toMenuProduct(p: Product): MenuProduct {
  return {
    id: p.id,
    categoryId: p.categoryId,
    name: p.name,
    nameGu: p.nameGu ?? null,
    description: p.description ?? null,
    imageUrl: p.imageUrl ?? null,
    price: money(p.price),
    unitType: p.unitType,
    unitLabel: p.unitLabel,
    qtyStep: D(p.qtyStep).toString(),
    minQty: D(p.minQty).toString(),
    maxQty: optQty(p.maxQty),
    isFeatured: p.isFeatured,
    stockStatus: stockStatusOf(p),
    availableQty: p.trackStock ? D(p.stockQuantity).toString() : null,
  };
}

export function toAdminProduct(p: Product): AdminProduct {
  return {
    id: p.id,
    categoryId: p.categoryId,
    categoryName: p.category?.name,
    name: p.name,
    nameGu: p.nameGu ?? null,
    description: p.description ?? null,
    isFeatured: p.isFeatured,
    imageUrl: p.imageUrl ?? null,
    imagePublicId: p.imagePublicId ?? null,
    price: money(p.price),
    unitType: p.unitType,
    unitLabel: p.unitLabel,
    litresPerUnit: optQty(p.litresPerUnit),
    qtyStep: D(p.qtyStep).toString(),
    minQty: D(p.minQty).toString(),
    maxQty: optQty(p.maxQty),
    trackStock: p.trackStock,
    stockQuantity: D(p.stockQuantity).toString(),
    lowStockThreshold: optQty(p.lowStockThreshold),
    isAvailable: p.isAvailable,
    sortOrder: p.sortOrder,
    stockStatus: stockStatusOf(p),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

// ---------- public menu ----------
export async function getPublicMenu(): Promise<PublicMenu> {
  const categories = await ProductCategory.findAll({
    where: { isActive: true },
    include: [{ model: Product, as: 'products', where: { isAvailable: true }, required: true }],
    order: [
      ['sortOrder', 'ASC'],
      ['id', 'ASC'],
      [{ model: Product, as: 'products' }, 'sortOrder', 'ASC'],
      [{ model: Product, as: 'products' }, 'id', 'ASC'],
    ],
  });
  return {
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      products: (c.products ?? []).map(toMenuProduct),
    })),
  };
}

// ---------- products ----------
export interface ProductListQuery {
  search?: string;
  categoryId?: number;
  available?: 'true' | 'false';
}

export async function listProducts(q: ProductListQuery) {
  const where: WhereOptions<Product> = {};
  if (q.categoryId) Object.assign(where, { categoryId: q.categoryId });
  if (q.available) Object.assign(where, { isAvailable: q.available === 'true' });
  if (q.search) {
    Object.assign(where, {
      [Op.or]: [{ name: { [Op.iLike]: `%${q.search}%` } }, { nameGu: { [Op.iLike]: `%${q.search}%` } }],
    });
  }
  const rows = await Product.findAll({
    where,
    include: [{ model: ProductCategory, as: 'category' }],
    order: [
      ['sortOrder', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  return rows.map(toAdminProduct);
}

export async function getProduct(id: number) {
  const p = await Product.findByPk(id, { include: [{ model: ProductCategory, as: 'category' }] });
  if (!p) throw notFound('Product');
  return p;
}

const productFields = (input: Partial<ProductInput>) => {
  const out: Record<string, unknown> = {};
  const map: [keyof ProductInput, (v: never) => unknown][] = [
    ['categoryId', (v) => v],
    ['name', (v) => v],
    ['nameGu', (v) => v],
    ['description', (v) => v],
    ['isFeatured', (v) => v],
    ['imageUrl', (v) => v],
    ['imagePublicId', (v) => v],
    ['price', (v: string) => money(v)],
    ['unitType', (v) => v],
    ['unitLabel', (v) => v],
    ['litresPerUnit', (v: number | null) => (v === null ? null : qty(v))],
    ['qtyStep', (v: number) => qty(v)],
    ['minQty', (v: number) => qty(v)],
    ['maxQty', (v: number | null) => (v === null ? null : qty(v))],
    ['trackStock', (v) => v],
    ['stockQuantity', (v: number) => qty(v)],
    ['lowStockThreshold', (v: number | null) => (v === null ? null : qty(v))],
    ['isAvailable', (v) => v],
    ['sortOrder', (v) => v],
  ];
  for (const [key, fn] of map) {
    if (input[key] !== undefined) out[key] = fn(input[key] as never);
  }
  return out;
};

function validateQtyRules(p: { minQty: string; maxQty: string | null; qtyStep: string }) {
  if (p.maxQty !== null && D(p.maxQty).lt(D(p.minQty))) throw badRequest('Max quantity must be greater than min quantity');
  if (!D(p.minQty).mod(D(p.qtyStep)).isZero()) throw badRequest('Min quantity must be a multiple of the quantity step');
}

async function ensureCategory(id: number, t?: Transaction) {
  const c = await ProductCategory.findByPk(id, { transaction: t });
  if (!c) throw badRequest('Category does not exist');
}

export async function createProduct(input: ProductInput, adminId: number) {
  return sequelize.transaction(async (t) => {
    await ensureCategory(input.categoryId, t);
    const fields = productFields(input);
    const p = await Product.create(fields as never, { transaction: t });
    validateQtyRules(p);
    await ProductPriceHistory.create(
      { productId: p.id, oldPrice: null, newPrice: p.price, reason: 'Item created', changedByAdminId: adminId },
      { transaction: t },
    );
    return toAdminProduct(await p.reload({ include: [{ model: ProductCategory, as: 'category' }], transaction: t }));
  });
}

export async function updateProduct(id: number, input: Partial<ProductInput>, adminId: number) {
  return sequelize.transaction(async (t) => {
    const p = await Product.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!p) throw notFound('Product');
    if (input.categoryId) await ensureCategory(input.categoryId, t);
    const oldPrice = money(p.price);
    const oldImage = p.imagePublicId;
    const fields = productFields(input);
    p.set(fields as never);
    validateQtyRules(p);
    await p.save({ transaction: t });
    if (input.price !== undefined && money(input.price) !== oldPrice) {
      await ProductPriceHistory.create(
        {
          productId: p.id,
          oldPrice,
          newPrice: money(input.price),
          reason: input.priceChangeReason ?? null,
          changedByAdminId: adminId,
        },
        { transaction: t },
      );
    }
    t.afterCommit(() => {
      if (input.imagePublicId !== undefined && oldImage && oldImage !== p.imagePublicId && !oldImage.startsWith('local:brand/')) {
        void deleteFile(oldImage);
      }
    });
    return toAdminProduct(await p.reload({ include: [{ model: ProductCategory, as: 'category' }], transaction: t }));
  });
}

export async function changePrice(id: number, price: string, reason: string | null, adminId: number) {
  return sequelize.transaction(async (t) => {
    const p = await Product.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!p) throw notFound('Product');
    const oldPrice = money(p.price);
    const newPrice = money(price);
    if (oldPrice === newPrice) throw badRequest('New price is the same as the current price');
    await p.update({ price: newPrice }, { transaction: t });
    await ProductPriceHistory.create(
      { productId: p.id, oldPrice, newPrice, reason, changedByAdminId: adminId },
      { transaction: t },
    );
    return toAdminProduct(await p.reload({ include: [{ model: ProductCategory, as: 'category' }], transaction: t }));
  });
}

export async function priceHistory(id: number): Promise<PriceHistoryEntry[]> {
  const p = await Product.findByPk(id, { paranoid: false });
  if (!p) throw notFound('Product');
  const rows = await ProductPriceHistory.findAll({
    where: { productId: id },
    include: [{ model: Admin, as: 'changedBy', attributes: ['name'] }],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 200,
  });
  return rows.map((r) => ({
    id: r.id,
    productId: r.productId,
    oldPrice: r.oldPrice === null ? null : money(r.oldPrice),
    newPrice: money(r.newPrice),
    reason: r.reason ?? null,
    changedBy: r.changedBy?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

function computeBulkPrice(oldPrice: string, mode: BulkPriceInput['mode'], value: string) {
  const old = D(oldPrice);
  const v = D(value);
  let next;
  switch (mode) {
    case 'set':
      next = v;
      break;
    case 'increase_amount':
      next = old.plus(v);
      break;
    case 'decrease_amount':
      next = old.minus(v);
      break;
    case 'increase_percent':
      next = old.mul(D(100).plus(v)).div(100);
      break;
    case 'decrease_percent':
      next = old.mul(D(100).minus(v)).div(100);
      break;
  }
  return next.toDecimalPlaces(2);
}

async function bulkTargets(input: BulkPriceInput, t?: Transaction) {
  const where: WhereOptions<Product> = input.productIds?.length
    ? { id: input.productIds }
    : { categoryId: input.categoryId! };
  const products = await Product.findAll({
    where,
    order: [
      ['sortOrder', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction: t,
    ...(t ? { lock: t.LOCK.UPDATE } : {}),
  });
  if (products.length === 0) throw badRequest('No products matched');
  return products;
}

export async function bulkPricePreview(input: BulkPriceInput): Promise<BulkPricePreviewRow[]> {
  const products = await bulkTargets(input);
  return products.map((p) => {
    const next = computeBulkPrice(p.price, input.mode, input.value);
    return { productId: p.id, name: p.name, oldPrice: money(p.price), newPrice: next.toFixed(2) };
  });
}

export async function bulkPriceApply(input: BulkPriceInput, adminId: number) {
  return sequelize.transaction(async (t) => {
    const products = await bulkTargets(input, t);
    const rows: BulkPricePreviewRow[] = [];
    for (const p of products) {
      const next = computeBulkPrice(p.price, input.mode, input.value);
      if (next.isNegative()) throw badRequest(`"${p.name}" would get a negative price`);
      if (next.gt(99999.99)) throw badRequest(`"${p.name}" price is too large`);
      const oldPrice = money(p.price);
      const newPrice = next.toFixed(2);
      rows.push({ productId: p.id, name: p.name, oldPrice, newPrice });
      if (oldPrice === newPrice) continue;
      await p.update({ price: newPrice }, { transaction: t });
      await ProductPriceHistory.create(
        { productId: p.id, oldPrice, newPrice, reason: input.reason ?? 'Bulk price update', changedByAdminId: adminId },
        { transaction: t },
      );
    }
    return rows;
  });
}

export async function reorderProducts(ids: number[]) {
  await sequelize.transaction(async (t) => {
    for (let i = 0; i < ids.length; i++) {
      await Product.update({ sortOrder: (i + 1) * 10 }, { where: { id: ids[i] }, transaction: t });
    }
  });
}

export async function setAvailability(id: number, isAvailable: boolean) {
  const p = await getProduct(id);
  await p.update({ isAvailable });
  return toAdminProduct(p);
}

export async function updateStock(id: number, mode: 'set' | 'add' | 'subtract', quantity: number) {
  return sequelize.transaction(async (t) => {
    const p = await Product.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!p) throw notFound('Product');
    const current = D(p.stockQuantity);
    const next = mode === 'set' ? D(quantity) : mode === 'add' ? current.plus(quantity) : current.minus(quantity);
    if (next.isNegative()) throw badRequest(`Stock cannot go below 0 (current: ${current.toString()})`);
    await p.update({ stockQuantity: qty(next) }, { transaction: t });
    return toAdminProduct(await p.reload({ include: [{ model: ProductCategory, as: 'category' }], transaction: t }));
  });
}

export async function deleteProduct(id: number) {
  const p = await getProduct(id);
  await p.destroy(); // soft delete (paranoid): old order items keep working
}

// ---------- categories ----------
export async function listCategories(): Promise<ProductCategoryDto[]> {
  const rows = await ProductCategory.findAll({
    attributes: {
      include: [
        [
          sequelize.literal(
            '(SELECT COUNT(*)::int FROM products p WHERE p.category_id = "ProductCategory"."id" AND p.deleted_at IS NULL)',
          ),
          'productCount',
        ],
      ],
    },
    order: [
      ['sortOrder', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    productCount: Number(c.get('productCount') ?? 0),
  }));
}

export async function createCategory(input: CategoryInput) {
  const c = await ProductCategory.create(input);
  return { id: c.id, name: c.name, sortOrder: c.sortOrder, isActive: c.isActive, productCount: 0 };
}

export async function updateCategory(id: number, input: Partial<CategoryInput>) {
  const c = await ProductCategory.findByPk(id);
  if (!c) throw notFound('Category');
  await c.update(input);
  return { id: c.id, name: c.name, sortOrder: c.sortOrder, isActive: c.isActive };
}

export async function deleteCategory(id: number) {
  const c = await ProductCategory.findByPk(id);
  if (!c) throw notFound('Category');
  const count = await Product.count({ where: { categoryId: id }, paranoid: false });
  if (count > 0) throw conflict('This category has products. Move or delete them first, or deactivate the category.');
  await c.destroy();
}

/** Used by order services. */
export async function productHasOrders(productId: number) {
  return (await OrderItem.count({ where: { productId } })) > 0;
}
