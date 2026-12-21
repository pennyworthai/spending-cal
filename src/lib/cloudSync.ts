import { SupabaseClient } from '@supabase/supabase-js';
import { ensureUuid } from './format';
import { createDefaultState } from './storage';
import {
  BridgeSource,
  ClosedCycleRecord,
  CreditBridge,
  EntryStatus,
  ExpenseBucket,
  ExpenseCategoryId,
  ExpenseEntry,
  FinanceState,
  FundingSource,
  IncomeDeposit,
} from '../types/finance';

interface ProfileRow {
  user_id: string;
  emergency_starting_balance: number;
  monthly_needs_baseline: number;
  target_months: number;
  cumulative_invested_total: number;
  privacy_blur: boolean;
  existing_portfolio_balance: number;
  default_projection_years: 5 | 10 | 20 | 30;
  default_step_up_percent: number;
  active_cycle: FinanceState['cycle'];
  income_streams: FinanceState['incomeStreams'];
  investment_assets: FinanceState['investmentAssets'];
  investment_transfers: FinanceState['investmentTransfers'];
  fixed_bills: FinanceState['fixedBills'];
  no_spend_dates?: string[];
  daily_checkins?: FinanceState['dailyCheckins'];
}

interface DepositRow {
  id: string;
  user_id: string;
  cycle_id: string;
  stream_id: string;
  amount: number;
  note: string;
  deposit_date: string;
  checklist_done: IncomeDeposit['checklistDone'];
  created_at: string;
}

interface ExpenseRow {
  id: string;
  user_id: string;
  cycle_id: string;
  amount: number;
  title: string;
  category_id: ExpenseCategoryId;
  bucket: ExpenseBucket;
  expense_date: string;
  entry_status?: EntryStatus;
  funding_source?: FundingSource;
  credit_due_date?: string | null;
  created_at: string;
}

interface BridgeRow {
  id: string;
  user_id: string;
  source: BridgeSource;
  label: string;
  amount: number;
  borrowed_date: string;
  due_date: string;
  repaid: boolean;
  repaid_at?: string | null;
  expense_id?: string | null;
  created_at: string;
}

interface ClosedCycleRow {
  id: string;
  user_id: string;
  label: string;
  start_date: string;
  end_date: string;
  total_income: number;
  allocated: ClosedCycleRecord['allocated'];
  spent_needs: number;
  spent_enjoyment: number;
  swept_to_emergency: number;
  swept_to_investment: number;
  closed_at: string;
}

export function normalizeStateUuids(state: FinanceState): FinanceState {
  return {
    ...state,
    deposits: state.deposits.map((d) => ({ ...d, id: ensureUuid(d.id) })),
    expenses: state.expenses.map((e) => ({ ...e, id: ensureUuid(e.id) })),
    bridges: (state.bridges ?? []).map((b) => ({
      ...b,
      id: ensureUuid(b.id),
      expenseId: b.expenseId ? ensureUuid(b.expenseId) : undefined,
    })),
    closedCycles: state.closedCycles.map((c) => ({
      ...c,
      archivedDetails: c.archivedDetails
        ? {
            deposits: c.archivedDetails.deposits.map((d) => ({ ...d, id: ensureUuid(d.id) })),
            expenses: c.archivedDetails.expenses.map((e) => ({ ...e, id: ensureUuid(e.id) })),
          }
        : undefined,
    })),
  };
}

