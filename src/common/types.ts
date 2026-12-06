import type {
  HistoryType,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  SplitType,
  UnitType,
} from './enums';

/** Money and quantities are transported as decimal strings, e.g. "120.00". */
export type Money = string;

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
export interface ListResponse<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}
export interface ItemResponse<T> {
  data: T;
}

export type DateRange = {
  from: string;
  to: string;
}

// ---------- Shop ----------
export interface ShopContact {
  name: string;
  phone: string;
}
export interface PublicShop {
  shopName: string;
  shopNamePrefix: string | null;
  tagline: string | null;
  taglineGu: string | null;
  promiseText: string | null;
  promiseSubtext: string | null;
  highlights: string[];
  trustLine: string | null;
  logoUrl: string | null;
  contacts: ShopContact[];
  address: string | null;
  addressGu: string | null;
  mapUrl: string | null;
  currency: string;
  currencySymbol: string;
  orderingEnabled: boolean;
}
export interface ShopSettings extends PublicShop {
  timezone: string;
  orderPrefix: string;
  publicOrderUrl: string;
  defaultSplitType: SplitType;
  logoPublicId: string | null;
  updatedAt: string;
}

// ---------- Catalog ----------
export type StockStatus = 'AVAILABLE' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export interface MenuProduct {
  id: number;
  categoryId: number;
  name: string;
  nameGu: string | null;
  description: string | null;
  imageUrl: string | null;
  price: Money;
  unitType: UnitType;
  unitLabel: string;
  qtyStep: string;
  minQty: string;
  maxQty: string | null;
  isFeatured: boolean;
  stockStatus: StockStatus;
  /** Only present when stock is tracked. */
  availableQty: string | null;
}
export interface MenuCategory {
  id: number;
  name: string;
  products: MenuProduct[];
}
export interface PublicMenu {
  categories: MenuCategory[];
}

