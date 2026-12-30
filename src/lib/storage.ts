import { FinanceState } from '../types/finance';
import { addDaysISO, generateUuid, toLocalDateISO } from './format';

const STORAGE_KEY_PREFIX = 'rupeeflow_finance_state_v1';

function getStorageKey(scopeId = 'local'): string {
  return scopeId === 'local' ? STORAGE_KEY_PREFIX : `${STORAGE_KEY_PREFIX}_${scopeId}`;
}

export function createInitialCycle(today: Date = new Date()) {
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const label =
    today.toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
    }) + ' Cycle';
  return {
    id: `cycle_${start.getTime()}`,
    label,
    startDate: toLocalDateISO(start),
    targetEndDate: toLocalDateISO(end),
  };
}

export function createDefaultState(today: Date = new Date()): FinanceState {
  return {
    version: 1,
    cycle: createInitialCycle(today),
    incomeStreams: [
      { id: 'stream_freelance', name: 'Freelance Projects', color: '#1D4ED8' },
      { id: 'stream_retainer', name: 'Client Retainers', color: '#047857' },
      { id: 'stream_consulting', name: 'Consulting / Contract', color: '#6D28D9' },
      { id: 'stream_side', name: 'Side & Dividends', color: '#B45309' },
    ],
    deposits: [],
    fixedBills: [],
    expenses: [],
    bridges: [],
    accounts: [],
    noSpendDates: [],
    dailyCheckins: {},
    investmentAssets: [
      {
        id: 'asset_index',
        name: 'Index / Mutual Funds (SIP)',
        shortName: 'Index & MF',
        percent: 40,
        expectedCagr: 12,
        color: '#047857',
      },
      {
        id: 'asset_retirement',
        name: 'Retirement (PPF / NPS)',
        shortName: 'Retirement',
        percent: 20,
        expectedCagr: 8.5,
        color: '#0F766E',
      },
      {
        id: 'asset_stocks',
        name: 'Individual Stocks',
        shortName: 'Stocks',
        percent: 15,
        expectedCagr: 14,
        color: '#1D4ED8',
      },
      {
        id: 'asset_gold_bonds',
        name: 'Gold / Bonds / Fixed Income',
        shortName: 'Gold & Bonds',
        percent: 15,
        expectedCagr: 8,
        color: '#B45309',
      },
      {
        id: 'asset_crypto',
        name: 'Crypto',
        shortName: 'Crypto',
        percent: 10,
        expectedCagr: 18,
        color: '#7C3AED',
      },
    ],
    investmentTransfers: {},
    investmentEntries: [],
    emergency: {
      startingBalance: 0,
      monthlyNeedsBaseline: 25000,
      targetMonths: 3,
    },
    ruleConfig: { needs: 50, investment: 25, emergency: 15, enjoyment: 10 },
    bucketAdjustments: { needs: 0, investment: 0, emergency: 0, enjoyment: 0 },
    bankBalanceAnchor: null,
    cumulativeInvestedTotal: 0,
    closedCycles: [],
    settings: {
      privacyBlur: false,
      existingPortfolioBalance: 0,
      defaultProjectionYears: 10,
      defaultStepUpPercent: 5,
    },
  };
}

