export const ORDER_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_TYPES = ['PAYMENT', 'REFUND'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const UNIT_TYPES = ['GLASS', 'KULHAD', 'BOWL', 'CUP', 'LITRE', 'ML', 'KG', 'GRAM', 'PIECE', 'PACKET'] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const SPLIT_TYPES = ['EQUAL_ALL_ACTIVE', 'SELECTED'] as const;
export type SplitType = (typeof SPLIT_TYPES)[number];

export const HISTORY_TYPES = ['CREATED', 'STATUS', 'PAYMENT', 'EDIT', 'NOTE'] as const;
export type HistoryType = (typeof HISTORY_TYPES)[number];

export const ORDER_SOURCES = ['QR', 'ADMIN'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const DATE_PRESETS = ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'last_7_days', 'last_30_days'] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

export const BULK_PRICE_MODES = ['set', 'increase_amount', 'decrease_amount', 'increase_percent', 'decrease_percent'] as const;
export type BulkPriceMode = (typeof BULK_PRICE_MODES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: 'Unpaid',
  PARTIALLY_PAID: 'Partially Paid',
  PAID: 'Paid',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank Transfer',
  OTHER: 'Other',
};

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
  GLASS: 'Glass',
  KULHAD: 'Kulhad',
  BOWL: 'Bowl',
  CUP: 'Cup',
  LITRE: 'Litre',
  ML: 'ml',
  KG: 'kg',
  GRAM: 'gram',
  PIECE: 'Piece',
  PACKET: 'Packet',
};

export const SPLIT_TYPE_LABELS: Record<SplitType, string> = {
  EQUAL_ALL_ACTIVE: 'Equally among all active partners',
  SELECTED: 'Among selected partners',
};

/** Allowed order status transitions (see PROJECT_CONTEXT.md §6.3). */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED', 'PENDING'],
  COMPLETED: ['IN_PROGRESS'],
  CANCELLED: [],
};

export const isEditableOrderStatus = (s: OrderStatus) => s === 'PENDING' || s === 'IN_PROGRESS';
