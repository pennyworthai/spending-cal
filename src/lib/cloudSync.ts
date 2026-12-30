import { SupabaseClient } from '@supabase/supabase-js';
import { ensureUuid } from './format';
import { createDefaultState } from './storage';
import {
  AccountType,
  AllocationRuleConfig,
  BankAccountRecord,
  BankBalanceAnchor,
  BridgeSource,
  BucketAmounts,
  ClosedCycleRecord,
  CloudSectionCheck,
  CloudVerificationReport,
  CreditBridge,
  EntryStatus,
  ExpenseBucket,
  ExpenseCategoryId,
  ExpenseEntry,
  FinanceState,
  FundingSource,
  IncomeDeposit,
  InvestmentEntry,
  InvestmentFundingSource,
} from '../types/finance';
import { round2 } from './format';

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
  rule_config?: AllocationRuleConfig;
  bucket_adjustments?: BucketAmounts;
  bank_balance_anchor?: BankBalanceAnchor | null;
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
  custom_split?: BucketAmounts | null;
  account_id?: string | null;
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
  account_id?: string | null;
  created_at: string;
}

interface InvestmentEntryRow {
  id: string;
  user_id: string;
  cycle_id: string;
  asset_id: string;
  asset_name_snapshot: string;
  amount: number;
  entry_date: string;
  note: string;
  funding_source: InvestmentFundingSource;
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
  account_id?: string | null;
  created_at: string;
}

interface AccountRow {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  last4?: string | null;
  current_balance: number;
  credit_limit?: number | null;
  billing_day?: number | null;
  due_day?: number | null;
  note: string;
  archived: boolean;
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
    investmentEntries: (state.investmentEntries ?? []).map((i) => ({ ...i, id: ensureUuid(i.id) })),
    accounts: (state.accounts ?? []).map((a) => ({ ...a, id: ensureUuid(a.id) })),
    bridges: (state.bridges ?? []).map((b) => ({
      ...b,
      id: ensureUuid(b.id),
      expenseId: b.expenseId ? ensureUuid(b.expenseId) : undefined,
      accountId: b.accountId ? ensureUuid(b.accountId) : undefined,
    })),
    closedCycles: state.closedCycles.map((c) => ({
      ...c,
      archivedDetails: c.archivedDetails
        ? {
            deposits: c.archivedDetails.deposits.map((d) => ({ ...d, id: ensureUuid(d.id) })),
            expenses: c.archivedDetails.expenses.map((e) => ({ ...e, id: ensureUuid(e.id) })),
            investmentEntries: (c.archivedDetails.investmentEntries ?? []).map((i) => ({
              ...i,
              id: ensureUuid(i.id),
            })),
          }
        : undefined,
    })),
  };
}

