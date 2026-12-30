import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Cloud,
  CreditCard,
  Download,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { computeHistoryRollups, getCategoryMeta } from '../lib/calculator';
import { buildBackupJson, buildTransactionsCsv, parseImportedBackup } from '../lib/export';
import {
  addDaysISO,
  formatDateShort,
  formatDateWithWeekday,
  round2,
  toLocalDateISO,
} from '../lib/format';
import {
  BankAccountRecord,
  BridgeSource,
  CloudVerificationReport,
  DashboardMetrics,
  EntryStatus,
  ExpenseBucket,
  ExpenseEntry,
  FinanceState,
  FundingSource,
  IncomeDeposit,
  InvestmentEntry,
} from '../types/finance';
import { ParsedStatementItem } from '../lib/smsParser';
import { AccountsVaultPanel } from './AccountsVaultPanel';
import { CalendarTimelinePanel } from './CalendarTimelinePanel';
import { MoneyText } from './MoneyText';

interface LedgerViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  userEmail?: string | null;
  syncStatus: 'local' | 'synced' | 'syncing' | 'offline' | 'error';
  lastSyncError?: string | null;
  pinEnabled: boolean;
  onSyncNow?: () => void;
  onSignOut?: () => void;
  onSetPin: (pin: string) => Promise<void>;
  onClearPin: () => void;
  onLockNow: () => void;
  onToggleExpenseBucket: (expenseId: string, nextBucket: ExpenseBucket) => void;
  onEditExpense: (expense: ExpenseEntry) => void;
  onEditDeposit: (deposit: IncomeDeposit) => void;
  onEditInvestment: (entry: InvestmentEntry) => void;
  onDeleteInvestment: (entryId: string) => void;
  onConfirmPlannedExpense: (expenseId: string) => void;
  onDeleteExpense: (expenseId: string) => void;
  onDeleteDeposit: (depositId: string) => void;
  onAddBridge: (payload: {
    source: BridgeSource;
    label: string;
    amount: number;
    borrowedDate: string;
    dueDate: string;
  }) => void;
  onUpdateBridge: (
    bridgeId: string,
    payload: {
      source: BridgeSource;
      label: string;
      amount: number;
      borrowedDate: string;
      dueDate: string;
    }
  ) => void;
  onToggleBridgeRepaid: (bridgeId: string) => void;
  onDeleteBridge: (bridgeId: string) => void;
  onAddFixedBill: (payload: { name: string; amount: number; dueDay: number }) => void;
  onUpdateFixedBill: (
    billId: string,
    payload: { name: string; amount: number; dueDay: number }
  ) => void;
  onToggleBillPaid: (billId: string) => void;
  onDeleteBill: (billId: string) => void;
  onCloseCycleSweep: () => void;
  onImportState: (next: FinanceState) => void;
  onAddAccount: (payload: Omit<BankAccountRecord, 'id' | 'createdAt' | 'archived'>) => void;
  onUpdateAccount: (id: string, patch: Partial<BankAccountRecord>) => void;
  onDeleteAccount: (id: string) => void;
  onImportParsedItem: (item: ParsedStatementItem) => void;
  onVerifyCloud?: () => Promise<CloudVerificationReport | null>;
  onLoadDemo: () => void;
  onResetAll: () => void;
}

type FilterTab =
  | 'all'
  | 'needs'
  | 'enjoyment'
  | 'planned'
  | 'credit_card'
  | 'untracked'
  | 'income'
  | 'invest';

