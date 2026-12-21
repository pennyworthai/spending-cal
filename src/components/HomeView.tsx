import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Circle,
  Plus,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getCategoryMeta } from '../lib/calculator';
import { formatDateShort } from '../lib/format';
import { DashboardMetrics, ExpenseBucket, FinanceState } from '../types/finance';
import { MoneyText } from './MoneyText';
import { NavTab } from './BottomNav';

interface HomeViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  onNavigate: (tab: NavTab) => void;
  onOpenQuickAdd: (mode: 'expense' | 'income') => void;
  onLoadDemo: () => void;
  onToggleBillPaid: (billId: string) => void;
  onToggleExpenseBucket: (expenseId: string, nextBucket: ExpenseBucket) => void;
  onUpdateTargetEndDate: (nextDate: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  metrics,
  onNavigate,
  onOpenQuickAdd,
  onLoadDemo,
  onToggleBillPaid,
  onToggleExpenseBucket,
  onUpdateTargetEndDate,
}) => {
  const [editingDate, setEditingDate] = useState(false);
  const privacy = state.settings.privacyBlur;
  const recentExpenses = [...state.expenses]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const unpaidBills = state.fixedBills.filter((b) => b.active && !b.paidInCycle);

  return (
    <div className="space-y-4">
      {/* First-run gentle onboarding banner if no deposits yet */}
      {state.deposits.length === 0 && (
        <section className="frosted-card rounded-3xl p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-slate-950">
                Start with your first deposit
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Every rupee splits 50% Needs, 25% Invest, 15% Emergency, and 10% Enjoyment—dynamically recalculated as freelance income lands.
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

      {/* Hero: Daily Safe-to-Spend */}
      <section className="frosted-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            Daily Safe-to-Spend · {state.cycle.label}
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
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-slate-50 p-2.5">
            <label htmlFor="cycle-end-input" className="text-xs font-medium text-slate-600">
              Cycle / next income date
            </label>
            <input
              id="cycle-end-input"
              type="date"
              value={state.cycle.targetEndDate}
              onChange={(e) => onUpdateTargetEndDate(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-800"
            />
          </div>
        )}

        <div className="mt-2 flex items-baseline justify-between gap-3">
          <div>
            <div className="display-balance text-4xl font-bold text-slate-950">
              <MoneyText amount={metrics.dailySafeTotal} privacyBlur={privacy} />
              <span className="ml-1 text-base font-medium text-slate-500">/ day</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-blue-600" />
                Needs: <strong className="text-slate-900"><MoneyText amount={metrics.dailySafeNeeds} privacyBlur={privacy} /></strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-rose-600" />
                Enjoyment: <strong className="text-slate-900"><MoneyText amount={metrics.dailySafeEnjoyment} privacyBlur={privacy} /></strong>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span>
            Cycle income:{' '}
            <strong className="text-slate-900">
              <MoneyText amount={metrics.totalCycleIncome} privacyBlur={privacy} />
            </strong>
          </span>
          <button
            type="button"
            onClick={() => onOpenQuickAdd('income')}
            className="pressable inline-flex min-h-[36px] items-center gap-1 rounded-full bg-emerald-50 px-3 font-semibold text-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add Income
          </button>
        </div>
      </section>

      {/* Overspend Warnings (warn cleanly without auto-borrowing) */}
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
                  Enjoyment (10%) is over by{' '}
                  <strong>
                    <MoneyText amount={metrics.enjoymentOverspend} privacyBlur={privacy} />
                  </strong>
                  . Needs and Emergency remain untouched.
                </p>
              )}
              {metrics.needsOverspend > 0 && (
                <p className="text-xs text-rose-800">
                  Daily Needs (50% after fixed bills) is over by{' '}
                  <strong>
                    <MoneyText amount={metrics.needsOverspend} privacyBlur={privacy} />
                  </strong>
                  . Log additional income or pause non-essential buys.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4 Bucket Cards (50 / 25 / 15 / 10) */}
      <section aria-label="Allocation buckets" className="grid grid-cols-2 gap-3">
        {/* 50% Needs */}
        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="frosted-card pressable rounded-3xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              50% Needs
            </span>
            <Wallet className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 text-xs text-slate-500">Remaining daily</div>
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
              Bills reserved: <MoneyText amount={metrics.fixedBillsTotal} privacyBlur={privacy} />
            </div>
          </div>
        </button>

        {/* 25% -> 40% Investment */}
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

        {/* 15% Emergency Fund (3-Month Needs) */}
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

        {/* 10% Enjoyment */}
        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="frosted-card pressable rounded-3xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
              10% Enjoy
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
                    <div className="text-[11px] text-slate-500">Due day {bill.dueDay} · already reserved</div>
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

      {/* Recent Day-to-Day Expenses */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Daily Expenses</h3>
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Full Ledger <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentExpenses.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 p-4 text-center">
            <p className="text-sm text-slate-600">No daily expenses logged in this cycle yet.</p>
            <button
              type="button"
              onClick={() => onOpenQuickAdd('expense')}
              className="pressable mt-2 min-h-[40px] rounded-xl bg-white px-4 text-xs font-semibold text-slate-900 shadow-sm ring-1 ring-slate-200"
            >
              Tap + to log food or coffee
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentExpenses.map((exp) => {
              const cat = getCategoryMeta(exp.categoryId);
              const nextBucket: ExpenseBucket = exp.bucket === 'needs' ? 'enjoyment' : 'needs';
              return (
                <div key={exp.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900">{exp.title}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{cat.shortLabel}</span>
                      <span>·</span>
                      <span>{formatDateShort(exp.date)}</span>
                      <button
                        type="button"
                        onClick={() => onToggleExpenseBucket(exp.id, nextBucket)}
                        title="Tap to switch Needs / Enjoyment"
                        className={`pressable rounded-full px-2 py-0.5 font-semibold ${
                          exp.bucket === 'needs'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {exp.bucket === 'needs' ? 'Needs 50%' : 'Enjoy 10%'} ⇄
                      </button>
                    </div>
                  </div>
                  <div className="text-right text-sm font-semibold text-slate-950">
                    -<MoneyText amount={exp.amount} privacyBlur={privacy} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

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
