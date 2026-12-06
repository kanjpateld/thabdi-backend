import { Op, QueryTypes, type Transaction, type WhereOptions } from 'sequelize';
import type {
  CategoryBreakdownRow,
  DateRange,
  ExpenseCategory as ExpenseCategoryDto,
  ExpenseCategoryInput,
  ExpenseDto,
  ExpenseInput,
  ExpenseUpdateInput,
  Partner as PartnerDto,
  PartnerDetail,
  PartnerFinanceSummary,
  PartnerInput,
  PartnerWithBalance,
  SettlementDto,
  SettlementInput,
  SettlementSuggestion,
  SplitPreview,
  SplitPreviewInput,
  SplitType,
} from '../../common';
import { sequelize } from '../../db/sequelize';
import { Expense, ExpenseCategory, ExpenseShare, Partner, PartnerSettlement } from '../../models';
import { D, money } from '../../lib/money';
import { badRequest, conflict, notFound, unprocessable } from '../../lib/httpError';
import { splitEqually, suggestSettlements } from '../../lib/split';
import { todayBusinessDate } from '../../lib/time';
import { deleteFile } from '../../lib/storage';
import { balanceFor, partnerBalances } from './balances';

// ======================================================================
// partners
// ======================================================================

export const toPartnerDto = (p: Partner): PartnerDto => ({
  id: p.id,
  name: p.name,
  mobile: p.mobile ?? null,
  joiningDate: p.joiningDate,
  isActive: p.isActive,
  deactivatedAt: p.deactivatedAt ?? null,
  notes: p.notes ?? null,
  createdAt: p.createdAt.toISOString(),
});

export async function listPartners(status: 'active' | 'inactive' | 'all'): Promise<PartnerWithBalance[]> {
  const where = status === 'all' ? {} : { isActive: status === 'active' };
  const [partners, balances] = await Promise.all([
    Partner.findAll({ where, order: [['isActive', 'DESC'], ['id', 'ASC']] }),
    partnerBalances(null),
  ]);
  const byId = new Map(balances.map((b) => [b.partnerId, b]));
  return partners.map((p) => ({ ...toPartnerDto(p), balance: byId.get(p.id)! }));
}

export async function createPartner(input: PartnerInput) {
  const p = await Partner.create({
    name: input.name,
    mobile: input.mobile,
    joiningDate: input.joiningDate,
    isActive: input.isActive,
    deactivatedAt: input.isActive ? null : todayBusinessDate(),
    notes: input.notes,
  });
  return { ...toPartnerDto(p), balance: await balanceFor(p.id) };
}

export async function updatePartner(id: number, input: Partial<PartnerInput>) {
  const p = await Partner.findByPk(id);
  if (!p) throw notFound('Partner');
  const patch: Record<string, unknown> = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  if (input.isActive !== undefined && input.isActive !== p.isActive) {
    patch.deactivatedAt = input.isActive ? null : todayBusinessDate();
  }
  await p.update(patch);
  return { ...toPartnerDto(p), balance: await balanceFor(p.id) };
}

export async function setPartnerStatus(id: number, isActive: boolean) {
  return updatePartner(id, { isActive });
}

export async function getPartnerDetail(id: number): Promise<PartnerDetail> {
  const p = await Partner.findByPk(id);
  if (!p) throw notFound('Partner');
  const [balance, expensesPaid, shares, settlements] = await Promise.all([
    balanceFor(id),
    listExpensesRaw({ paidByPartnerId: id }, 500),
    ExpenseShare.findAll({
      where: { partnerId: id },
      include: [
        {
          model: Expense,
          as: 'expense',
          where: { isVoid: false },
          include: [{ model: Partner, as: 'paidBy', attributes: ['id', 'name'] }],
        },
      ],
      order: [[{ model: Expense, as: 'expense' }, 'expenseDate', 'DESC']],
      limit: 500,
    }),
    listSettlements({ partnerId: id }),
  ]);
  return {
    ...toPartnerDto(p),
    balance,
    expensesPaid: expensesPaid.map(toExpenseDto),
    sharesCharged: shares.map((s) => ({
      expenseId: s.expense!.id,
      title: s.expense!.title,
      expenseDate: s.expense!.expenseDate,
      amount: money(s.expense!.amount),
      paidByName: s.expense!.paidBy?.name ?? '',
      partnerId: id,
      partnerName: p.name,
      shareAmount: money(s.shareAmount),
    })),
    settlements,
  };
}

