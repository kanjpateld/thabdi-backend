import { D } from './money';

export interface ShareRow {
  partnerId: number;
  shareAmount: string;
}

/**
 * Split an amount equally among partners, in paise. Leftover paise (e.g. ₹100 / 3)
 * go first to the payer (they absorb the rounding on their own expense), then to the
 * lowest partner ids. Deterministic, and the shares always sum to the amount exactly.
 */
export function splitEqually(amount: string, partnerIds: number[], payerId?: number): ShareRow[] {
  const ids = [...new Set(partnerIds)].sort((a, b) => a - b);
  if (ids.length === 0) throw new Error('splitEqually: no partners');
  const paise = D(amount).mul(100);
  if (!paise.isInteger() || paise.isNegative()) throw new Error('splitEqually: invalid amount');
  const total = BigInt(paise.toFixed(0));
  const n = BigInt(ids.length);
  const base = total / n;
  let rem = total - base * n;
  const extra = new Map<number, bigint>();
  const order = payerId !== undefined && ids.includes(payerId) ? [payerId, ...ids.filter((id) => id !== payerId)] : ids;
  for (const id of order) {
    if (rem <= 0n) break;
    extra.set(id, 1n);
    rem -= 1n;
  }
  return ids.map((partnerId) => {
    const share = base + (extra.get(partnerId) ?? 0n);
    return { partnerId, shareAmount: D(share.toString()).div(100).toFixed(2) };
  });
}

/** Transfers smaller than this are paise-level rounding noise and are not suggested. */
export const MIN_SUGGESTED_TRANSFER = '1.00';

export interface NetBalance {
  partnerId: number;
  name: string;
  net: string; // positive = receivable, negative = owes
}

export interface Transfer {
  fromPartnerId: number;
  fromPartnerName: string;
  toPartnerId: number;
  toPartnerName: string;
  amount: string;
}

/** Greedy minimal settlement: largest debtor pays largest creditor until all balances clear. */
export function suggestSettlements(balances: NetBalance[]): Transfer[] {
  const debtors = balances
    .map((b) => ({ ...b, paise: BigInt(D(b.net).mul(100).toFixed(0)) }))
    .filter((b) => b.paise < 0n)
    .map((b) => ({ ...b, paise: -b.paise }));
  const creditors = balances
    .map((b) => ({ ...b, paise: BigInt(D(b.net).mul(100).toFixed(0)) }))
    .filter((b) => b.paise > 0n);

  const transfers: Transfer[] = [];
  const byDesc = (a: { paise: bigint; partnerId: number }, b: { paise: bigint; partnerId: number }) =>
    a.paise === b.paise ? a.partnerId - b.partnerId : a.paise > b.paise ? -1 : 1;

  while (debtors.some((d) => d.paise > 0n) && creditors.some((c) => c.paise > 0n)) {
    debtors.sort(byDesc);
    creditors.sort(byDesc);
    const d = debtors[0];
    const c = creditors[0];
    const amt = d.paise < c.paise ? d.paise : c.paise;
    transfers.push({
      fromPartnerId: d.partnerId,
      fromPartnerName: d.name,
      toPartnerId: c.partnerId,
      toPartnerName: c.name,
      amount: D(amt.toString()).div(100).toFixed(2),
    });
    d.paise -= amt;
    c.paise -= amt;
  }
  return transfers.filter((t) => D(t.amount).gte(MIN_SUGGESTED_TRANSFER));
}
