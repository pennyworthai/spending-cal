import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Cloud,
  Download,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { getCategoryMeta } from '../lib/calculator';
import { buildBackupJson, buildTransactionsCsv, parseImportedBackup } from '../lib/export';
import { formatDateShort } from '../lib/format';
import { DashboardMetrics, ExpenseBucket, FinanceState } from '../types/finance';
import { MoneyText } from './MoneyText';

interface LedgerViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  userEmail?: string | null;
  syncStatus: 'local' | 'synced' | 'syncing' | 'offline' | 'error';
  pinEnabled: boolean;
  onSyncNow?: () => void;
  onSignOut?: () => void;
  onSetPin: (pin: string) => Promise<void>;
  onClearPin: () => void;
  onLockNow: () => void;
  onToggleExpenseBucket: (expenseId: string, nextBucket: ExpenseBucket) => void;
  onDeleteExpense: (expenseId: string) => void;
  onDeleteDeposit: (depositId: string) => void;
  onAddFixedBill: (payload: { name: string; amount: number; dueDay: number }) => void;
  onToggleBillPaid: (billId: string) => void;
  onDeleteBill: (billId: string) => void;
  onCloseCycleSweep: () => void;
  onImportState: (next: FinanceState) => void;
  onLoadDemo: () => void;
  onResetAll: () => void;
}

type FilterTab = 'all' | 'needs' | 'enjoyment' | 'income';

