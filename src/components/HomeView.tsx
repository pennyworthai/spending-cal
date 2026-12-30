import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  CreditCard,
  Flame,
  Moon,
  Pencil,
  PieChart,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getCategoryMeta, MICRO_SPEND_THRESHOLD } from '../lib/calculator';
import {
  formatDateShort,
  formatDateWithWeekday,
  signedDaysDiff,
} from '../lib/format';
import {
  CycleInfo,
  DashboardMetrics,
  ExpenseBucket,
  ExpenseEntry,
  FinanceState,
  FundingSource,
} from '../types/finance';
import { NavTab } from './BottomNav';
import { MoneyText } from './MoneyText';

interface HomeViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  onNavigate: (tab: NavTab) => void;
  onOpenQuickAdd: (
    mode: 'expense' | 'income',
    dateStr?: string,
    funding?: FundingSource
  ) => void;
  onOpenNightlyCheckin: () => void;
  onLoadDemo: () => void;
  onToggleBillPaid: (billId: string) => void;
  onToggleExpenseBucket: (expenseId: string, nextBucket: ExpenseBucket) => void;
  onEditExpense: (expense: ExpenseEntry) => void;
  onConfirmPlannedExpense: (expenseId: string) => void;
  onDeleteExpense: (expenseId: string) => void;
  onToggleNoSpendDate: (dateStr: string) => void;
  onMarkBridgeRepaid: (bridgeId: string) => void;
  onUpdateCycleInfo: (patch: Partial<CycleInfo>) => void;
  onOpenBucketControls: (tab?: 'bank' | 'rule' | 'transfer') => void;
}

