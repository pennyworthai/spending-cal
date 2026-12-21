import {
  AssetAllocationDetail,
  ClosedCycleRecord,
  ComputedDepositAllocation,
  DashboardMetrics,
  ExpenseCategoryId,
  CategoryMeta,
  FinanceState,
  StreamSummary,
} from '../types/finance';
import { daysBetweenInclusive, round2, toLocalDateISO } from './format';

export const RULE_WEIGHTS = {
  needs: 0.5,
  investment: 0.25,
  emergency: 0.15,
  enjoyment: 0.1,
} as const;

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

  // Day-to-day expenses
  const dailyNeedsSpent = round2(
    state.expenses.filter((e) => e.bucket === 'needs').reduce((sum, e) => sum + Math.max(0, e.amount), 0)
  );
  const enjoymentSpent = round2(
    state.expenses.filter((e) => e.bucket === 'enjoyment').reduce((sum, e) => sum + Math.max(0, e.amount), 0)
  );

  const remainingDailyNeeds = round2(allocatedNeeds - fixedBillsTotal - dailyNeedsSpent);
  const needsOverspend = remainingDailyNeeds < 0 ? round2(Math.abs(remainingDailyNeeds)) : 0;

  const remainingEnjoyment = round2(allocatedEnjoyment - enjoymentSpent);
  const enjoymentOverspend = remainingEnjoyment < 0 ? round2(Math.abs(remainingEnjoyment)) : 0;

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

  // Investment Asset Sub-Allocations (25% -> up to 40% post-overflow)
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

  // Cycle-end sweep preview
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
    remainingDailyNeeds,
    needsOverspend,
    enjoymentSpent,
    remainingEnjoyment,
    enjoymentOverspend,
    daysRemaining,
    daysElapsed,
    totalCycleDays,
    dailySafeNeeds,
    dailySafeEnjoyment,
    dailySafeTotal,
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

  // Compute next cycle start and default month-end target
  const [y, m, d] = todayStr.split('-').map(Number);
  const nextStartDateObj = new Date(y, m - 1, d + 1);
  const nextEndDateObj = new Date(nextStartDateObj.getFullYear(), nextStartDateObj.getMonth() + 1, 0);
  const nextStartStr = toLocalDateISO(nextStartDateObj);
  const nextEndStr = toLocalDateISO(nextEndDateObj);

  const defaultLabel = nextStartDateObj.toLocaleDateString('en-IN', {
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
