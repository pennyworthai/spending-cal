import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Database } from 'lucide-react';
import { formatDateWithWeekday, round2 } from '../lib/format';
import { FinanceState } from '../types/finance';
import { MoneyText } from './MoneyText';

interface CalendarTimelinePanelProps {
  state: FinanceState;
  todayStr: string;
  privacy: boolean;
}

interface DayEvent {
  kind: 'expense' | 'planned' | 'income' | 'invest' | 'bridge_due' | 'no_spend';
  title: string;
  amount: number;
  storageTag: string;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const CalendarTimelinePanel: React.FC<CalendarTimelinePanelProps> = ({
  state,
  todayStr,
  privacy,
}) => {
  const [viewYear, setViewYear] = useState(() => Number(todayStr.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(todayStr.slice(5, 7)) - 1); // 0-indexed
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  // Aggregate active + archived + planned + bridges across all dates
  const eventsByDate = useMemo(() => {
    const map = new Map<string, DayEvent[]>();
    const push = (date: string, evt: DayEvent) => {
      if (!date) return;
      const arr = map.get(date) ?? [];
      arr.push(evt);
      map.set(date, arr);
    };

    for (const dep of state.deposits) {
      push(dep.date, {
        kind: 'income',
        title: dep.note || 'Income Deposit',
        amount: dep.amount,
        storageTag: `Active Cycle (${state.cycle.label}) · rupeeflow_deposits`,
      });
    }
    for (const exp of state.expenses) {
      const isPlanned = (exp.entryStatus ?? 'spent') === 'planned';
      push(exp.date, {
        kind: isPlanned ? 'planned' : 'expense',
        title: exp.title,
        amount: exp.amount,
        storageTag: isPlanned
          ? `Planned Future · rupeeflow_expenses`
          : `Active Cycle (${state.cycle.label}) · rupeeflow_expenses`,
      });
    }
    for (const inv of state.investmentEntries ?? []) {
      push(inv.date, {
        kind: 'invest',
        title: `${inv.assetNameSnapshot}${inv.note ? ` — ${inv.note}` : ''}`,
        amount: inv.amount,
        storageTag: `Portfolio Holding · rupeeflow_investment_entries`,
      });
    }
    for (const b of state.bridges ?? []) {
      if (!b.repaid) {
        push(b.dueDate, {
          kind: 'bridge_due',
          title: `Due: ${b.label}`,
          amount: b.amount,
          storageTag: `Repayment Reminder · rupeeflow_bridges`,
        });
      }
    }
    for (const d of state.noSpendDates ?? []) {
      push(d, {
        kind: 'no_spend',
        title: '₹0 Spend Day logged',
        amount: 0,
        storageTag: 'Profile Streak · rupeeflow_profiles',
      });
    }
    for (const closed of state.closedCycles) {
      for (const dep of closed.archivedDetails?.deposits ?? []) {
        push(dep.date, {
          kind: 'income',
          title: dep.note || 'Archived Deposit',
          amount: dep.amount,
          storageTag: `Archived (${closed.label}) · rupeeflow_deposits`,
        });
      }
      for (const exp of closed.archivedDetails?.expenses ?? []) {
        push(exp.date, {
          kind: (exp.entryStatus ?? 'spent') === 'planned' ? 'planned' : 'expense',
          title: exp.title,
          amount: exp.amount,
          storageTag: `Archived (${closed.label}) · rupeeflow_expenses`,
        });
      }
      for (const inv of closed.archivedDetails?.investmentEntries ?? []) {
        push(inv.date, {
          kind: 'invest',
          title: `${inv.assetNameSnapshot}${inv.note ? ` — ${inv.note}` : ''}`,
          amount: inv.amount,
          storageTag: `Archived (${closed.label}) · rupeeflow_investment_entries`,
        });
      }
    }

    return map;
  }, [state]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: Array<string | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => `${monthPrefix}-${String(i + 1).padStart(2, '0')}`
    ),
  ];

  // Monthly totals summary
  const monthTotals = useMemo(() => {
    let spent = 0;
    let planned = 0;
    let income = 0;
    let invest = 0;
    for (const [date, list] of eventsByDate.entries()) {
      if (!date.startsWith(monthPrefix)) continue;
      for (const evt of list) {
        if (evt.kind === 'expense') spent = round2(spent + evt.amount);
        if (evt.kind === 'planned') planned = round2(planned + evt.amount);
        if (evt.kind === 'income') income = round2(income + evt.amount);
        if (evt.kind === 'invest') invest = round2(invest + evt.amount);
      }
    }
    return { spent, planned, income, invest };
  }, [eventsByDate, monthPrefix]);

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  return (
    <div className="space-y-4">
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
            className="pressable flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="text-center">
            <h2 className="flex items-center justify-center gap-1.5 text-sm font-bold text-slate-950">
              <CalendarDays className="h-4 w-4 text-slate-700" />
              {monthLabel}
            </h2>
            <p className="text-[11px] text-slate-500">
              Past, current &amp; future planned timeline
            </p>
          </div>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
            className="pressable flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Monthly Totals Strip */}
        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[10px]">
          <div className="rounded-xl bg-emerald-50 p-2">
            <div className="text-emerald-700">Income</div>
            <div className="tabular-nums font-bold text-emerald-950">
              <MoneyText amount={monthTotals.income} privacyBlur={privacy} compact />
            </div>
          </div>
          <div className="rounded-xl bg-slate-100 p-2">
            <div className="text-slate-600">Spent</div>
            <div className="tabular-nums font-bold text-slate-950">
              <MoneyText amount={monthTotals.spent} privacyBlur={privacy} compact />
            </div>
          </div>
          <div className="rounded-xl bg-rose-50 p-2">
            <div className="text-rose-700">Planned</div>
            <div className="tabular-nums font-bold text-rose-950">
              <MoneyText amount={monthTotals.planned} privacyBlur={privacy} compact />
            </div>
          </div>
          <div className="rounded-xl bg-blue-50 p-2">
            <div className="text-blue-700">Invest</div>
            <div className="tabular-nums font-bold text-blue-950">
              <MoneyText amount={monthTotals.invest} privacyBlur={privacy} compact />
            </div>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400">
          {WEEKDAYS.map((w, idx) => (
            <div key={idx}>{w}</div>
          ))}
        </div>

        {/* Day Grid */}
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((iso, idx) => {
            if (!iso) return <div key={`empty-${idx}`} />;
            const evts = eventsByDate.get(iso) ?? [];
            const isToday = iso === todayStr;
            const isSelected = iso === selectedDate;
            const hasSpent = evts.some((e) => e.kind === 'expense');
            const hasPlanned = evts.some((e) => e.kind === 'planned');
            const hasIncome = evts.some((e) => e.kind === 'income');
            const hasInvest = evts.some((e) => e.kind === 'invest');
            const hasDue = evts.some((e) => e.kind === 'bridge_due');
            const hasZero = evts.some((e) => e.kind === 'no_spend');

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                className={`pressable flex min-h-[42px] flex-col items-center justify-center rounded-xl text-xs font-semibold ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : isToday
                      ? 'bg-blue-50 text-blue-900 ring-1 ring-blue-300'
                      : 'bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{Number(iso.slice(8, 10))}</span>
                <span className="mt-0.5 flex gap-0.5">
                  {hasIncome && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
                  {hasSpent && <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />}
                  {hasPlanned && (
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500 ring-1 ring-white" />
                  )}
                  {hasInvest && <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />}
                  {hasDue && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                  {hasZero && !hasSpent && (
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Day Legend & Storage Verification Detail */}
        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-2.5 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Income
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-500" /> Spent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> Planned Future
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-500" /> Invest
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Due Date
          </span>
        </div>
      </section>

      {/* Selected Day Breakdown */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-950">
            {formatDateWithWeekday(selectedDate)}
            {selectedDate === todayStr
              ? ' (Today)'
              : selectedDate > todayStr
                ? ' (Future)'
                : ''}
          </h3>
          <span className="text-[11px] font-medium text-slate-500">
            {selectedEvents.length} record(s)
          </span>
        </div>

        {selectedEvents.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-500">
            No transactions, planned items, or due dates on this day.
          </p>
        ) : (
          <div className="space-y-2">
            {selectedEvents.map((evt, idx) => (
              <div
                key={`${evt.kind}-${idx}`}
                className="flex items-start justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-slate-900">{evt.title}</div>
                  <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <Database className="h-3 w-3 shrink-0" />
                    <span>{evt.storageTag}</span>
                  </div>
                </div>
                {evt.amount > 0 && (
                  <span
                    className={`tabular-nums shrink-0 font-bold ${
                      evt.kind === 'income'
                        ? 'text-emerald-700'
                        : evt.kind === 'invest'
                          ? 'text-blue-700'
                          : evt.kind === 'bridge_due'
                            ? 'text-amber-800'
                            : 'text-slate-950'
                    }`}
                  >
                    {evt.kind === 'income' ? '+' : evt.kind === 'expense' ? '-' : ''}
                    <MoneyText amount={evt.amount} privacyBlur={privacy} />
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
