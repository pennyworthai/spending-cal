import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Delete,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { EXPENSE_CATEGORIES, getCategoryMeta, splitDepositBase } from '../lib/calculator';
import {
  addDaysISO,
  formatDateShort,
  formatINR,
  round2,
  toLocalDateISO,
} from '../lib/format';
import { parseQuickExpenseInput } from '../lib/parser';
import {
  BucketAmounts,
  ClosedCycleRecord,
  DashboardMetrics,
  EntryStatus,
  ExpenseBucket,
  ExpenseCategoryId,
  ExpenseEntry,
  FundingSource,
  IncomeDeposit,
  IncomeStream,
  InvestmentAsset,
  InvestmentEntry,
  InvestmentFundingSource,
} from '../types/finance';

export type QuickAddMode = 'expense' | 'income' | 'invest';

interface QuickAddSheetProps {
  open: boolean;
  initialMode?: QuickAddMode;
  initialDate?: string;
  initialFundingSource?: FundingSource;
  initialAssetId?: string;
  initialInvestmentFunding?: InvestmentFundingSource;
  editingExpense?: ExpenseEntry | null;
  editingDeposit?: IncomeDeposit | null;
  editingInvestment?: InvestmentEntry | null;
  activeCycleStartDate: string;
  activeCycleLabel: string;
  closedCycles: ClosedCycleRecord[];
  onClose: () => void;
  incomeStreams: IncomeStream[];
  investmentAssets: InvestmentAsset[];
  metrics: DashboardMetrics;
  onAddExpense: (payload: {
    amount: number;
    title: string;
    categoryId: ExpenseCategoryId;
    bucket: ExpenseBucket;
    date: string;
    entryStatus: EntryStatus;
    fundingSource: FundingSource;
    creditDueDate?: string;
    targetClosedCycleId?: string;
  }) => void;
  onUpdateExpense: (
    expenseId: string,
    payload: {
      amount: number;
      title: string;
      categoryId: ExpenseCategoryId;
      bucket: ExpenseBucket;
      date: string;
      entryStatus: EntryStatus;
      fundingSource: FundingSource;
      creditDueDate?: string;
    }
  ) => void;
  onAddIncome: (payload: {
    amount: number;
    streamId: string;
    note: string;
    date: string;
    customSplit?: BucketAmounts;
  }) => void;
  onUpdateIncome: (
    depositId: string,
    payload: {
      amount: number;
      streamId: string;
      note: string;
      date: string;
      customSplit?: BucketAmounts;
    }
  ) => void;
  onAddInvestment: (payload: {
    assetId: string;
    assetNameSnapshot: string;
    amount: number;
    date: string;
    note: string;
    fundingSource: InvestmentFundingSource;
  }) => void;
  onUpdateInvestment: (
    entryId: string,
    payload: {
      assetId: string;
      assetNameSnapshot: string;
      amount: number;
      date: string;
      note: string;
      fundingSource: InvestmentFundingSource;
    }
  ) => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

export const QuickAddSheet: React.FC<QuickAddSheetProps> = ({
  open,
  initialMode = 'expense',
  initialDate,
  initialFundingSource = 'bank',
  initialAssetId,
  initialInvestmentFunding = 'investment_pool',
  editingExpense = null,
  editingDeposit = null,
  editingInvestment = null,
  activeCycleStartDate,
  activeCycleLabel,
  closedCycles,
  onClose,
  incomeStreams,
  investmentAssets,
  metrics,
  onAddExpense,
  onUpdateExpense,
  onAddIncome,
  onUpdateIncome,
  onAddInvestment,
  onUpdateInvestment,
}) => {
  const [mode, setMode] = useState<QuickAddMode>(initialMode);

  // Expense state
  const [quickText, setQuickText] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<ExpenseCategoryId>('groceries');
  const [bucket, setBucket] = useState<ExpenseBucket>('needs');
  const [manualBucketLocked, setManualBucketLocked] = useState(false);
  const [expenseDate, setExpenseDate] = useState(() => initialDate ?? toLocalDateISO());
  const [fundingSource, setFundingSource] = useState<FundingSource>('bank');
  const [creditDueDate, setCreditDueDate] = useState(() =>
    addDaysISO(toLocalDateISO(), 30)
  );
  const [saveToArchiveCycle, setSaveToArchiveCycle] = useState(true);

  // Income state
  const activeStreams = useMemo(
    () => incomeStreams.filter((s) => !s.archived),
    [incomeStreams]
  );
  const [incomeAmountStr, setIncomeAmountStr] = useState('');
  const [streamId, setStreamId] = useState(() => activeStreams[0]?.id ?? 'stream_freelance');
  const [incomeNote, setIncomeNote] = useState('');
  const [incomeDate, setIncomeDate] = useState(() => toLocalDateISO());
  const [useCustomSplit, setUseCustomSplit] = useState(false);
  const [customNeedsStr, setCustomNeedsStr] = useState('');
  const [customInvestStr, setCustomInvestStr] = useState('');
  const [customEmgStr, setCustomEmgStr] = useState('');
  const [customEnjoyStr, setCustomEnjoyStr] = useState('');

  // Investment Entry state
  const [invAssetId, setInvAssetId] = useState(() => investmentAssets[0]?.id ?? 'asset_index');
  const [invAmountStr, setInvAmountStr] = useState('');
  const [invDate, setInvDate] = useState(() => toLocalDateISO());
  const [invNote, setInvNote] = useState('');
  const [invFunding, setInvFunding] = useState<InvestmentFundingSource>('investment_pool');

  const todayIso = metrics.todayDate;
  const yesterdayIso = metrics.yesterdayDate;
  const tomorrowIso = metrics.tomorrowDate;
  const dayAfterIso = metrics.dayAfterDate;

  const isEditing = Boolean(editingExpense || editingDeposit || editingInvestment);

  useEffect(() => {
    if (!open) return;
    if (editingExpense) {
      setMode('expense');
      setQuickText('');
      setAmountStr(String(editingExpense.amount));
      setTitle(editingExpense.title);
      setCategoryId(editingExpense.categoryId);
      setBucket(editingExpense.bucket);
      setManualBucketLocked(true);
      setExpenseDate(editingExpense.date);
      setFundingSource(editingExpense.fundingSource ?? 'bank');
      setCreditDueDate(editingExpense.creditDueDate || addDaysISO(editingExpense.date, 30));
      setSaveToArchiveCycle(true);
      return;
    }
    if (editingDeposit) {
      setMode('income');
      setIncomeAmountStr(String(editingDeposit.amount));
      setStreamId(editingDeposit.streamId);
      setIncomeNote(editingDeposit.note);
      setIncomeDate(editingDeposit.date);
      if (editingDeposit.customSplit) {
        setUseCustomSplit(true);
        setCustomNeedsStr(String(editingDeposit.customSplit.needs));
        setCustomInvestStr(String(editingDeposit.customSplit.investment));
        setCustomEmgStr(String(editingDeposit.customSplit.emergency));
        setCustomEnjoyStr(String(editingDeposit.customSplit.enjoyment));
      } else {
        setUseCustomSplit(false);
        setCustomNeedsStr('');
        setCustomInvestStr('');
        setCustomEmgStr('');
        setCustomEnjoyStr('');
      }
      return;
    }
    if (editingInvestment) {
      setMode('invest');
      setInvAssetId(editingInvestment.assetId);
      setInvAmountStr(String(editingInvestment.amount));
      setInvDate(editingInvestment.date);
      setInvNote(editingInvestment.note);
      setInvFunding(editingInvestment.fundingSource);
      return;
    }
    setMode(initialMode);
    setQuickText('');
    setAmountStr('');
    setTitle('');
    setCategoryId('groceries');
    setBucket('needs');
    setManualBucketLocked(false);
    setExpenseDate(initialDate ?? todayIso);
    setIncomeAmountStr('');
    setIncomeNote('');
    setIncomeDate(todayIso);
    setUseCustomSplit(false);
    setCustomNeedsStr('');
    setCustomInvestStr('');
    setCustomEmgStr('');
    setCustomEnjoyStr('');
    setFundingSource(initialFundingSource);
    setCreditDueDate(addDaysISO(todayIso, 30));
    setSaveToArchiveCycle(true);
    setInvAssetId(initialAssetId ?? investmentAssets[0]?.id ?? 'asset_index');
    setInvAmountStr('');
    setInvDate(initialDate ?? todayIso);
    setInvNote('');
    setInvFunding(initialInvestmentFunding);
    if (activeStreams.length) {
      setStreamId((curr) =>
        activeStreams.some((s) => s.id === curr) ? curr : activeStreams[0].id
      );
    }
  }, [
    open,
    editingExpense,
    editingDeposit,
    editingInvestment,
    initialMode,
    initialDate,
    initialFundingSource,
    initialAssetId,
    initialInvestmentFunding,
    todayIso,
    activeStreams,
    investmentAssets,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsedAmount = useMemo(() => {
    const val = Number(amountStr);
    return Number.isFinite(val) && val > 0 ? round2(val) : 0;
  }, [amountStr]);

  const parsedIncomeAmount = useMemo(() => {
    const val = Number(incomeAmountStr);
    return Number.isFinite(val) && val > 0 ? round2(val) : 0;
  }, [incomeAmountStr]);

  const parsedInvAmount = useMemo(() => {
    const val = Number(invAmountStr);
    return Number.isFinite(val) && val > 0 ? round2(val) : 0;
  }, [invAmountStr]);

  const customSplitSum = round2(
    (Number(customNeedsStr) || 0) +
      (Number(customInvestStr) || 0) +
      (Number(customEmgStr) || 0) +
      (Number(customEnjoyStr) || 0)
  );
  const customSplitValid =
    !useCustomSplit ||
    (parsedIncomeAmount > 0 &&
      Math.abs(customSplitSum - parsedIncomeAmount) <= 0.05 &&
      Number(customNeedsStr) >= 0 &&
      Number(customInvestStr) >= 0 &&
      Number(customEmgStr) >= 0 &&
      Number(customEnjoyStr) >= 0);

  const isFutureDate = expenseDate > todayIso;
  const entryStatus: EntryStatus = isFutureDate ? 'planned' : 'spent';
  const isBeforeActiveCycle = expenseDate < activeCycleStartDate;
  const matchingClosedCycle = useMemo(
    () =>
      !isEditing && isBeforeActiveCycle
        ? closedCycles.find((c) => expenseDate >= c.startDate && expenseDate <= c.endDate)
        : undefined,
    [isEditing, isBeforeActiveCycle, closedCycles, expenseDate]
  );

  const handleQuickTextChange = (value: string) => {
    setQuickText(value);
    const parsed = parseQuickExpenseInput(value);
    if (parsed.amount !== null) {
      setAmountStr(String(parsed.amount));
    } else if (!value.trim()) {
      setAmountStr('');
    }
    if (parsed.title) {
      setTitle(parsed.title);
    } else if (!value.trim()) {
      setTitle('');
    }
    setCategoryId(parsed.categoryId);
    if (!manualBucketLocked) {
      setBucket(parsed.bucket);
    }
  };

  const handleKeypadPress = (key: (typeof KEYPAD_KEYS)[number]) => {
    if (key === 'back') {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.') {
      setAmountStr((prev) => (prev.includes('.') ? prev : prev === '' ? '0.' : `${prev}.`));
      return;
    }
    setAmountStr((prev) => {
      if (prev === '0') return key;
      const dotIdx = prev.indexOf('.');
      if (dotIdx !== -1 && prev.length - dotIdx > 2) return prev;
      if (prev.length >= 9) return prev;
      return `${prev}${key}`;
    });
  };

  const handleBumpAmount = (delta: number) => {
    const next = round2(parsedAmount + delta);
    setAmountStr(String(next));
  };

  const handleSelectCategory = (id: ExpenseCategoryId) => {
    setCategoryId(id);
    if (!manualBucketLocked) {
      setBucket(getCategoryMeta(id).defaultBucket);
    }
  };

  const handleToggleBucket = (nextBucket: ExpenseBucket) => {
    setManualBucketLocked(true);
    setBucket(nextBucket);
  };

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedAmount <= 0) return;
    const finalTitle = title.trim() || getCategoryMeta(categoryId).label;
    const payload = {
      amount: parsedAmount,
      title: finalTitle,
      categoryId,
      bucket,
      date: expenseDate,
      entryStatus,
      fundingSource,
      creditDueDate: fundingSource !== 'bank' ? creditDueDate : undefined,
    };

    if (editingExpense) {
      onUpdateExpense(editingExpense.id, payload);
    } else {
      onAddExpense({
        ...payload,
        targetClosedCycleId:
          matchingClosedCycle && saveToArchiveCycle ? matchingClosedCycle.id : undefined,
      });
    }
    setQuickText('');
    setAmountStr('');
    setTitle('');
    setManualBucketLocked(false);
    onClose();
  };

  const handleSubmitIncome = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedIncomeAmount <= 0 || !customSplitValid) return;
    const customSplit: BucketAmounts | undefined = useCustomSplit
      ? {
          needs: round2(Number(customNeedsStr) || 0),
          investment: round2(Number(customInvestStr) || 0),
          emergency: round2(Number(customEmgStr) || 0),
          enjoyment: round2(Number(customEnjoyStr) || 0),
        }
      : undefined;
    const payload = {
      amount: parsedIncomeAmount,
      streamId,
      note: incomeNote.trim(),
      date: incomeDate,
      customSplit,
    };
    if (editingDeposit) {
      onUpdateIncome(editingDeposit.id, payload);
    } else {
      onAddIncome(payload);
    }
    setIncomeAmountStr('');
    setIncomeNote('');
    onClose();
  };

  const handleSubmitInvestment = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedInvAmount <= 0) return;
    const asset = investmentAssets.find((a) => a.id === invAssetId);
    const snapshot =
      asset?.name ?? editingInvestment?.assetNameSnapshot ?? 'Investment';
    const payload = {
      assetId: invAssetId,
      assetNameSnapshot: snapshot,
      amount: parsedInvAmount,
      date: invDate,
      note: invNote.trim(),
      fundingSource: invFunding,
    };
    if (editingInvestment) {
      onUpdateInvestment(editingInvestment.id, payload);
    } else {
      onAddInvestment(payload);
    }
    setInvAmountStr('');
    setInvNote('');
    onClose();
  };

  const incomeSplitPreview = useMemo(() => {
    const base = splitDepositBase(parsedIncomeAmount, metrics.ruleConfig);
    const gap = metrics.emergencyRemainingGap;
    const emergencyAllocated = Math.min(base.rawEmergency15, gap);
    const overflow = round2(base.rawEmergency15 - emergencyAllocated);
    const investmentTotal = round2(base.investmentBase + overflow);
    return {
      needs: base.needs,
      investmentTotal,
      overflow,
      emergencyAllocated,
      enjoyment: base.enjoyment,
    };
  }, [parsedIncomeAmount, metrics.emergencyRemainingGap, metrics.ruleConfig]);

  const fillCustomWithAuto = () => {
    setCustomNeedsStr(String(incomeSplitPreview.needs));
    setCustomInvestStr(String(incomeSplitPreview.investmentTotal));
    setCustomEmgStr(String(incomeSplitPreview.emergencyAllocated));
    setCustomEnjoyStr(String(incomeSplitPreview.enjoyment));
  };

  if (!open) return null;

  const previousAmountInSameBucket =
    editingExpense &&
    (editingExpense.entryStatus ?? 'spent') === 'spent' &&
    (editingExpense.fundingSource ?? 'bank') === 'bank' &&
    editingExpense.bucket === bucket
      ? editingExpense.amount
      : 0;

  const projectedRemaining =
    fundingSource === 'bank' && entryStatus === 'spent' && !(matchingClosedCycle && saveToArchiveCycle)
      ? bucket === 'needs'
        ? round2(metrics.remainingDailyNeeds + previousAmountInSameBucket - parsedAmount)
        : round2(metrics.remainingEnjoyment + previousAmountInSameBucket - parsedAmount)
      : bucket === 'needs'
        ? metrics.remainingDailyNeeds
        : metrics.remainingEnjoyment;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick add transaction"
    >
      <div
        className="sheet-enter safe-bottom max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white px-4 pt-3 pb-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />

        {/* Header + Mode Switch */}
        <div className="mb-3 flex items-center justify-between gap-2">
          {isEditing ? (
            <h2 className="flex-1 text-base font-bold text-slate-950">
              {editingExpense
                ? 'Edit Expense'
                : editingDeposit
                  ? 'Edit Deposit'
                  : 'Edit Investment'}
            </h2>
          ) : (
            <div className="flex flex-1 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode('expense')}
                className={`pressable flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                  mode === 'expense' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" />
                Expense
              </button>
              <button
                type="button"
                onClick={() => setMode('income')}
                className={`pressable flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                  mode === 'income' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-700" />
                Log Income
              </button>
              <button
                type="button"
                onClick={() => setMode('invest')}
                className={`pressable flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                  mode === 'invest' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5 text-blue-700" />
                Invest
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add sheet"
            className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === 'expense' ? (
          <form onSubmit={handleSubmitExpense} className="space-y-3">
            {/* Yesterday / Today / Tomorrow / Day After Quick Date Pills */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  [yesterdayIso, 'Yest', formatDateShort(yesterdayIso)],
                  [todayIso, 'Today', formatDateShort(todayIso)],
                  [tomorrowIso, 'Tmrw', formatDateShort(tomorrowIso)],
                  [dayAfterIso, 'Day +2', formatDateShort(dayAfterIso)],
                ] as const
              ).map(([dIso, shortTitle, dateLbl]) => (
                <button
                  key={dIso}
                  type="button"
                  onClick={() => setExpenseDate(dIso)}
                  className={`pressable min-h-[42px] rounded-xl px-1.5 py-1 text-center text-[11px] leading-tight font-semibold ${
                    expenseDate === dIso
                      ? dIso > todayIso
                        ? 'bg-rose-700 text-white'
                        : 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <div>{shortTitle}</div>
                  <div className="text-[10px] opacity-80">{dateLbl}</div>
                </button>
              ))}
            </div>

            {isFutureDate && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-900">
                Planned for {formatDateShort(expenseDate)} — reserves safely without marking it spent today.
              </div>
            )}

            {!isEditing && isBeforeActiveCycle && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                {matchingClosedCycle ? (
                  <div className="space-y-1.5">
                    <div>
                      <strong>{formatDateShort(expenseDate)}</strong> belongs to archived{' '}
                      <strong>{matchingClosedCycle.label}</strong>.
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSaveToArchiveCycle(true)}
                        className={`rounded-lg px-2.5 py-1 font-semibold ${
                          saveToArchiveCycle ? 'bg-amber-800 text-white' : 'bg-white text-slate-700'
                        }`}
                      >
                        Save to Archive
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaveToArchiveCycle(false)}
                        className={`rounded-lg px-2.5 py-1 font-semibold ${
                          !saveToArchiveCycle ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                        }`}
                      >
                        Add to {activeCycleLabel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <strong>{formatDateShort(expenseDate)}</strong> is before {activeCycleLabel} (starts {formatDateShort(activeCycleStartDate)}). It will be filed under its exact date in Ledger &amp; Yearly History.
                  </div>
                )}
              </div>
            )}

            {/* Quick-Text Hybrid Input */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-3 py-2">
              <label
                htmlFor="quick-expense-input"
                className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-500"
              >
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                Quick text (auto-detects food, untracked & bucket)
              </label>
              <input
                id="quick-expense-input"
                type="text"
                value={quickText}
                onChange={(e) => handleQuickTextChange(e.target.value)}
                placeholder="e.g. 180 coffee, 650 groceries, 200 unknown"
                className="w-full bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            {/* Amount Display */}
            <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-500">Amount</div>
                <div className="display-balance text-3xl font-bold text-slate-950">
                  {amountStr ? `₹${amountStr}` : '₹0'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">
                  {fundingSource !== 'bank'
                    ? 'Bank untouched'
                    : isFutureDate
                      ? 'Reserved for plan'
                      : bucket === 'needs'
                        ? 'Needs left after'
                        : 'Enjoyment left after'}
                </div>
                <div
                  className={`tabular-nums text-sm font-semibold ${
                    projectedRemaining < 0 ? 'text-rose-600' : 'text-slate-800'
                  }`}
                >
                  {formatINR(projectedRemaining)}
                </div>
              </div>
            </div>

            {/* Funding Source: Bank/UPI vs Credit Card (₹0 Bank) vs Emergency Bridge */}
            <div className="space-y-2 rounded-2xl bg-slate-50 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                <span>Paid From</span>
                {metrics.isZeroBalanceDrySpell && fundingSource === 'bank' && (
                  <button
                    type="button"
                    onClick={() => setFundingSource('credit_card')}
                    className="font-semibold text-amber-800 underline"
                  >
                    Bank is ₹0 — switch to Credit Card?
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setFundingSource('bank')}
                  className={`pressable inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                    fundingSource === 'bank'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  <Wallet className="h-3.5 w-3.5" /> Bank
                </button>
                <button
                  type="button"
                  onClick={() => setFundingSource('credit_card')}
                  className={`pressable inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                    fundingSource === 'credit_card'
                      ? 'bg-amber-700 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" /> Credit Card
                </button>
                <button
                  type="button"
                  onClick={() => setFundingSource('emergency_bridge')}
                  className={`pressable inline-flex min-h-[38px] items-center justify-center rounded-xl text-xs font-semibold ${
                    fundingSource === 'emergency_bridge'
                      ? 'bg-amber-800 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  Emg. Bridge
                </button>
              </div>

              {fundingSource !== 'bank' && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label
                    htmlFor="credit-due-date-input"
                    className="text-[11px] font-medium text-amber-950"
                  >
                    {fundingSource === 'credit_card'
                      ? 'Credit Card Repayment Date'
                      : 'Bridge Repay Target Date'}
                  </label>
                  <input
                    id="credit-due-date-input"
                    type="date"
                    value={creditDueDate}
                    onChange={(e) => setCreditDueDate(e.target.value)}
                    className="min-h-[38px] rounded-xl border border-amber-300 bg-white px-2 text-xs text-slate-900"
                  />
                </div>
              )}
            </div>

            {/* 1-Tap Manual Bucket Toggle */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleToggleBucket('needs')}
                className={`pressable min-h-[44px] rounded-xl border px-3 py-1.5 text-left transition-colors ${
                  bucket === 'needs'
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <div className="text-xs font-semibold">Needs (50%)</div>
                <div className="text-[11px] opacity-80">Groceries, meals, transit</div>
              </button>
              <button
                type="button"
                onClick={() => handleToggleBucket('enjoyment')}
                className={`pressable min-h-[44px] rounded-xl border px-3 py-1.5 text-left transition-colors ${
                  bucket === 'enjoyment'
                    ? 'border-rose-600 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <div className="text-xs font-semibold">Enjoyment (10%)</div>
                <div className="text-[11px] opacity-80">Dining out, coffee, untracked</div>
              </button>
            </div>

            {/* Category Chips */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Expense category">
              {EXPENSE_CATEGORIES.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`pressable min-h-[36px] rounded-full px-3 py-1 text-xs font-medium ${
                      selected
                        ? 'bg-slate-900 text-white'
                        : cat.id === 'untracked'
                          ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Note + Custom Date */}
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="expense-title-input" className="sr-only">
                  Item note
                </label>
                <input
                  id="expense-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Note (${getCategoryMeta(categoryId).label})`}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="expense-date-input" className="sr-only">
                  Date
                </label>
                <input
                  id="expense-date-input"
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-2 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Quick Amount Chips */}
            <div className="flex gap-2">
              {[50, 100, 500].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => handleBumpAmount(inc)}
                  className="pressable min-h-[36px] flex-1 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  +₹{inc}
                </button>
              ))}
            </div>

            {/* 3-Tap Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2">
              {KEYPAD_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKeypadPress(k)}
                  aria-label={k === 'back' ? 'Backspace' : `Digit ${k}`}
                  className="pressable flex min-h-[46px] items-center justify-center rounded-2xl bg-slate-100 text-lg font-semibold text-slate-900 hover:bg-slate-200"
                >
                  {k === 'back' ? <Delete className="h-5 w-5" /> : k}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={parsedAmount <= 0}
              className="pressable min-h-[52px] w-full rounded-2xl bg-slate-950 text-base font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isEditing ? 'Update' : isFutureDate ? 'Plan' : 'Save'}{' '}
              {parsedAmount > 0 ? formatINR(parsedAmount) : 'Expense'} to{' '}
              {bucket === 'needs' ? 'Needs (50%)' : 'Enjoyment (10%)'}
              {fundingSource === 'credit_card'
                ? ' · Credit Card'
                : fundingSource === 'emergency_bridge'
                  ? ' · Emg. Bridge'
                  : ''}
            </button>
          </form>
        ) : mode === 'income' ? (
          <form onSubmit={handleSubmitIncome} className="space-y-3">
            <div>
              <label htmlFor="income-stream-select" className="mb-1 block text-xs font-medium text-slate-600">
                Income Stream
              </label>
              <select
                id="income-stream-select"
                value={streamId}
                onChange={(e) => setStreamId(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900 focus:border-slate-400 focus:outline-none"
              >
                {activeStreams.map((stream) => (
                  <option key={stream.id} value={stream.id}>
                    {stream.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="income-amount-input" className="mb-1 block text-xs font-medium text-slate-600">
                Take-Home Amount Deposited (INR)
              </label>
              <input
                id="income-amount-input"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={incomeAmountStr}
                onChange={(e) => setIncomeAmountStr(e.target.value)}
                placeholder="e.g. 45000"
                className="display-balance min-h-[54px] w-full rounded-2xl border border-slate-200 px-4 text-2xl font-bold text-slate-950 placeholder:text-slate-300 focus:border-slate-500 focus:outline-none"
              />
              <div className="mt-2 flex gap-2">
                {[5000, 10000, 25000, 50000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setIncomeAmountStr(String(round2(parsedIncomeAmount + val)))}
                    className="pressable min-h-[36px] flex-1 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    +₹{val / 1000}k
                  </button>
                ))}
              </div>
            </div>

            {metrics.pendingBridgeTotal > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                Pending Credit Card / Bridge repayments:{' '}
                <strong>{formatINR(metrics.pendingBridgeTotal)}</strong> — remember Step 0 on the Allocate tab before spending!
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="income-note-input" className="sr-only">
                  Deposit note
                </label>
                <input
                  id="income-note-input"
                  type="text"
                  value={incomeNote}
                  onChange={(e) => setIncomeNote(e.target.value)}
                  placeholder="Client / project note (optional)"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="income-date-input" className="sr-only">
                  Deposit date
                </label>
                <input
                  id="income-date-input"
                  type="date"
                  value={incomeDate}
                  onChange={(e) => setIncomeDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-2 text-xs text-slate-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Live Allocation Preview OR Custom Split Override */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>
                  {useCustomSplit
                    ? 'Custom Split (₹)'
                    : `${metrics.ruleConfig.needs}/${metrics.ruleConfig.investment}/${metrics.ruleConfig.emergency}/${metrics.ruleConfig.enjoyment} Split`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!useCustomSplit) {
                      fillCustomWithAuto();
                    }
                    setUseCustomSplit((v) => !v);
                  }}
                  className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-slate-200"
                >
                  {useCustomSplit ? 'Use Auto Rule' : 'Custom Split'}
                </button>
              </div>

              {!useCustomSplit ? (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white p-2">
                    <div className="text-slate-500">{metrics.ruleConfig.needs}% Needs</div>
                    <div className="tabular-nums font-bold text-blue-700">
                      {formatINR(incomeSplitPreview.needs)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2">
                    <div className="text-slate-500">
                      {incomeSplitPreview.overflow > 0
                        ? `Invest (${metrics.ruleConfig.investment}% + Overflow)`
                        : `${metrics.ruleConfig.investment}% Investment`}
                    </div>
                    <div className="tabular-nums font-bold text-emerald-700">
                      {formatINR(incomeSplitPreview.investmentTotal)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2">
                    <div className="text-slate-500">{metrics.ruleConfig.emergency}% Emergency Fund</div>
                    <div className="tabular-nums font-bold text-amber-700">
                      {formatINR(incomeSplitPreview.emergencyAllocated)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2">
                    <div className="text-slate-500">{metrics.ruleConfig.enjoyment}% Enjoyment</div>
                    <div className="tabular-nums font-bold text-rose-700">
                      {formatINR(incomeSplitPreview.enjoyment)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label htmlFor="custom-split-needs" className="mb-0.5 block text-[11px] text-blue-800">
                        Needs (₹)
                      </label>
                      <input
                        id="custom-split-needs"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={customNeedsStr}
                        onChange={(e) => setCustomNeedsStr(e.target.value)}
                        className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-split-invest" className="mb-0.5 block text-[11px] text-emerald-800">
                        Investment (₹)
                      </label>
                      <input
                        id="custom-split-invest"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={customInvestStr}
                        onChange={(e) => setCustomInvestStr(e.target.value)}
                        className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-split-emg" className="mb-0.5 block text-[11px] text-amber-800">
                        Emergency (₹)
                      </label>
                      <input
                        id="custom-split-emg"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={customEmgStr}
                        onChange={(e) => setCustomEmgStr(e.target.value)}
                        className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-split-enjoy" className="mb-0.5 block text-[11px] text-rose-800">
                        Enjoyment (₹)
                      </label>
                      <input
                        id="custom-split-enjoy"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={customEnjoyStr}
                        onChange={(e) => setCustomEnjoyStr(e.target.value)}
                        className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold"
                      />
                    </div>
                  </div>
                  <div
                    className={`flex items-center justify-between text-[11px] font-semibold ${
                      customSplitValid ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    <span>
                      Split sum: {formatINR(customSplitSum)} / {formatINR(parsedIncomeAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={fillCustomWithAuto}
                      className="underline"
                    >
                      Auto-fill
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={parsedIncomeAmount <= 0 || !customSplitValid}
              className="pressable min-h-[52px] w-full rounded-2xl bg-emerald-700 text-base font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              {editingDeposit ? 'Update Deposit' : 'Deposit'}{' '}
              {parsedIncomeAmount > 0 ? formatINR(parsedIncomeAmount) : 'Income'}
              {editingDeposit ? '' : ' & Allocate'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitInvestment} className="space-y-3">
            <div>
              <label htmlFor="inv-asset-select" className="mb-1 block text-xs font-medium text-slate-600">
                Investment Asset
              </label>
              <select
                id="inv-asset-select"
                value={invAssetId}
                onChange={(e) => setInvAssetId(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900 focus:border-slate-400 focus:outline-none"
              >
                {investmentAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="inv-amount-input" className="mb-1 block text-xs font-medium text-slate-600">
                Actual Amount Invested (INR)
              </label>
              <input
                id="inv-amount-input"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={invAmountStr}
                onChange={(e) => setInvAmountStr(e.target.value)}
                placeholder="e.g. 2000"
                className="display-balance min-h-[54px] w-full rounded-2xl border border-slate-200 px-4 text-2xl font-bold text-slate-950 placeholder:text-slate-300 focus:border-slate-500 focus:outline-none"
              />
              <div className="mt-2 flex gap-2">
                {[500, 1000, 2000, 5000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setInvAmountStr(String(round2(parsedInvAmount + val)))}
                    className="pressable min-h-[36px] flex-1 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    +₹{val >= 1000 ? `${val / 1000}k` : val}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-2xl bg-slate-50 p-2.5">
              <div className="text-[11px] font-medium text-slate-600">Funded From</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['investment_pool', 'Invest Pool'],
                    ['external', 'Extra Cash'],
                    ['needs', 'Needs'],
                    ['enjoyment', 'Enjoyment'],
                    ['emergency', 'Emergency'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setInvFunding(key)}
                    className={`pressable min-h-[36px] rounded-xl px-2 text-[11px] font-semibold ${
                      invFunding === key
                        ? 'bg-emerald-700 text-white'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                {invFunding === 'external'
                  ? 'Tracks extra money invested (e.g. ₹2,000 ETF) without reducing bank spendable cash.'
                  : invFunding === 'investment_pool'
                    ? `Counts against your ${formatINR(metrics.allocatedInvestmentTotal)} cycle investment pool.`
                    : `Deducts directly from your ${invFunding} balance.`}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="inv-note-input" className="sr-only">
                  Investment note
                </label>
                <input
                  id="inv-note-input"
                  type="text"
                  value={invNote}
                  onChange={(e) => setInvNote(e.target.value)}
                  placeholder="Note (e.g. Nifty Bees ETF)"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="inv-date-input" className="sr-only">
                  Investment date
                </label>
                <input
                  id="inv-date-input"
                  type="date"
                  value={invDate}
                  onChange={(e) => setInvDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-2 text-xs text-slate-700 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={parsedInvAmount <= 0}
              className="pressable min-h-[52px] w-full rounded-2xl bg-blue-700 text-base font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              {editingInvestment ? 'Update' : 'Log'}{' '}
              {parsedInvAmount > 0 ? formatINR(parsedInvAmount) : 'Investment'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
