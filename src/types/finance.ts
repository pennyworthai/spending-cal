export type BucketKey = 'needs' | 'investment' | 'emergency' | 'enjoyment';

export type ExpenseBucket = 'needs' | 'enjoyment';

export type EntryStatus = 'spent' | 'planned';

export type FundingSource = 'bank' | 'credit_card' | 'emergency_bridge';

export type InvestmentFundingSource =
  | 'investment_pool'
  | 'needs'
  | 'enjoyment'
  | 'emergency'
  | 'external';

export type BridgeSource = 'credit_card' | 'emergency_shield' | 'iou';

export type AccountType = 'bank' | 'credit_card' | 'cash' | 'upi_wallet';

export interface BankAccountRecord {
  id: string;
  name: string;
  accountType: AccountType;
  last4?: string;
  currentBalance: number;
  creditLimit?: number;
  billingDay?: number;
  dueDay?: number;
  note: string;
  archived: boolean;
  createdAt: string;
}

export interface AllocationRuleConfig {
  needs: number;
  investment: number;
  emergency: number;
  enjoyment: number;
}

export interface BucketAmounts {
  needs: number;
  investment: number;
  emergency: number;
  enjoyment: number;
}

export interface BankBalanceAnchor {
  amount: number;
  updatedAt: string;
}

export type ExpenseCategoryId =
  | 'groceries'
  | 'home_meals'
  | 'dining_out'
  | 'coffee_snacks'
  | 'transport'
  | 'utilities_health'
  | 'shopping'
  | 'entertainment'
  | 'untracked'
  | 'other';

export interface CategoryMeta {
  id: ExpenseCategoryId;
  label: string;
  shortLabel: string;
  defaultBucket: ExpenseBucket;
  keywords: string[];
}

export interface IncomeStream {
  id: string;
  name: string;
  color: string;
  archived?: boolean;
}

export interface PaydayChecklistState {
  investment: boolean;
  emergency: boolean;
  needs: boolean;
  enjoyment: boolean;
}

export interface IncomeDeposit {
  id: string;
  streamId: string;
  amount: number;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  checklistDone: PaydayChecklistState;
  customSplit?: BucketAmounts;
  accountId?: string;
}

export interface ComputedDepositAllocation {
  depositId: string;
  needs: number;
  investmentBase: number;
  rawEmergency15: number;
  emergencyAllocated: number;
  emergencyOverflowToInvestment: number;
  investmentTotal: number;
  enjoyment: number;
  emergencyFulfilledOnThisDeposit: boolean;
  isCustomSplit?: boolean;
}

export interface InvestmentAsset {
  id: string;
  name: string;
  shortName: string;
  percent: number;
  expectedCagr: number;
  color: string;
  manualCurrentValue?: number;
  valueUpdatedAt?: string;
}

export interface InvestmentEntry {
  id: string;
  assetId: string;
  assetNameSnapshot: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note: string;
  fundingSource: InvestmentFundingSource;
  cycleId?: string;
  createdAt: string;
}

export interface InvestmentTransferStatus {
  completed: boolean;
  actualAmount?: number;
  updatedAt?: string;
}

export interface FixedBill {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  paidInCycle: boolean;
  active: boolean;
}

export interface ExpenseEntry {
  id: string;
  amount: number;
  title: string;
  categoryId: ExpenseCategoryId;
  bucket: ExpenseBucket;
  date: string; // YYYY-MM-DD
  createdAt: string;
  entryStatus?: EntryStatus; // defaults to 'spent'
  fundingSource?: FundingSource; // defaults to 'bank'
  creditDueDate?: string; // YYYY-MM-DD if fundingSource !== 'bank'
  accountId?: string;
}

export interface CreditBridge {
  id: string;
  source: BridgeSource;
  label: string;
  amount: number;
  borrowedDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD (exact repayment date)
  repaid: boolean;
  repaidAt?: string;
  expenseId?: string;
  accountId?: string;
  createdAt: string;
}

export interface DailyCheckinRecord {
  completedAt: string;
  reconciledActualBalance?: number;
  leakDetected?: number;
}

export interface EmergencyFundConfig {
  startingBalance: number;
  monthlyNeedsBaseline: number;
  targetMonths: number;
}

export interface CycleInfo {
  id: string;
  label: string;
  startDate: string;
  targetEndDate: string;
}

export interface ClosedCycleRecord {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  totalIncome: number;
  allocated: BucketAmounts;
  spentNeeds: number;
  spentEnjoyment: number;
  sweptToEmergency: number;
  sweptToInvestment: number;
  closedAt: string;
  archivedDetails?: {
    deposits: IncomeDeposit[];
    expenses: ExpenseEntry[];
    investmentEntries?: InvestmentEntry[];
  };
}

export interface AppSettings {
  privacyBlur: boolean;
  existingPortfolioBalance: number;
  defaultProjectionYears: 5 | 10 | 20 | 30;
  defaultStepUpPercent: number;
}

export interface FinanceState {
  version: number;
  cycle: CycleInfo;
  incomeStreams: IncomeStream[];
  deposits: IncomeDeposit[];
  fixedBills: FixedBill[];
  expenses: ExpenseEntry[];
  bridges: CreditBridge[];
  accounts: BankAccountRecord[];
  noSpendDates: string[];
  dailyCheckins: Record<string, DailyCheckinRecord>;
  investmentAssets: InvestmentAsset[];
  investmentEntries: InvestmentEntry[];
  investmentTransfers: Record<string, InvestmentTransferStatus>;
  emergency: EmergencyFundConfig;
  ruleConfig?: AllocationRuleConfig;
  bucketAdjustments?: BucketAmounts;
  bankBalanceAnchor?: BankBalanceAnchor | null;
  cumulativeInvestedTotal: number;
  closedCycles: ClosedCycleRecord[];
  settings: AppSettings;
}

