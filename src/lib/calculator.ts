import {
  AllocationRuleConfig,
  AssetAllocationDetail,
  BucketAmounts,
  CategoryMeta,
  CategorySpendSummary,
  ClosedCycleRecord,
  ComputedDepositAllocation,
  DashboardMetrics,
  ExpenseCategoryId,
  FinanceState,
  PeriodHistorySummary,
  PortfolioHolding,
  PortfolioSummary,
  StreamSummary,
} from '../types/finance';
import { addDaysISO, daysBetweenInclusive, round2, toLocalDateISO } from './format';

export const RULE_WEIGHTS = {
  needs: 0.5,
  investment: 0.25,
  emergency: 0.15,
  enjoyment: 0.1,
} as const;

export const DEFAULT_RULE_CONFIG: AllocationRuleConfig = {
  needs: 50,
  investment: 25,
  emergency: 15,
  enjoyment: 10,
};

export const ZERO_BUCKET_AMOUNTS: BucketAmounts = {
  needs: 0,
  investment: 0,
  emergency: 0,
  enjoyment: 0,
};

function safeFinite(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? round2(num) : fallback;
}

export function resolveRuleConfig(raw?: Partial<AllocationRuleConfig> | null): AllocationRuleConfig {
  if (!raw) return DEFAULT_RULE_CONFIG;
  const candidate: AllocationRuleConfig = {
    needs: safeFinite(raw.needs, -1),
    investment: safeFinite(raw.investment, -1),
    emergency: safeFinite(raw.emergency, -1),
    enjoyment: safeFinite(raw.enjoyment, -1),
  };
  if (
    candidate.needs < 0 ||
    candidate.investment < 0 ||
    candidate.emergency < 0 ||
    candidate.enjoyment < 0
  ) {
    return DEFAULT_RULE_CONFIG;
  }
  const sum = round2(
    candidate.needs + candidate.investment + candidate.emergency + candidate.enjoyment
  );
  if (Math.abs(sum - 100) > 0.05) {
    return DEFAULT_RULE_CONFIG;
  }
  return candidate;
}

export function isValidCustomSplit(amount: number, split?: Partial<BucketAmounts> | null): boolean {
  if (!split || !Number.isFinite(amount) || amount <= 0) return false;
  const n = safeFinite(split.needs, -1);
  const inv = safeFinite(split.investment, -1);
  const emg = safeFinite(split.emergency, -1);
  const enj = safeFinite(split.enjoyment, -1);
  if (n < 0 || inv < 0 || emg < 0 || enj < 0) return false;
  return Math.abs(round2(n + inv + emg + enj) - round2(amount)) <= 0.05;
}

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

export function splitDepositBase(
  amount: number,
  ruleConfig: AllocationRuleConfig = DEFAULT_RULE_CONFIG
): {
  needs: number;
  investmentBase: number;
  rawEmergency15: number;
  enjoyment: number;
} {
  const safeRule = resolveRuleConfig(ruleConfig);
  const safeAmount = Math.max(0, round2(amount));
  const needs = round2(safeAmount * (safeRule.needs / 100));
  const investmentBase = round2(safeAmount * (safeRule.investment / 100));
  const rawEmergency15 = round2(safeAmount * (safeRule.emergency / 100));
  const enjoyment = round2(safeAmount - needs - investmentBase - rawEmergency15);
  return { needs, investmentBase, rawEmergency15, enjoyment };
}

