import {
  DataTypes,
  Model,
  type CreationOptional,
  type ForeignKey,
  type InferAttributes,
  type InferCreationAttributes,
  type NonAttribute,
} from 'sequelize';
import { PAYMENT_METHODS, SPLIT_TYPES, type PaymentMethod, type SplitType } from '../common';
import { sequelize } from '../db/sequelize';

export class Partner extends Model<InferAttributes<Partner>, InferCreationAttributes<Partner>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare mobile: CreationOptional<string | null>;
  declare joiningDate: string;
  declare isActive: CreationOptional<boolean>;
  declare deactivatedAt: CreationOptional<string | null>;
  declare notes: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Partner.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    mobile: DataTypes.STRING(10),
    joiningDate: { type: DataTypes.DATEONLY, allowNull: false },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    deactivatedAt: DataTypes.DATEONLY,
    notes: DataTypes.TEXT,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'partners' },
);

export class ExpenseCategory extends Model<InferAttributes<ExpenseCategory>, InferCreationAttributes<ExpenseCategory>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare isActive: CreationOptional<boolean>;
  declare sortOrder: CreationOptional<number>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

ExpenseCategory.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'expense_categories' },
);

export class Expense extends Model<InferAttributes<Expense>, InferCreationAttributes<Expense>> {
  declare id: CreationOptional<number>;
  declare title: string;
  declare amount: string;
  declare paidByPartnerId: ForeignKey<Partner['id']>;
  declare categoryId: ForeignKey<ExpenseCategory['id']>;
  declare expenseDate: string;
  declare description: CreationOptional<string | null>;
  declare receiptUrl: CreationOptional<string | null>;
  declare receiptPublicId: CreationOptional<string | null>;
  declare splitType: SplitType;
  declare isVoid: CreationOptional<boolean>;
  declare voidReason: CreationOptional<string | null>;
  declare voidedAt: CreationOptional<Date | null>;
  declare createdByAdminId: number;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;

  declare paidBy?: NonAttribute<Partner>;
  declare category?: NonAttribute<ExpenseCategory>;
  declare shares?: NonAttribute<ExpenseShare[]>;
}

Expense.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    title: { type: DataTypes.STRING(150), allowNull: false },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    paidByPartnerId: { type: DataTypes.INTEGER, allowNull: false },
    categoryId: { type: DataTypes.INTEGER, allowNull: false },
    expenseDate: { type: DataTypes.DATEONLY, allowNull: false },
    description: DataTypes.TEXT,
    receiptUrl: DataTypes.STRING(500),
    receiptPublicId: DataTypes.STRING(255),
    splitType: { type: DataTypes.ENUM(...SPLIT_TYPES), allowNull: false },
    isVoid: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    voidReason: DataTypes.STRING(300),
    voidedAt: DataTypes.DATE,
    createdByAdminId: { type: DataTypes.INTEGER, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'expenses' },
);

export class ExpenseShare extends Model<InferAttributes<ExpenseShare>, InferCreationAttributes<ExpenseShare>> {
  declare id: CreationOptional<number>;
  declare expenseId: ForeignKey<Expense['id']>;
  declare partnerId: ForeignKey<Partner['id']>;
  declare shareAmount: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
  declare partner?: NonAttribute<Partner>;
  declare expense?: NonAttribute<Expense>;
}

ExpenseShare.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    expenseId: { type: DataTypes.INTEGER, allowNull: false },
    partnerId: { type: DataTypes.INTEGER, allowNull: false },
    shareAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'expense_shares' },
);

export class PartnerSettlement extends Model<
  InferAttributes<PartnerSettlement>,
  InferCreationAttributes<PartnerSettlement>
> {
  declare id: CreationOptional<number>;
  declare fromPartnerId: ForeignKey<Partner['id']>;
  declare toPartnerId: ForeignKey<Partner['id']>;
  declare amount: string;
  declare settlementDate: string;
  declare paymentMethod: PaymentMethod;
  declare notes: CreationOptional<string | null>;
  declare isVoid: CreationOptional<boolean>;
  declare voidReason: CreationOptional<string | null>;
  declare createdByAdminId: number;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
  declare fromPartner?: NonAttribute<Partner>;
  declare toPartner?: NonAttribute<Partner>;
}

PartnerSettlement.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    fromPartnerId: { type: DataTypes.INTEGER, allowNull: false },
    toPartnerId: { type: DataTypes.INTEGER, allowNull: false },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    settlementDate: { type: DataTypes.DATEONLY, allowNull: false },
    paymentMethod: { type: DataTypes.ENUM(...PAYMENT_METHODS), allowNull: false },
    notes: DataTypes.STRING(500),
    isVoid: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    voidReason: DataTypes.STRING(300),
    createdByAdminId: { type: DataTypes.INTEGER, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'partner_settlements' },
);