export async function fetchCloudFinanceState(
  client: SupabaseClient,
  userId: string
): Promise<FinanceState | null> {
  const [profileRes, depositsRes, expensesRes, invEntriesRes, bridgesRes, accountsRes, closedRes] =
    await Promise.all([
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
        .from('rupeeflow_investment_entries')
        .select('*')
        .eq('user_id', userId)
        .order('entry_date', { ascending: false })
        .returns<InvestmentEntryRow[]>(),
      client
        .from('rupeeflow_bridges')
        .select('*')
        .eq('user_id', userId)
        .order('due_date', { ascending: true })
        .returns<BridgeRow[]>(),
      client
        .from('rupeeflow_accounts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .returns<AccountRow[]>(),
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
  if (invEntriesRes.error) throw invEntriesRes.error;
  if (bridgesRes.error) throw bridgesRes.error;
  if (accountsRes.error) throw accountsRes.error;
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
    customSplit: row.custom_split ?? undefined,
    accountId: row.account_id ?? undefined,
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
    accountId: row.account_id ?? undefined,
    createdAt: row.created_at,
  });

  const mapInvestmentEntry = (row: InvestmentEntryRow): InvestmentEntry => ({
    id: row.id,
    assetId: row.asset_id,
    assetNameSnapshot: row.asset_name_snapshot,
    amount: Number(row.amount),
    date: row.entry_date,
    note: row.note ?? '',
    fundingSource: row.funding_source ?? 'investment_pool',
    cycleId: row.cycle_id,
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
    accountId: row.account_id ?? undefined,
    createdAt: row.created_at,
  }));

  const accounts: BankAccountRecord[] = (accountsRes.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    accountType: row.account_type,
    last4: row.last4 ?? undefined,
    currentBalance: Number(row.current_balance ?? 0),
    creditLimit: row.credit_limit !== null && row.credit_limit !== undefined ? Number(row.credit_limit) : undefined,
    billingDay: row.billing_day ?? undefined,
    dueDay: row.due_day ?? undefined,
    note: row.note ?? '',
    archived: Boolean(row.archived),
    createdAt: row.created_at,
  }));

  const allDeposits = depositsRes.data ?? [];
  const allExpenses = expensesRes.data ?? [];
  const allInvEntries = invEntriesRes.data ?? [];

  const activeDeposits = allDeposits
    .filter((d) => d.cycle_id === activeCycleId)
    .map(mapDeposit);
  const activeExpenses = allExpenses
    .filter((e) => e.cycle_id === activeCycleId)
    .map(mapExpense);
  const activeInvEntries = allInvEntries
    .filter((i) => i.cycle_id === activeCycleId)
    .map(mapInvestmentEntry);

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
      investmentEntries: allInvEntries
        .filter((i) => i.cycle_id === row.id)
        .map(mapInvestmentEntry),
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
    accounts,
    noSpendDates: Array.isArray(profile.no_spend_dates) ? profile.no_spend_dates : [],
    dailyCheckins: profile.daily_checkins ?? {},
    investmentAssets:
      Array.isArray(profile.investment_assets) && profile.investment_assets.length
        ? profile.investment_assets
        : fallback.investmentAssets,
    investmentEntries: activeInvEntries,
    investmentTransfers: profile.investment_transfers ?? {},
    emergency: {
      startingBalance: Number(profile.emergency_starting_balance ?? 0),
      monthlyNeedsBaseline: Number(profile.monthly_needs_baseline ?? 25000),
      targetMonths: Number(profile.target_months ?? 3),
    },
    ruleConfig: profile.rule_config ?? fallback.ruleConfig,
    bucketAdjustments: profile.bucket_adjustments ?? fallback.bucketAdjustments,
    bankBalanceAnchor: profile.bank_balance_anchor ?? null,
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
    rule_config: state.ruleConfig ?? { needs: 50, investment: 25, emergency: 15, enjoyment: 10 },
    bucket_adjustments: state.bucketAdjustments ?? {
      needs: 0,
      investment: 0,
      emergency: 0,
      enjoyment: 0,
    },
    bank_balance_anchor: state.bankBalanceAnchor ?? null,
  };

  const { error: profileError } = await client
    .from('rupeeflow_profiles')
    .upsert(profilePayload, { onConflict: 'user_id' });
  if (profileError) throw profileError;

  const depositRows: DepositRow[] = [
    ...state.deposits.map((d) => ({
      id: d.id,
      user_id: userId,
      cycle_id: state.cycle.id,
      stream_id: d.streamId,
      amount: d.amount,
      note: d.note,
      deposit_date: d.date,
      checklist_done: d.checklistDone,
      custom_split: d.customSplit ?? null,
      account_id: d.accountId ?? null,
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
        custom_split: d.customSplit ?? null,
        account_id: d.accountId ?? null,
        created_at: d.createdAt,
      }))
    ),
  ];

  const expenseRows: ExpenseRow[] = [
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
      account_id: e.accountId ?? null,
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
        account_id: e.accountId ?? null,
        created_at: e.createdAt,
      }))
    ),
  ];

  const invEntryRows: InvestmentEntryRow[] = [
    ...(state.investmentEntries ?? []).map((i) => ({
      id: i.id,
      user_id: userId,
      cycle_id: state.cycle.id,
      asset_id: i.assetId,
      asset_name_snapshot: i.assetNameSnapshot,
      amount: i.amount,
      entry_date: i.date,
      note: i.note,
      funding_source: i.fundingSource,
      created_at: i.createdAt,
    })),
    ...state.closedCycles.flatMap((cycle) =>
      (cycle.archivedDetails?.investmentEntries ?? []).map((i) => ({
        id: i.id,
        user_id: userId,
        cycle_id: cycle.id,
        asset_id: i.assetId,
        asset_name_snapshot: i.assetNameSnapshot,
        amount: i.amount,
        entry_date: i.date,
        note: i.note,
        funding_source: i.fundingSource,
        created_at: i.createdAt,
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

  if (invEntryRows.length > 0) {
    const { error } = await client
      .from('rupeeflow_investment_entries')
      .upsert(invEntryRows, { onConflict: 'id' });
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
      account_id: b.accountId ?? null,
      created_at: b.createdAt,
    }));
    const { error } = await client
      .from('rupeeflow_bridges')
      .upsert(bridgeRows, { onConflict: 'id' });
    if (error) throw error;
  }

  if ((state.accounts ?? []).length > 0) {
    const accountRows: AccountRow[] = state.accounts.map((a) => ({
      id: a.id,
      user_id: userId,
      name: a.name,
      account_type: a.accountType,
      last4: a.last4 ?? null,
      current_balance: a.currentBalance,
      credit_limit: a.creditLimit ?? null,
      billing_day: a.billingDay ?? null,
      due_day: a.dueDay ?? null,
      note: a.note ?? '',
      archived: Boolean(a.archived),
      created_at: a.createdAt,
    }));
    const { error } = await client
      .from('rupeeflow_accounts')
      .upsert(accountRows, { onConflict: 'id' });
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

  // Reconcile deletions inside active cycle + bridges + investment entries (strict error checks!)
  const [
    existingDepIdsRes,
    existingExpIdsRes,
    existingInvIdsRes,
    existingBridgeIdsRes,
    existingAccountIdsRes,
  ] = await Promise.all([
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
    client
      .from('rupeeflow_investment_entries')
      .select('id')
      .eq('user_id', userId)
      .eq('cycle_id', state.cycle.id),
    client.from('rupeeflow_bridges').select('id').eq('user_id', userId),
    client.from('rupeeflow_accounts').select('id').eq('user_id', userId),
  ]);

  if (existingDepIdsRes.error) throw existingDepIdsRes.error;
  if (existingExpIdsRes.error) throw existingExpIdsRes.error;
  if (existingInvIdsRes.error) throw existingInvIdsRes.error;
  if (existingBridgeIdsRes.error) throw existingBridgeIdsRes.error;
  if (existingAccountIdsRes.error) throw existingAccountIdsRes.error;

  const keepDeps = new Set(state.deposits.map((d) => d.id));
  const deleteDeps = (existingDepIdsRes.data ?? [])
    .map((r) => r.id as string)
    .filter((id) => !keepDeps.has(id));
  if (deleteDeps.length > 0) {
    const { error } = await client
      .from('rupeeflow_deposits')
      .delete()
      .eq('user_id', userId)
      .in('id', deleteDeps);
    if (error) throw error;
  }

  const keepExps = new Set(state.expenses.map((e) => e.id));
  const deleteExps = (existingExpIdsRes.data ?? [])
    .map((r) => r.id as string)
    .filter((id) => !keepExps.has(id));
  if (deleteExps.length > 0) {
    const { error } = await client
      .from('rupeeflow_expenses')
      .delete()
      .eq('user_id', userId)
      .in('id', deleteExps);
    if (error) throw error;
  }

  const keepInvs = new Set((state.investmentEntries ?? []).map((i) => i.id));
  const deleteInvs = (existingInvIdsRes.data ?? [])
    .map((r) => r.id as string)
    .filter((id) => !keepInvs.has(id));
  if (deleteInvs.length > 0) {
    const { error } = await client
      .from('rupeeflow_investment_entries')
      .delete()
      .eq('user_id', userId)
      .in('id', deleteInvs);
    if (error) throw error;
  }

  const keepBridges = new Set((state.bridges ?? []).map((b) => b.id));
  const deleteBridges = (existingBridgeIdsRes.data ?? [])
    .map((r) => r.id as string)
    .filter((id) => !keepBridges.has(id));
  if (deleteBridges.length > 0) {
    const { error } = await client
      .from('rupeeflow_bridges')
      .delete()
      .eq('user_id', userId)
      .in('id', deleteBridges);
    if (error) throw error;
  }

  const keepAccounts = new Set((state.accounts ?? []).map((a) => a.id));
  const deleteAccounts = (existingAccountIdsRes.data ?? [])
    .map((r) => r.id as string)
    .filter((id) => !keepAccounts.has(id));
  if (deleteAccounts.length > 0) {
    const { error } = await client
      .from('rupeeflow_accounts')
      .delete()
      .eq('user_id', userId)
      .in('id', deleteAccounts);
    if (error) throw error;
  }
}

export async function verifyCloudMatch(
  client: SupabaseClient,
  userId: string,
  localState: FinanceState
): Promise<CloudVerificationReport> {
  const cloud = await fetchCloudFinanceState(client, userId);
  const sumAmounts = (items: Array<{ amount: number }>) =>
    round2(items.reduce((s, x) => s + Number(x.amount || 0), 0));

  const localSections: Array<{ label: string; count: number; total: number }> = [
    { label: 'Income Deposits', count: localState.deposits.length, total: sumAmounts(localState.deposits) },
    { label: 'Expenses & Plans', count: localState.expenses.length, total: sumAmounts(localState.expenses) },
    {
      label: 'Investment Entries',
      count: (localState.investmentEntries ?? []).length,
      total: sumAmounts(localState.investmentEntries ?? []),
    },
    { label: 'Bridges / Card Dues', count: (localState.bridges ?? []).length, total: sumAmounts(localState.bridges ?? []) },
    {
      label: 'Bank & Card Accounts',
      count: (localState.accounts ?? []).length,
      total: round2((localState.accounts ?? []).reduce((s, a) => s + Number(a.currentBalance || 0), 0)),
    },
    { label: 'Archived Cycles', count: localState.closedCycles.length, total: 0 },
  ];

  const cloudSections: Array<{ count: number; total: number }> = cloud
    ? [
        { count: cloud.deposits.length, total: sumAmounts(cloud.deposits) },
        { count: cloud.expenses.length, total: sumAmounts(cloud.expenses) },
        { count: (cloud.investmentEntries ?? []).length, total: sumAmounts(cloud.investmentEntries ?? []) },
        { count: (cloud.bridges ?? []).length, total: sumAmounts(cloud.bridges ?? []) },
        {
          count: (cloud.accounts ?? []).length,
          total: round2((cloud.accounts ?? []).reduce((s, a) => s + Number(a.currentBalance || 0), 0)),
        },
        { count: cloud.closedCycles.length, total: 0 },
      ]
    : localSections.map(() => ({ count: 0, total: 0 }));

  const sections: CloudSectionCheck[] = localSections.map((loc, idx) => {
    const cld = cloudSections[idx];
    return {
      label: loc.label,
      localCount: loc.count,
      cloudCount: cld.count,
      localTotal: loc.total,
      cloudTotal: cld.total,
      matches: loc.count === cld.count && Math.abs(loc.total - cld.total) < 0.01,
    };
  });

  return {
    checkedAt: new Date().toISOString(),
    inSync: sections.every((s) => s.matches),
    sections,
  };
}

export async function clearAllCloudData(
  client: SupabaseClient,
  userId: string
): Promise<void> {
  const results = await Promise.all([
    client.from('rupeeflow_deposits').delete().eq('user_id', userId),
    client.from('rupeeflow_expenses').delete().eq('user_id', userId),
    client.from('rupeeflow_investment_entries').delete().eq('user_id', userId),
    client.from('rupeeflow_bridges').delete().eq('user_id', userId),
    client.from('rupeeflow_accounts').delete().eq('user_id', userId),
    client.from('rupeeflow_closed_cycles').delete().eq('user_id', userId),
    client.from('rupeeflow_profiles').delete().eq('user_id', userId),
  ]);
  for (const res of results) {
    if (res.error) throw res.error;
  }
}
