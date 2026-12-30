import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Layers,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDateShort, round2 } from '../lib/format';
import {
  DashboardMetrics,
  FinanceState,
  IncomeDeposit,
  PaydayChecklistState,
} from '../types/finance';
import { MoneyText } from './MoneyText';

interface AllocateViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  onOpenAddIncome: () => void;
  onEditDeposit: (deposit: IncomeDeposit) => void;
  onOpenRuleControls: () => void;
  onToggleChecklistStep: (depositId: string, step: keyof PaydayChecklistState) => void;
  onToggleBridgeRepaid: (bridgeId: string) => void;
  onDeleteDeposit: (depositId: string) => void;
  onAddIncomeStream: (name: string) => void;
  onUpdateIncomeStream: (
    streamId: string,
    patch: { name?: string; color?: string; archived?: boolean }
  ) => void;
  onUpdateEmergencyConfig: (patch: {
    startingBalance?: number;
    monthlyNeedsBaseline?: number;
    targetMonths?: number;
  }) => void;
}

export const AllocateView: React.FC<AllocateViewProps> = ({
  state,
  metrics,
  onOpenAddIncome,
  onEditDeposit,
  onOpenRuleControls,
  onToggleChecklistStep,
  onToggleBridgeRepaid,
  onDeleteDeposit,
  onAddIncomeStream,
  onUpdateIncomeStream,
  onUpdateEmergencyConfig,
}) => {
  const privacy = state.settings.privacyBlur;
  const sortedDeposits = useMemo(
    () =>
      [...state.deposits].sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [state.deposits]
  );

  const [selectedDepositId, setSelectedDepositId] = useState<string | null>(
    sortedDeposits[0]?.id ?? null
  );
  const [expandAssetBreakdown, setExpandAssetBreakdown] = useState(true);
  const [newStreamName, setNewStreamName] = useState('');
  const [showAddStream, setShowAddStream] = useState(false);
  const [editingStreamId, setEditingStreamId] = useState<string | null>(null);
  const [editingStreamName, setEditingStreamName] = useState('');
  const [editingEmergency, setEditingEmergency] = useState(false);
  const [confirmDeleteDepositId, setConfirmDeleteDepositId] = useState<string | null>(null);

  const activeDeposit: IncomeDeposit | undefined =
    sortedDeposits.find((d) => d.id === selectedDepositId) ?? sortedDeposits[0];
  const activeAlloc = activeDeposit ? metrics.depositAllocations[activeDeposit.id] : undefined;

  const streamMap = useMemo(
    () => new Map(state.incomeStreams.map((s) => [s.id, s])),
    [state.incomeStreams]
  );

  // Per-deposit breakdown across the 5 investment assets
  const depositAssetBreakdown = useMemo(() => {
    if (!activeAlloc) return [];
    const totalSum = metrics.assetSplitSumPercent || 100;
    let allocatedSoFar = 0;
    return state.investmentAssets.map((asset, idx) => {
      const isLast = idx === state.investmentAssets.length - 1;
      const amt = isLast
        ? Math.max(0, round2(activeAlloc.investmentTotal - allocatedSoFar))
        : round2(activeAlloc.investmentTotal * (asset.percent / totalSum));
      allocatedSoFar = round2(allocatedSoFar + amt);
      return { asset, amount: amt };
    });
  }, [activeAlloc, state.investmentAssets, metrics.assetSplitSumPercent]);

  const handleAddStreamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStreamName.trim()) return;
    onAddIncomeStream(newStreamName.trim());
    setNewStreamName('');
    setShowAddStream(false);
  };

  return (
    <div className="space-y-4">
      {/* 3-Month Emergency Fund Shield */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-950">
                Emergency Shield ({state.emergency.targetMonths} Months Needs)
              </h2>
              <p className="text-xs text-slate-500">
                {metrics.isEmergencyFunded
                  ? '100% funded — 15% automatically overflows to Investments (40%)'
                  : '15% of each deposit routes here until 100% funded'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditingEmergency((v) => !v)}
            className="pressable min-h-[36px] rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700"
          >
            {editingEmergency ? 'Done' : 'Edit'}
          </button>
        </div>

        <div className="mt-3 flex items-baseline justify-between">
          <div className="display-balance text-2xl font-bold text-slate-950">
            <MoneyText amount={metrics.emergencyCurrentBalance} privacyBlur={privacy} />
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / <MoneyText amount={metrics.emergencyTarget} privacyBlur={privacy} />
            </span>
          </div>
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            {metrics.emergencyMonthsCovered} / {state.emergency.targetMonths} mos
          </span>
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-amber-100">
          <div
            className="h-full rounded-full bg-amber-600 transition-all duration-300"
            style={{ width: `${metrics.emergencyPercentComplete}%` }}
          />
        </div>

        {editingEmergency && (
          <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3">
            <div>
              <label htmlFor="emg-baseline-input" className="mb-1 block text-[11px] font-medium text-slate-600">
                Monthly Needs (₹)
              </label>
              <input
                id="emg-baseline-input"
                type="number"
                inputMode="decimal"
                min="0"
                value={state.emergency.monthlyNeedsBaseline}
                onChange={(e) =>
                  onUpdateEmergencyConfig({
                    monthlyNeedsBaseline: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="emg-starting-input" className="mb-1 block text-[11px] font-medium text-slate-600">
                Starting Bal (₹)
              </label>
              <input
                id="emg-starting-input"
                type="number"
                inputMode="decimal"
                min="0"
                value={state.emergency.startingBalance}
                onChange={(e) =>
                  onUpdateEmergencyConfig({
                    startingBalance: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="emg-months-input" className="mb-1 block text-[11px] font-medium text-slate-600">
                Target Months
              </label>
              <input
                id="emg-months-input"
                type="number"
                min="1"
                max="24"
                value={state.emergency.targetMonths}
                onChange={(e) =>
                  onUpdateEmergencyConfig({
                    targetMonths: Math.max(1, Math.min(24, Math.round(Number(e.target.value) || 1))),
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
              />
            </div>
          </div>
        )}
      </section>

      {/* Multi-Stream Income Summary */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">Income Streams</h2>
            <p className="text-xs text-slate-500">Tracked separately in this cycle</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddStream((v) => !v)}
              className="pressable min-h-[38px] rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700"
            >
              + Stream
            </button>
            <button
              type="button"
              onClick={onOpenAddIncome}
              className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Deposit
            </button>
          </div>
        </div>

        {showAddStream && (
          <form onSubmit={handleAddStreamSubmit} className="mb-3 flex gap-2">
            <input
              type="text"
              value={newStreamName}
              onChange={(e) => setNewStreamName(e.target.value)}
              placeholder="New stream (e.g. YouTube, Advisory)"
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              className="pressable min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white"
            >
              Add
            </button>
          </form>
        )}

        <div className="space-y-2.5">
          {metrics.streamSummaries.map(({ stream, totalAmount, depositCount, sharePercent }) => (
            <div key={stream.id} className="rounded-2xl bg-slate-50 p-3">
              {editingStreamId === stream.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (editingStreamName.trim()) {
                      onUpdateIncomeStream(stream.id, { name: editingStreamName.trim() });
                    }
                    setEditingStreamId(null);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={editingStreamName}
                    onChange={(e) => setEditingStreamName(e.target.value)}
                    aria-label="Stream name"
                    className="min-h-[36px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
                  />
                  <button
                    type="submit"
                    className="min-h-[36px] rounded-xl bg-slate-900 px-3 text-[11px] font-semibold text-white"
                  >
                    Save
                  </button>
                  {metrics.streamSummaries.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateIncomeStream(stream.id, { archived: true });
                        setEditingStreamId(null);
                      }}
                      className="min-h-[36px] rounded-xl bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-700"
                    >
                      Archive
                    </button>
                  )}
                </form>
              ) : (
                <div className="flex items-center justify-between text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: stream.color }}
                    />
                    <span className="truncate font-medium text-slate-900">{stream.name}</span>
                    <span className="text-[11px] text-slate-500">({depositCount})</span>
                    <button
                      type="button"
                      aria-label={`Edit stream ${stream.name}`}
                      onClick={() => {
                        setEditingStreamId(stream.id);
                        setEditingStreamName(stream.name);
                      }}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="font-semibold text-slate-950">
                    <MoneyText amount={totalAmount} privacyBlur={privacy} />
                  </div>
                </div>
              )}
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${sharePercent}%`, backgroundColor: stream.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive 4-Step Payday Allocation Stepper */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-950">
              4-Step Payday Allocation Checklist
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenRuleControls}
            className="pressable rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
          >
            Rule %
          </button>
        </div>

        {sortedDeposits.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 p-5 text-center">
            <p className="text-sm text-slate-600">
              Log an income deposit to generate your step-by-step transfer checklist.
            </p>
            <button
              type="button"
              onClick={onOpenAddIncome}
              className="pressable mt-3 min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white"
            >
              Log Income Deposit
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Deposit selector pills */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {sortedDeposits.map((dep) => {
                const isSelected = dep.id === activeDeposit?.id;
                const stream = streamMap.get(dep.streamId);
                const doneCount = Object.values(dep.checklistDone).filter(Boolean).length;
                return (
                  <button
                    key={dep.id}
                    type="button"
                    onClick={() => setSelectedDepositId(dep.id)}
                    className={`pressable shrink-0 rounded-2xl border px-3 py-2 text-left ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="text-[11px] opacity-80">
                      {formatDateShort(dep.date)} · {stream?.name ?? 'Income'}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-sm font-bold">
                      <MoneyText amount={dep.amount} privacyBlur={privacy} />
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {doneCount}/4
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {activeDeposit && activeAlloc && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <span>
                      {activeDeposit.note || streamMap.get(activeDeposit.streamId)?.name || 'Deposit'} ·{' '}
                      {formatDateShort(activeDeposit.date)}
                    </span>
                    {activeAlloc.isCustomSplit && (
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                        Custom Split
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onEditDeposit(activeDeposit)}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    {confirmDeleteDepositId === activeDeposit.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteDeposit(activeDeposit.id);
                            setConfirmDeleteDepositId(null);
                          }}
                          className="font-semibold text-rose-700 underline"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDepositId(null)}
                          className="text-slate-500"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDepositId(activeDeposit.id)}
                        className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* Step 0: Repay Credit Card / Borrowed Bridges First */}
                {metrics.pendingBridges.length > 0 && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-amber-950">
                      <span>Step 0 · Repay Credit Card / Bridge First</span>
                      <span>
                        <MoneyText amount={metrics.pendingBridgeTotal} privacyBlur={privacy} />
                      </span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {metrics.pendingBridges.map((bridge) => (
                        <div
                          key={bridge.id}
                          className="flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-medium text-slate-900">{bridge.label}</div>
                            <div className="text-[11px] text-amber-800">
                              Due {formatDateShort(bridge.dueDate)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleBridgeRepaid(bridge.id)}
                            className="pressable shrink-0 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Mark Repaid
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Step 1: 25% (+ Overflow) Investment */}
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3">
                  <button
                    type="button"
                    onClick={() => onToggleChecklistStep(activeDeposit.id, 'investment')}
                    className="pressable flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      {activeDeposit.checklistDone.investment ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                      ) : (
                        <Circle className="h-5 w-5 shrink-0 text-emerald-600/60" />
                      )}
                      <div>
                        <div className="text-sm font-semibold text-emerald-950">
                          Step 1 · Transfer to Investments
                        </div>
                        <div className="text-xs text-emerald-800">
                          {activeAlloc.emergencyOverflowToInvestment > 0
                            ? '25% base + Emergency overflow'
                            : '25% Pay Yourself First'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-bold text-emerald-900">
                      <MoneyText amount={activeAlloc.investmentTotal} privacyBlur={privacy} />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpandAssetBreakdown((v) => !v)}
                    className="mt-2 flex w-full items-center justify-between border-t border-emerald-200/60 pt-2 text-[11px] font-semibold text-emerald-800"
                  >
                    <span>Per-asset breakdown (5 buckets)</span>
                    {expandAssetBreakdown ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {expandAssetBreakdown && (
                    <div className="mt-2 space-y-1.5">
                      {depositAssetBreakdown.map(({ asset, amount }) => (
                        <div
                          key={asset.id}
                          className="flex items-center justify-between rounded-xl bg-white/80 px-2.5 py-1.5 text-xs"
                        >
                          <span className="text-slate-700">
                            {asset.shortName} ({asset.percent}%)
                          </span>
                          <span className="font-semibold text-slate-900">
                            <MoneyText amount={amount} privacyBlur={privacy} />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Step 2: 15% Emergency Fund */}
                <button
                  type="button"
                  onClick={() => onToggleChecklistStep(activeDeposit.id, 'emergency')}
                  className="pressable flex min-h-[54px] w-full items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/60 p-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {activeDeposit.checklistDone.emergency ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-amber-700" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-amber-600/60" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-amber-950">
                        Step 2 · Transfer to Emergency Shield
                      </div>
                      <div className="text-xs text-amber-800">
                        {activeAlloc.emergencyAllocated === 0
                          ? 'Shield 100% full — 15% redirected to Step 1'
                          : activeAlloc.emergencyFulfilledOnThisDeposit
                            ? 'Completes your 3-month shield goal!'
                            : '15% to liquid / HYSA safety account'}
                      </div>
                    </div>
                  </div>
                  <div className="font-bold text-amber-900">
                    <MoneyText amount={activeAlloc.emergencyAllocated} privacyBlur={privacy} />
                  </div>
                </button>

                {/* Step 3: 50% Needs */}
                <button
                  type="button"
                  onClick={() => onToggleChecklistStep(activeDeposit.id, 'needs')}
                  className="pressable flex min-h-[54px] w-full items-center justify-between gap-2 rounded-2xl border border-blue-200/80 bg-blue-50/60 p-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {activeDeposit.checklistDone.needs ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-blue-700" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-blue-600/60" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-blue-950">
                        Step 3 · Keep for Needs ({metrics.ruleConfig.needs}%)
                      </div>
                      <div className="text-xs text-blue-800">
                        Covers fixed bills, groceries, transit & essentials
                      </div>
                    </div>
                  </div>
                  <div className="font-bold text-blue-900">
                    <MoneyText amount={activeAlloc.needs} privacyBlur={privacy} />
                  </div>
                </button>

                {/* Step 4: 10% Enjoyment */}
                <button
                  type="button"
                  onClick={() => onToggleChecklistStep(activeDeposit.id, 'enjoyment')}
                  className="pressable flex min-h-[54px] w-full items-center justify-between gap-2 rounded-2xl border border-rose-200/80 bg-rose-50/60 p-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {activeDeposit.checklistDone.enjoyment ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-rose-700" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-rose-600/60" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-rose-950">
                        Step 4 · Unlock Enjoyment ({metrics.ruleConfig.enjoyment}%)
                      </div>
                      <div className="text-xs text-rose-800">
                        Guilt-free dining out, coffee, outings & treats
                      </div>
                    </div>
                  </div>
                  <div className="font-bold text-rose-900">
                    <MoneyText amount={activeAlloc.enjoyment} privacyBlur={privacy} />
                  </div>
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
