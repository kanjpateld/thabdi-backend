import Decimal from 'decimal.js';

Decimal.set({ precision: 30, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export type Numeric = string | number | Decimal | null | undefined;

export const D = (v: Numeric) => new Decimal(v === null || v === undefined || v === '' ? 0 : v);

/** Format to a 2-decimal money string. */
export const money = (v: Numeric) => D(v).toFixed(2);

/** Format to a 3-decimal quantity string. */
export const qty = (v: Numeric) => D(v).toFixed(3);

/** Trim trailing zeros for display-ish quantities ("2.000" -> "2"). */
export const qtyPlain = (v: Numeric) => D(v).toDecimalPlaces(3).toString();

export const sumMoney = (values: Numeric[]) => values.reduce<Decimal>((acc, v) => acc.plus(D(v)), D(0));

export const toNumber = (v: Numeric) => D(v).toNumber();
