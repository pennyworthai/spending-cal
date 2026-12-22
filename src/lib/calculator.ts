import {
  AssetAllocationDetail,
  CategoryMeta,
  CategorySpendSummary,
  ClosedCycleRecord,
  ComputedDepositAllocation,
  DashboardMetrics,
  ExpenseCategoryId,
  FinanceState,
  PeriodHistorySummary,
  StreamSummary,
} from '../types/finance';
import { addDaysISO, daysBetweenInclusive, round2, toLocalDateISO } from './format';

export const RULE_WEIGHTS = {
  needs: 0.5,
  investment: 0.25,
  emergency: 0.15,
  enjoyment: 0.1,
} as const;

export const MICRO_SPEND_THRESHOLD = 250;

export const EXPENSE_CATEGORIES: CategoryMeta[] = [
  {
    id: 'groceries',
    label: 'Groceries',
    shortLabel: 'Groceries',
    defaultBucket: 'needs',
    keywords: [
      'grocery',
      'groceries',
      'milk',
      'veggies',
      'vegetables',
      'fruits',
      'ration',
      'atta',
      'rice',
      'bread',
      'eggs',
      'bigbasket',
      'blinkit',
      'zepto',
      'instamart',
      'dmart',
      'supermarket',
      'kirana',
      'dairy',
    ],
  },
  {
    id: 'home_meals',
    label: 'Everyday Meals',
    shortLabel: 'Meals',
    defaultBucket: 'needs',
    keywords: [
      'tiffin',
      'mess',
      'canteen',
      'home food',
      'thali',
      'meal',
      'breakfast',
      'lunch',
      'dinner',
      'dal',
      'roti',
      'water',
    ],
  },
  {
    id: 'dining_out',
    label: 'Dining Out & Delivery',
    shortLabel: 'Dining Out',
    defaultBucket: 'enjoyment',
    keywords: [
      'restaurant',
      'zomato',
      'swiggy',
      'eatclub',
      'dine',
      'dining',
      'pizza',
      'burger',
      'biryani',
      'sushi',
      'takeout',
      'delivery',
      'brunch',
      'buffet',
      'bar',
      'pub',
      'treat',
    ],
  },
  {
    id: 'coffee_snacks',
    label: 'Coffee & Snacks',
    shortLabel: 'Coffee',
    defaultBucket: 'enjoyment',
    keywords: [
      'coffee',
      'cafe',
      'chai',
      'tea',
      'starbucks',
      'third wave',
      'blue tokai',
      'boba',
      'ice cream',
      'dessert',
      'cake',
      'pastry',
      'snack',
      'snacks',
      'samosa',
      'juice',
      'shake',
    ],
  },
  {
    id: 'transport',
    label: 'Transit & Fuel',
    shortLabel: 'Transit',
    defaultBucket: 'needs',
    keywords: [
      'uber',
      'ola',
      'rapido',
      'auto',
      'rickshaw',
      'metro',
      'bus',
      'train',
      'cab',
      'taxi',
      'petrol',
      'diesel',
      'fuel',
      'parking',
      'toll',
      'fastag',
    ],
  },
  {
    id: 'utilities_health',
    label: 'Health & Essentials',
    shortLabel: 'Health/Util',
    defaultBucket: 'needs',
    keywords: [
      'medicine',
      'pharmacy',
      'doctor',
      'clinic',
      'hospital',
      'pharmeasy',
      '1mg',
      'apollo',
      'gas',
      'cylinder',
      'laundry',
      'cleaning',
      'recharge',
      'bill',
      'internet',
      'electricity',
      'rent',
    ],
  },
  {
    id: 'shopping',
    label: 'Shopping & Lifestyle',
    shortLabel: 'Shopping',
    defaultBucket: 'enjoyment',
    keywords: [
      'amazon',
      'flipkart',
      'myntra',
      'clothes',
      'shoes',
      'shirt',
      'shopping',
      'gadget',
      'gift',
      'skincare',
      'perfume',
    ],
  },
  {
    id: 'entertainment',
    label: 'Fun & Subscriptions',
    shortLabel: 'Fun',
    defaultBucket: 'enjoyment',
    keywords: [
      'movie',
      'cinema',
      'pvr',
      'inox',
      'netflix',
      'spotify',
      'youtube',
      'game',
      'concert',
      'outing',
      'trip',
      'weekend',
      'bowling',
      'book',
    ],
  },
  {
    id: 'untracked',
    label: 'Untracked / Mystery',
    shortLabel: 'Untracked',
    defaultBucket: 'enjoyment',
    keywords: ['unknown', 'forgot', 'mystery', 'missing', 'leak', 'untracked', 'unaccounted'],
  },
  {
    id: 'other',
    label: 'Other Expense',
    shortLabel: 'Other',
    defaultBucket: 'needs',
    keywords: [],
  },
];