// ======================================================================
// expense categories
// ======================================================================

export async function listExpenseCategories(): Promise<ExpenseCategoryDto[]> {
  const rows = await ExpenseCategory.findAll({
    attributes: {
      include: [
        [sequelize.literal('(SELECT COUNT(*)::int FROM expenses e WHERE e.category_id = "ExpenseCategory"."id")'), 'expenseCount'],
      ],
    },
    order: [['sortOrder', 'ASC'], ['name', 'ASC']],
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    isActive: c.isActive,
    sortOrder: c.sortOrder,
    expenseCount: Number(c.get('expenseCount') ?? 0),
  }));
}

export async function createExpenseCategory(input: ExpenseCategoryInput) {
  const c = await ExpenseCategory.create(input);
  return { id: c.id, name: c.name, isActive: c.isActive, sortOrder: c.sortOrder, expenseCount: 0 };
}

export async function updateExpenseCategory(id: number, input: Partial<ExpenseCategoryInput>) {
  const c = await ExpenseCategory.findByPk(id);
  if (!c) throw notFound('Expense category');
  await c.update(input);
  return { id: c.id, name: c.name, isActive: c.isActive, sortOrder: c.sortOrder };
}

export async function deleteExpenseCategory(id: number) {
  const c = await ExpenseCategory.findByPk(id);
  if (!c) throw notFound('Expense category');
  if ((await Expense.count({ where: { categoryId: id } })) > 0) {
    throw conflict('This category is used by expenses. Deactivate it instead.');
  }
  await c.destroy();
}

// ======================================================================
// expenses & automatic sharing
// ======================================================================

/**
 * Decide which partners share an expense (PROJECT_CONTEXT.md §6.8):
 *  - EQUAL_ALL_ACTIVE: active partners who had joined on/before the expense date
 *  - SELECTED: the chosen active partners
 */
async function resolveSharePartners(splitType: SplitType, expenseDate: string, partnerIds: number[] | undefined, t?: Transaction) {
  if (splitType === 'EQUAL_ALL_ACTIVE') {
    const partners = await Partner.findAll({
      where: { isActive: true, joiningDate: { [Op.lte]: expenseDate } },
      order: [['id', 'ASC']],
      transaction: t,
    });
    if (partners.length === 0) {
      throw unprocessable('No active partners had joined by this expense date. Add a partner first.', 'NO_PARTNERS');
    }
    return partners;
  }
  const ids = [...new Set(partnerIds ?? [])];
  const partners = await Partner.findAll({ where: { id: ids }, order: [['id', 'ASC']], transaction: t });
  if (partners.length !== ids.length) throw badRequest('One or more selected partners do not exist');
  const inactive = partners.filter((p) => !p.isActive);
  if (inactive.length) throw badRequest(`Inactive partners cannot share new expenses: ${inactive.map((p) => p.name).join(', ')}`);
  return partners;
}

function assertNotFuture(date: string) {
  if (date > todayBusinessDate()) throw badRequest('Expense date cannot be in the future');
}

export function toExpenseDto(e: Expense): ExpenseDto {
  return {
    id: e.id,
    title: e.title,
    amount: money(e.amount),
    paidByPartnerId: e.paidByPartnerId,
    paidByName: e.paidBy?.name ?? '',
    categoryId: e.categoryId,
    categoryName: e.category?.name ?? '',
    expenseDate: e.expenseDate,
    description: e.description ?? null,
    receiptUrl: e.receiptUrl ?? null,
    splitType: e.splitType,
    isVoid: e.isVoid,
    voidReason: e.voidReason ?? null,
    createdAt: e.createdAt.toISOString(),
    shares: (e.shares ?? [])
      .slice()
      .sort((a, b) => a.partnerId - b.partnerId)
      .map((s) => ({ partnerId: s.partnerId, partnerName: s.partner?.name ?? '', shareAmount: money(s.shareAmount) })),
  };
}

const expenseIncludes = [
  { model: Partner, as: 'paidBy', attributes: ['id', 'name'] },
  { model: ExpenseCategory, as: 'category', attributes: ['id', 'name'] },
  { model: ExpenseShare, as: 'shares', include: [{ model: Partner, as: 'partner', attributes: ['id', 'name'] }] },
];

async function loadExpense(id: number, t?: Transaction) {
  const e = await Expense.findByPk(id, { include: expenseIncludes, transaction: t });
  if (!e) throw notFound('Expense');
  return e;
}

