import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { env, SERVER_ROOT, uploadDir } from '../config/env';
import { sequelize } from './sequelize';
import {
  Admin,
  ExpenseCategory,
  Partner,
  Product,
  ProductCategory,
  ProductPriceHistory,
  ShopSettings,
} from '../models';
import { todayBusinessDate } from '../lib/time';

/**
 * Idempotent seed: safe to run multiple times. Values come from the shop posters
 * (PROJECT_CONTEXT.md §1.1, §1.2, §12).
 */

const BRAND_FILES = ['mascot.jpg', 'thabdi-kulhad.jpg', 'thabdi-doodh-bowl.jpg', 'khajur-doodh-glass.jpg'];

async function copyBrandImages() {
  const src = path.resolve(SERVER_ROOT, '../docs/design/crops');
  const dest = path.join(uploadDir, 'brand');
  await fs.mkdir(dest, { recursive: true });
  for (const f of BRAND_FILES) {
    try {
      await fs.copyFile(path.join(src, f), path.join(dest, f));
    } catch {
      console.warn(`  ! could not copy ${f} (missing in docs/design/crops)`);
    }
  }
}

const log = (...args: unknown[]) => {
  if (process.env.NODE_ENV !== 'test') console.log(...args);
};

const brand = (f: string) => ({ url: `/uploads/brand/${f}`, publicId: `local:brand/${f}` });

export async function seed({ withSamples = true } = {}) {
  await copyBrandImages();

  // ---------- admin ----------
  const username = env.SEED_ADMIN_USERNAME;
  if (!(await Admin.findOne({ where: { username } }))) {
    await Admin.create({
      name: env.SEED_ADMIN_NAME,
      username,
      passwordHash: await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12),
    });
    log(`  + admin ${username}`);
  }
  const admin = (await Admin.findOne({ where: { username } }))!;

  // ---------- shop settings ----------
  if (!(await ShopSettings.findByPk(1))) {
    await ShopSettings.create({
      id: 1,
      shopName: 'Kathiyawadi Doodh Thabdi',
      shopNamePrefix: 'Kathiyawadi',
      tagline: 'Ek Var Chakhsho to Chahak Bani Jaso...',
      taglineGu: 'સ્વાદનો નવો અંદાજ!',
      promiseText: 'Shuddhata • Swad • Sehat',
      promiseSubtext: 'Har Sip Mein Desh Ka Pyar',
      highlights: ['Pure & Fresh Milk', 'Rich in Nutrition', 'Desi Swad'],
      trustLine: 'છેલ્લા 3 વર્ષથી તમારા માટે કાર્યરત!',
      logoUrl: brand('mascot.jpg').url,
      logoPublicId: brand('mascot.jpg').publicId,
      contacts: [
        { name: 'Dishant', phone: '9537303675' },
        { name: 'Hariom', phone: '9316318549' },
      ],
      address: 'Bhuyangdev Cross Road, Money Plant Junction',
      addressGu: 'ભૂયંગદેવ ક્રોસ રોડ, મની પ્લાન્ટ જંક્શન',
      currency: 'INR',
      currencySymbol: '₹',
      timezone: env.BUSINESS_TIMEZONE,
      orderingEnabled: true,
      orderPrefix: 'ORD',
      publicOrderUrl: env.CLIENT_URL,
      defaultSplitType: 'EQUAL_ALL_ACTIVE',
    });
    log('  + shop settings');
  }

  // ---------- expense categories ----------
  const expenseCats = ['Milk Purchase', 'Supplies', 'Transportation', 'Packaging', 'Rent', 'Electricity', 'Maintenance', 'Salary', 'Other'];
  for (const [i, name] of expenseCats.entries()) {
    await ExpenseCategory.findOrCreate({ where: { name }, defaults: { name, sortOrder: (i + 1) * 10, isActive: true } });
  }

  if (!withSamples) return;

  // ---------- menu (from the poster) ----------
  const [category] = await ProductCategory.findOrCreate({
    where: { name: 'Doodh Thabdi Special' },
    defaults: { name: 'Doodh Thabdi Special', sortOrder: 10, isActive: true },
  });

  const menu = [
    { name: 'Garam Doodh', nameGu: 'ગરમ દૂધ', price: '60.00', unitType: 'GLASS', unitLabel: 'per glass', featured: false, img: 'thabdi-kulhad.jpg', description: 'Hot, fresh full-cream milk' },
    { name: 'Dry Fruit Doodh Thabdi', nameGu: 'ડ્રાય ફ્રૂટ દૂધ થાબડી', price: '80.00', unitType: 'KULHAD', unitLabel: 'per kulhad', featured: true, img: 'thabdi-kulhad.jpg', description: 'Thabdi milk topped with almonds, pistachio and saffron' },
    { name: 'Full Doodh Thabdi', nameGu: 'ફુલ દૂધ થાબડી', price: '100.00', unitType: 'KULHAD', unitLabel: 'per kulhad', featured: true, img: 'thabdi-doodh-bowl.jpg', description: 'Rich, slow-cooked traditional Kathiyawadi thabdi' },
    { name: 'Khajur Doodh', nameGu: 'ખજૂરવાળું દૂધ', price: '70.00', unitType: 'GLASS', unitLabel: 'per glass', featured: true, img: 'khajur-doodh-glass.jpg', description: 'Milk blended with dates and dry fruits' },
    { name: 'Garam Thabdi', nameGu: 'ગરમ થાબડી', price: '40.00', unitType: 'BOWL', unitLabel: 'per bowl', featured: false, img: 'thabdi-doodh-bowl.jpg', description: 'Warm thabdi, the classic' },
  ] as const;

  for (const [i, m] of menu.entries()) {
    const exists = await Product.findOne({ where: { name: m.name }, paranoid: false });
    if (exists) continue;
    const p = await Product.create({
      categoryId: category.id,
      name: m.name,
      nameGu: m.nameGu,
      description: m.description,
      isFeatured: m.featured,
      imageUrl: brand(m.img).url,
      imagePublicId: brand(m.img).publicId,
      price: m.price,
      unitType: m.unitType,
      unitLabel: m.unitLabel,
      litresPerUnit: null,
      qtyStep: '1',
      minQty: '1',
      maxQty: '20',
      trackStock: true,
      stockQuantity: '50',
      lowStockThreshold: '5',
      isAvailable: true,
      sortOrder: (i + 1) * 10,
    });
    await ProductPriceHistory.create({
      productId: p.id,
      oldPrice: null,
      newPrice: m.price,
      reason: 'Initial price (from menu poster)',
      changedByAdminId: admin.id,
    });
    log(`  + product ${m.name}`);
  }

  // ---------- partners ----------
  if ((await Partner.count()) === 0) {
    const today = todayBusinessDate();
    for (const name of ['Kanj Patel', 'Rahul Patel', 'Amit Patel']) {
      await Partner.create({ name, joiningDate: today, isActive: true });
    }
    log('  + partners (Kanj, Rahul, Amit). Edit them in Admin > Partners');
  }

}

const isCli = process.argv[1] && /seed\.(ts|js)$/.test(process.argv[1]);
if (isCli) {
  (async () => {
    try {
      console.log('Seeding database...');
      await seed();
      console.log('Done.');
      console.log(`Admin login: ${env.SEED_ADMIN_USERNAME} / (SEED_ADMIN_PASSWORD from backend/.env)`);
    } catch (err) {
      console.error(err);
      process.exitCode = 1;
    } finally {
      await sequelize.close();
    }
  })();
}
