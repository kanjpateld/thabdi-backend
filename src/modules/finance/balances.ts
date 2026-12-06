import { QueryTypes } from 'sequelize';
import type { DateRange, PartnerBalance } from '../../common';
import { sequelize } from '../../db/sequelize';
import { D, money } from '../../lib/money';

interface RawRow {
  id: number;
  name: string;
  is_active: boolean;
  paid: string;
  share: string;
  sent: string;
  received: string;
}

/**
 * Partner balance (PROJECT_CONTEXT.md §6.9), non-void records only:
 *   net = paid - share + sent - received
 * Positive = partner should receive money; negative = partner owes money.
 * With a range, expenses are filtered by expense_date and settlements by settlement_date.
 */
async function rawBalances(range: DateRange | null): Promise<RawRow[]> {
  const eDate = range ? 'AND e.expense_date BETWEEN :from AND :to' : '';
  const sDate = range ? 'AND s.settlement_date BETWEEN :from AND :to' : '';
  return sequelize.query<RawRow>(
    `WITH paid AS (
        SELECT e.paid_by_partner_id AS pid, SUM(e.amount) AS v FROM expenses e
         WHERE NOT e.is_void ${eDate} GROUP BY 1
      ), share AS (
        SELECT es.partner_id AS pid, SUM(es.share_amount) AS v FROM expense_shares es
          JOIN expenses e ON e.id = es.expense_id
         WHERE NOT e.is_void ${eDate} GROUP BY 1
      ), sent AS (
        SELECT s.from_partner_id AS pid, SUM(s.amount) AS v FROM partner_settlements s
         WHERE NOT s.is_void ${sDate} GROUP BY 1
      ), recv AS (
        SELECT s.to_partner_id AS pid, SUM(s.amount) AS v FROM partner_settlements s
         WHERE NOT s.is_void ${sDate} GROUP BY 1
      )
      SELECT p.id, p.name, p.is_active,
             COALESCE(paid.v, 0)::text AS paid,
             COALESCE(share.v, 0)::text AS share,
             COALESCE(sent.v, 0)::text AS sent,
             COALESCE(recv.v, 0)::text AS received
        FROM partners p
        LEFT JOIN paid ON paid.pid = p.id
        LEFT JOIN share ON share.pid = p.id
        LEFT JOIN sent ON sent.pid = p.id
        LEFT JOIN recv ON recv.pid = p.id
       ORDER BY p.is_active DESC, p.id ASC`,
    { replacements: range ?? {}, type: QueryTypes.SELECT },
  );
}

const net = (r: RawRow) => D(r.paid).minus(D(r.share)).plus(D(r.sent)).minus(D(r.received));

export async function partnerBalances(range: DateRange | null = null): Promise<PartnerBalance[]> {
  const [period, allTime] = await Promise.all([range ? rawBalances(range) : Promise.resolve(null), rawBalances(null)]);
  const allById = new Map(allTime.map((r) => [r.id, r]));
  const rows = period ?? allTime;
  return rows.map((r) => {
    const all = net(allById.get(r.id)!);
    return {
      partnerId: r.id,
      name: r.name,
      isActive: r.is_active,
      paid: money(r.paid),
      share: money(r.share),
      sent: money(r.sent),
      received: money(r.received),
      expenseBalance: money(D(r.paid).minus(D(r.share))),
      periodNet: money(net(r)),
      allTimeNet: money(all),
      owes: money(all.isNegative() ? all.neg() : 0),
      receivable: money(all.isPositive() && !all.isZero() ? all : 0),
    };
  });
}

export async function balanceFor(partnerId: number) {
  const all = await partnerBalances(null);
  return all.find((b) => b.partnerId === partnerId)!;
}