export function getCategoryMeta(id: ExpenseCategoryId): CategoryMeta {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export function splitDepositBase(amount: number): {
  needs: number;
  investmentBase: number;
  rawEmergency15: number;
  enjoyment: number;
} {
  const safeAmount = Math.max(0, round2(amount));
  const needs = round2(safeAmount * RULE_WEIGHTS.needs);
  const investmentBase = round2(safeAmount * RULE_WEIGHTS.investment);
  const rawEmergency15 = round2(safeAmount * RULE_WEIGHTS.emergency);
  const enjoyment = round2(safeAmount - needs - investmentBase - rawEmergency15);
  return { needs, investmentBase, rawEmergency15, enjoyment };
}

export function computeDashboardMetrics(
  state: FinanceState,
  todayStr: string = toLocalDateISO()
): DashboardMetrics {
  const emergencyTarget = round2(
    Math.max(0, state.emergency.monthlyNeedsBaseline) * Math.max(1, state.emergency.targetMonths)
  );
  let runningEmergency = Math.max(0, round2(state.emergency.startingBalance));

  const sortedDeposits = [...state.deposits].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });

  const depositAllocations: Record<string, ComputedDepositAllocation> = {};
  let totalCycleIncome = 0;
  let allocatedNeeds = 0;
  let allocatedInvestmentBase = 0;
  let allocatedInvestmentOverflow = 0;
  let allocatedEmergency = 0;
  let allocatedEnjoyment = 0;

  for (const deposit of sortedDeposits) {
    const base = splitDepositBase(deposit.amount);
    const gap = Math.max(0, round2(emergencyTarget - runningEmergency));
    const emergencyAllocated = Math.min(base.rawEmergency15, gap);
    const emergencyOverflowToInvestment = round2(base.rawEmergency15 - emergencyAllocated);
    const investmentTotal = round2(base.investmentBase + emergencyOverflowToInvestment);

    const prevEmergency = runningEmergency;
    runningEmergency = round2(runningEmergency + emergencyAllocated);
    const emergencyFulfilledOnThisDeposit =
      emergencyTarget > 0 && prevEmergency < emergencyTarget && runningEmergency >= emergencyTarget;

    depositAllocations[deposit.id] = {
      depositId: deposit.id,
      needs: base.needs,
      investmentBase: base.investmentBase,
      rawEmergency15: base.rawEmergency15,
      emergencyAllocated,
      emergencyOverflowToInvestment,
      investmentTotal,
      enjoyment: base.enjoyment,
      emergencyFulfilledOnThisDeposit,
    };

    totalCycleIncome = round2(totalCycleIncome + deposit.amount);
    allocatedNeeds = round2(allocatedNeeds + base.needs);
    allocatedInvestmentBase = round2(allocatedInvestmentBase + base.investmentBase);
    allocatedInvestmentOverflow = round2(allocatedInvestmentOverflow + emergencyOverflowToInvestment);
    allocatedEmergency = round2(allocatedEmergency + emergencyAllocated);
    allocatedEnjoyment = round2(allocatedEnjoyment + base.enjoyment);
  }

  const allocatedInvestmentTotal = round2(allocatedInvestmentBase + allocatedInvestmentOverflow);

  // Fixed bills inside 50% Needs
  const activeBills = state.fixedBills.filter((b) => b.active);
  const fixedBillsTotal = round2(activeBills.reduce((sum, b) => sum + Math.max(0, b.amount), 0));
  const fixedBillsPaid = round2(
    activeBills.filter((b) => b.paidInCycle).reduce((sum, b) => sum + Math.max(0, b.amount), 0)
  );
  const fixedBillsUnpaid = round2(fixedBillsTotal - fixedBillsPaid);

  // Separate actual spent vs. future planned, and bank cash vs. credit/bridge
  const spentExpenses = state.expenses.filter((e) => (e.entryStatus ?? 'spent') === 'spent');
  const plannedExpenses = state.expenses.filter((e) => (e.entryStatus ?? 'spent') === 'planned');

  const dailyNeedsSpent = round2(
    spentExpenses.filter((e) => e.bucket === 'needs').reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const enjoymentSpent = round2(
    spentExpenses.filter((e) => e.bucket === 'enjoyment').reduce((s, e) => s + Math.max(0, e.amount), 0)
  );

  // Only bank-funded spends deduct from bank pool; credit card / emergency bridge keeps bank at ₹0
  const bankNeedsSpent = round2(
    spentExpenses
      .filter((e) => e.bucket === 'needs' && (e.fundingSource ?? 'bank') === 'bank')
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const bankEnjoymentSpent = round2(
    spentExpenses
      .filter((e) => e.bucket === 'enjoyment' && (e.fundingSource ?? 'bank') === 'bank')
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );

  const remainingDailyNeeds = round2(allocatedNeeds - fixedBillsTotal - bankNeedsSpent);
  const needsOverspend = remainingDailyNeeds < 0 ? round2(Math.abs(remainingDailyNeeds)) : 0;

  const remainingEnjoyment = round2(allocatedEnjoyment - bankEnjoymentSpent);
  const enjoymentOverspend = remainingEnjoyment < 0 ? round2(Math.abs(remainingEnjoyment)) : 0;

  const bankAvailableTotal = round2(Math.max(0, remainingDailyNeeds) + Math.max(0, remainingEnjoyment));
  const isZeroBalanceDrySpell = bankAvailableTotal <= 0;

  // Bridges & Credit Card Liability Tracking
  const pendingBridges = [...(state.bridges ?? [])]
    .filter((b) => !b.repaid)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const pendingBridgeTotal = round2(pendingBridges.reduce((s, b) => s + Math.max(0, b.amount), 0));
  const pendingCreditCardTotal = round2(
    pendingBridges
      .filter((b) => b.source === 'credit_card')
      .reduce((s, b) => s + Math.max(0, b.amount), 0)
  );
  const earliestDueBridge = pendingBridges[0];

  // Yesterday / Today / Tomorrow / Day After Dates & Totals
  const todayDate = todayStr;
  const yesterdayDate = addDaysISO(todayStr, -1);
  const tomorrowDate = addDaysISO(todayStr, 1);
  const dayAfterDate = addDaysISO(todayStr, 2);

  const yesterdaySpent = round2(
    spentExpenses
      .filter((e) => e.date === yesterdayDate)
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const todaySpent = round2(
    spentExpenses
      .filter((e) => e.date === todayDate)
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const tomorrowPlanned = round2(
    plannedExpenses
      .filter((e) => e.date === tomorrowDate)
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const dayAfterPlanned = round2(
    plannedExpenses
      .filter((e) => e.date === dayAfterDate)
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const upcomingPlannedTotal = round2(
    plannedExpenses
      .filter((e) => e.date >= tomorrowDate)
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const tomorrowPlannedNeeds = round2(
    plannedExpenses
      .filter((e) => e.bucket === 'needs')
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const tomorrowPlannedEnjoyment = round2(
    plannedExpenses
      .filter((e) => e.bucket === 'enjoyment')
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  // Only bank-funded planned items reduce bank Safe-to-Spend (planned Credit Card / Bridge items do not hit bank)
  const tomorrowBankPlannedNeeds = round2(
    plannedExpenses
      .filter((e) => e.bucket === 'needs' && (e.fundingSource ?? 'bank') === 'bank')
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const tomorrowBankPlannedEnjoyment = round2(
    plannedExpenses
      .filter((e) => e.bucket === 'enjoyment' && (e.fundingSource ?? 'bank') === 'bank')
      .reduce((s, e) => s + Math.max(0, e.amount), 0)
  );

  // Cycle pacing & Daily Safe-to-Spend
  const totalCycleDays = daysBetweenInclusive(state.cycle.startDate, state.cycle.targetEndDate);
  const effectiveToday = todayStr < state.cycle.startDate ? state.cycle.startDate : todayStr;
  const daysRemaining =
    effectiveToday > state.cycle.targetEndDate
      ? 1
      : daysBetweenInclusive(effectiveToday, state.cycle.targetEndDate);
  const daysElapsed = Math.max(1, totalCycleDays - daysRemaining + 1);

  const dailySafeNeeds = round2(Math.max(0, remainingDailyNeeds) / daysRemaining);
  const dailySafeEnjoyment = round2(Math.max(0, remainingEnjoyment) / daysRemaining);
  const dailySafeTotal = round2(dailySafeNeeds + dailySafeEnjoyment);

  const safeNeedsAfterTomorrow = Math.max(0, round2(remainingDailyNeeds - tomorrowBankPlannedNeeds));
  const safeEnjoyAfterTomorrow = Math.max(0, round2(remainingEnjoyment - tomorrowBankPlannedEnjoyment));
  const dailySafeAfterTomorrow = round2(
    (safeNeedsAfterTomorrow + safeEnjoyAfterTomorrow) / daysRemaining
  );

  // "Where Your Money Went" & Leakage Analytics (includes Bank + Credit Card spends)
  const totalTrackedSpent = round2(
    spentExpenses.reduce((s, e) => s + Math.max(0, e.amount), 0)
  );
  const categoryTotals = new Map<ExpenseCategoryId, number>();
  let untrackedTotal = 0;
  let microSpendsTotal = 0;
  let microSpendsCount = 0;
  let trackedNeedsNonLeak = 0;
  let trackedEnjoyNonLeak = 0;

  for (const exp of spentExpenses) {
    const amt = Math.max(0, exp.amount);
    categoryTotals.set(exp.categoryId, round2((categoryTotals.get(exp.categoryId) ?? 0) + amt));
    if (exp.categoryId === 'untracked') {
      untrackedTotal = round2(untrackedTotal + amt);
    } else if (exp.bucket === 'needs') {
      trackedNeedsNonLeak = round2(trackedNeedsNonLeak + amt);
    } else {
      trackedEnjoyNonLeak = round2(trackedEnjoyNonLeak + amt);
    }

    if (amt > 0 && amt <= MICRO_SPEND_THRESHOLD) {
      microSpendsTotal = round2(microSpendsTotal + amt);
      microSpendsCount += 1;
    }
  }

  const categoryBreakdown: CategorySpendSummary[] = Array.from(categoryTotals.entries())
    .map(([categoryId, amount]) => {
      const meta = getCategoryMeta(categoryId);
      return {
        categoryId,
        label: meta.label,
        amount,
        sharePercent: totalTrackedSpent > 0 ? round2((amount / totalTrackedSpent) * 100) : 0,
        bucket: meta.defaultBucket,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  const untrackedPercent =
    totalTrackedSpent > 0 ? round2((untrackedTotal / totalTrackedSpent) * 100) : 0;

  const noSpendCount = (state.noSpendDates ?? []).length;

  // Emergency Fund Status
  const emergencyCurrentBalance = runningEmergency;
  const emergencyRemainingGap = Math.max(0, round2(emergencyTarget - emergencyCurrentBalance));
  const emergencyPercentComplete =
    emergencyTarget > 0 ? Math.min(100, round2((emergencyCurrentBalance / emergencyTarget) * 100)) : 100;
  const emergencyMonthsCovered =
    state.emergency.monthlyNeedsBaseline > 0
      ? round2(emergencyCurrentBalance / state.emergency.monthlyNeedsBaseline)
      : 0;
  const isEmergencyFunded = emergencyTarget > 0 ? emergencyCurrentBalance >= emergencyTarget : true;

  const activeRuleRatios = isEmergencyFunded
    ? { needs: 50, investment: 40, emergency: 0, enjoyment: 10 }
    : { needs: 50, investment: 25, emergency: 15, enjoyment: 10 };

  // Income Stream Summaries
  const streamSummaries: StreamSummary[] = state.incomeStreams
    .filter((s) => !s.archived)
    .map((stream) => {
      const matching = state.deposits.filter((d) => d.streamId === stream.id);
      const totalAmount = round2(matching.reduce((sum, d) => sum + d.amount, 0));
      const sharePercent = totalCycleIncome > 0 ? round2((totalAmount / totalCycleIncome) * 100) : 0;
      return {
        stream,
        totalAmount,
        depositCount: matching.length,
        sharePercent,
      };
    });

  // Investment Asset Sub-Allocations
  const assetSplitSumPercent = round2(
    state.investmentAssets.reduce((sum, asset) => sum + Math.max(0, asset.percent), 0)
  );
  let assignedSoFar = 0;
  const assetAllocations: AssetAllocationDetail[] = state.investmentAssets.map((asset, index) => {
    const normalizedRatio =
      assetSplitSumPercent > 0 ? Math.max(0, asset.percent) / assetSplitSumPercent : 0;
    const isLast = index === state.investmentAssets.length - 1;
    const targetAmount = isLast
      ? Math.max(0, round2(allocatedInvestmentTotal - assignedSoFar))
      : round2(allocatedInvestmentTotal * normalizedRatio);
    assignedSoFar = round2(assignedSoFar + targetAmount);
    const status = state.investmentTransfers[asset.id];
    const completed = Boolean(status?.completed);
    const actualAmount =
      status?.actualAmount !== undefined ? round2(status.actualAmount) : completed ? targetAmount : 0;
    return {
      asset,
      targetAmount,
      completed,
      actualAmount,
    };
  });

  const blendedExpectedCagr =
    assetSplitSumPercent > 0
      ? round2(
          state.investmentAssets.reduce(
            (sum, asset) => sum + (asset.percent / assetSplitSumPercent) * asset.expectedCagr,
            0
          )
        )
      : 12;

  // Cycle-end sweep preview (never sweeps below zero)
  const leftoverNeeds = Math.max(0, remainingDailyNeeds);
  const leftoverEnjoyment = Math.max(0, remainingEnjoyment);
  const totalSweepable = round2(leftoverNeeds + leftoverEnjoyment);
  const toEmergency = Math.min(totalSweepable, emergencyRemainingGap);
  const toInvestment = round2(totalSweepable - toEmergency);

  return {
    totalCycleIncome,
    allocatedNeeds,
    allocatedInvestmentBase,
    allocatedInvestmentOverflow,
    allocatedInvestmentTotal,
    allocatedEmergency,
    allocatedEnjoyment,
    fixedBillsTotal,
    fixedBillsPaid,
    fixedBillsUnpaid,
    dailyNeedsSpent,
    bankNeedsSpent,
    remainingDailyNeeds,
    needsOverspend,
    enjoymentSpent,
    bankEnjoymentSpent,
    remainingEnjoyment,
    enjoymentOverspend,
    bankAvailableTotal,
    isZeroBalanceDrySpell,
    pendingBridges,
    pendingBridgeTotal,
    pendingCreditCardTotal,
    earliestDueBridge,
    yesterdayDate,
    todayDate,
    tomorrowDate,
    dayAfterDate,
    yesterdaySpent,
    todaySpent,
    tomorrowPlanned,
    dayAfterPlanned,
    upcomingPlannedTotal,
    tomorrowPlannedNeeds,
    tomorrowPlannedEnjoyment,
    tomorrowBankPlannedNeeds,
    tomorrowBankPlannedEnjoyment,
    daysRemaining,
    daysElapsed,
    totalCycleDays,
    dailySafeNeeds,
    dailySafeEnjoyment,
    dailySafeTotal,
    dailySafeAfterTomorrow,
    totalTrackedSpent,
    categoryBreakdown,
    untrackedTotal,
    untrackedPercent,
    microSpendsTotal,
    microSpendsCount,
    bucketSpendBreakdown: {
      needs: trackedNeedsNonLeak,
      enjoyment: trackedEnjoyNonLeak,
      untracked: untrackedTotal,
    },
    noSpendCount,
    emergencyTarget,
    emergencyCurrentBalance,
    emergencyRemainingGap,
    emergencyPercentComplete,
    emergencyMonthsCovered,
    isEmergencyFunded,
    activeRuleRatios,
    depositAllocations,
    streamSummaries,
    assetAllocations,
    assetSplitSumPercent,
    blendedExpectedCagr,
    sweepPreview: {
      leftoverNeeds,
      leftoverEnjoyment,
      totalSweepable,
      toEmergency,
      toInvestment,
    },
  };
}

export function closeCurrentCycleAndSweep(
  state: FinanceState,
  nextCycleLabel?: string,
  todayStr: string = toLocalDateISO()
): FinanceState {
  const metrics = computeDashboardMetrics(state, todayStr);

  const closedRecord: ClosedCycleRecord = {
    id: `cycle_${Date.now()}`,
    label: state.cycle.label,
    startDate: state.cycle.startDate,
    endDate: todayStr,
    totalIncome: metrics.totalCycleIncome,
    allocated: {
      needs: metrics.allocatedNeeds,
      investment: metrics.allocatedInvestmentTotal,
      emergency: metrics.allocatedEmergency,
      enjoyment: metrics.allocatedEnjoyment,
    },
    spentNeeds: round2(metrics.fixedBillsTotal + metrics.dailyNeedsSpent),
    spentEnjoyment: metrics.enjoymentSpent,
    sweptToEmergency: metrics.sweepPreview.toEmergency,
    sweptToInvestment: metrics.sweepPreview.toInvestment,
    closedAt: new Date().toISOString(),
    archivedDetails: {
      deposits: state.deposits,
      expenses: state.expenses,
    },
  };

  const [y, m, d] = todayStr.split('-').map(Number);
  const nextStartDateObj = new Date(y, m - 1, d + 1);
  const nextEndDateObj = new Date(nextStartDateObj.getFullYear(), nextStartDateObj.getMonth() + 1, 0);
  const nextStartStr = toLocalDateISO(nextStartDateObj);
  const nextEndStr = toLocalDateISO(nextEndDateObj);

  const defaultLabel =
    nextStartDateObj.toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
    }) + ' Cycle';

  return {
    ...state,
    cycle: {
      id: `cycle_${nextStartDateObj.getTime()}`,
      label: nextCycleLabel?.trim() || defaultLabel,
      startDate: nextStartStr,
      targetEndDate: nextEndStr,
    },
    deposits: [],
    expenses: [],
    noSpendDates: [],
    dailyCheckins: {},
    investmentTransfers: {},
    fixedBills: state.fixedBills.map((bill) => ({ ...bill, paidInCycle: false })),
    emergency: {
      ...state.emergency,
      startingBalance: round2(metrics.emergencyCurrentBalance + metrics.sweepPreview.toEmergency),
    },
    cumulativeInvestedTotal: round2(
      state.cumulativeInvestedTotal + metrics.allocatedInvestmentTotal + metrics.sweepPreview.toInvestment
    ),
    closedCycles: [closedRecord, ...state.closedCycles],
  };
}

function formatMonthLabel(periodKey: string): string {
  const [y, m] = periodKey.split('-').map(Number);
  if (!y || !m) return periodKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

export function computeHistoryRollups(state: FinanceState): {
  byYear: PeriodHistorySummary[];
  byMonth: PeriodHistorySummary[];
} {
  const allDeposits = [
    ...state.deposits,
    ...state.closedCycles.flatMap((c) => c.archivedDetails?.deposits ?? []),
  ];
  const allSpentExpenses = [
    ...state.expenses,
    ...state.closedCycles.flatMap((c) => c.archivedDetails?.expenses ?? []),
  ].filter((e) => (e.entryStatus ?? 'spent') === 'spent');

  const monthMap = new Map<string, PeriodHistorySummary>();
  const yearMap = new Map<string, PeriodHistorySummary>();

  const ensureEntry = (map: Map<string, PeriodHistorySummary>, key: string, label: string) => {
    let entry = map.get(key);
    if (!entry) {
      entry = {
        periodKey: key,
        label,
        income: 0,
        spent: 0,
        spentNeeds: 0,
        spentEnjoyment: 0,
        untracked: 0,
        depositCount: 0,
        expenseCount: 0,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const dep of allDeposits) {
    const yearKey = dep.date.slice(0, 4);
    const monthKey = dep.date.slice(0, 7);
    if (!/^\d{4}$/.test(yearKey) || !/^\d{4}-\d{2}$/.test(monthKey)) continue;
    const yEntry = ensureEntry(yearMap, yearKey, yearKey);
    const mEntry = ensureEntry(monthMap, monthKey, formatMonthLabel(monthKey));
    yEntry.income = round2(yEntry.income + Math.max(0, dep.amount));
    yEntry.depositCount += 1;
    mEntry.income = round2(mEntry.income + Math.max(0, dep.amount));
    mEntry.depositCount += 1;
  }

  for (const exp of allSpentExpenses) {
    const yearKey = exp.date.slice(0, 4);
    const monthKey = exp.date.slice(0, 7);
    if (!/^\d{4}$/.test(yearKey) || !/^\d{4}-\d{2}$/.test(monthKey)) continue;
    const amt = Math.max(0, exp.amount);
    const yEntry = ensureEntry(yearMap, yearKey, yearKey);
    const mEntry = ensureEntry(monthMap, monthKey, formatMonthLabel(monthKey));
    yEntry.spent = round2(yEntry.spent + amt);
    yEntry.expenseCount += 1;
    mEntry.spent = round2(mEntry.spent + amt);
    mEntry.expenseCount += 1;
    if (exp.categoryId === 'untracked') {
      yEntry.untracked = round2(yEntry.untracked + amt);
      mEntry.untracked = round2(mEntry.untracked + amt);
    } else if (exp.bucket === 'needs') {
      yEntry.spentNeeds = round2(yEntry.spentNeeds + amt);
      mEntry.spentNeeds = round2(mEntry.spentNeeds + amt);
    } else {
      yEntry.spentEnjoyment = round2(yEntry.spentEnjoyment + amt);
      mEntry.spentEnjoyment = round2(mEntry.spentEnjoyment + amt);
    }
  }

  // Fallback for legacy closed cycles that only stored summary totals (no archivedDetails),
  // or archived cycles whose deposit list was left empty when a backdated expense was added
  for (const closed of state.closedCycles) {
    const refDate = closed.endDate || closed.startDate;
    const yearKey = refDate.slice(0, 4);
    const monthKey = refDate.slice(0, 7);
    if (!/^\d{4}$/.test(yearKey) || !/^\d{4}-\d{2}$/.test(monthKey)) continue;

    if (!closed.archivedDetails) {
      const yEntry = ensureEntry(yearMap, yearKey, yearKey);
      const mEntry = ensureEntry(monthMap, monthKey, formatMonthLabel(monthKey));
      const totalSpent = round2(closed.spentNeeds + closed.spentEnjoyment);
      yEntry.income = round2(yEntry.income + closed.totalIncome);
      yEntry.spent = round2(yEntry.spent + totalSpent);
      yEntry.spentNeeds = round2(yEntry.spentNeeds + closed.spentNeeds);
      yEntry.spentEnjoyment = round2(yEntry.spentEnjoyment + closed.spentEnjoyment);
      mEntry.income = round2(mEntry.income + closed.totalIncome);
      mEntry.spent = round2(mEntry.spent + totalSpent);
      mEntry.spentNeeds = round2(mEntry.spentNeeds + closed.spentNeeds);
      mEntry.spentEnjoyment = round2(mEntry.spentEnjoyment + closed.spentEnjoyment);
    } else if (closed.archivedDetails.deposits.length === 0 && closed.totalIncome > 0) {
      const yEntry = ensureEntry(yearMap, yearKey, yearKey);
      const mEntry = ensureEntry(monthMap, monthKey, formatMonthLabel(monthKey));
      yEntry.income = round2(yEntry.income + closed.totalIncome);
      mEntry.income = round2(mEntry.income + closed.totalIncome);
    }
  }

  return {
    byYear: Array.from(yearMap.values()).sort((a, b) => b.periodKey.localeCompare(a.periodKey)),
    byMonth: Array.from(monthMap.values()).sort((a, b) => b.periodKey.localeCompare(a.periodKey)),
  };
}
