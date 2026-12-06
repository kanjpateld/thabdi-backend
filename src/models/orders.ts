import {
  DataTypes,
  Model,
  type CreationOptional,
  type ForeignKey,
  type InferAttributes,
  type InferCreationAttributes,
  type NonAttribute,
} from 'sequelize';
import {
  HISTORY_TYPES,
  ORDER_SOURCES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  type HistoryType,
  type OrderSource,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentType,
} from '../common';
import { sequelize } from '../db/sequelize';
import type { Admin } from './admin';

export class Order extends Model<InferAttributes<Order>, InferCreationAttributes<Order>> {
  declare id: CreationOptional<number>;
  declare orderNumber: string;
  declare customerName: string;
  declare customerMobile: string;
  declare deviceTokenHash: string | null;
  declare idempotencyKey: string;
  declare subtotal: string;
  declare discountAmount: CreationOptional<string>;
  declare totalAmount: string;
  declare amountPaid: CreationOptional<string>;
  declare totalMilkLitres: CreationOptional<string>;
  declare status: CreationOptional<OrderStatus>;
  declare paymentStatus: CreationOptional<PaymentStatus>;
  declare source: CreationOptional<OrderSource>;
  declare customerNote: CreationOptional<string | null>;
  declare adminNote: CreationOptional<string | null>;
  declare placedAt: Date;
  declare businessDate: string;
  declare completedAt: CreationOptional<Date | null>;
  declare cancelledAt: CreationOptional<Date | null>;
  declare cancelReason: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;

  declare items?: NonAttribute<OrderItem[]>;
  declare payments?: NonAttribute<Payment[]>;
  declare history?: NonAttribute<OrderStatusHistory[]>;
}

Order.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    orderNumber: { type: DataTypes.STRING(30), allowNull: false, unique: true },
    customerName: { type: DataTypes.STRING(80), allowNull: false },
    customerMobile: { type: DataTypes.STRING(10), allowNull: false },
    deviceTokenHash: DataTypes.CHAR(64),
    idempotencyKey: { type: DataTypes.UUID, allowNull: false, unique: true },
    subtotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    discountAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: '0' },
    totalAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    amountPaid: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: '0' },
    totalMilkLitres: { type: DataTypes.DECIMAL(10, 3), allowNull: false, defaultValue: '0' },
    status: { type: DataTypes.ENUM(...ORDER_STATUSES), allowNull: false, defaultValue: 'PENDING' },
    paymentStatus: { type: DataTypes.ENUM(...PAYMENT_STATUSES), allowNull: false, defaultValue: 'UNPAID' },
    source: { type: DataTypes.ENUM(...ORDER_SOURCES), allowNull: false, defaultValue: 'QR' },
    customerNote: DataTypes.STRING(300),
    adminNote: DataTypes.TEXT,
    placedAt: { type: DataTypes.DATE, allowNull: false },
    businessDate: { type: DataTypes.DATEONLY, allowNull: false },
    completedAt: DataTypes.DATE,
    cancelledAt: DataTypes.DATE,
    cancelReason: DataTypes.STRING(300),
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'orders' },
);

export class OrderItem extends Model<InferAttributes<OrderItem>, InferCreationAttributes<OrderItem>> {
  declare id: CreationOptional<number>;
  declare orderId: ForeignKey<Order['id']>;
  declare productId: number;
  declare productName: string;
  declare unitLabel: string;
  declare unitPrice: string;
  declare quantity: string;
  declare lineTotal: string;
  declare litresPerUnit: string | null;
  declare milkLitres: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

OrderItem.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    orderId: { type: DataTypes.BIGINT, allowNull: false },
    productId: { type: DataTypes.INTEGER, allowNull: false },
    productName: { type: DataTypes.STRING(120), allowNull: false },
    unitLabel: { type: DataTypes.STRING(40), allowNull: false },
    unitPrice: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    quantity: { type: DataTypes.DECIMAL(10, 3), allowNull: false },
    lineTotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    litresPerUnit: DataTypes.DECIMAL(10, 3),
    milkLitres: { type: DataTypes.DECIMAL(10, 3), allowNull: false, defaultValue: '0' },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'order_items' },
);

export class OrderStatusHistory extends Model<
  InferAttributes<OrderStatusHistory>,
  InferCreationAttributes<OrderStatusHistory>
> {
  declare id: CreationOptional<number>;
  declare orderId: ForeignKey<Order['id']>;
  declare changeType: HistoryType;
  declare fromValue: CreationOptional<string | null>;
  declare toValue: CreationOptional<string | null>;
  declare details: CreationOptional<Record<string, unknown> | null>;
  declare note: CreationOptional<string | null>;
  declare changedByAdminId: number | null;
  declare createdAt: CreationOptional<Date>;
  declare changedBy?: NonAttribute<Admin>;
}

OrderStatusHistory.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    orderId: { type: DataTypes.BIGINT, allowNull: false },
    changeType: { type: DataTypes.ENUM(...HISTORY_TYPES), allowNull: false },
    fromValue: DataTypes.STRING(50),
    toValue: DataTypes.STRING(50),
    details: DataTypes.JSONB,
    note: DataTypes.STRING(500),
    changedByAdminId: DataTypes.INTEGER,
    createdAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'order_status_history', updatedAt: false },
);

export class Payment extends Model<InferAttributes<Payment>, InferCreationAttributes<Payment>> {
  declare id: CreationOptional<number>;
  declare orderId: ForeignKey<Order['id']>;
  declare type: PaymentType;
  declare amount: string;
  declare method: PaymentMethod;
  declare reference: CreationOptional<string | null>;
  declare receivedAt: Date;
  declare businessDate: string;
  declare note: CreationOptional<string | null>;
  declare recordedByAdminId: number;
  declare isVoid: CreationOptional<boolean>;
  declare voidedAt: CreationOptional<Date | null>;
  declare voidedByAdminId: CreationOptional<number | null>;
  declare voidReason: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
  declare recordedBy?: NonAttribute<Admin>;
}

Payment.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    orderId: { type: DataTypes.BIGINT, allowNull: false },
    type: { type: DataTypes.ENUM(...PAYMENT_TYPES), allowNull: false, defaultValue: 'PAYMENT' },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    method: { type: DataTypes.ENUM(...PAYMENT_METHODS), allowNull: false },
    reference: DataTypes.STRING(100),
    receivedAt: { type: DataTypes.DATE, allowNull: false },
    businessDate: { type: DataTypes.DATEONLY, allowNull: false },
    note: DataTypes.STRING(300),
    recordedByAdminId: { type: DataTypes.INTEGER, allowNull: false },
    isVoid: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    voidedAt: DataTypes.DATE,
    voidedByAdminId: DataTypes.INTEGER,
    voidReason: DataTypes.STRING(300),
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'payments' },
);