export interface ProductCategory {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface AdminProduct {
  id: number;
  categoryId: number;
  categoryName?: string;
  name: string;
  nameGu: string | null;
  description: string | null;
  isFeatured: boolean;
  imageUrl: string | null;
  imagePublicId: string | null;
  price: Money;
  unitType: UnitType;
  unitLabel: string;
  litresPerUnit: string | null;
  qtyStep: string;
  minQty: string;
  maxQty: string | null;
  trackStock: boolean;
  stockQuantity: string;
  lowStockThreshold: string | null;
  isAvailable: boolean;
  sortOrder: number;
  stockStatus: StockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PriceHistoryEntry {
  id: number;
  productId: number;
  oldPrice: Money | null;
  newPrice: Money;
  reason: string | null;
  changedBy: string | null;
  createdAt: string;
}

export interface BulkPricePreviewRow {
  productId: number;
  name: string;
  oldPrice: Money;
  newPrice: Money;
}

// ---------- Orders ----------
export interface OrderItemDto {
  id: number;
  productId: number;
  productName: string;
  unitLabel: string;
  unitPrice: Money;
  quantity: string;
  lineTotal: Money;
  milkLitres: string;
}

export interface PublicOrder {
  orderNumber: string;
  customerName: string;
  customerMobileMasked: string;
  placedAt: string;
  businessDate: string;
  items: Omit<OrderItemDto, 'id' | 'productId' | 'milkLitres'>[];
  subtotal: Money;
  discountAmount: Money;
  totalAmount: Money;
  amountPaid: Money;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  customerNote: string | null;
}
export interface PlaceOrderResponse {
  order: PublicOrder;
  deviceToken: string;
  duplicate: boolean;
}

export interface AdminOrderListItem {
  id: number;
  orderNumber: string;
  customerName: string;
  customerMobile: string;
  placedAt: string;
  businessDate: string;
  itemsSummary: string;
  totalQuantity: string;
  itemCount: number;
  totalAmount: Money;
  amountPaid: Money;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  source: OrderSource;
}

export interface PaymentDto {
  id: number;
  type: PaymentType;
  amount: Money;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  receivedAt: string;
  recordedBy: string | null;
  isVoid: boolean;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface OrderHistoryDto {
  id: number;
  changeType: HistoryType;
  fromValue: string | null;
  toValue: string | null;
  details: unknown;
  note: string | null;
  changedBy: string | null;
  createdAt: string;
}

export interface AdminOrderDetail {
  id: number;
  orderNumber: string;
  customerName: string;
  customerMobile: string;
  customerNote: string | null;
  adminNote: string | null;
  placedAt: string;
  businessDate: string;
  subtotal: Money;
  discountAmount: Money;
  totalAmount: Money;
  amountPaid: Money;
  balanceDue: Money;
  totalMilkLitres: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  source: OrderSource;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: OrderItemDto[];
  payments: PaymentDto[];
  history: OrderHistoryDto[];
}

// ---------- Dashboard & reports ----------
export interface SalesSummary {
  range: DateRange;
  totalOrders: number;
  pendingOrders: number;
  inProgressOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  sales: Money;
  completedSales: Money;
  collected: Money;
  pendingPayment: Money;
  milkLitres: string;
  itemsSold: string;
}

export interface DailyReportRow {
  date: string;
  orders: number;
  cancelledOrders: number;
  itemsSold: string;
  milkLitres: string;
  sales: Money;
  completedSales: Money;
  collected: Money;
  pendingPayment: Money;
}
export interface DailyReport {
  range: DateRange;
  rows: DailyReportRow[];
  totals: Omit<DailyReportRow, 'date'>;
}

export interface ProductSalesRow {
  productId: number;
  productName: string;
  orders: number;
  quantity: string;
  milkLitres: string;
  revenue: Money;
}

export interface DashboardCharts {
  daily: { date: string; sales: number; collected: number; orders: number }[];
  statusSplit: { status: OrderStatus; count: number }[];
  topProducts: ProductSalesRow[];
}

// ---------- Partners & expenses ----------
export interface Partner {
  id: number;
  name: string;
  mobile: string | null;
  joiningDate: string;
  isActive: boolean;
  deactivatedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface PartnerBalance {
  partnerId: number;
  name: string;
  isActive: boolean;
  paid: Money;
  share: Money;
  sent: Money;
  received: Money;
  /** paid - share (within range) */
  expenseBalance: Money;
  /** paid - share + sent - received (within range) */
  periodNet: Money;
  /** all-time net balance; positive = receivable, negative = owes */
  allTimeNet: Money;
  owes: Money;
  receivable: Money;
}

export interface PartnerWithBalance extends Partner {
  balance: PartnerBalance;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  isActive: boolean;
  sortOrder: number;
  expenseCount?: number;
}

export interface ExpenseShareDto {
  partnerId: number;
  partnerName: string;
  shareAmount: Money;
}

export interface ExpenseDto {
  id: number;
  title: string;
  amount: Money;
  paidByPartnerId: number;
  paidByName: string;
  categoryId: number;
  categoryName: string;
  expenseDate: string;
  description: string | null;
  receiptUrl: string | null;
  splitType: SplitType;
  isVoid: boolean;
  voidReason: string | null;
  createdAt: string;
  shares: ExpenseShareDto[];
}

export interface SplitPreview {
  amount: Money;
  shares: ExpenseShareDto[];
}

export interface SettlementDto {
  id: number;
  fromPartnerId: number;
  fromPartnerName: string;
  toPartnerId: number;
  toPartnerName: string;
  amount: Money;
  settlementDate: string;
  paymentMethod: PaymentMethod;
  notes: string | null;
  isVoid: boolean;
  voidReason: string | null;
  createdAt: string;
}

export interface SettlementSuggestion {
  fromPartnerId: number;
  fromPartnerName: string;
  toPartnerId: number;
  toPartnerName: string;
  amount: Money;
}

export interface PartnerFinanceSummary {
  range: DateRange;
  totalExpenses: Money;
  expenseCount: number;
  activePartnerCount: number;
  equalSharePerPartner: Money;
  totalOwed: Money;
  partners: PartnerBalance[];
}

export interface CategoryBreakdownRow {
  categoryId: number;
  categoryName: string;
  total: Money;
  count: number;
}

export interface PartnerDetail extends PartnerWithBalance {
  expensesPaid: ExpenseDto[];
  sharesCharged: (ExpenseShareDto & { expenseId: number; title: string; expenseDate: string; amount: Money; paidByName: string })[];
  settlements: SettlementDto[];
}

export interface AdminProfile {
  id: number;
  name: string;
  username: string;
  lastLoginAt: string | null;
}
