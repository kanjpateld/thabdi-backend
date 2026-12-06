import { describe, expect, it } from 'vitest';
import { splitEqually, suggestSettlements } from '../lib/split';
import { D } from '../lib/money';

const sum = (rows: { shareAmount: string }[]) => rows.reduce((a, r) => a.plus(D(r.shareAmount)), D(0)).toFixed(2);

describe('splitEqually', () => {
  it('splits evenly when divisible', () => {
    expect(splitEqually('600.00', [1, 2, 3]).map((s) => s.shareAmount)).toEqual(['200.00', '200.00', '200.00']);
  });

  it('gives leftover paise to the payer first, then lowest ids', () => {
    const rows = splitEqually('100.00', [1, 2, 3], 2);
    expect(rows).toEqual([
      { partnerId: 1, shareAmount: '33.33' },
      { partnerId: 2, shareAmount: '33.34' },
      { partnerId: 3, shareAmount: '33.33' },
    ]);
    const rows2 = splitEqually('200.00', [1, 2, 3], 3);
    expect(rows2.map((r) => r.shareAmount)).toEqual(['66.67', '66.66', '66.67']);
  });

  it('always sums exactly to the amount', () => {
    for (const amt of ['0.01', '0.02', '1.00', '99.99', '100.00', '12345.67', '9999999.99']) {
      for (const n of [1, 2, 3, 4, 7]) {
        const ids = Array.from({ length: n }, (_, i) => i + 1);
        expect(sum(splitEqually(amt, ids, 1))).toBe(D(amt).toFixed(2));
      }
    }
  });

  it('works for one partner and ignores duplicate ids', () => {
    expect(splitEqually('50.00', [5, 5])).toEqual([{ partnerId: 5, shareAmount: '50.00' }]);
  });
});

describe('suggestSettlements', () => {
  it('produces the minimal transfers', () => {
    const t = suggestSettlements([
      { partnerId: 1, name: 'Kanj', net: '-100.00' },
      { partnerId: 2, name: 'Rahul', net: '100.00' },
      { partnerId: 3, name: 'Amit', net: '0.00' },
    ]);
    expect(t).toEqual([{ fromPartnerId: 1, fromPartnerName: 'Kanj', toPartnerId: 2, toPartnerName: 'Rahul', amount: '100.00' }]);
  });

  it('handles several debtors and creditors and drops paise noise', () => {
    const t = suggestSettlements([
      { partnerId: 1, name: 'A', net: '-150.00' },
      { partnerId: 2, name: 'B', net: '-50.01' },
      { partnerId: 3, name: 'C', net: '120.00' },
      { partnerId: 4, name: 'D', net: '80.01' },
    ]);
    const total = t.reduce((a, x) => a.plus(D(x.amount)), D(0));
    expect(total.toFixed(2)).toBe('200.01');
    expect(t.every((x) => D(x.amount).gte(1))).toBe(true);
    expect(suggestSettlements([
      { partnerId: 1, name: 'A', net: '-0.01' },
      { partnerId: 2, name: 'B', net: '0.01' },
    ])).toEqual([]);
  });
});
