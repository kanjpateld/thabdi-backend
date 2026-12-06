import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { adminAgent, closeDb, makePartners, resetData, xhr } from './helpers';
import { ExpenseCategory } from '../models';
import { D } from '../lib/money';
import { todayBusinessDate } from '../lib/time';

beforeEach(resetData);
afterAll(closeDb);

type Agent = Awaited<ReturnType<typeof adminAgent>>;

const addExpense = async (agent: Agent, title: string, amount: string, paidBy: number, extra: object = {}) => {
  const cat = (await ExpenseCategory.findOne())!;
  const res = await agent
    .post('/api/admin/expenses')
    .set(xhr)
    .send({ title, amount, paidByPartnerId: paidBy, categoryId: cat.id, expenseDate: todayBusinessDate(), splitType: 'EQUAL_ALL_ACTIVE', ...extra });
  expect(res.status).toBe(201);
  return res.body.data;
};

const balances = async (agent: Agent) => {
  const res = await agent.get('/api/admin/partners?status=all');
  return Object.fromEntries(res.body.data.map((p: { name: string; balance: { allTimeNet: string } }) => [p.name, p.balance.allTimeNet]));
};

describe('expense sharing (PROJECT_CONTEXT §6.8 / §6.9)', () => {
  it('matches the worked example: Kanj -100, Rahul +100, Amit 0 (within paise rounding)', async () => {
    const [kanj, rahul, amit] = await makePartners(['Kanj', 'Rahul', 'Amit']);
    const agent = await adminAgent();
    await addExpense(agent, 'Milk Purchase', '100', kanj.id);
    await addExpense(agent, 'Supplies', '300', rahul.id);
    await addExpense(agent, 'Transportation', '200', amit.id);

    const b = await balances(agent);
    const near = (v: string, target: number) => D(v).minus(target).abs().lte('0.01');
    expect(near(b.Kanj, -100)).toBe(true);
    expect(near(b.Rahul, 100)).toBe(true);
    expect(near(b.Amit, 0)).toBe(true);
    const total = Object.values(b).reduce((a, v) => a.plus(D(v as string)), D(0));
    expect(total.toFixed(2)).toBe('0.00');

    const summary = (await agent.get('/api/admin/partner-finance/summary?preset=this_month')).body.data;
    expect(summary).toMatchObject({ totalExpenses: '600.00', equalSharePerPartner: '200.00', activePartnerCount: 3 });
  });

  it('is exact when amounts divide evenly', async () => {
    const [kanj, rahul, amit] = await makePartners(['Kanj', 'Rahul', 'Amit']);
    const agent = await adminAgent();
    await addExpense(agent, 'Milk', '90', kanj.id);
    await addExpense(agent, 'Supplies', '300', rahul.id);
    await addExpense(agent, 'Transport', '210', amit.id);
    expect(await balances(agent)).toEqual({ Kanj: '-110.00', Rahul: '100.00', Amit: '10.00' });
  });

  it('settlements update balances without touching expenses', async () => {
    const [kanj, rahul] = await makePartners(['Kanj', 'Rahul', 'Amit']);
    const agent = await adminAgent();
    await addExpense(agent, 'Supplies', '300', rahul.id);
    const before = await agent.get('/api/admin/expenses');
    const s = await agent
      .post('/api/admin/settlements')
      .set(xhr)
      .send({ fromPartnerId: kanj.id, toPartnerId: rahul.id, amount: '100', settlementDate: todayBusinessDate(), paymentMethod: 'UPI' });
    expect(s.status).toBe(201);
    expect(await balances(agent)).toEqual({ Kanj: '0.00', Rahul: '100.00', Amit: '-100.00' });
    const after = await agent.get('/api/admin/expenses');
    expect(after.body.data).toEqual(before.body.data);

    const sug = (await agent.get('/api/admin/settlements/suggestions')).body.data;
    expect(sug).toEqual([expect.objectContaining({ fromPartnerName: 'Amit', toPartnerName: 'Rahul', amount: '100.00' })]);

    await agent.post(`/api/admin/settlements/${s.body.data.id}/void`).set(xhr).send({ reason: 'mistake' }).expect(200);
    expect((await balances(agent)).Kanj).toBe('-100.00');
  });

  it('a new partner shares only future expenses; old shares stay frozen', async () => {
    const [kanj] = await makePartners(['Kanj', 'Rahul', 'Amit']);
    const agent = await adminAgent();
    const e1 = await addExpense(agent, 'Old', '300', kanj.id);
    await agent.post('/api/admin/partners').set(xhr).send({ name: 'Dishant', joiningDate: todayBusinessDate() }).expect(201);
    const e2 = await addExpense(agent, 'New', '400', kanj.id);

    expect(e1.shares).toHaveLength(3);
    expect(e2.shares).toHaveLength(4);
    expect(e2.shares.every((s: { shareAmount: string }) => s.shareAmount === '100.00')).toBe(true);
    const e1again = (await agent.get(`/api/admin/expenses/${e1.id}`)).body.data;
    expect(e1again.shares).toEqual(e1.shares);
  });

  it('excludes partners who joined after a back-dated expense, and inactive partners', async () => {
    const [kanj, rahul] = await makePartners(['Kanj', 'Rahul'], '2026-01-01');
    await makePartners(['Late'], '2026-11-01');
    const agent = await adminAgent();
    const e = await addExpense(agent, 'Back-dated', '100', kanj.id, { expenseDate: '2026-06-01' });
    expect(e.shares.map((s: { partnerName: string }) => s.partnerName)).toEqual(['Kanj', 'Rahul']);

    await agent.patch(`/api/admin/partners/${rahul.id}/status`).set(xhr).send({ isActive: false }).expect(200);
    const e2 = await addExpense(agent, 'After deactivate', '100', kanj.id);
    expect(e2.shares.map((s: { partnerName: string }) => s.partnerName)).toEqual(['Kanj', 'Late']);
  });

  it('supports sharing among selected partners and voiding expenses', async () => {
    const [kanj, rahul, amit] = await makePartners(['Kanj', 'Rahul', 'Amit']);
    const agent = await adminAgent();
    const e = await addExpense(agent, 'Only two', '100', amit.id, { splitType: 'SELECTED', partnerIds: [kanj.id, rahul.id] });
    expect(e.shares.map((s: { shareAmount: string }) => s.shareAmount)).toEqual(['50.00', '50.00']);
    expect(await balances(agent)).toEqual({ Kanj: '-50.00', Rahul: '-50.00', Amit: '100.00' });

    await agent.post(`/api/admin/expenses/${e.id}/void`).set(xhr).send({ reason: 'duplicate' }).expect(200);
    expect(await balances(agent)).toEqual({ Kanj: '0.00', Rahul: '0.00', Amit: '0.00' });
  });

  it('editing the amount re-splits among the originally stored partners', async () => {
    const [kanj] = await makePartners(['Kanj', 'Rahul']);
    const agent = await adminAgent();
    const e = await addExpense(agent, 'Milk', '100', kanj.id);
    await agent.post('/api/admin/partners').set(xhr).send({ name: 'New', joiningDate: todayBusinessDate() }).expect(201);
    const r = await agent.put(`/api/admin/expenses/${e.id}`).set(xhr).send({ amount: '200' });
    expect(r.body.data.shares.map((s: { partnerName: string; shareAmount: string }) => `${s.partnerName}:${s.shareAmount}`)).toEqual([
      'Kanj:100.00',
      'Rahul:100.00',
    ]);
  });
});