export const LedgerView: React.FC<LedgerViewProps> = ({
  state,
  metrics,
  userEmail,
  syncStatus,
  lastSyncError,
  pinEnabled,
  onSyncNow,
  onSignOut,
  onSetPin,
  onClearPin,
  onLockNow,
  onToggleExpenseBucket,
  onEditExpense,
  onEditDeposit,
  onEditInvestment,
  onDeleteInvestment,
  onConfirmPlannedExpense,
  onDeleteExpense,
  onDeleteDeposit,
  onAddBridge,
  onUpdateBridge,
  onToggleBridgeRepaid,
  onDeleteBridge,
  onAddFixedBill,
  onUpdateFixedBill,
  onToggleBillPaid,
  onDeleteBill,
  onCloseCycleSweep,
  onImportState,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onImportParsedItem,
  onVerifyCloud,
  onLoadDemo,
  onResetAll,
}) => {
  const privacy = state.settings.privacyBlur;
  const [ledgerTab, setLedgerTab] = useState<'activity' | 'calendar' | 'vault'>('activity');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [showBillForm, setShowBillForm] = useState(false);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDay, setBillDueDay] = useState('5');

  // Bridge / Credit Card form (add + edit)
  const [showBridgeForm, setShowBridgeForm] = useState(false);
  const [editingBridgeId, setEditingBridgeId] = useState<string | null>(null);
  const [bridgeSource, setBridgeSource] = useState<BridgeSource>('credit_card');
  const [bridgeLabel, setBridgeLabel] = useState('');
  const [bridgeAmount, setBridgeAmount] = useState('');
  const [bridgeBorrowedDate, setBridgeBorrowedDate] = useState(() => toLocalDateISO());
  const [bridgeDueDate, setBridgeDueDate] = useState(() => addDaysISO(toLocalDateISO(), 30));

  const [confirmSweep, setConfirmSweep] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [expandedArchiveId, setExpandedArchiveId] = useState<string | null>(null);
  const [historyMode, setHistoryMode] = useState<'month' | 'year'>('month');
  const [pinInput, setPinInput] = useState('');
  const [showPinForm, setShowPinForm] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const streamMap = useMemo(
    () => new Map(state.incomeStreams.map((s) => [s.id, s.name])),
    [state.incomeStreams]
  );

  const expenseById = useMemo(
    () => new Map(state.expenses.map((e) => [e.id, e])),
    [state.expenses]
  );
  const depositById = useMemo(
    () => new Map(state.deposits.map((d) => [d.id, d])),
    [state.deposits]
  );
  const investmentById = useMemo(
    () => new Map((state.investmentEntries ?? []).map((i) => [i.id, i])),
    [state.investmentEntries]
  );

  const historyRollups = useMemo(() => computeHistoryRollups(state), [state]);

  // Build grouped day-by-day items with clear dates & daily spent totals
  const groupedDays = useMemo(() => {
    const q = query.trim().toLowerCase();
    type LedgerItem =
      | {
          kind: 'expense';
          id: string;
          date: string;
          createdAt: string;
          title: string;
          subtitle: string;
          amount: number;
          bucket: ExpenseBucket;
          entryStatus: EntryStatus;
          fundingSource: FundingSource;
          creditDueDate?: string;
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
      | {
          kind: 'investment';
          id: string;
          date: string;
          createdAt: string;
          title: string;
          subtitle: string;
          amount: number;
        };

    const list: LedgerItem[] = [];

    if (filter !== 'income' && filter !== 'invest') {
      for (const exp of state.expenses) {
        const status = exp.entryStatus ?? 'spent';
        const funding = exp.fundingSource ?? 'bank';
        if (filter === 'needs' && exp.bucket !== 'needs') continue;
        if (filter === 'enjoyment' && exp.bucket !== 'enjoyment') continue;
        if (filter === 'planned' && status !== 'planned') continue;
        if (
          filter === 'credit_card' &&
          funding !== 'credit_card' &&
          funding !== 'emergency_bridge'
        )
          continue;
        if (filter === 'untracked' && exp.categoryId !== 'untracked') continue;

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
          subtitle: catLabel,
          amount: exp.amount,
          bucket: exp.bucket,
          entryStatus: status,
          fundingSource: funding,
          creditDueDate: exp.creditDueDate,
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
          subtitle: dep.customSplit ? 'Custom Split Deposit' : 'Auto Split Deposit',
          amount: dep.amount,
        });
      }
    }

    if (filter === 'all' || filter === 'invest') {
      for (const inv of state.investmentEntries ?? []) {
        const fullTitle = inv.note
          ? `${inv.assetNameSnapshot} — ${inv.note}`
          : inv.assetNameSnapshot;
        if (q && !fullTitle.toLowerCase().includes(q)) continue;
        list.push({
          kind: 'investment',
          id: inv.id,
          date: inv.date,
          createdAt: inv.createdAt,
          title: fullTitle,
          subtitle:
            inv.fundingSource === 'external'
              ? 'Investment · Extra Cash'
              : `Investment · ${inv.fundingSource.replace('_', ' ')}`,
          amount: inv.amount,
        });
      }
    }

    list.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    });

    const groups = new Map<string, { date: string; daySpent: number; items: LedgerItem[] }>();
    for (const item of list) {
      const existing = groups.get(item.date) ?? { date: item.date, daySpent: 0, items: [] };
      existing.items.push(item);
      if (item.kind === 'expense' && item.entryStatus === 'spent') {
        existing.daySpent = round2(existing.daySpent + item.amount);
      }
      groups.set(item.date, existing);
    }

    return Array.from(groups.values());
  }, [state.expenses, state.deposits, filter, query, streamMap]);

  const handleAddBillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(billAmount);
    if (!billName.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const payload = {
      name: billName.trim(),
      amount: round2(amt),
      dueDay: Math.max(1, Math.min(31, Number(billDueDay) || 1)),
    };
    if (editingBillId) {
      onUpdateFixedBill(editingBillId, payload);
    } else {
      onAddFixedBill(payload);
    }
    setBillName('');
    setBillAmount('');
    setEditingBillId(null);
    setShowBillForm(false);
  };

  const handleAddBridgeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(bridgeAmount);
    if (!bridgeLabel.trim() || !Number.isFinite(amt) || amt <= 0 || !bridgeDueDate) return;
    const payload = {
      source: bridgeSource,
      label: bridgeLabel.trim(),
      amount: round2(amt),
      borrowedDate: bridgeBorrowedDate || metrics.todayDate,
      dueDate: bridgeDueDate,
    };
    if (editingBridgeId) {
      onUpdateBridge(editingBridgeId, payload);
    } else {
      onAddBridge(payload);
    }
    setBridgeLabel('');
    setBridgeAmount('');
    setEditingBridgeId(null);
    setShowBridgeForm(false);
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
      {/* Segmented Switcher: Activity | Calendar & Forecast | Accounts & Vault */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white/90 p-1 ring-1 ring-slate-900/5">
        {(
          [
            ['activity', 'Activity'],
            ['calendar', 'Calendar'],
            ['vault', 'Banks & Vault'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setLedgerTab(key)}
            className={`pressable min-h-[36px] rounded-xl text-[11px] font-semibold ${
              ledgerTab === key ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {ledgerTab === 'calendar' && (
        <CalendarTimelinePanel state={state} todayStr={metrics.todayDate} privacy={privacy} />
      )}

      {ledgerTab === 'vault' && (
        <AccountsVaultPanel
          state={state}
          privacy={privacy}
          userEmail={userEmail}
          pinEnabled={pinEnabled}
          onAddAccount={onAddAccount}
          onUpdateAccount={onUpdateAccount}
          onDeleteAccount={onDeleteAccount}
          onImportParsedItem={onImportParsedItem}
          onVerifyCloud={onVerifyCloud}
        />
      )}

      {ledgerTab === 'activity' && (
      <>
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

        {syncStatus === 'error' && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
            <span className="truncate">
              Sync error: {lastSyncError || 'Could not reach Supabase — saved locally.'}
            </span>
            {onSyncNow && (
              <button
                type="button"
                onClick={onSyncNow}
                className="shrink-0 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                Retry Sync
              </button>
            )}
          </div>
        )}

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

      {/* Credit Card & Borrowed Bridges Tracker */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-950">
              <CreditCard className="h-4 w-4 text-amber-700" />
              Credit Card & Bridge Repayments
            </h2>
            <p className="text-xs text-slate-500">
              Keeps bank balance at ₹0 while tracking exact due dates
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingBridgeId(null);
              setBridgeLabel('');
              setBridgeAmount('');
              setBridgeBorrowedDate(metrics.todayDate);
              setBridgeDueDate(addDaysISO(metrics.todayDate, 30));
              setShowBridgeForm((v) => !v);
            }}
            className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-amber-700 px-3 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        {showBridgeForm && (
          <form onSubmit={handleAddBridgeSubmit} className="mb-3 space-y-2 rounded-2xl bg-slate-50 p-3">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['credit_card', 'Credit Card'],
                  ['emergency_shield', 'Emergency'],
                  ['iou', 'IOU / Friend'],
                ] as const
              ).map(([src, label]) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setBridgeSource(src)}
                  className={`min-h-[36px] rounded-xl text-xs font-semibold ${
                    bridgeSource === src
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={bridgeLabel}
                onChange={(e) => setBridgeLabel(e.target.value)}
                placeholder="HDFC Card / Grocery"
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
              />
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={bridgeAmount}
                onChange={(e) => setBridgeAmount(e.target.value)}
                placeholder="₹ Amount"
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="manual-bridge-borrowed" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                  Borrowed Date
                </label>
                <input
                  id="manual-bridge-borrowed"
                  type="date"
                  value={bridgeBorrowedDate}
                  onChange={(e) => setBridgeBorrowedDate(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="manual-bridge-due" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                  Repayment Date
                </label>
                <input
                  id="manual-bridge-due"
                  type="date"
                  value={bridgeDueDate}
                  onChange={(e) => setBridgeDueDate(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              className="pressable min-h-[42px] w-full rounded-xl bg-amber-800 text-xs font-semibold text-white"
            >
              {editingBridgeId ? 'Update Repayment Reminder' : 'Save Repayment Reminder'}
            </button>
          </form>
        )}

        {(state.bridges ?? []).length === 0 ? (
          <p className="rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-500">
            No pending credit card or borrowed bridge items.
          </p>
        ) : (
          <div className="space-y-2">
            {(state.bridges ?? []).map((bridge) => (
              <div
                key={bridge.id}
                className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs ${
                  bridge.repaid ? 'bg-slate-50 opacity-70' : 'bg-amber-50/70 ring-1 ring-amber-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleBridgeRepaid(bridge.id)}
                  className="pressable flex min-h-[40px] flex-1 items-center gap-2.5 text-left"
                >
                  {bridge.repaid ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  ) : (
                    <Circle className="h-4 w-4 text-amber-700" />
                  )}
                  <div>
                    <div className={`font-semibold text-slate-900 ${bridge.repaid ? 'line-through' : ''}`}>
                      {bridge.label}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Due {formatDateWithWeekday(bridge.dueDate)} ·{' '}
                      {bridge.repaid ? 'Repaid ✓' : 'Pending'}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1">
                  <span className="font-bold text-slate-950">
                    <MoneyText amount={bridge.amount} privacyBlur={privacy} />
                  </span>
                  <button
                    type="button"
                    aria-label={`Edit bridge ${bridge.label}`}
                    onClick={() => {
                      setEditingBridgeId(bridge.id);
                      setBridgeSource(bridge.source);
                      setBridgeLabel(bridge.label);
                      setBridgeAmount(String(bridge.amount));
                      setBridgeBorrowedDate(bridge.borrowedDate);
                      setBridgeDueDate(bridge.dueDate);
                      setShowBridgeForm(true);
                    }}
                    className="pressable flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${bridge.label}`}
                    onClick={() => onDeleteBridge(bridge.id)}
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

      {/* Day-by-Day Transactions Ledger */}
      <section className="frosted-card rounded-3xl p-4">
        <h2 className="text-sm font-semibold text-slate-950">Activity Ledger (By Day)</h2>
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search food, groceries, credit card, untracked..."
            className="min-h-[44px] w-full rounded-2xl bg-slate-100 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['all', 'All'],
              ['needs', 'Needs 50%'],
              ['enjoyment', 'Enjoy 10%'],
              ['planned', 'Planned'],
              ['credit_card', 'Card / Bridge'],
              ['untracked', 'Untracked'],
              ['income', 'Income'],
              ['invest', 'Invest'],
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

        <div className="mt-3 space-y-3">
          {groupedDays.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No matching entries in this cycle.
            </p>
          ) : (
            groupedDays.map((group) => (
              <div key={group.date} className="rounded-2xl bg-slate-50/80 p-3">
                <div className="mb-1.5 flex items-center justify-between border-b border-slate-200/70 pb-1.5 text-xs">
                  <span className="font-semibold text-slate-800">
                    {formatDateWithWeekday(group.date)}
                    {group.date === metrics.todayDate
                      ? ' (Today)'
                      : group.date === metrics.yesterdayDate
                        ? ' (Yesterday)'
                        : group.date === metrics.tomorrowDate
                          ? ' (Tomorrow)'
                          : ''}
                  </span>
                  {group.daySpent > 0 && (
                    <span className="tabular-nums font-semibold text-slate-600">
                      Spent: <MoneyText amount={group.daySpent} privacyBlur={privacy} />
                    </span>
                  )}
                </div>

                <div className="divide-y divide-slate-200/60">
                  {group.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-slate-900">
                            {item.title}
                          </span>
                          {item.kind === 'expense' && item.entryStatus === 'planned' && (
                            <span className="shrink-0 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">
                              Planned
                            </span>
                          )}
                          {item.kind === 'expense' && item.fundingSource === 'credit_card' && (
                            <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              Card
                            </span>
                          )}
                          {item.kind === 'expense' && item.fundingSource === 'emergency_bridge' && (
                            <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              Emg. Bridge
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span>{item.subtitle}</span>
                          {item.kind === 'expense' && (
                            <>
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
                              {item.entryStatus === 'planned' && (
                                <button
                                  type="button"
                                  onClick={() => onConfirmPlannedExpense(item.id)}
                                  className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800"
                                >
                                  Confirm Paid
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-sm font-semibold ${
                            item.kind === 'income'
                              ? 'text-emerald-700'
                              : item.kind === 'investment'
                                ? 'text-blue-700'
                                : 'text-slate-950'
                          }`}
                        >
                          {item.kind === 'income'
                            ? '+'
                            : item.kind === 'investment'
                              ? ''
                              : item.entryStatus === 'planned'
                                ? ''
                                : '-'}
                          <MoneyText amount={item.amount} privacyBlur={privacy} />
                        </span>
                        <button
                          type="button"
                          aria-label={`Edit ${item.title}`}
                          onClick={() => {
                            if (item.kind === 'expense') {
                              const found = expenseById.get(item.id);
                              if (found) onEditExpense(found);
                            } else if (item.kind === 'income') {
                              const found = depositById.get(item.id);
                              if (found) onEditDeposit(found);
                            } else {
                              const found = investmentById.get(item.id);
                              if (found) onEditInvestment(found);
                            }
                          }}
                          className="pressable flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${item.title}`}
                          onClick={() =>
                            item.kind === 'expense'
                              ? onDeleteExpense(item.id)
                              : item.kind === 'income'
                                ? onDeleteDeposit(item.id)
                                : onDeleteInvestment(item.id)
                          }
                          className="pressable flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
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
            onClick={() => {
              setEditingBillId(null);
              setBillName('');
              setBillAmount('');
              setBillDueDay('5');
              setShowBillForm((v) => !v);
            }}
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
              {editingBillId ? 'Update Fixed Bill' : 'Save Fixed Bill'}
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
                <div className="flex items-center gap-1">
                  <span className="text-sm font-semibold text-slate-900">
                    <MoneyText amount={bill.amount} privacyBlur={privacy} />
                  </span>
                  <button
                    type="button"
                    aria-label={`Edit bill ${bill.name}`}
                    onClick={() => {
                      setEditingBillId(bill.id);
                      setBillName(bill.name);
                      setBillAmount(String(bill.amount));
                      setBillDueDay(String(bill.dueDay));
                      setShowBillForm(true);
                    }}
                    className="pressable flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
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

      {/* Yearly & Monthly History Rollup */}
      {(historyRollups.byMonth.length > 0 || historyRollups.byYear.length > 0) && (
        <section className="frosted-card rounded-3xl p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-950">Yearly & Monthly History</h2>
              <p className="text-xs text-slate-500">
                Active cycle + archived months combined
              </p>
            </div>
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setHistoryMode('month')}
                className={`rounded-lg px-2.5 py-1 ${
                  historyMode === 'month' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                }`}
              >
                By Month
              </button>
              <button
                type="button"
                onClick={() => setHistoryMode('year')}
                className={`rounded-lg px-2.5 py-1 ${
                  historyMode === 'year' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                }`}
              >
                By Year
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {(historyMode === 'month' ? historyRollups.byMonth : historyRollups.byYear).map(
              (row) => (
                <div key={row.periodKey} className="rounded-2xl bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span>{row.label}</span>
                    <span className="tabular-nums text-emerald-700">
                      +<MoneyText amount={row.income} privacyBlur={privacy} />
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    <div className="flex justify-between">
                      <span>Spent</span>
                      <span className="tabular-nums font-semibold text-slate-900">
                        <MoneyText amount={row.spent} privacyBlur={privacy} />
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Needs</span>
                      <span className="tabular-nums font-medium text-blue-700">
                        <MoneyText amount={row.spentNeeds} privacyBlur={privacy} />
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Enjoy</span>
                      <span className="tabular-nums font-medium text-rose-700">
                        <MoneyText amount={row.spentEnjoyment} privacyBlur={privacy} />
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Untracked</span>
                      <span className="tabular-nums font-medium text-amber-800">
                        <MoneyText amount={row.untracked} privacyBlur={privacy} />
                      </span>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </section>
      )}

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
                const dailyInvestments = rec.archivedDetails?.investmentEntries ?? [];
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
                          {dailyInvestments.length > 0 ? ` · ${dailyInvestments.length} investment(s)` : ''}
                        </div>
                        {dailyDeposits.length > 0 && (
                          <div className="space-y-1 pt-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                              Deposits
                            </div>
                            {[...dailyDeposits]
                              .sort((a, b) => b.date.localeCompare(a.date))
                              .map((dep) => (
                                <div key={dep.id} className="flex justify-between text-[11px] text-emerald-800">
                                  <span className="truncate pr-2">
                                    {formatDateShort(dep.date)} ·{' '}
                                    {streamMap.get(dep.streamId) ?? 'Income'}
                                    {dep.note ? ` — ${dep.note}` : ''}
                                  </span>
                                  <span className="tabular-nums font-semibold">
                                    +<MoneyText amount={dep.amount} privacyBlur={privacy} />
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                        {dailyExpenses.length > 0 && (
                          <div className="space-y-1 pt-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Expenses
                            </div>
                            {[...dailyExpenses]
                              .sort((a, b) => b.date.localeCompare(a.date))
                              .map((exp) => (
                                <div key={exp.id} className="flex justify-between text-[11px] text-slate-700">
                                  <span className="truncate pr-2">
                                    {formatDateShort(exp.date)} · {exp.title} ({exp.bucket})
                                  </span>
                                  <span className="tabular-nums font-semibold">
                                    -<MoneyText amount={exp.amount} privacyBlur={privacy} />
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                        {dailyInvestments.length > 0 && (
                          <div className="space-y-1 pt-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                              Investments
                            </div>
                            {[...dailyInvestments]
                              .sort((a, b) => b.date.localeCompare(a.date))
                              .map((inv) => (
                                <div key={inv.id} className="flex justify-between text-[11px] text-blue-800">
                                  <span className="truncate pr-2">
                                    {formatDateShort(inv.date)} · {inv.assetNameSnapshot}
                                    {inv.note ? ` — ${inv.note}` : ''}
                                  </span>
                                  <span className="tabular-nums font-semibold">
                                    <MoneyText amount={inv.amount} privacyBlur={privacy} />
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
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
      </>
      )}
    </div>
  );
};