export function createSampleDemoState(today: Date = new Date()): FinanceState {
  const base = createDefaultState(today);
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const d1 = `${year}-${month}-02`;
  const d2 = `${year}-${month}-10`;
  const todayIso = toLocalDateISO(today);
  const yesterdayIso = addDaysISO(todayIso, -1);
  const tomorrowIso = addDaysISO(todayIso, 1);
  const nextMonthDue = addDaysISO(todayIso, 15);
  const ccExpId = generateUuid();

  return {
    ...base,
    emergency: {
      startingBalance: 54000,
      monthlyNeedsBaseline: 30000,
      targetMonths: 3,
    },
    cumulativeInvestedTotal: 145000,
    deposits: [
      {
        id: generateUuid(),
        streamId: 'stream_retainer',
        amount: 65000,
        note: 'Monthly UI retainer',
        date: d1,
        createdAt: `${d1}T10:00:00.000Z`,
        checklistDone: { investment: true, emergency: true, needs: true, enjoyment: true },
      },
      {
        id: generateUuid(),
        streamId: 'stream_freelance',
        amount: 45000,
        note: 'Product sprint milestone',
        date: d2,
        createdAt: `${d2}T15:30:00.000Z`,
        checklistDone: { investment: false, emergency: false, needs: true, enjoyment: true },
      },
    ],
    fixedBills: [
      { id: 'bill_rent', name: 'Rent & Maintenance', amount: 18000, dueDay: 5, paidInCycle: true, active: true },
      { id: 'bill_wifi', name: 'Fiber Wi-Fi & Mobile', amount: 1499, dueDay: 8, paidInCycle: true, active: true },
      { id: 'bill_elec', name: 'Electricity & Utilities', amount: 2400, dueDay: 15, paidInCycle: false, active: true },
      { id: 'bill_transit', name: 'Metro / Fuel Pass', amount: 2200, dueDay: 1, paidInCycle: true, active: true },
    ],
    expenses: [
      {
        id: generateUuid(),
        amount: 1450,
        title: 'Weekly groceries & produce',
        categoryId: 'groceries',
        bucket: 'needs',
        date: todayIso,
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: `${todayIso}T09:15:00.000Z`,
      },
      {
        id: generateUuid(),
        amount: 240,
        title: 'Specialty cold brew',
        categoryId: 'coffee_snacks',
        bucket: 'enjoyment',
        date: todayIso,
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: `${todayIso}T11:30:00.000Z`,
      },
      {
        id: generateUuid(),
        amount: 160,
        title: 'Evening snacks (untracked cash)',
        categoryId: 'untracked',
        bucket: 'enjoyment',
        date: yesterdayIso,
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: `${yesterdayIso}T19:00:00.000Z`,
      },
      {
        id: generateUuid(),
        amount: 320,
        title: 'Home tiffin lunch',
        categoryId: 'home_meals',
        bucket: 'needs',
        date: yesterdayIso,
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: `${yesterdayIso}T13:20:00.000Z`,
      },
      {
        id: ccExpId,
        amount: 780,
        title: 'Zomato team dinner (Credit Card)',
        categoryId: 'dining_out',
        bucket: 'enjoyment',
        date: yesterdayIso,
        entryStatus: 'spent',
        fundingSource: 'credit_card',
        creditDueDate: nextMonthDue,
        createdAt: `${yesterdayIso}T20:45:00.000Z`,
      },
      {
        id: generateUuid(),
        amount: 450,
        title: 'Fresh milk & veggies tomorrow',
        categoryId: 'groceries',
        bucket: 'needs',
        date: tomorrowIso,
        entryStatus: 'planned',
        fundingSource: 'bank',
        createdAt: `${todayIso}T12:00:00.000Z`,
      },
    ],
    bridges: [
      {
        id: generateUuid(),
        source: 'credit_card',
        label: 'Zomato team dinner (Credit Card)',
        amount: 780,
        borrowedDate: yesterdayIso,
        dueDate: nextMonthDue,
        repaid: false,
        expenseId: ccExpId,
        createdAt: `${yesterdayIso}T20:45:00.000Z`,
      },
    ],
    noSpendDates: [],
    dailyCheckins: {},
    investmentTransfers: {
      asset_index: { completed: true, actualAmount: 11000, updatedAt: `${d2}T16:00:00.000Z` },
      asset_retirement: { completed: true, actualAmount: 5500, updatedAt: `${d2}T16:05:00.000Z` },
    },
    settings: {
      ...base.settings,
      existingPortfolioBalance: 145000,
    },
  };
}

export function loadState(scopeId = 'local'): FinanceState {
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeId));
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<FinanceState>;
    const fallback = createDefaultState();
    return {
      ...fallback,
      ...parsed,
      cycle: { ...fallback.cycle, ...parsed.cycle },
      emergency: { ...fallback.emergency, ...parsed.emergency },
      settings: { ...fallback.settings, ...parsed.settings },
      incomeStreams:
        Array.isArray(parsed.incomeStreams) && parsed.incomeStreams.length
          ? parsed.incomeStreams
          : fallback.incomeStreams,
      investmentAssets:
        Array.isArray(parsed.investmentAssets) && parsed.investmentAssets.length
          ? parsed.investmentAssets
          : fallback.investmentAssets,
      investmentEntries: Array.isArray(parsed.investmentEntries) ? parsed.investmentEntries : [],
      ruleConfig: parsed.ruleConfig ?? fallback.ruleConfig,
      bucketAdjustments: parsed.bucketAdjustments
        ? { ...fallback.bucketAdjustments!, ...parsed.bucketAdjustments }
        : fallback.bucketAdjustments,
      bankBalanceAnchor: parsed.bankBalanceAnchor ?? null,
      deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
      fixedBills: Array.isArray(parsed.fixedBills) ? parsed.fixedBills : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      bridges: Array.isArray(parsed.bridges) ? parsed.bridges : [],
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      noSpendDates: Array.isArray(parsed.noSpendDates) ? parsed.noSpendDates : [],
      dailyCheckins: parsed.dailyCheckins ?? {},
      investmentTransfers: parsed.investmentTransfers ?? {},
      closedCycles: Array.isArray(parsed.closedCycles) ? parsed.closedCycles : [],
    };
  } catch {
    return createDefaultState();
  }
}

export function hasSavedState(scopeId = 'local'): boolean {
  try {
    return Boolean(window.localStorage.getItem(getStorageKey(scopeId)));
  } catch {
    return false;
  }
}

export function saveState(state: FinanceState, scopeId = 'local'): void {
  try {
    window.localStorage.setItem(getStorageKey(scopeId), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors silently in restricted private tabs
  }
}