export async function previewSplit(input: SplitPreviewInput): Promise<SplitPreview> {
  const partners = await resolveSharePartners(input.splitType, input.expenseDate, input.partnerIds);
  const shares = splitEqually(money(input.amount), partners.map((p) => p.id), input.paidByPartnerId);
  const names = new Map(partners.map((p) => [p.id, p.name]));
  return {
    amount: money(input.amount),
    shares: shares.map((s) => ({ partnerId: s.partnerId, partnerName: names.get(s.partnerId)!, shareAmount: s.shareAmount })),
  };
}

async function validateExpenseRefs(paidByPartnerId: number, categoryId: number, t: Transaction, isNew: boolean) {
  const payer = await Partner.findByPk(paidByPartnerId, { transaction: t });
  if (!payer) throw badRequest('Paid-by partner does not exist');
  if (isNew && !payer.isActive) throw badRequest('Paid-by partner is inactive');
  const category = await ExpenseCategory.findByPk(categoryId, { transaction: t });
  if (!category) throw badRequest('Expense category does not exist');
  if (isNew && !category.isActive) throw badRequest('Expense category is inactive');
}

export async function createExpense(input: ExpenseInput, adminId: number) {
  assertNotFuture(input.expenseDate);
  const id = await sequelize.transaction(async (t) => {
    await validateExpenseRefs(input.paidByPartnerId, input.categoryId, t, true);
    const partners = await resolveSharePartners(input.splitType, input.expenseDate, input.partnerIds, t);
    const expense = await Expense.create(
      {
        title: input.title,
        amount: money(input.amount),
        paidByPartnerId: input.paidByPartnerId,
        categoryId: input.categoryId,
        expenseDate: input.expenseDate,
        description: input.description,
        receiptUrl: input.receiptUrl,
        receiptPublicId: input.receiptPublicId,
        splitType: input.splitType,
        createdByAdminId: adminId,
      },
      { transaction: t },
    );
    // Shares are frozen at creation time: later partner changes never touch them.
    const shares = splitEqually(expense.amount, partners.map((p) => p.id), expense.paidByPartnerId);
    await ExpenseShare.bulkCreate(
      shares.map((s) => ({ expenseId: expense.id, partnerId: s.partnerId, shareAmount: s.shareAmount })),
      { transaction: t },
    );
    return expense.id;
  });
  return toExpenseDto(await loadExpense(id));
}

export async function updateExpense(id: number, input: ExpenseUpdateInput) {
  if (input.expenseDate) assertNotFuture(input.expenseDate);
  await sequelize.transaction(async (t) => {
    const e = await Expense.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!e) throw notFound('Expense');
    if (e.isVoid) throw unprocessable('A void expense cannot be edited', 'EXPENSE_VOID');
    await validateExpenseRefs(input.paidByPartnerId ?? e.paidByPartnerId, input.categoryId ?? e.categoryId, t, false);

    const oldReceipt = e.receiptPublicId;
    const splitChanged =
      (input.splitType !== undefined && input.splitType !== e.splitType) ||
      (input.splitType === 'SELECTED' && input.partnerIds !== undefined);
    const amountChanged = input.amount !== undefined && money(input.amount) !== money(e.amount);

    await e.update(
      {
        title: input.title ?? e.title,
        amount: input.amount !== undefined ? money(input.amount) : e.amount,
        paidByPartnerId: input.paidByPartnerId ?? e.paidByPartnerId,
        categoryId: input.categoryId ?? e.categoryId,
        expenseDate: input.expenseDate ?? e.expenseDate,
        description: input.description !== undefined ? input.description : e.description,
        receiptUrl: input.receiptUrl !== undefined ? input.receiptUrl : e.receiptUrl,
        receiptPublicId: input.receiptPublicId !== undefined ? input.receiptPublicId : e.receiptPublicId,
        splitType: input.splitType ?? e.splitType,
      },
      { transaction: t },
    );

    if (splitChanged || amountChanged) {
      let partnerIds: number[];
      if (splitChanged) {
        // Admin explicitly changed who shares it: resolve again.
        const partners = await resolveSharePartners(e.splitType, e.expenseDate, input.partnerIds, t);
        partnerIds = partners.map((p) => p.id);
      } else {
        // Only the amount changed: keep the same partners as originally stored.
        const existing = await ExpenseShare.findAll({ where: { expenseId: e.id }, transaction: t });
        partnerIds = existing.map((s) => s.partnerId);
      }
      await ExpenseShare.destroy({ where: { expenseId: e.id }, transaction: t });
      await ExpenseShare.bulkCreate(
        splitEqually(e.amount, partnerIds, e.paidByPartnerId).map((s) => ({ expenseId: e.id, partnerId: s.partnerId, shareAmount: s.shareAmount })),
        { transaction: t },
      );
    }
    t.afterCommit(() => {
      if (input.receiptPublicId !== undefined && oldReceipt && oldReceipt !== e.receiptPublicId) void deleteFile(oldReceipt);
    });
  });
  return toExpenseDto(await loadExpense(id));
}