export const LedgerView: React.FC<LedgerViewProps> = ({
  state,
  metrics,
  userEmail,
  syncStatus,
  pinEnabled,
  onSyncNow,
  onSignOut,
  onSetPin,
  onClearPin,
  onLockNow,
  onToggleExpenseBucket,
  onDeleteExpense,
  onDeleteDeposit,
  onAddFixedBill,
  onToggleBillPaid,
  onDeleteBill,
  onCloseCycleSweep,
  onImportState,
  onLoadDemo,
  onResetAll,
}) => {
  const privacy = state.settings.privacyBlur;
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [showBillForm, setShowBillForm] = useState(false);
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDay, setBillDueDay] = useState('5');
  const [confirmSweep, setConfirmSweep] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [expandedArchiveId, setExpandedArchiveId] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPinForm, setShowPinForm] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const streamMap = useMemo(
    () => new Map(state.incomeStreams.map((s) => [s.id, s.name])),
    [state.incomeStreams]
  );

  const combinedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<
      | {
          kind: 'expense';
          id: string;
          date: string;
          createdAt: string;
          title: string;
          subtitle: string;
          amount: number;
          bucket: ExpenseBucket;
        }
      | {
          kind: 'income';
          id: string;
          date: string;
          createdAt: string;
          title: string;
          subtitle: string;
          amount: number;
        }
    > = [];

    if (filter !== 'income') {
      for (const exp of state.expenses) {
        if (filter === 'needs' && exp.bucket !== 'needs') continue;
        if (filter === 'enjoyment' && exp.bucket !== 'enjoyment') continue;
        const catLabel = getCategoryMeta(exp.categoryId).label;
        if (q && !exp.title.toLowerCase().includes(q) && !catLabel.toLowerCase().includes(q)) {
          continue;
        }
        list.push({
          kind: 'expense',
          id: exp.id,
          date: exp.date,
          createdAt: exp.createdAt,
          title: exp.title,
          subtitle: `${catLabel} · ${formatDateShort(exp.date)}`,
          amount: exp.amount,
          bucket: exp.bucket,
        });
      }
    }

    if (filter === 'all' || filter === 'income') {
      for (const dep of state.deposits) {
        const sName = streamMap.get(dep.streamId) ?? 'Income';
        const fullTitle = dep.note ? `${sName} — ${dep.note}` : sName;
        if (q && !fullTitle.toLowerCase().includes(q)) continue;
        list.push({
          kind: 'income',
          id: dep.id,
          date: dep.date,
          createdAt: dep.createdAt,
          title: fullTitle,
          subtitle: `50/25/15/10 Deposit · ${formatDateShort(dep.date)}`,
          amount: dep.amount,
        });
      }
    }

    return list.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [state.expenses, state.deposits, filter, query, streamMap]);

  const handleAddBillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(billAmount);
    if (!billName.trim() || !Number.isFinite(amt) || amt <= 0) return;
    onAddFixedBill({
      name: billName.trim(),
      amount: amt,
      dueDay: Math.max(1, Math.min(31, Number(billDueDay) || 1)),
    });
    setBillName('');
    setBillAmount('');
    setShowBillForm(false);
  };

  const handlePinSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onSetPin(pinInput);
      setPinInput('');
      setShowPinForm(false);
      setStatusMsg('4-digit PIN lock enabled.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Enter a 4-digit PIN.');
    }
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(state);
    triggerDownload(`rupeeflow-${state.cycle.startDate}.csv`, csv, 'text/csv;charset=utf-8;');
    setStatusMsg('CSV exported cleanly.');
  };

  const handleExportJson = () => {
    const json = buildBackupJson(state);
    triggerDownload(
      `rupeeflow-backup-${state.cycle.startDate}.json`,
      json,
      'application/json'
    );
    setStatusMsg('JSON backup downloaded.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseImportedBackup(text);
      onImportState(restored);
      setStatusMsg('Backup restored successfully.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to parse backup JSON.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* Cloud Account & PIN Security */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-950">
                {userEmail ? userEmail : 'Device-Only Storage'}
              </div>
              <div className="text-xs text-slate-500">
                {syncStatus === 'synced' && 'Cloud synced · Row-Level Security active'}
                {syncStatus === 'syncing' && 'Syncing to Supabase...'}
                {syncStatus === 'offline' && 'Offline · queued to sync automatically'}
                {syncStatus === 'error' && 'Sync issue · saved safely on device'}
                {syncStatus === 'local' && 'Local mode · saved on this device'}
              </div>
            </div>
          </div>

          {userEmail && onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              aria-label="Sync now"
              className="pressable flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
            >
              <RefreshCw className={`h-4 w-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {pinEnabled ? (
            <>
              <button
                type="button"
                onClick={onLockNow}
                className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
              >
                <Lock className="h-3.5 w-3.5" /> Lock Now
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearPin();
                  setStatusMsg('4-digit PIN lock removed.');
                }}
                className="pressable min-h-[40px] rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700"
              >
                Disable PIN
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowPinForm((v) => !v)}
              className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-800"
            >
              <Lock className="h-3.5 w-3.5" /> Set 4-Digit App PIN
            </button>
          )}

          {userEmail && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-semibold text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          )}
        </div>

        {showPinForm && (
          <form onSubmit={handlePinSave} className="mt-3 flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              pattern="\d{4}"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Enter 4-digit PIN"
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              className="pressable min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white"
            >
              Save PIN
            </button>
          </form>
        )}
      </section>

      {/* Transactions Ledger */}
      <section className="frosted-card rounded-3xl p-4">
        <h2 className="text-sm font-semibold text-slate-950">Activity Ledger</h2>
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search food, groceries, income..."
            className="min-h-[44px] w-full rounded-2xl bg-slate-100 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['all', 'All'],
              ['needs', 'Needs 50%'],
              ['enjoyment', 'Enjoy 10%'],
              ['income', 'Income'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`pressable min-h-[36px] shrink-0 rounded-full px-3 text-xs font-semibold ${
                filter === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-3 divide-y divide-slate-100">
          {combinedItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No matching entries in this cycle.
            </p>
          ) : (
            combinedItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900">{item.title}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{item.subtitle}</span>
                    {item.kind === 'expense' && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleExpenseBucket(
                            item.id,
                            item.bucket === 'needs' ? 'enjoyment' : 'needs'
                          )
                        }
                        className={`pressable rounded-full px-2 py-0.5 font-semibold ${
                          item.bucket === 'needs'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {item.bucket === 'needs' ? 'Needs 50%' : 'Enjoy 10%'} ⇄
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      item.kind === 'income' ? 'text-emerald-700' : 'text-slate-950'
                    }`}
                  >
                    {item.kind === 'income' ? '+' : '-'}
                    <MoneyText amount={item.amount} privacyBlur={privacy} />
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete ${item.title}`}
                    onClick={() =>
                      item.kind === 'expense'
                        ? onDeleteExpense(item.id)
                        : onDeleteDeposit(item.id)
                    }
                    className="pressable flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Fixed Bills Manager (inside 50% Needs) */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">Fixed Bills (inside 50% Needs)</h2>
            <p className="text-xs text-slate-500">
              Total reserved upfront:{' '}
              <strong className="text-slate-800">
                <MoneyText amount={metrics.fixedBillsTotal} privacyBlur={privacy} />
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowBillForm((v) => !v)}
            className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add Bill
          </button>
        </div>

        {showBillForm && (
          <form onSubmit={handleAddBillSubmit} className="mb-3 grid grid-cols-4 gap-2">
            <input
              type="text"
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              placeholder="Rent / Wi-Fi"
              className="col-span-2 min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm"
            />
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={billAmount}
              onChange={(e) => setBillAmount(e.target.value)}
              placeholder="₹ Amount"
              className="min-h-[42px] rounded-xl border border-slate-200 px-2.5 text-sm"
            />
            <input
              type="number"
              min="1"
              max="31"
              value={billDueDay}
              onChange={(e) => setBillDueDay(e.target.value)}
              placeholder="Day"
              aria-label="Due day of month"
              className="min-h-[42px] rounded-xl border border-slate-200 px-2 text-center text-sm"
            />
            <button
              type="submit"
              className="pressable col-span-4 min-h-[42px] rounded-xl bg-blue-700 text-xs font-semibold text-white"
            >
              Save Fixed Bill
            </button>
          </form>
        )}

        {state.fixedBills.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-500">
            No fixed bills added yet. Add rent, Wi-Fi, or EMIs to reserve them from your 50% Needs.
          </p>
        ) : (
          <div className="space-y-2">
            {state.fixedBills.map((bill) => (
              <div
                key={bill.id}
                className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => onToggleBillPaid(bill.id)}
                  className="pressable flex min-h-[40px] flex-1 items-center gap-2.5 text-left"
                >
                  {bill.paidInCycle ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-400" />
                  )}
                  <div>
                    <div className="text-sm font-medium text-slate-900">{bill.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Due day {bill.dueDay} · {bill.paidInCycle ? 'Paid' : 'Reserved / Due'}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    <MoneyText amount={bill.amount} privacyBlur={privacy} />
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove bill ${bill.name}`}
                    onClick={() => onDeleteBill(bill.id)}
                    className="pressable flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Month-End Close & Sweep + Daily/Monthly History Archive */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-start gap-2.5">
          <Archive className="mt-0.5 h-5 w-5 text-slate-700" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-950">Close Cycle & Sweep Leftovers</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Unspent Needs + Enjoyment sweep into Emergency Shield (up to 3 mos) and then Investments. Past daily records stay saved in history.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3 text-xs">
              <div>
                <div className="text-slate-500">Sweep to Emergency</div>
                <div className="font-bold text-amber-800">
                  <MoneyText amount={metrics.sweepPreview.toEmergency} privacyBlur={privacy} />
                </div>
              </div>
              <div>
                <div className="text-slate-500">Sweep to Investments</div>
                <div className="font-bold text-emerald-700">
                  <MoneyText amount={metrics.sweepPreview.toInvestment} privacyBlur={privacy} />
                </div>
              </div>
            </div>

            {!confirmSweep ? (
              <button
                type="button"
                onClick={() => setConfirmSweep(true)}
                className="pressable mt-3 min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white"
              >
                Close {state.cycle.label} & Start Next Cycle
              </button>
            ) : (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCloseCycleSweep();
                    setConfirmSweep(false);
                    setStatusMsg('Cycle closed, leftovers swept, and daily history archived.');
                  }}
                  className="pressable min-h-[44px] flex-1 rounded-xl bg-emerald-700 text-xs font-semibold text-white"
                >
                  Confirm Sweep & Close
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSweep(false)}
                  className="pressable min-h-[44px] rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {state.closedCycles.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-2 text-xs font-semibold text-slate-700">
              Monthly & Daily History Archive ({state.closedCycles.length})
            </div>
            <div className="space-y-2">
              {state.closedCycles.map((rec) => {
                const isExpanded = expandedArchiveId === rec.id;
                const dailyExpenses = rec.archivedDetails?.expenses ?? [];
                const dailyDeposits = rec.archivedDetails?.deposits ?? [];
                return (
                  <div key={rec.id} className="rounded-2xl bg-slate-50 px-3 py-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setExpandedArchiveId(isExpanded ? null : rec.id)}
                      className="flex w-full items-center justify-between text-left"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{rec.label}</div>
                        <div className="text-slate-500">
                          {formatDateShort(rec.startDate)} – {formatDateShort(rec.endDate)} · Swept{' '}
                          <MoneyText
                            amount={rec.sweptToEmergency + rec.sweptToInvestment}
                            privacyBlur={privacy}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          <MoneyText amount={rec.totalIncome} privacyBlur={privacy} />
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-500" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="mt-2.5 space-y-1.5 border-t border-slate-200/70 pt-2">
                        <div className="text-[11px] font-medium text-slate-600">
                          {dailyDeposits.length} deposit(s) · {dailyExpenses.length} expense(s)
                        </div>
                        {dailyExpenses.slice(0, 12).map((exp) => (
                          <div key={exp.id} className="flex justify-between text-[11px] text-slate-700">
                            <span className="truncate pr-2">
                              {formatDateShort(exp.date)} · {exp.title} ({exp.bucket})
                            </span>
                            <span className="font-semibold">
                              -<MoneyText amount={exp.amount} privacyBlur={privacy} />
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Export, Backup & Demo Controls */}
      <section className="frosted-card rounded-3xl p-4">
        <h2 className="text-sm font-semibold text-slate-950">Backup & Exports</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Export anytime for Excel or restore across devices.
        </p>

        {statusMsg && (
          <div
            role="status"
            className="mt-2.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
          >
            {statusMsg}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
          >
            <Download className="h-4 w-4" /> JSON Backup
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
          >
            <Upload className="h-4 w-4" /> Restore JSON
          </button>
          <button
            type="button"
            onClick={() => {
              onLoadDemo();
              setStatusMsg('Sample freelance month loaded.');
            }}
            className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
          >
            <RotateCcw className="h-4 w-4" /> Sample Data
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={handleImportFile}
          className="hidden"
          aria-label="Restore JSON backup file"
        />

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="pressable mt-3 min-h-[40px] w-full rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50"
          >
            Reset All Data
          </button>
        ) : (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                onResetAll();
                setConfirmReset(false);
                setStatusMsg('Cleared ledger data.');
              }}
              className="pressable min-h-[42px] flex-1 rounded-xl bg-rose-600 text-xs font-semibold text-white"
            >
              Confirm Clear Everything
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="pressable min-h-[42px] rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
