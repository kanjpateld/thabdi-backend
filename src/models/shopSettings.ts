import { DataTypes, Model, type CreationOptional, type InferAttributes, type InferCreationAttributes } from 'sequelize';
import type { ShopContact, SplitType } from '../common';
import { sequelize } from '../db/sequelize';

export class ShopSettings extends Model<InferAttributes<ShopSettings>, InferCreationAttributes<ShopSettings>> {
  declare id: CreationOptional<number>;
  declare shopName: string;
  declare shopNamePrefix: CreationOptional<string | null>;
  declare tagline: CreationOptional<string | null>;
  declare taglineGu: CreationOptional<string | null>;
  declare promiseText: CreationOptional<string | null>;
  declare promiseSubtext: CreationOptional<string | null>;
  declare highlights: CreationOptional<string[]>;
  declare trustLine: CreationOptional<string | null>;
  declare logoUrl: CreationOptional<string | null>;
  declare logoPublicId: CreationOptional<string | null>;
  declare contacts: CreationOptional<ShopContact[]>;
  declare address: CreationOptional<string | null>;
  declare addressGu: CreationOptional<string | null>;
  declare mapUrl: CreationOptional<string | null>;
  declare currency: CreationOptional<string>;
  declare currencySymbol: CreationOptional<string>;
  declare timezone: CreationOptional<string>;
  declare orderingEnabled: CreationOptional<boolean>;
  declare orderPrefix: CreationOptional<string>;
  declare publicOrderUrl: string;
  declare defaultSplitType: CreationOptional<SplitType>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

ShopSettings.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, defaultValue: 1 },
    shopName: { type: DataTypes.STRING(120), allowNull: false },
    shopNamePrefix: DataTypes.STRING(60),
    tagline: DataTypes.STRING(200),
    taglineGu: DataTypes.STRING(200),
    promiseText: DataTypes.STRING(200),
    promiseSubtext: DataTypes.STRING(200),
    highlights: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    trustLine: DataTypes.STRING(200),
    logoUrl: DataTypes.STRING(500),
    logoPublicId: DataTypes.STRING(255),
    contacts: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    address: DataTypes.TEXT,
    addressGu: DataTypes.TEXT,
    mapUrl: DataTypes.STRING(500),
    currency: { type: DataTypes.CHAR(3), allowNull: false, defaultValue: 'INR' },
    currencySymbol: { type: DataTypes.STRING(5), allowNull: false, defaultValue: '₹' },
    timezone: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'Asia/Kolkata' },
    orderingEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    orderPrefix: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'ORD' },
    publicOrderUrl: { type: DataTypes.STRING(300), allowNull: false },
    defaultSplitType: { type: DataTypes.ENUM('EQUAL_ALL_ACTIVE', 'SELECTED'), allowNull: false, defaultValue: 'EQUAL_ALL_ACTIVE' },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'shop_settings' },
);