export async function voidExpense(id: number, reason: string) {
  const e = await Expense.findByPk(id);
  if (!e) throw notFound('Expense');
  if (e.isVoid) throw conflict('Expense is already void');
  await e.update({ isVoid: true, voidReason: reason, voidedAt: new Date() });
  return toExpenseDto(await loadExpense(id));
}

export async function getExpense(id: number) {
  return toExpenseDto(await loadExpense(id));
}

interface ExpenseFilter {
  search?: string;
  categoryId?: number;
  paidByPartnerId?: number;
  from?: string;
  to?: string;
  includeVoid?: boolean;
}

function expenseWhere(f: ExpenseFilter): WhereOptions<Expense> {
  const and: WhereOptions<Expense>[] = [];
  if (!f.includeVoid) and.push({ isVoid: false });
  if (f.categoryId) and.push({ categoryId: f.categoryId });
  if (f.paidByPartnerId) and.push({ paidByPartnerId: f.paidByPartnerId });
  if (f.from) and.push({ expenseDate: { [Op.gte]: f.from } });
  if (f.to) and.push({ expenseDate: { [Op.lte]: f.to } });
  if (f.search) and.push({ [Op.or]: [{ title: { [Op.iLike]: `%${f.search}%` } }, { description: { [Op.iLike]: `%${f.search}%` } }] });
  return and.length ? { [Op.and]: and } : {};
}

async function listExpensesRaw(f: ExpenseFilter, limit: number, offset = 0) {
  return Expense.findAll({
    where: expenseWhere(f),
    include: expenseIncludes,
    order: [['expenseDate', 'DESC'], ['id', 'DESC']],
    limit,
    offset,
  });
}

export async function listExpenses(q: ExpenseFilter & { page: number; pageSize: number }) {
  const where = expenseWhere(q);
  const [total, rows, sum] = await Promise.all([
    Expense.count({ where }),
    listExpensesRaw(q, q.pageSize, (q.page - 1) * q.pageSize),
    Expense.sum('amount', { where: { ...where, ...(q.includeVoid ? { isVoid: false } : {}) } as WhereOptions<Expense> }),
  ]);
  return {
    data: rows.map(toExpenseDto),
    meta: { page: q.page, pageSize: q.pageSize, total, totalAmount: money(sum ?? 0) },
  };
}

// ======================================================================
// settlements
// ======================================================================

const toSettlementDto = (s: PartnerSettlement): SettlementDto => ({
  id: s.id,
  fromPartnerId: s.fromPartnerId,
  fromPartnerName: s.fromPartner?.name ?? '',
  toPartnerId: s.toPartnerId,
  toPartnerName: s.toPartner?.name ?? '',
  amount: money(s.amount),
  settlementDate: s.settlementDate,
  paymentMethod: s.paymentMethod,
  notes: s.notes ?? null,
  isVoid: s.isVoid,
  voidReason: s.voidReason ?? null,
  createdAt: s.createdAt.toISOString(),
});

const settlementIncludes = [
  { model: Partner, as: 'fromPartner', attributes: ['id', 'name'] },
  { model: Partner, as: 'toPartner', attributes: ['id', 'name'] },
];

export async function listSettlements(q: { partnerId?: number; from?: string; to?: string; includeVoid?: boolean }) {
  const and: WhereOptions<PartnerSettlement>[] = [];
  if (!q.includeVoid) and.push({ isVoid: false });
  if (q.partnerId) and.push({ [Op.or]: [{ fromPartnerId: q.partnerId }, { toPartnerId: q.partnerId }] });
  if (q.from) and.push({ settlementDate: { [Op.gte]: q.from } });
  if (q.to) and.push({ settlementDate: { [Op.lte]: q.to } });
  const rows = await PartnerSettlement.findAll({
    where: and.length ? { [Op.and]: and } : {},
    include: settlementIncludes,
    order: [['settlementDate', 'DESC'], ['id', 'DESC']],
    limit: 500,
  });
  return rows.map(toSettlementDto);
}

