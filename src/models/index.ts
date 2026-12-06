import { Admin } from './admin';
import { ShopSettings } from './shopSettings';
import { Product, ProductCategory, ProductPriceHistory } from './catalog';
import { Order, OrderItem, OrderStatusHistory, Payment } from './orders';
import { Expense, ExpenseCategory, ExpenseShare, Partner, PartnerSettlement } from './finance';

// ---------- associations ----------
ProductCategory.hasMany(Product, { foreignKey: 'categoryId', as: 'products' });
Product.belongsTo(ProductCategory, { foreignKey: 'categoryId', as: 'category' });

Product.hasMany(ProductPriceHistory, { foreignKey: 'productId', as: 'priceHistory' });
ProductPriceHistory.belongsTo(Product, { foreignKey: 'productId', as: 'product' });
ProductPriceHistory.belongsTo(Admin, { foreignKey: 'changedByAdminId', as: 'changedBy' });

Order.hasMany(OrderItem, { foreignKey: 'orderId', as: 'items' });
OrderItem.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

Order.hasMany(Payment, { foreignKey: 'orderId', as: 'payments' });
Payment.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
Payment.belongsTo(Admin, { foreignKey: 'recordedByAdminId', as: 'recordedBy' });

Order.hasMany(OrderStatusHistory, { foreignKey: 'orderId', as: 'history' });
OrderStatusHistory.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
OrderStatusHistory.belongsTo(Admin, { foreignKey: 'changedByAdminId', as: 'changedBy' });

Expense.belongsTo(Partner, { foreignKey: 'paidByPartnerId', as: 'paidBy' });
Expense.belongsTo(ExpenseCategory, { foreignKey: 'categoryId', as: 'category' });
Expense.hasMany(ExpenseShare, { foreignKey: 'expenseId', as: 'shares' });
ExpenseShare.belongsTo(Expense, { foreignKey: 'expenseId', as: 'expense' });
ExpenseShare.belongsTo(Partner, { foreignKey: 'partnerId', as: 'partner' });

PartnerSettlement.belongsTo(Partner, { foreignKey: 'fromPartnerId', as: 'fromPartner' });
PartnerSettlement.belongsTo(Partner, { foreignKey: 'toPartnerId', as: 'toPartner' });

export {
  Admin,
  ShopSettings,
  Product,
  ProductCategory,
  ProductPriceHistory,
  Order,
  OrderItem,
  OrderStatusHistory,
  Payment,
  Partner,
  ExpenseCategory,
  Expense,
  ExpenseShare,
  PartnerSettlement,
};