type DayFocus = 'yesterday' | 'today' | 'tomorrow';

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  metrics,
  onNavigate,
  onOpenQuickAdd,
  onOpenNightlyCheckin,
  onLoadDemo,
  onToggleBillPaid,
  onToggleExpenseBucket,
  onEditExpense,
  onConfirmPlannedExpense,
  onDeleteExpense,
  onToggleNoSpendDate,
  onMarkBridgeRepaid,
  onUpdateCycleInfo,
  onOpenBucketControls,
}) => {
  const [editingDate, setEditingDate] = useState(false);
  const [dayFocus, setDayFocus] = useState<DayFocus>('today');
  const privacy = state.settings.privacyBlur;

  const focusedDateStr =
    dayFocus === 'yesterday'
      ? metrics.yesterdayDate
      : dayFocus === 'tomorrow'
        ? metrics.tomorrowDate
        : metrics.todayDate;

  const focusedExpenses = useMemo(() => {
    return state.expenses
      .filter((e) => {
        if (dayFocus === 'tomorrow') {
          return (e.entryStatus ?? 'spent') === 'planned' && e.date >= metrics.tomorrowDate;
        }
        return e.date === focusedDateStr && (e.entryStatus ?? 'spent') === 'spent';
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [state.expenses, dayFocus, focusedDateStr, metrics.tomorrowDate]);

  const overduePlanned = useMemo(() => {
    return state.expenses.filter(
      (e) => (e.entryStatus ?? 'spent') === 'planned' && e.date <= metrics.todayDate
    );
  }, [state.expenses, metrics.todayDate]);

  const unpaidBills = state.fixedBills.filter((b) => b.active && !b.paidInCycle);
  const isFocusedNoSpend = (state.noSpendDates ?? []).includes(focusedDateStr);
  const isTodayCheckedIn = Boolean(state.dailyCheckins?.[metrics.todayDate]);

  return (
    <div className="space-y-4">
      {/* First-run gentle onboarding banner if no deposits and no bridges yet */}
      {state.deposits.length === 0 && (state.bridges ?? []).length === 0 && (
        <section className="frosted-card rounded-3xl p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-slate-950">
                Start with your first deposit or daily log
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Track Yesterday, Today, and Tomorrow cleanly—even when bank balance is ₹0 using Credit Card due dates or ₹0-spend days.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd('income')}
                  className="pressable min-h-[44px] rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white"
                >
                  Log First Deposit
                </button>
                <button
                  type="button"
                  onClick={onLoadDemo}
                  className="pressable min-h-[44px] rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-800"
                >
                  Preview Sample Month
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Hero: Daily Safe-to-Spend + Nightly Check-In */}
      <section className="frosted-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            {formatDateWithWeekday(metrics.todayDate)} · {state.cycle.label}
          </span>
          <button
            type="button"
            onClick={() => setEditingDate((v) => !v)}
            className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-full bg-slate-100 px-2.5 text-xs font-medium text-slate-700"
          >
            <Calendar className="h-3.5 w-3.5" />
            {metrics.daysRemaining}d left
          </button>
        </div>

        {editingDate && (
          <div className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3">
            <div>
              <label htmlFor="cycle-label-input" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                Cycle name
              </label>
              <input
                id="cycle-label-input"
                type="text"
                value={state.cycle.label}
                onChange={(e) => onUpdateCycleInfo({ label: e.target.value })}
                className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cycle-start-input" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                  Start date
                </label>
                <input
                  id="cycle-start-input"
                  type="date"
                  value={state.cycle.startDate}
                  onChange={(e) =>
                    e.target.value && onUpdateCycleInfo({ startDate: e.target.value })
                  }
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-800"
                />
              </div>
              <div>
                <label htmlFor="cycle-end-input" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                  End / next income
                </label>
                <input
                  id="cycle-end-input"
                  type="date"
                  value={state.cycle.targetEndDate}
                  onChange={(e) =>
                    e.target.value && onUpdateCycleInfo({ targetEndDate: e.target.value })
                  }
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-800"
                />
              </div>
            </div>
          </div>
        )}

        <div className="mt-2">
          <div className="text-xs font-medium text-slate-500">Daily Safe-to-Spend</div>
          <div className="display-balance mt-0.5 text-4xl font-bold text-slate-950">
            <MoneyText amount={metrics.dailySafeTotal} privacyBlur={privacy} />
            <span className="ml-1 text-base font-medium text-slate-500">/ day</span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              Needs:{' '}
              <strong className="text-slate-900">
                <MoneyText amount={metrics.dailySafeNeeds} privacyBlur={privacy} />
              </strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-600" />
              Enjoy:{' '}
              <strong className="text-slate-900">
                <MoneyText amount={metrics.dailySafeEnjoyment} privacyBlur={privacy} />
              </strong>
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <div className="space-y-0.5">
              <div>
                Income:{' '}
                <strong className="text-slate-900">
                  <MoneyText amount={metrics.totalCycleIncome} privacyBlur={privacy} />
                </strong>
                {' · '}
                Spendable left:{' '}
                <strong className="text-slate-950">
                  <MoneyText amount={metrics.bankAvailableTotal} privacyBlur={privacy} />
                </strong>
              </div>
              {metrics.bankCashDiff !== null && (
                <div
                  className={
                    Math.abs(metrics.bankCashDiff) < 1
                      ? 'text-[10px] font-medium text-emerald-700'
                      : 'text-[10px] font-medium text-amber-800'
                  }
                >
                  Bank diff: {metrics.bankCashDiff >= 0 ? '+' : ''}
                  <MoneyText amount={metrics.bankCashDiff} privacyBlur={privacy} />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenBucketControls('bank')}
              className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-white px-2.5 text-[11px] font-semibold text-slate-800 ring-1 ring-slate-200"
            >
              <SlidersHorizontal className="h-3 w-3" /> Edit Bank
            </button>
          </div>

          {metrics.upcomingPlannedTotal > 0 &&
            (metrics.tomorrowBankPlannedNeeds + metrics.tomorrowBankPlannedEnjoyment > 0 ? (
              <div className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-900">
                <span>Safe Today after upcoming bank plans:</span>
                <strong>
                  <MoneyText amount={metrics.dailySafeAfterTomorrow} privacyBlur={privacy} />
                  /day
                </strong>
                {metrics.upcomingPlannedTotal > metrics.tomorrowPlanned && (
                  <span className="text-[10px] text-rose-700">
                    (incl.{' '}
                    <MoneyText
                      amount={metrics.upcomingPlannedTotal - metrics.tomorrowPlanned}
                      privacyBlur={privacy}
                    />{' '}
                    Day +2/later)
                  </span>
                )}
              </div>
            ) : (
              <div className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900">
                <span>Upcoming Card/Bridge plans:</span>
                <strong>
                  <MoneyText amount={metrics.upcomingPlannedTotal} privacyBlur={privacy} />
                </strong>
                <span className="text-[10px] text-amber-800">(bank cash untouched)</span>
              </div>
            ))}
        </div>

        {/* ₹0 Dry-Spell / Zero Bank Cash Mode */}
        {metrics.isZeroBalanceDrySpell && (
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Bank Cash at ₹0 — Hold / Credit Bridge Mode</span>
              {metrics.noSpendCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                  <Flame className="h-3 w-3" /> {metrics.noSpendCount} ₹0 days
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-amber-900">
              Keep bank balance at ₹0: mark ₹0 spent today or log essentials via Credit Card with an exact repayment date.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => onToggleNoSpendDate(metrics.todayDate)}
                className={`pressable min-h-[38px] flex-1 rounded-xl px-3 font-semibold ${
                  (state.noSpendDates ?? []).includes(metrics.todayDate)
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-slate-900 ring-1 ring-amber-300'
                }`}
              >
                {(state.noSpendDates ?? []).includes(metrics.todayDate)
                  ? '₹0 Spend Today ✓'
                  : 'Mark ₹0 Spend Today'}
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('expense', metrics.todayDate, 'credit_card')}
                className="pressable min-h-[38px] flex-1 rounded-xl bg-amber-700 px-3 font-semibold text-white"
              >
                Log on Credit Card
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
          <button
            type="button"
            onClick={onOpenNightlyCheckin}
            className={`pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 font-semibold ${
              isTodayCheckedIn
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            {isTodayCheckedIn ? 'Nightly Check-In ✓' : 'Nightly Check-In'}
          </button>

          <button
            type="button"
            onClick={() => onOpenQuickAdd('income')}
            className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-full bg-emerald-50 px-3 font-semibold text-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add Income
          </button>
        </div>
      </section>

      {/* Credit Card / Borrowed Bridges Card (shows exact repayment dates!) */}
      {metrics.pendingBridges.length > 0 && (
        <section className="frosted-card rounded-3xl border border-amber-200/80 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-800">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Credit Card & Bridge Due ({metrics.pendingBridges.length})
                </h3>
                <p className="text-xs text-slate-600">
                  Bank kept at ₹0 · Next due{' '}
                  {metrics.earliestDueBridge && (
                    <strong className="text-amber-900">
                      {formatDateShort(metrics.earliestDueBridge.dueDate)}
                    </strong>
                  )}
                </p>
              </div>
            </div>
            <div className="text-right text-base font-bold text-amber-900">
              <MoneyText amount={metrics.pendingBridgeTotal} privacyBlur={privacy} />
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {metrics.pendingBridges.map((bridge) => {
              const daysUntil = signedDaysDiff(metrics.todayDate, bridge.dueDate);
              const dueLabel =
                daysUntil < 0
                  ? `Overdue by ${Math.abs(daysUntil)}d`
                  : daysUntil === 0
                    ? 'Due today!'
                    : `Due in ${daysUntil}d (${formatDateShort(bridge.dueDate)})`;
              return (
                <div
                  key={bridge.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50/70 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900">
                      {bridge.label}
                    </div>
                    <div
                      className={`text-[11px] font-medium ${
                        daysUntil <= 3 ? 'text-rose-700' : 'text-amber-900'
                      }`}
                    >
                      {bridge.source === 'credit_card' ? 'Credit Card' : 'Emergency Bridge'} ·{' '}
                      {dueLabel}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-950">
                      <MoneyText amount={bridge.amount} privacyBlur={privacy} />
                    </span>
                    <button
                      type="button"
                      onClick={() => onMarkBridgeRepaid(bridge.id)}
                      className="pressable min-h-[34px] rounded-xl bg-white px-2.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200"
                    >
                      Repaid ✓
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Yesterday / Today / Tomorrow 3-Day Strip */}
      <section className="frosted-card rounded-3xl p-4" aria-label="Yesterday Today Tomorrow tracker">
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1">
          {(
            [
              ['yesterday', 'Yesterday', metrics.yesterdayDate, metrics.yesterdaySpent],
              ['today', 'Today', metrics.todayDate, metrics.todaySpent],
              ['tomorrow', 'Tomorrow', metrics.tomorrowDate, metrics.upcomingPlannedTotal],
            ] as const
          ).map(([key, title, dIso, total]) => {
            const active = dayFocus === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setDayFocus(key)}
                className={`pressable rounded-xl px-2 py-2 text-left transition-colors ${
                  active ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>{title}</span>
                  {key === 'tomorrow' && <span className="text-[10px] text-rose-600">Plan</span>}
                </div>
                <div className="text-[10px] text-slate-500">{formatDateShort(dIso)}</div>
                <div className="tabular-nums mt-0.5 text-xs font-bold text-slate-900">
                  <MoneyText amount={total} privacyBlur={privacy} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Focused Day Header + Quick Actions */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-950">
              {formatDateWithWeekday(focusedDateStr)}
            </h3>
            <p className="text-[11px] text-slate-500">
              {dayFocus === 'tomorrow'
                ? metrics.upcomingPlannedTotal > metrics.tomorrowPlanned
                  ? `Planned from ${formatDateShort(metrics.tomorrowDate)} onward (incl. Day +2/later)`
                  : 'Planned items reserve safely until tomorrow arrives'
                : isFocusedNoSpend
                  ? 'Marked as ₹0 Spend Day'
                  : `${focusedExpenses.length} item(s) logged`}
            </p>
          </div>
          <div className="flex gap-1.5">
            {dayFocus !== 'tomorrow' && (
              <button
                type="button"
                onClick={() => onToggleNoSpendDate(focusedDateStr)}
                className={`pressable min-h-[36px] rounded-xl px-2.5 text-[11px] font-semibold ${
                  isFocusedNoSpend
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                ₹0 Day
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenQuickAdd('expense', focusedDateStr)}
              className="pressable inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-[11px] font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              {dayFocus === 'tomorrow' ? 'Plan' : 'Add'}
            </button>
          </div>
        </div>

        {/* Due Planned Items from Today or Past */}
        {dayFocus === 'today' && overduePlanned.length > 0 && (
          <div className="mt-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-2.5">
            <div className="mb-1.5 text-[11px] font-semibold text-blue-950">
              Planned Items Ready to Confirm ({overduePlanned.length})
            </div>
            <div className="space-y-1.5">
              {overduePlanned.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate font-medium text-slate-900">
                    {item.title} · <MoneyText amount={item.amount} privacyBlur={privacy} />
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => onConfirmPlannedExpense(item.id)}
                      className="pressable inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-emerald-700 px-2 text-[11px] font-semibold text-white"
                    >
                      <Check className="h-3 w-3" /> Paid
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(item.id)}
                      className="pressable min-h-[30px] rounded-lg bg-slate-100 px-2 text-[11px] text-slate-600"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Day Item List */}
        <div className="mt-3 divide-y divide-slate-100">
          {focusedExpenses.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 p-3.5 text-center text-xs text-slate-500">
              {dayFocus === 'tomorrow'
                ? 'Nothing planned for tomorrow yet. Tap + Plan to reserve groceries or bills.'
                : isFocusedNoSpend
                  ? 'Zero-rupee spend day logged cleanly!'
                  : `No spending logged for ${formatDateShort(focusedDateStr)}.`}
            </div>
          ) : (
            focusedExpenses.map((exp) => {
              const cat = getCategoryMeta(exp.categoryId);
              const nextBucket: ExpenseBucket = exp.bucket === 'needs' ? 'enjoyment' : 'needs';
              return (
                <div key={exp.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900">{exp.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{cat.shortLabel}</span>
                      {exp.fundingSource === 'credit_card' && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                          Card{exp.creditDueDate ? ` · Due ${formatDateShort(exp.creditDueDate)}` : ''}
                        </span>
                      )}
                      {exp.fundingSource === 'emergency_bridge' && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                          Emg. Bridge{exp.creditDueDate ? ` · Due ${formatDateShort(exp.creditDueDate)}` : ''}
                        </span>
                      )}
                      {exp.entryStatus === 'planned' ? (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                          Planned ({formatDateShort(exp.date)})
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleExpenseBucket(exp.id, nextBucket)}
                          className={`pressable rounded-full px-2 py-0.5 font-semibold ${
                            exp.bucket === 'needs'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {exp.bucket === 'needs' ? 'Needs 50%' : 'Enjoy 10%'} ⇄
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-slate-950">
                      -<MoneyText amount={exp.amount} privacyBlur={privacy} />
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit ${exp.title}`}
                      onClick={() => onEditExpense(exp)}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {exp.entryStatus === 'planned' && (
                      <button
                        type="button"
                        onClick={() => onConfirmPlannedExpense(exp.id)}
                        className="pressable min-h-[32px] rounded-lg bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-800"
                      >
                        Paid
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Overspend Warnings */}
      {(metrics.enjoymentOverspend > 0 || metrics.needsOverspend > 0) && (
        <section
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-sm text-rose-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="space-y-1">
              <div className="font-semibold">Budget Alert — No Auto-Borrowing Applied</div>
              {metrics.enjoymentOverspend > 0 && (
                <p className="text-xs text-rose-800">
                  Enjoyment (10%) bank spend is over by{' '}
                  <strong>
                    <MoneyText amount={metrics.enjoymentOverspend} privacyBlur={privacy} />
                  </strong>
                  .
                </p>
              )}
              {metrics.needsOverspend > 0 && (
                <p className="text-xs text-rose-800">
                  Daily Needs (50%) bank spend is over by{' '}
                  <strong>
                    <MoneyText amount={metrics.needsOverspend} privacyBlur={privacy} />
                  </strong>
                  .
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4 Bucket Cards (50 / 25 / 15 / 10) */}
      <section aria-label="Allocation buckets" className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="frosted-card pressable rounded-3xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              {metrics.activeRuleRatios.needs}% Needs
            </span>
            <Wallet className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 text-xs text-slate-500">Remaining bank daily</div>
          <div
            className={`display-balance mt-0.5 text-xl font-bold ${
              metrics.remainingDailyNeeds < 0 ? 'text-rose-600' : 'text-slate-950'
            }`}
          >
            <MoneyText amount={metrics.remainingDailyNeeds} privacyBlur={privacy} />
          </div>
          <div className="mt-2 space-y-0.5 text-[11px] text-slate-500">
            <div>
              Pool: <MoneyText amount={metrics.allocatedNeeds} privacyBlur={privacy} />
            </div>
            <div>
              Spent: <MoneyText amount={metrics.bankNeedsSpent} privacyBlur={privacy} /> · Bills:{' '}
              <MoneyText amount={metrics.fixedBillsTotal} privacyBlur={privacy} />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('invest')}
          className="frosted-card pressable rounded-3xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              {metrics.activeRuleRatios.investment}% Invest
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-3 text-xs text-slate-500">Cycle target</div>
          <div className="display-balance mt-0.5 text-xl font-bold text-slate-950">
            <MoneyText amount={metrics.allocatedInvestmentTotal} privacyBlur={privacy} />
          </div>
          <div className="mt-2 space-y-0.5 text-[11px] text-slate-500">
            <div>
              {metrics.assetAllocations.filter((a) => a.completed).length} of{' '}
              {metrics.assetAllocations.length} assets done
            </div>
            {metrics.allocatedInvestmentOverflow > 0 && (
              <div className="font-medium text-emerald-700">
                +<MoneyText amount={metrics.allocatedInvestmentOverflow} privacyBlur={privacy} /> overflow
              </div>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('allocate')}
          className="frosted-card pressable rounded-3xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              {metrics.activeRuleRatios.emergency}% Emergency
            </span>
            <ShieldCheck className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-3 text-xs text-slate-500">
            {metrics.isEmergencyFunded ? '3-mo shield full' : `${metrics.emergencyMonthsCovered} / 3.0 mos`}
          </div>
          <div className="display-balance mt-0.5 text-xl font-bold text-slate-950">
            <MoneyText amount={metrics.emergencyCurrentBalance} privacyBlur={privacy} />
          </div>
          <div className="mt-2">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
              <div
                className="h-full rounded-full bg-amber-600 transition-all duration-300"
                style={{ width: `${metrics.emergencyPercentComplete}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {metrics.isEmergencyFunded
                ? 'Overflowing 15% → Invest'
                : `${metrics.emergencyPercentComplete}% of ${state.emergency.targetMonths}m goal`}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="frosted-card pressable rounded-3xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
              {metrics.activeRuleRatios.enjoyment}% Enjoy
            </span>
            <Sparkles className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-3 text-xs text-slate-500">Guilt-free left</div>
          <div
            className={`display-balance mt-0.5 text-xl font-bold ${
              metrics.remainingEnjoyment < 0 ? 'text-rose-600' : 'text-slate-950'
            }`}
          >
            <MoneyText amount={metrics.remainingEnjoyment} privacyBlur={privacy} />
          </div>
          <div className="mt-2 space-y-0.5 text-[11px] text-slate-500">
            <div>
              Pool: <MoneyText amount={metrics.allocatedEnjoyment} privacyBlur={privacy} />
            </div>
            <div>
              Spent: <MoneyText amount={metrics.enjoymentSpent} privacyBlur={privacy} />
            </div>
          </div>
        </button>
      </section>

      {/* "Where Your Money Went" Clarity & Leakage Insights */}
      {metrics.totalTrackedSpent > 0 && (
        <section className="frosted-card rounded-3xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="h-4 w-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-950">Where Your Money Went</h3>
            </div>
            <span className="text-xs font-bold text-slate-900">
              <MoneyText amount={metrics.totalTrackedSpent} privacyBlur={privacy} />
            </span>
          </div>

          {/* Needs vs Enjoyment vs Untracked Leak Ratio Bar */}
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 flex">
            <div
              className="h-full bg-blue-600"
              style={{
                width: `${(metrics.bucketSpendBreakdown.needs / metrics.totalTrackedSpent) * 100}%`,
              }}
            />
            <div
              className="h-full bg-rose-600"
              style={{
                width: `${(metrics.bucketSpendBreakdown.enjoyment / metrics.totalTrackedSpent) * 100}%`,
              }}
            />
            <div
              className="h-full bg-amber-500"
              style={{
                width: `${(metrics.bucketSpendBreakdown.untracked / metrics.totalTrackedSpent) * 100}%`,
              }}
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              Needs: <MoneyText amount={metrics.bucketSpendBreakdown.needs} privacyBlur={privacy} />
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-600" />
              Enjoy:{' '}
              <MoneyText amount={metrics.bucketSpendBreakdown.enjoyment} privacyBlur={privacy} />
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Untracked ({metrics.untrackedPercent}%):{' '}
              <MoneyText amount={metrics.untrackedTotal} privacyBlur={privacy} />
            </span>
          </div>

          {/* Micro-Spend Alert */}
          {metrics.microSpendsCount > 0 && (
            <div className="mt-3 rounded-2xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <strong>Micro-Spend Alert:</strong> {metrics.microSpendsCount} small buys (under ₹
              {MICRO_SPEND_THRESHOLD}) totaled{' '}
              <strong className="text-slate-950">
                <MoneyText amount={metrics.microSpendsTotal} privacyBlur={privacy} />
              </strong>
              .
            </div>
          )}

          {/* Top Category Bars */}
          <div className="mt-3 space-y-2">
            {metrics.categoryBreakdown.slice(0, 5).map((cat) => (
              <div key={cat.categoryId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{cat.label}</span>
                  <span className="tabular-nums text-slate-700">
                    <MoneyText amount={cat.amount} privacyBlur={privacy} /> ({cat.sharePercent}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      cat.categoryId === 'untracked'
                        ? 'bg-amber-500'
                        : cat.bucket === 'needs'
                          ? 'bg-blue-600'
                          : 'bg-rose-600'
                    }`}
                    style={{ width: `${cat.sharePercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Unpaid Fixed Bills Quick Check */}
      {unpaidBills.length > 0 && (
        <section className="frosted-card rounded-3xl p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Reserved Fixed Bills Due ({unpaidBills.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700"
            >
              Manage <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {unpaidBills.map((bill) => (
              <button
                key={bill.id}
                type="button"
                onClick={() => onToggleBillPaid(bill.id)}
                className="pressable flex min-h-[44px] w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2 text-left hover:bg-slate-100"
              >
                <div className="flex items-center gap-2.5">
                  <Circle className="h-4 w-4 text-slate-400" />
                  <div>
                    <div className="text-sm font-medium text-slate-900">{bill.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Due day {bill.dueDay} · already reserved
                    </div>
                  </div>
                </div>
                <div className="text-sm font-semibold text-slate-800">
                  <MoneyText amount={bill.amount} privacyBlur={privacy} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Payday Stepper Shortcut if any deposit has incomplete checklist */}
      {state.deposits.some(
        (d) =>
          !d.checklistDone.investment ||
          !d.checklistDone.emergency ||
          !d.checklistDone.needs ||
          !d.checklistDone.enjoyment
      ) && (
        <button
          type="button"
          onClick={() => onNavigate('allocate')}
          className="pressable flex min-h-[52px] w-full items-center justify-between rounded-2xl bg-emerald-700 px-4 py-3 text-left text-white shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5" />
            <div>
              <div className="text-sm font-semibold">Pending Payday Transfers</div>
              <div className="text-xs text-emerald-100">
                Complete your 4-step 25/15/50/10 allocation checklist
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