export async function createSettlement(input: SettlementInput, adminId: number) {
  if (input.settlementDate > todayBusinessDate()) throw badRequest('Settlement date cannot be in the future');
  const [from, to] = await Promise.all([Partner.findByPk(input.fromPartnerId), Partner.findByPk(input.toPartnerId)]);
  if (!from || !to) throw badRequest('Partner does not exist');
  // Settlements never touch expense records; they only add a transfer row.
  const s = await PartnerSettlement.create({
    fromPartnerId: input.fromPartnerId,
    toPartnerId: input.toPartnerId,
    amount: money(input.amount),
    settlementDate: input.settlementDate,
    paymentMethod: input.paymentMethod,
    notes: input.notes,
    createdByAdminId: adminId,
  });
  await s.reload({ include: settlementIncludes });
  return toSettlementDto(s);
}

export async function voidSettlement(id: number, reason: string) {
  const s = await PartnerSettlement.findByPk(id, { include: settlementIncludes });
  if (!s) throw notFound('Settlement');
  if (s.isVoid) throw conflict('Settlement is already void');
  await s.update({ isVoid: true, voidReason: reason });
  return toSettlementDto(s);
}

export async function settlementSuggestions(): Promise<SettlementSuggestion[]> {
  const balances = await partnerBalances(null);
  return suggestSettlements(balances.map((b) => ({ partnerId: b.partnerId, name: b.name, net: b.allTimeNet })));
}

// ======================================================================
// partner finance dashboard
// ======================================================================

export async function financeSummary(range: DateRange): Promise<PartnerFinanceSummary> {
  const [balances, [totals], activeCount] = await Promise.all([
    partnerBalances(range),
    sequelize.query<{ total: string; count: number; sharing: number }>(
      `SELECT COALESCE(SUM(e.amount), 0)::text AS total, COUNT(*)::int AS count,
              (SELECT COUNT(DISTINCT es.partner_id)::int FROM expense_shares es JOIN expenses x ON x.id = es.expense_id
                WHERE NOT x.is_void AND x.expense_date BETWEEN :from AND :to) AS sharing
         FROM expenses e WHERE NOT e.is_void AND e.expense_date BETWEEN :from AND :to`,
      { replacements: range, type: QueryTypes.SELECT },
    ),
    Partner.count({ where: { isActive: true } }),
  ]);
  const totalOwed = balances.reduce((acc, b) => acc.plus(D(b.owes)), D(0));
  // Reference figure: total ÷ partners who actually shared expenses in the period
  // (falls back to active partners when there are no expenses yet).
  const divisor = totals.sharing || activeCount;
  return {
    range,
    totalExpenses: money(totals.total),
    expenseCount: totals.count,
    activePartnerCount: activeCount,
    equalSharePerPartner: money(divisor ? D(totals.total).div(divisor) : 0),
    totalOwed: money(totalOwed),
    partners: balances,
  };
}

export async function categoryBreakdown(range: DateRange): Promise<CategoryBreakdownRow[]> {
  const rows = await sequelize.query<{ category_id: number; category_name: string; total: string; count: number }>(
    `SELECT c.id AS category_id, c.name AS category_name, SUM(e.amount)::text AS total, COUNT(*)::int AS count
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
      WHERE NOT e.is_void AND e.expense_date BETWEEN :from AND :to
      GROUP BY c.id, c.name ORDER BY SUM(e.amount) DESC`,
    { replacements: range, type: QueryTypes.SELECT },
  );
  return rows.map((r) => ({ categoryId: r.category_id, categoryName: r.category_name, total: money(r.total), count: r.count }));
}

export async function expenseTrend(range: DateRange) {
  const rows = await sequelize.query<{ date: string; total: string }>(
    `SELECT to_char(d::date, 'YYYY-MM-DD') AS date, COALESCE(SUM(e.amount), 0)::text AS total
       FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') d
       LEFT JOIN expenses e ON e.expense_date = d::date AND NOT e.is_void
      GROUP BY d ORDER BY d`,
    { replacements: range, type: QueryTypes.SELECT },
  );
  return rows.map((r) => ({ date: r.date, total: Number(r.total) }));
}