export interface PortfolioHolding {
  assetId: string;
  name: string;
  shortName: string;
  color: string;
  expectedCagr: number;
  cycleInvested: number;
  allTimeInvested: number;
  entryCount: number;
  hasManualValue: boolean;
  currentValue: number;
  unrealizedGain: number;
  gainPercent: number;
  holdingSharePercent: number;
  valueUpdatedAt?: string;
  isDeletedAsset?: boolean;
}

export interface PortfolioSummary {
  totalActualInvestedCycle: number;
  totalItemizedAllTime: number;
  unitemizedBaseline: number;
  totalPortfolioInvested: number;
  totalCurrentValue: number;
  totalUnrealizedGain: number;
  totalGainPercent: number;
  holdings: PortfolioHolding[];
  monthlyTrend: Array<{ periodKey: string; label: string; amount: number }>;
}

export interface CloudSectionCheck {
  label: string;
  localCount: number;
  cloudCount: number;
  localTotal: number;
  cloudTotal: number;
  matches: boolean;
}

export interface CloudVerificationReport {
  checkedAt: string;
  inSync: boolean;
  sections: CloudSectionCheck[];
}

export interface StreamSummary {
  stream: IncomeStream;
  totalAmount: number;
  depositCount: number;
  sharePercent: number;
}

export interface AssetAllocationDetail {
  asset: InvestmentAsset;
  effectivePercent: number;
  targetAmount: number;
  completed: boolean;
  actualAmount: number;
  entryCount: number;
}

export interface CategorySpendSummary {
  categoryId: ExpenseCategoryId;
  label: string;
  amount: number;
  sharePercent: number;
  bucket: ExpenseBucket;
}

export interface PeriodHistorySummary {
  periodKey: string; // YYYY or YYYY-MM
  label: string;
  income: number;
  spent: number;
  spentNeeds: number;
  spentEnjoyment: number;
  untracked: number;
  depositCount: number;
  expenseCount: number;
}

export interface DashboardMetrics {
  ruleConfig: AllocationRuleConfig;
  bucketAdjustments: BucketAmounts;
  totalCycleIncome: number;
  autoAllocatedNeeds: number;
  autoAllocatedInvestmentTotal: number;
  autoAllocatedEmergency: number;
  autoAllocatedEnjoyment: number;
  allocatedNeeds: number;
  allocatedInvestmentBase: number;
  allocatedInvestmentOverflow: number;
  allocatedInvestmentTotal: number;
  allocatedEmergency: number;
  allocatedEnjoyment: number;
  fixedBillsTotal: number;
  fixedBillsPaid: number;
  fixedBillsUnpaid: number;
  dailyNeedsSpent: number;
  bankNeedsSpent: number;
  remainingDailyNeeds: number;
  needsOverspend: number;
  enjoymentSpent: number;
  bankEnjoymentSpent: number;
  remainingEnjoyment: number;
  enjoymentOverspend: number;
  investedFromPool: number;
  investedFromNeeds: number;
  investedFromEnjoyment: number;
  investedFromEmergency: number;
  extraInvestedOutsidePool: number;
  totalActualInvestedCycle: number;
  uninvestedPoolRemaining: number;
  bankAvailableTotal: number;
  expectedBankCash: number;
  bankCashDiff: number | null;
  isZeroBalanceDrySpell: boolean;
  pendingBridges: CreditBridge[];
  pendingBridgeTotal: number;
  pendingCreditCardTotal: number;
  earliestDueBridge?: CreditBridge;
  yesterdayDate: string;
  todayDate: string;
  tomorrowDate: string;
  dayAfterDate: string;
  yesterdaySpent: number;
  todaySpent: number;
  tomorrowPlanned: number;
  dayAfterPlanned: number;
  upcomingPlannedTotal: number;
  tomorrowPlannedNeeds: number;
  tomorrowPlannedEnjoyment: number;
  tomorrowBankPlannedNeeds: number;
  tomorrowBankPlannedEnjoyment: number;
  daysRemaining: number;
  daysElapsed: number;
  totalCycleDays: number;
  dailySafeNeeds: number;
  dailySafeEnjoyment: number;
  dailySafeTotal: number;
  dailySafeAfterTomorrow: number;
  totalTrackedSpent: number;
  categoryBreakdown: CategorySpendSummary[];
  untrackedTotal: number;
  untrackedPercent: number;
  microSpendsTotal: number;
  microSpendsCount: number;
  bucketSpendBreakdown: {
    needs: number;
    enjoyment: number;
    untracked: number;
  };
  noSpendCount: number;
  emergencyTarget: number;
  emergencyCurrentBalance: number;
  emergencyRemainingGap: number;
  emergencyPercentComplete: number;
  emergencyMonthsCovered: number;
  isEmergencyFunded: boolean;
  activeRuleRatios: AllocationRuleConfig;
  depositAllocations: Record<string, ComputedDepositAllocation>;
  streamSummaries: StreamSummary[];
  assetAllocations: AssetAllocationDetail[];
  assetSplitSumPercent: number;
  blendedExpectedCagr: number;
  sweepPreview: {
    leftoverNeeds: number;
    leftoverEnjoyment: number;
    totalSweepable: number;
    toEmergency: number;
    toInvestment: number;
  };
}
