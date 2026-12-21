import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Moon,
  Plus,
  SearchCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatDateWithWeekday,
  formatINR,
  round2,
} from '../lib/format';
import { DashboardMetrics, ExpenseBucket, ExpenseCategoryId } from '../types/finance';

interface NightlyCheckinSheetProps {
  open: boolean;
  onClose: () => void;
  metrics: DashboardMetrics;
  isTodayNoSpend: boolean;
  alreadyCheckedIn: boolean;
  onToggleNoSpendToday: () => void;
  onOpenQuickAddForDate: (dateStr: string) => void;
  onLogUntrackedLeak: (payload: {
    amount: number;
    title: string;
    categoryId: ExpenseCategoryId;
    bucket: ExpenseBucket;
    date: string;
  }) => void;
  onCompleteCheckin: (reconciledActualBalance?: number, leakDetected?: number) => void;
}

export const NightlyCheckinSheet: React.FC<NightlyCheckinSheetProps> = ({
  open,
  onClose,
  metrics,
  isTodayNoSpend,
  alreadyCheckedIn,
  onToggleNoSpendToday,
  onOpenQuickAddForDate,
  onLogUntrackedLeak,
  onCompleteCheckin,
}) => {
  const [actualBalanceStr, setActualBalanceStr] = useState('');
  const [leakLoggedAmount, setLeakLoggedAmount] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setActualBalanceStr('');
      setLeakLoggedAmount(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const actualTrim = actualBalanceStr.trim();
  const actualNum = actualTrim ? Number(actualTrim) : null;
  const hasValidActual = actualNum !== null && Number.isFinite(actualNum) && actualNum >= 0;
  const leakGap =
    hasValidActual && actualNum !== null
      ? round2(metrics.bankAvailableTotal - actualNum)
      : 0;

  const handleLogGap = () => {
    if (leakGap <= 0) return;
    onLogUntrackedLeak({
      amount: leakGap,
      title: 'Balance check untracked spend',
      categoryId: 'untracked',
      bucket: 'enjoyment',
      date: metrics.todayDate,
    });
    setLeakLoggedAmount(leakGap);
    setActualBalanceStr('');
  };

  const handleFinish = () => {
    onCompleteCheckin(
      hasValidActual && actualNum !== null ? round2(actualNum) : undefined,
      leakLoggedAmount ?? (leakGap > 0 ? leakGap : undefined)
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nightly check-in"
    >
      <div
        className="sheet-enter safe-bottom max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white px-4 pt-3 pb-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />

        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-950 text-white">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-950">Nightly Check-In</h2>
              <p className="text-xs text-slate-500">
                {formatDateWithWeekday(metrics.todayDate)} · Reconcile today & plan tomorrow
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close nightly check-in"
            className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Step 1: Today Recap */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                1 · Today ({formatDateWithWeekday(metrics.todayDate)})
              </span>
              <span className="tabular-nums text-sm font-bold text-slate-950">
                {formatINR(metrics.todaySpent)} spent
              </span>
            </div>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuickAddForDate(metrics.todayDate);
                }}
                className="pressable inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl bg-white text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
              >
                <Plus className="h-3.5 w-3.5" /> Log Missed Item
              </button>
              <button
                type="button"
                onClick={onToggleNoSpendToday}
                className={`pressable inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                  isTodayNoSpend
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-slate-800 ring-1 ring-slate-200'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isTodayNoSpend ? '₹0 Spend Marked' : '₹0 Spend Today'}
              </button>
            </div>
          </div>

          {/* Step 2: Optional Balance Check (Skip Anytime) */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="nightly-actual-balance"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
              >
                <SearchCheck className="h-4 w-4 text-blue-700" />
                2 · Optional Bank / Cash Check
              </label>
              <span className="text-[11px] text-slate-500">
                Expected: {formatINR(metrics.bankAvailableTotal)}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Skip if not needed—or enter your real bank/UPI balance to catch forgotten spends.
            </p>
            <input
              id="nightly-actual-balance"
              type="number"
              inputMode="decimal"
              min="0"
              value={actualBalanceStr}
              onChange={(e) => setActualBalanceStr(e.target.value)}
              placeholder="Actual balance now (optional)"
              className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />

            {leakLoggedAmount !== null && (
              <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                Logged {formatINR(leakLoggedAmount)} as Untracked Spend for today.
              </div>
            )}

            {hasValidActual && leakGap > 0 && (
              <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
                <div>
                  Missing <strong>{formatINR(leakGap)}</strong> compared to your expected balance.
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={handleLogGap}
                    className="pressable min-h-[38px] flex-1 rounded-xl bg-amber-700 px-3 font-semibold text-white"
                  >
                    Log {formatINR(leakGap)} as Untracked
                  </button>
                  <button
                    type="button"
                    onClick={() => setActualBalanceStr('')}
                    className="pressable min-h-[38px] rounded-xl bg-white px-3 font-semibold text-slate-700"
                  >
                    Skip
                  </button>
                </div>
              </div>
            )}

            {hasValidActual && leakGap <= 0 && (
              <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                Balances match—no missing cash detected!
              </div>
            )}
          </div>

          {/* Step 3: Tomorrow Preview */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Sparkles className="h-3.5 w-3.5 text-rose-600" />
                3 · Tomorrow ({formatDateWithWeekday(metrics.tomorrowDate)})
              </span>
              <span className="tabular-nums text-xs font-bold text-slate-900">
                {formatINR(metrics.tomorrowPlanned)} planned
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQuickAddForDate(metrics.tomorrowDate);
              }}
              className="pressable mt-2.5 inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl bg-white text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
            >
              <Plus className="h-3.5 w-3.5" /> Plan Expense for Tomorrow
            </button>
          </div>

          <button
            type="button"
            onClick={handleFinish}
            className="pressable min-h-[50px] w-full rounded-2xl bg-slate-950 text-sm font-semibold text-white"
          >
            {alreadyCheckedIn ? 'Update Nightly Check-In ✓' : 'Complete Nightly Check-In ✓'}
          </button>
        </div>
      </div>
    </div>
  );
};