export function computeDashboardMetrics(
  state: FinanceState,
  todayStr: string = toLocalDateISO()
): DashboardMetrics {
  const ruleConfig = resolveRuleConfig(state.ruleConfig);
  const bucketAdjustments: BucketAmounts = {
    needs: safeFinite(state.bucketAdjustments?.needs, 0),
    investment: safeFinite(state.bucketAdjustments?.investment, 0),
    emergency: safeFinite(state.bucketAdjustments?.emergency, 0),
    enjoyment: safeFinite(state.bucketAdjustments?.enjoyment, 0),
  };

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
  let autoAllocatedNeeds = 0;
  let allocatedInvestmentBase = 0;
  let allocatedInvestmentOverflow = 0;
  let autoAllocatedEmergency = 0;
  let autoAllocatedEnjoyment = 0;

  for (const deposit of sortedDeposits) {
    const prevEmergency = runningEmergency;
    const useCustom = Boolean(deposit.customSplit && isValidCustomSplit(deposit.amount, deposit.customSplit));

    if (useCustom && deposit.customSplit) {
      const needs = Math.max(0, safeFinite(deposit.customSplit.needs, 0));
      const investmentTotal = Math.max(0, safeFinite(deposit.customSplit.investment, 0));
      const emergencyAllocated = Math.max(0, safeFinite(deposit.customSplit.emergency, 0));
      const enjoyment = Math.max(0, safeFinite(deposit.customSplit.enjoyment, 0));
      runningEmergency = round2(runningEmergency + emergencyAllocated);
      const emergencyFulfilledOnThisDeposit =
        emergencyTarget > 0 && prevEmergency < emergencyTarget && runningEmergency >= emergencyTarget;

      depositAllocations[deposit.id] = {
        depositId: deposit.id,
        needs,
        investmentBase: investmentTotal,
        rawEmergency15: emergencyAllocated,
        emergencyAllocated,
        emergencyOverflowToInvestment: 0,
        investmentTotal,
        enjoyment,
        emergencyFulfilledOnThisDeposit,
        isCustomSplit: true,
      };

      totalCycleIncome = round2(totalCycleIncome + deposit.amount);
      autoAllocatedNeeds = round2(autoAllocatedNeeds + needs);
      allocatedInvestmentBase = round2(allocatedInvestmentBase + investmentTotal);
      autoAllocatedEmergency = round2(autoAllocatedEmergency + emergencyAllocated);
      autoAllocatedEnjoyment = round2(autoAllocatedEnjoyment + enjoyment);
      continue;
    }

    const base = splitDepositBase(deposit.amount, ruleConfig);
    const gap = Math.max(0, round2(emergencyTarget - runningEmergency));
    const emergencyAllocated = Math.min(base.rawEmergency15, gap);
    const emergencyOverflowToInvestment = round2(base.rawEmergency15 - emergencyAllocated);
    const investmentTotal = round2(base.investmentBase + emergencyOverflowToInvestment);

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
      isCustomSplit: false,
    };

    totalCycleIncome = round2(totalCycleIncome + deposit.amount);
    autoAllocatedNeeds = round2(autoAllocatedNeeds + base.needs);
    allocatedInvestmentBase = round2(allocatedInvestmentBase + base.investmentBase);
    allocatedInvestmentOverflow = round2(allocatedInvestmentOverflow + emergencyOverflowToInvestment);
    autoAllocatedEmergency = round2(autoAllocatedEmergency + emergencyAllocated);
    autoAllocatedEnjoyment = round2(autoAllocatedEnjoyment + base.enjoyment);
  }

  const autoAllocatedInvestmentTotal = round2(allocatedInvestmentBase + allocatedInvestmentOverflow);

  // Apply manual bucket adjustments on top of auto/custom deposit splits
  const allocatedNeeds = round2(autoAllocatedNeeds + bucketAdjustments.needs);
  const allocatedInvestmentTotal = round2(autoAllocatedInvestmentTotal + bucketAdjustments.investment);
  const allocatedEmergency = round2(autoAllocatedEmergency + bucketAdjustments.emergency);
  const allocatedEnjoyment = round2(autoAllocatedEnjoyment + bucketAdjustments.enjoyment);
  runningEmergency = Math.max(0, round2(runningEmergency + bucketAdjustments.emergency));

  // Itemized Investment Entries (actual & extra buys like ₹2,000 ETF)
  const investmentEntries = state.investmentEntries ?? [];
  let investedFromPool = 0;
  let investedFromNeeds = 0;
  let investedFromEnjoyment = 0;
  let investedFromEmergency = 0;
  let extraInvestedOutsidePool = 0;
  const entriesByAsset = new Map<string, { total: number; count: number }>();

  for (const entry of investmentEntries) {
    const amt = Math.max(0, safeFinite(entry.amount, 0));
    if (amt <= 0) continue;
    if (entry.fundingSource === 'needs') {
      investedFromNeeds = round2(investedFromNeeds + amt);
    } else if (entry.fundingSource === 'enjoyment') {
      investedFromEnjoyment = round2(investedFromEnjoyment + amt);
    } else if (entry.fundingSource === 'emergency') {
      investedFromEmergency = round2(investedFromEmergency + amt);
    } else if (entry.fundingSource === 'external') {
      extraInvestedOutsidePool = round2(extraInvestedOutsidePool + amt);
    } else {
      investedFromPool = round2(investedFromPool + amt);
    }
    const prev = entriesByAsset.get(entry.assetId) ?? { total: 0, count: 0 };
    entriesByAsset.set(entry.assetId, {
      total: round2(prev.total + amt),
      count: prev.count + 1,
    });
  }

  const totalActualInvestedCycle = round2(
    investedFromPool +
      investedFromNeeds +
      investedFromEnjoyment +
      investedFromEmergency +
      extraInvestedOutsidePool
  );
  const uninvestedPoolRemaining = Math.max(0, round2(allocatedInvestmentTotal - investedFromPool));

  // Fixed bills inside Needs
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

  const remainingDailyNeeds = round2(
    allocatedNeeds - fixedBillsTotal - bankNeedsSpent - investedFromNeeds
  );
  const needsOverspend = remainingDailyNeeds < 0 ? round2(Math.abs(remainingDailyNeeds)) : 0;

  const remainingEnjoyment = round2(
    allocatedEnjoyment - bankEnjoymentSpent - investedFromEnjoyment
  );
  const enjoymentOverspend = remainingEnjoyment < 0 ? round2(Math.abs(remainingEnjoyment)) : 0;

  const bankAvailableTotal = round2(
    Math.max(0, remainingDailyNeeds) + Math.max(0, remainingEnjoyment)
  );
  const expectedBankCash = round2(
    bankAvailableTotal + fixedBillsUnpaid + uninvestedPoolRemaining
  );
  const bankCashDiff =
    state.bankBalanceAnchor && Number.isFinite(state.bankBalanceAnchor.amount)
      ? round2(state.bankBalanceAnchor.amount - expectedBankCash)
      : null;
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

  // Emergency Fund Status (deducts investments explicitly funded from Emergency Shield)
  const emergencyCurrentBalance = Math.max(0, round2(runningEmergency - investedFromEmergency));
  const emergencyRemainingGap = Math.max(0, round2(emergencyTarget - emergencyCurrentBalance));
  const emergencyPercentComplete =
    emergencyTarget > 0 ? Math.min(100, round2((emergencyCurrentBalance / emergencyTarget) * 100)) : 100;
  const emergencyMonthsCovered =
    state.emergency.monthlyNeedsBaseline > 0
      ? round2(emergencyCurrentBalance / state.emergency.monthlyNeedsBaseline)
      : 0;
  const isEmergencyFunded = emergencyTarget > 0 ? emergencyCurrentBalance >= emergencyTarget : true;

  const activeRuleRatios: AllocationRuleConfig = isEmergencyFunded
    ? {
        needs: ruleConfig.needs,
        investment: round2(ruleConfig.investment + ruleConfig.emergency),
        emergency: 0,
        enjoyment: ruleConfig.enjoyment,
      }
    : ruleConfig;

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
  const nonZeroLastIndex = (() => {
    for (let i = state.investmentAssets.length - 1; i >= 0; i--) {
      if (Math.max(0, state.investmentAssets[i].percent) > 0) return i;
    }
    return -1;
  })();
  let assignedSoFar = 0;
  const assetAllocations: AssetAllocationDetail[] = state.investmentAssets.map((asset, index) => {
    const rawPct = Math.max(0, asset.percent);
    const normalizedRatio = assetSplitSumPercent > 0 ? rawPct / assetSplitSumPercent : 0;
    const effectivePercent = round2(normalizedRatio * 100);
    const targetAmount =
      assetSplitSumPercent <= 0 || rawPct <= 0
        ? 0
        : index === nonZeroLastIndex
          ? Math.max(0, round2(Math.max(0, allocatedInvestmentTotal) - assignedSoFar))
          : round2(Math.max(0, allocatedInvestmentTotal) * normalizedRatio);
    assignedSoFar = round2(assignedSoFar + targetAmount);

    const entryBucket = entriesByAsset.get(asset.id);
    const status = state.investmentTransfers[asset.id];
    const hasEntries = Boolean(entryBucket && entryBucket.count > 0);
    const completed = hasEntries ? true : Boolean(status?.completed);
    const actualAmount = hasEntries
      ? entryBucket!.total
      : status?.actualAmount !== undefined
        ? round2(status.actualAmount)
        : completed
          ? targetAmount
          : 0;

    return {
      asset,
      effectivePercent,
      targetAmount,
      completed,
      actualAmount,
      entryCount: entryBucket?.count ?? 0,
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
    ruleConfig,
    bucketAdjustments,
    totalCycleIncome,
    autoAllocatedNeeds,
    autoAllocatedInvestmentTotal,
    autoAllocatedEmergency,
    autoAllocatedEnjoyment,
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
    investedFromPool,
    investedFromNeeds,
    investedFromEnjoyment,
    investedFromEmergency,
    extraInvestedOutsidePool,
    totalActualInvestedCycle,
    uninvestedPoolRemaining,
    bankAvailableTotal,
    expectedBankCash,
    bankCashDiff,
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
      investmentEntries: state.investmentEntries ?? [],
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

  const investedRolled =
    metrics.totalActualInvestedCycle > 0
      ? metrics.totalActualInvestedCycle
      : Math.max(0, metrics.allocatedInvestmentTotal);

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
    investmentEntries: [],
    noSpendDates: [],
    dailyCheckins: {},
    investmentTransfers: {},
    bucketAdjustments: { ...ZERO_BUCKET_AMOUNTS },
    fixedBills: state.fixedBills.map((bill) => ({ ...bill, paidInCycle: false })),
    emergency: {
      ...state.emergency,
      startingBalance: round2(metrics.emergencyCurrentBalance + metrics.sweepPreview.toEmergency),
    },
    cumulativeInvestedTotal: round2(
      state.cumulativeInvestedTotal + investedRolled + metrics.sweepPreview.toInvestment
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

export function computePortfolioSummary(state: FinanceState): PortfolioSummary {
  const activeEntries = state.investmentEntries ?? [];
  const archivedEntries = state.closedCycles.flatMap(
    (c) => c.archivedDetails?.investmentEntries ?? []
  );
  const allEntries = [...activeEntries, ...archivedEntries];

  const assetMap = new Map(state.investmentAssets.map((a) => [a.id, a]));
  const stats = new Map<
    string,
    {
      name: string;
      shortName: string;
      color: string;
      expectedCagr: number;
      cycleInvested: number;
      allTimeInvested: number;
      entryCount: number;
      isDeletedAsset: boolean;
    }
  >();

  // Seed active configured assets first so manual value works even before an entry exists
  for (const asset of state.investmentAssets) {
    stats.set(asset.id, {
      name: asset.name,
      shortName: asset.shortName,
      color: asset.color,
      expectedCagr: asset.expectedCagr,
      cycleInvested: 0,
      allTimeInvested: 0,
      entryCount: 0,
      isDeletedAsset: false,
    });
  }

  let totalActualInvestedCycle = 0;
  let totalItemizedAllTime = 0;
  const monthTotals = new Map<string, number>();

  for (const entry of activeEntries) {
    const amt = Math.max(0, safeFinite(entry.amount, 0));
    if (amt <= 0) continue;
    totalActualInvestedCycle = round2(totalActualInvestedCycle + amt);
    const existing = stats.get(entry.assetId) ?? {
      name: entry.assetNameSnapshot,
      shortName: entry.assetNameSnapshot.slice(0, 14),
      color: '#64748B',
      expectedCagr: 12,
      cycleInvested: 0,
      allTimeInvested: 0,
      entryCount: 0,
      isDeletedAsset: !assetMap.has(entry.assetId),
    };
    existing.cycleInvested = round2(existing.cycleInvested + amt);
    stats.set(entry.assetId, existing);
  }

  for (const entry of allEntries) {
    const amt = Math.max(0, safeFinite(entry.amount, 0));
    if (amt <= 0) continue;
    totalItemizedAllTime = round2(totalItemizedAllTime + amt);
    const existing = stats.get(entry.assetId) ?? {
      name: entry.assetNameSnapshot,
      shortName: entry.assetNameSnapshot.slice(0, 14),
      color: '#64748B',
      expectedCagr: 12,
      cycleInvested: 0,
      allTimeInvested: 0,
      entryCount: 0,
      isDeletedAsset: !assetMap.has(entry.assetId),
    };
    existing.allTimeInvested = round2(existing.allTimeInvested + amt);
    existing.entryCount += 1;
    stats.set(entry.assetId, existing);

    const monthKey = entry.date.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(monthKey)) {
      monthTotals.set(monthKey, round2((monthTotals.get(monthKey) ?? 0) + amt));
    }
  }

  const unitemizedBaseline = round2(
    Math.max(0, safeFinite(state.settings.existingPortfolioBalance, 0)) +
      Math.max(0, safeFinite(state.cumulativeInvestedTotal, 0))
  );
  // Active cycle actuals are NOT yet inside cumulativeInvestedTotal until cycle close -> zero double counting
  const totalPortfolioInvested = round2(unitemizedBaseline + totalActualInvestedCycle);

  const holdingsBase: PortfolioHolding[] = Array.from(stats.entries()).map(([assetId, item]) => {
    const assetMeta = assetMap.get(assetId);
    const hasManualValue =
      assetMeta?.manualCurrentValue !== undefined &&
      Number.isFinite(assetMeta.manualCurrentValue) &&
      assetMeta.manualCurrentValue >= 0;
    const currentValue = hasManualValue
      ? round2(assetMeta!.manualCurrentValue!)
      : item.allTimeInvested;
    const unrealizedGain = round2(currentValue - item.allTimeInvested);
    const gainPercent =
      item.allTimeInvested > 0 ? round2((unrealizedGain / item.allTimeInvested) * 100) : 0;

    return {
      assetId,
      name: item.name,
      shortName: item.shortName,
      color: item.color,
      expectedCagr: item.expectedCagr,
      cycleInvested: item.cycleInvested,
      allTimeInvested: item.allTimeInvested,
      entryCount: item.entryCount,
      hasManualValue,
      currentValue,
      unrealizedGain,
      gainPercent,
      holdingSharePercent: 0,
      valueUpdatedAt: assetMeta?.valueUpdatedAt,
      isDeletedAsset: item.isDeletedAsset,
    };
  });

  const denom = holdingsBase.reduce((s, h) => s + Math.max(0, h.currentValue), 0);
  const holdings = holdingsBase
    .map((h) => ({
      ...h,
      holdingSharePercent: denom > 0 ? round2((h.currentValue / denom) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.currentValue !== a.currentValue) return b.currentValue - a.currentValue;
      return b.allTimeInvested - a.allTimeInvested;
    });

  const holdingsValueSum = round2(holdings.reduce((s, h) => s + h.currentValue, 0));
  const totalCurrentValue = round2(
    Math.max(0, unitemizedBaseline - Math.max(0, totalItemizedAllTime - totalActualInvestedCycle)) +
      holdingsValueSum
  );
  const totalUnrealizedGain = round2(totalCurrentValue - totalPortfolioInvested);
  const totalGainPercent =
    totalPortfolioInvested > 0 ? round2((totalUnrealizedGain / totalPortfolioInvested) * 100) : 0;

  const monthlyTrend = Array.from(monthTotals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodKey, amount]) => ({
      periodKey,
      label: formatMonthLabel(periodKey),
      amount,
    }));

  return {
    totalActualInvestedCycle,
    totalItemizedAllTime,
    unitemizedBaseline,
    totalPortfolioInvested,
    totalCurrentValue,
    totalUnrealizedGain,
    totalGainPercent,
    holdings,
    monthlyTrend,
  };
}