export async function fetchCloudFinanceState(
  client: SupabaseClient,
  userId: string
): Promise<FinanceState | null> {
  const [profileRes, depositsRes, expensesRes, bridgesRes, closedRes] = await Promise.all([
    client
      .from('rupeeflow_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle<ProfileRow>(),
    client
      .from('rupeeflow_deposits')
      .select('*')
      .eq('user_id', userId)
      .order('deposit_date', { ascending: false })
      .returns<DepositRow[]>(),
    client
      .from('rupeeflow_expenses')
      .select('*')
      .eq('user_id', userId)
      .order('expense_date', { ascending: false })
      .returns<ExpenseRow[]>(),
    client
      .from('rupeeflow_bridges')
      .select('*')
      .eq('user_id', userId)
      .order('due_date', { ascending: true })
      .returns<BridgeRow[]>(),
    client
      .from('rupeeflow_closed_cycles')
      .select('*')
      .eq('user_id', userId)
      .order('closed_at', { ascending: false })
      .returns<ClosedCycleRow[]>(),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (depositsRes.error) throw depositsRes.error;
  if (expensesRes.error) throw expensesRes.error;
  if (bridgesRes.error) throw bridgesRes.error;
  if (closedRes.error) throw closedRes.error;

  const profile = profileRes.data;
  if (!profile) return null;

  const fallback = createDefaultState();
  const activeCycleId = profile.active_cycle?.id ?? fallback.cycle.id;

  const mapDeposit = (row: DepositRow): IncomeDeposit => ({
    id: row.id,
    streamId: row.stream_id,
    amount: Number(row.amount),
    note: row.note ?? '',
    date: row.deposit_date,
    createdAt: row.created_at,
    checklistDone: row.checklist_done ?? {
      investment: false,
      emergency: false,
      needs: false,
      enjoyment: false,
    },
  });

  const mapExpense = (row: ExpenseRow): ExpenseEntry => ({
    id: row.id,
    amount: Number(row.amount),
    title: row.title,
    categoryId: row.category_id,
    bucket: row.bucket,
    date: row.expense_date,
    entryStatus: row.entry_status ?? 'spent',
    fundingSource: row.funding_source ?? 'bank',
    creditDueDate: row.credit_due_date ?? undefined,
    createdAt: row.created_at,
  });

  const bridges: CreditBridge[] = (bridgesRes.data ?? []).map((row) => ({
    id: row.id,
    source: row.source,
    label: row.label,
    amount: Number(row.amount),
    borrowedDate: row.borrowed_date,
    dueDate: row.due_date,
    repaid: Boolean(row.repaid),
    repaidAt: row.repaid_at ?? undefined,
    expenseId: row.expense_id ?? undefined,
    createdAt: row.created_at,
  }));

  const allDeposits = depositsRes.data ?? [];
  const allExpenses = expensesRes.data ?? [];

  const activeDeposits = allDeposits
    .filter((d) => d.cycle_id === activeCycleId)
    .map(mapDeposit);
  const activeExpenses = allExpenses
    .filter((e) => e.cycle_id === activeCycleId)
    .map(mapExpense);

  const closedCycles: ClosedCycleRecord[] = (closedRes.data ?? []).map((row) => ({
    id: row.id,
    label: row.label,
    startDate: row.start_date,
    endDate: row.end_date,
    totalIncome: Number(row.total_income),
    allocated: row.allocated,
    spentNeeds: Number(row.spent_needs),
    spentEnjoyment: Number(row.spent_enjoyment),
    sweptToEmergency: Number(row.swept_to_emergency),
    sweptToInvestment: Number(row.swept_to_investment),
    closedAt: row.closed_at,
    archivedDetails: {
      deposits: allDeposits.filter((d) => d.cycle_id === row.id).map(mapDeposit),
      expenses: allExpenses.filter((e) => e.cycle_id === row.id).map(mapExpense),
    },
  }));

  return {
    version: 1,
    cycle: profile.active_cycle ?? fallback.cycle,
    incomeStreams:
      Array.isArray(profile.income_streams) && profile.income_streams.length
        ? profile.income_streams
        : fallback.incomeStreams,
    deposits: activeDeposits,
    fixedBills: Array.isArray(profile.fixed_bills) ? profile.fixed_bills : [],
    expenses: activeExpenses,
    bridges,
    noSpendDates: Array.isArray(profile.no_spend_dates) ? profile.no_spend_dates : [],
    dailyCheckins: profile.daily_checkins ?? {},
    investmentAssets:
      Array.isArray(profile.investment_assets) && profile.investment_assets.length
        ? profile.investment_assets
        : fallback.investmentAssets,
    investmentTransfers: profile.investment_transfers ?? {},
    emergency: {
      startingBalance: Number(profile.emergency_starting_balance ?? 0),
      monthlyNeedsBaseline: Number(profile.monthly_needs_baseline ?? 25000),
      targetMonths: Number(profile.target_months ?? 3),
    },
    cumulativeInvestedTotal: Number(profile.cumulative_invested_total ?? 0),
    closedCycles,
    settings: {
      privacyBlur: Boolean(profile.privacy_blur),
      existingPortfolioBalance: Number(profile.existing_portfolio_balance ?? 0),
      defaultProjectionYears: profile.default_projection_years ?? 10,
      defaultStepUpPercent: Number(profile.default_step_up_percent ?? 5),
    },
  };
}

export async function syncFinanceStateToCloud(
  client: SupabaseClient,
  userId: string,
  rawState: FinanceState
): Promise<void> {
  const state = normalizeStateUuids(rawState);

  const profilePayload = {
    user_id: userId,
    emergency_starting_balance: state.emergency.startingBalance,
    monthly_needs_baseline: state.emergency.monthlyNeedsBaseline,
    target_months: state.emergency.targetMonths,
    cumulative_invested_total: state.cumulativeInvestedTotal,
    privacy_blur: state.settings.privacyBlur,
    existing_portfolio_balance: state.settings.existingPortfolioBalance,
    default_projection_years: state.settings.defaultProjectionYears,
    default_step_up_percent: state.settings.defaultStepUpPercent,
    active_cycle: state.cycle,
    income_streams: state.incomeStreams,
    investment_assets: state.investmentAssets,
    investment_transfers: state.investmentTransfers,
    fixed_bills: state.fixedBills,
    no_spend_dates: state.noSpendDates ?? [],
    daily_checkins: state.dailyCheckins ?? {},
  };

  const { error: profileError } = await client
    .from('rupeeflow_profiles')
    .upsert(profilePayload, { onConflict: 'user_id' });
  if (profileError) throw profileError;

  const depositRows: Array<Omit<DepositRow, 'user_id'> & { user_id: string }> = [
    ...state.deposits.map((d) => ({
      id: d.id,
      user_id: userId,
      cycle_id: state.cycle.id,
      stream_id: d.streamId,
      amount: d.amount,
      note: d.note,
      deposit_date: d.date,
      checklist_done: d.checklistDone,
      created_at: d.createdAt,
    })),
    ...state.closedCycles.flatMap((cycle) =>
      (cycle.archivedDetails?.deposits ?? []).map((d) => ({
        id: d.id,
        user_id: userId,
        cycle_id: cycle.id,
        stream_id: d.streamId,
        amount: d.amount,
        note: d.note,
        deposit_date: d.date,
        checklist_done: d.checklistDone,
        created_at: d.createdAt,
      }))
    ),
  ];

  const expenseRows: Array<Omit<ExpenseRow, 'user_id'> & { user_id: string }> = [
    ...state.expenses.map((e) => ({
      id: e.id,
      user_id: userId,
      cycle_id: state.cycle.id,
      amount: e.amount,
      title: e.title,
      category_id: e.categoryId,
      bucket: e.bucket,
      expense_date: e.date,
      entry_status: e.entryStatus ?? 'spent',
      funding_source: e.fundingSource ?? 'bank',
      credit_due_date: e.creditDueDate ?? null,
      created_at: e.createdAt,
    })),
    ...state.closedCycles.flatMap((cycle) =>
      (cycle.archivedDetails?.expenses ?? []).map((e) => ({
        id: e.id,
        user_id: userId,
        cycle_id: cycle.id,
        amount: e.amount,
        title: e.title,
        category_id: e.categoryId,
        bucket: e.bucket,
        expense_date: e.date,
        entry_status: e.entryStatus ?? 'spent',
        funding_source: e.fundingSource ?? 'bank',
        credit_due_date: e.creditDueDate ?? null,
        created_at: e.createdAt,
      }))
    ),
  ];

  if (depositRows.length > 0) {
    const { error } = await client
      .from('rupeeflow_deposits')
      .upsert(depositRows, { onConflict: 'id' });
    if (error) throw error;
  }

  if (expenseRows.length > 0) {
    const { error } = await client
      .from('rupeeflow_expenses')
      .upsert(expenseRows, { onConflict: 'id' });
    if (error) throw error;
  }

  if ((state.bridges ?? []).length > 0) {
    const bridgeRows: BridgeRow[] = state.bridges.map((b) => ({
      id: b.id,
      user_id: userId,
      source: b.source,
      label: b.label,
      amount: b.amount,
      borrowed_date: b.borrowedDate,
      due_date: b.dueDate,
      repaid: b.repaid,
      repaid_at: b.repaidAt ?? null,
      expense_id: b.expenseId ?? null,
      created_at: b.createdAt,
    }));
    const { error } = await client
      .from('rupeeflow_bridges')
      .upsert(bridgeRows, { onConflict: 'id' });
    if (error) throw error;
  }

  if (state.closedCycles.length > 0) {
    const closedRows: ClosedCycleRow[] = state.closedCycles.map((c) => ({
      id: c.id,
      user_id: userId,
      label: c.label,
      start_date: c.startDate,
      end_date: c.endDate,
      total_income: c.totalIncome,
      allocated: c.allocated,
      spent_needs: c.spentNeeds,
      spent_enjoyment: c.spentEnjoyment,
      swept_to_emergency: c.sweptToEmergency,
      swept_to_investment: c.sweptToInvestment,
      closed_at: c.closedAt,
    }));
    const { error } = await client
      .from('rupeeflow_closed_cycles')
      .upsert(closedRows, { onConflict: 'user_id,id' });
    if (error) throw error;
  }

  // Reconcile deletions inside active cycle + bridges
  const [existingDepIdsRes, existingExpIdsRes, existingBridgeIdsRes] = await Promise.all([
    client
      .from('rupeeflow_deposits')
      .select('id')
      .eq('user_id', userId)
      .eq('cycle_id', state.cycle.id),
    client
      .from('rupeeflow_expenses')
      .select('id')
      .eq('user_id', userId)
      .eq('cycle_id', state.cycle.id),
    client.from('rupeeflow_bridges').select('id').eq('user_id', userId),
  ]);

  if (!existingDepIdsRes.error && existingDepIdsRes.data) {
    const keepDeps = new Set(state.deposits.map((d) => d.id));
    const deleteDeps = existingDepIdsRes.data
      .map((r) => r.id as string)
      .filter((id) => !keepDeps.has(id));
    if (deleteDeps.length > 0) {
      await client
        .from('rupeeflow_deposits')
        .delete()
        .eq('user_id', userId)
        .in('id', deleteDeps);
    }
  }

  if (!existingExpIdsRes.error && existingExpIdsRes.data) {
    const keepExps = new Set(state.expenses.map((e) => e.id));
    const deleteExps = existingExpIdsRes.data
      .map((r) => r.id as string)
      .filter((id) => !keepExps.has(id));
    if (deleteExps.length > 0) {
      await client
        .from('rupeeflow_expenses')
        .delete()
        .eq('user_id', userId)
        .in('id', deleteExps);
    }
  }

  if (!existingBridgeIdsRes.error && existingBridgeIdsRes.data) {
    const keepBridges = new Set((state.bridges ?? []).map((b) => b.id));
    const deleteBridges = existingBridgeIdsRes.data
      .map((r) => r.id as string)
      .filter((id) => !keepBridges.has(id));
    if (deleteBridges.length > 0) {
      await client
        .from('rupeeflow_bridges')
        .delete()
        .eq('user_id', userId)
        .in('id', deleteBridges);
    }
  }
}

export async function clearAllCloudData(
  client: SupabaseClient,
  userId: string
): Promise<void> {
  await Promise.all([
    client.from('rupeeflow_deposits').delete().eq('user_id', userId),
    client.from('rupeeflow_expenses').delete().eq('user_id', userId),
    client.from('rupeeflow_bridges').delete().eq('user_id', userId),
    client.from('rupeeflow_closed_cycles').delete().eq('user_id', userId),
    client.from('rupeeflow_profiles').delete().eq('user_id', userId),
  ]);
}
