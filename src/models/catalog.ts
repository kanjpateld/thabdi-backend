import {
  DataTypes,
  Model,
  type CreationOptional,
  type ForeignKey,
  type InferAttributes,
  type InferCreationAttributes,
  type NonAttribute,
} from 'sequelize';
import { UNIT_TYPES, type UnitType } from '../common';
import { sequelize } from '../db/sequelize';
import type { Admin } from './admin';

export class ProductCategory extends Model<InferAttributes<ProductCategory>, InferCreationAttributes<ProductCategory>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare sortOrder: CreationOptional<number>;
  declare isActive: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
  declare products?: NonAttribute<Product[]>;
}

ProductCategory.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'product_categories' },
);

export class Product extends Model<InferAttributes<Product>, InferCreationAttributes<Product>> {
  declare id: CreationOptional<number>;
  declare categoryId: ForeignKey<ProductCategory['id']>;
  declare name: string;
  declare nameGu: CreationOptional<string | null>;
  declare description: CreationOptional<string | null>;
  declare isFeatured: CreationOptional<boolean>;
  declare imageUrl: CreationOptional<string | null>;
  declare imagePublicId: CreationOptional<string | null>;
  declare price: string;
  declare unitType: UnitType;
  declare unitLabel: string;
  declare litresPerUnit: CreationOptional<string | null>;
  declare qtyStep: CreationOptional<string>;
  declare minQty: CreationOptional<string>;
  declare maxQty: CreationOptional<string | null>;
  declare trackStock: CreationOptional<boolean>;
  declare stockQuantity: CreationOptional<string>;
  declare lowStockThreshold: CreationOptional<string | null>;
  declare isAvailable: CreationOptional<boolean>;
  declare sortOrder: CreationOptional<number>;
  declare deletedAt: CreationOptional<Date | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
  declare category?: NonAttribute<ProductCategory>;
}

Product.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    categoryId: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(120), allowNull: false },
    nameGu: DataTypes.STRING(120),
    description: DataTypes.TEXT,
    isFeatured: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    imageUrl: DataTypes.STRING(500),
    imagePublicId: DataTypes.STRING(255),
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    unitType: { type: DataTypes.ENUM(...UNIT_TYPES), allowNull: false },
    unitLabel: { type: DataTypes.STRING(40), allowNull: false },
    litresPerUnit: DataTypes.DECIMAL(10, 3),
    qtyStep: { type: DataTypes.DECIMAL(10, 3), allowNull: false, defaultValue: '1' },
    minQty: { type: DataTypes.DECIMAL(10, 3), allowNull: false, defaultValue: '1' },
    maxQty: DataTypes.DECIMAL(10, 3),
    trackStock: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    stockQuantity: { type: DataTypes.DECIMAL(10, 3), allowNull: false, defaultValue: '0' },
    lowStockThreshold: DataTypes.DECIMAL(10, 3),
    isAvailable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    deletedAt: DataTypes.DATE,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'products', paranoid: true },
);

export class ProductPriceHistory extends Model<
  InferAttributes<ProductPriceHistory>,
  InferCreationAttributes<ProductPriceHistory>
> {
  declare id: CreationOptional<number>;
  declare productId: ForeignKey<Product['id']>;
  declare oldPrice: string | null;
  declare newPrice: string;
  declare reason: CreationOptional<string | null>;
  declare changedByAdminId: number | null;
  declare createdAt: CreationOptional<Date>;
  declare changedBy?: NonAttribute<Admin>;
}

ProductPriceHistory.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    productId: { type: DataTypes.INTEGER, allowNull: false },
    oldPrice: DataTypes.DECIMAL(10, 2),
    newPrice: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    reason: DataTypes.STRING(200),
    changedByAdminId: DataTypes.INTEGER,
    createdAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'product_price_history', updatedAt: false },
);
