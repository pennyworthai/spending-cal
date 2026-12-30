import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Landmark, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_RULE_CONFIG, ZERO_BUCKET_AMOUNTS } from '../lib/calculator';
import { formatINR, round2 } from '../lib/format';
import {
  AllocationRuleConfig,
  BankBalanceAnchor,
  BucketAmounts,
  BucketKey,
  DashboardMetrics,
} from '../types/finance';

interface BucketControlSheetProps {
  open: boolean;
  initialTab?: 'bank' | 'rule' | 'transfer';
  onClose: () => void;
  metrics: DashboardMetrics;
  bankBalanceAnchor?: BankBalanceAnchor | null;
  onSaveBankAnchor: (anchor: BankBalanceAnchor | null) => void;
  onSaveRuleConfig: (rule: AllocationRuleConfig) => void;
  onSaveBucketAdjustments: (adjustments: BucketAmounts) => void;
  onTransferBetweenBuckets: (
    from: BucketKey | 'external',
    to: BucketKey,
    amount: number
  ) => void;
}

const BUCKET_LABELS: Record<BucketKey | 'external', string> = {
  needs: 'Needs',
  investment: 'Investment',
  emergency: 'Emergency',
  enjoyment: 'Enjoyment',
  external: 'Extra Cash',
};

export const BucketControlSheet: React.FC<BucketControlSheetProps> = ({
  open,
  initialTab = 'bank',
  onClose,
  metrics,
  bankBalanceAnchor,
  onSaveBankAnchor,
  onSaveRuleConfig,
  onSaveBucketAdjustments,
  onTransferBetweenBuckets,
}) => {
  const [tab, setTab] = useState<'bank' | 'rule' | 'transfer'>(initialTab);
  const [bankInput, setBankInput] = useState('');

  // Target bucket pool inputs (final allocated amount per bucket)
  const [targetNeeds, setTargetNeeds] = useState('');
  const [targetInvest, setTargetInvest] = useState('');
  const [targetEmergency, setTargetEmergency] = useState('');
  const [targetEnjoy, setTargetEnjoy] = useState('');

  // Custom Rule %
  const [needsPct, setNeedsPct] = useState('');
  const [investPct, setInvestPct] = useState('');
  const [emgPct, setEmgPct] = useState('');
  const [enjoyPct, setEnjoyPct] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Quick Transfer
  const [fromBucket, setFromBucket] = useState<BucketKey | 'external'>('needs');
  const [toBucket, setToBucket] = useState<BucketKey>('investment');
  const [transferAmt, setTransferAmt] = useState('');
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setTab(initialTab);
    setFeedback(null);
    setBankInput(
      bankBalanceAnchor && Number.isFinite(bankBalanceAnchor.amount)
        ? String(bankBalanceAnchor.amount)
        : ''
    );
    setTargetNeeds(String(metrics.allocatedNeeds));
    setTargetInvest(String(metrics.allocatedInvestmentTotal));
    setTargetEmergency(String(metrics.allocatedEmergency));
    setTargetEnjoy(String(metrics.allocatedEnjoyment));
    setNeedsPct(String(metrics.ruleConfig.needs));
    setInvestPct(String(metrics.ruleConfig.investment));
    setEmgPct(String(metrics.ruleConfig.emergency));
    setEnjoyPct(String(metrics.ruleConfig.enjoyment));
    setTransferAmt('');
  }, [
    open,
    initialTab,
    bankBalanceAnchor,
    metrics.allocatedNeeds,
    metrics.allocatedInvestmentTotal,
    metrics.allocatedEmergency,
    metrics.allocatedEnjoyment,
    metrics.ruleConfig,
  ]);

  if (!open) return null;

  const pctSum = round2(
    (Number(needsPct) || 0) +
      (Number(investPct) || 0) +
      (Number(emgPct) || 0) +
      (Number(enjoyPct) || 0)
  );
  const pctValid =
    Math.abs(pctSum - 100) <= 0.05 &&
    Number(needsPct) >= 0 &&
    Number(investPct) >= 0 &&
    Number(emgPct) >= 0 &&
    Number(enjoyPct) >= 0;

  const hasManualAdjustments =
    metrics.bucketAdjustments.needs !== 0 ||
    metrics.bucketAdjustments.investment !== 0 ||
    metrics.bucketAdjustments.emergency !== 0 ||
    metrics.bucketAdjustments.enjoyment !== 0;

  const handleSaveBank = (e: React.FormEvent) => {
    e.preventDefault();
    const val = bankInput.trim();
    if (!val) {
      onSaveBankAnchor(null);
      setFeedback('Cleared actual bank balance check.');
      return;
    }
    const parsed = Number(val);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setFeedback('Enter a valid non-negative bank balance.');
      return;
    }
    onSaveBankAnchor({ amount: round2(parsed), updatedAt: new Date().toISOString() });
    setFeedback('Actual bank balance saved.');
  };

  const handleSaveManualTargets = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(targetNeeds);
    const inv = Number(targetInvest);
    const emg = Number(targetEmergency);
    const enj = Number(targetEnjoy);
    if (![n, inv, emg, enj].every((x) => Number.isFinite(x) && x >= 0)) {
      setFeedback('Bucket amounts must be zero or positive numbers.');
      return;
    }
    onSaveBucketAdjustments({
      needs: round2(n - metrics.autoAllocatedNeeds),
      investment: round2(inv - metrics.autoAllocatedInvestmentTotal),
      emergency: round2(emg - metrics.autoAllocatedEmergency),
      enjoyment: round2(enj - metrics.autoAllocatedEnjoyment),
    });
    setFeedback('Manual bucket allocations updated.');
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pctValid) {
      setFeedback(`Percentages must total 100% (currently ${pctSum}%).`);
      return;
    }
    onSaveRuleConfig({
      needs: round2(Number(needsPct)),
      investment: round2(Number(investPct)),
      emergency: round2(Number(emgPct)),
      enjoyment: round2(Number(enjoyPct)),
    });
    setFeedback('Default split rule saved.');
  };

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(transferAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback('Enter a transfer amount greater than ₹0.');
      return;
    }
    if (fromBucket === toBucket) {
      setFeedback('Choose two different buckets.');
      return;
    }
    onTransferBetweenBuckets(fromBucket, toBucket, round2(amt));
    setTransferAmt('');
    setFeedback(
      `Moved ${formatINR(amt)} from ${BUCKET_LABELS[fromBucket]} to ${BUCKET_LABELS[toBucket]}.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manual bank and bucket controls"
    >
      <div
        className="sheet-enter safe-bottom max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white px-4 pt-3 pb-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />

        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-950">Bank &amp; Manual Allocations</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bank and bucket controls"
            className="pressable flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab('bank');
              setFeedback(null);
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl ${
              tab === 'bank' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Landmark className="h-3.5 w-3.5" /> Bank
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('rule');
              setFeedback(null);
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl ${
              tab === 'rule' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Rule %
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('transfer');
              setFeedback(null);
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl ${
              tab === 'transfer' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
          >
            {feedback}
          </div>
        )}

        {tab === 'bank' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveBank} className="space-y-2 rounded-2xl bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="actual-bank-input" className="font-semibold text-slate-900">
                  Actual Bank Account Balance (₹)
                </label>
                <span className="text-[11px] text-slate-500">
                  Expected: {formatINR(metrics.expectedBankCash)}
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  id="actual-bank-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={bankInput}
                  onChange={(e) => setBankInput(e.target.value)}
                  placeholder="Enter current bank balance"
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold"
                />
                <button
                  type="submit"
                  className="pressable min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white"
                >
                  Save
                </button>
              </div>
              {metrics.bankCashDiff !== null && (
                <div
                  className={`rounded-xl px-2.5 py-1.5 text-[11px] font-medium ${
                    Math.abs(metrics.bankCashDiff) < 1
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-900'
                  }`}
                >
                  {Math.abs(metrics.bankCashDiff) < 1
                    ? 'Matches your allocated pools cleanly.'
                    : metrics.bankCashDiff > 0
                      ? `Bank has +${formatINR(metrics.bankCashDiff)} extra unallocated cash.`
                      : `Bank is ${formatINR(Math.abs(metrics.bankCashDiff))} below expected allocations.`}
                </div>
              )}
            </form>

            <form onSubmit={handleSaveManualTargets} className="space-y-2.5 rounded-2xl border border-slate-200/80 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Manual Bucket Pools (This Cycle)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Edit any bucket pool directly; auto-split remains preserved underneath.
                  </p>
                </div>
                {hasManualAdjustments && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveBucketAdjustments({ ...ZERO_BUCKET_AMOUNTS });
                      setTargetNeeds(String(metrics.autoAllocatedNeeds));
                      setTargetInvest(String(metrics.autoAllocatedInvestmentTotal));
                      setTargetEmergency(String(metrics.autoAllocatedEmergency));
                      setTargetEnjoy(String(metrics.autoAllocatedEnjoyment));
                      setFeedback('Reset manual bucket adjustments to auto-split.');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="manual-pool-needs" className="mb-1 block text-[11px] font-medium text-blue-800">
                    Needs (Auto {formatINR(metrics.autoAllocatedNeeds)})
                  </label>
                  <input
                    id="manual-pool-needs"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={targetNeeds}
                    onChange={(e) => setTargetNeeds(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="manual-pool-invest" className="mb-1 block text-[11px] font-medium text-emerald-800">
                    Invest (Auto {formatINR(metrics.autoAllocatedInvestmentTotal)})
                  </label>
                  <input
                    id="manual-pool-invest"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={targetInvest}
                    onChange={(e) => setTargetInvest(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="manual-pool-emg" className="mb-1 block text-[11px] font-medium text-amber-800">
                    Emergency (Auto {formatINR(metrics.autoAllocatedEmergency)})
                  </label>
                  <input
                    id="manual-pool-emg"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={targetEmergency}
                    onChange={(e) => setTargetEmergency(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="manual-pool-enjoy" className="mb-1 block text-[11px] font-medium text-rose-800">
                    Enjoy (Auto {formatINR(metrics.autoAllocatedEnjoyment)})
                  </label>
                  <input
                    id="manual-pool-enjoy"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={targetEnjoy}
                    onChange={(e) => setTargetEnjoy(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="pressable min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white"
              >
                Save Manual Bucket Pools
              </button>
            </form>
          </div>
        )}

        {tab === 'rule' && (
          <form onSubmit={handleSaveRule} className="space-y-3 rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-600">
                Customize your default auto-split ratios (must sum to 100%).
              </p>
              <button
                type="button"
                onClick={() => {
                  setNeedsPct(String(DEFAULT_RULE_CONFIG.needs));
                  setInvestPct(String(DEFAULT_RULE_CONFIG.investment));
                  setEmgPct(String(DEFAULT_RULE_CONFIG.emergency));
                  setEnjoyPct(String(DEFAULT_RULE_CONFIG.enjoyment));
                }}
                className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200"
              >
                Reset 50/25/15/10
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="rule-needs" className="mb-1 block text-[11px] font-medium text-blue-800">
                  Needs (%)
                </label>
                <input
                  id="rule-needs"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={needsPct}
                  onChange={(e) => setNeedsPct(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-semibold"
                />
              </div>
              <div>
                <label htmlFor="rule-invest" className="mb-1 block text-[11px] font-medium text-emerald-800">
                  Investment (%)
                </label>
                <input
                  id="rule-invest"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={investPct}
                  onChange={(e) => setInvestPct(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-semibold"
                />
              </div>
              <div>
                <label htmlFor="rule-emg" className="mb-1 block text-[11px] font-medium text-amber-800">
                  Emergency (%)
                </label>
                <input
                  id="rule-emg"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={emgPct}
                  onChange={(e) => setEmgPct(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-semibold"
                />
              </div>
              <div>
                <label htmlFor="rule-enjoy" className="mb-1 block text-[11px] font-medium text-rose-800">
                  Enjoyment (%)
                </label>
                <input
                  id="rule-enjoy"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={enjoyPct}
                  onChange={(e) => setEnjoyPct(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-semibold"
                />
              </div>
            </div>

            <div
              className={`text-xs font-semibold ${
                pctValid ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              Total: {pctSum}% {pctValid ? '✓' : '(must equal 100%)'}
            </div>

            <button
              type="submit"
              disabled={!pctValid}
              className="pressable min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white disabled:opacity-40"
            >
              Save Default Split Rule
            </button>
          </form>
        )}

        {tab === 'transfer' && (
          <form onSubmit={handleTransfer} className="space-y-3 rounded-2xl bg-slate-50 p-3">
            <p className="text-xs text-slate-600">
              Move cash between buckets (or inject extra cash) without altering past deposits.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="transfer-from" className="mb-1 block text-[11px] font-medium text-slate-600">
                  From
                </label>
                <select
                  id="transfer-from"
                  value={fromBucket}
                  onChange={(e) => setFromBucket(e.target.value as BucketKey | 'external')}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold"
                >
                  <option value="needs">Needs</option>
                  <option value="enjoyment">Enjoyment</option>
                  <option value="emergency">Emergency</option>
                  <option value="investment">Investment</option>
                  <option value="external">Extra Cash (Top-Up)</option>
                </select>
              </div>
              <div>
                <label htmlFor="transfer-to" className="mb-1 block text-[11px] font-medium text-slate-600">
                  To
                </label>
                <select
                  id="transfer-to"
                  value={toBucket}
                  onChange={(e) => setToBucket(e.target.value as BucketKey)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold"
                >
                  <option value="investment">Investment</option>
                  <option value="emergency">Emergency</option>
                  <option value="needs">Needs</option>
                  <option value="enjoyment">Enjoyment</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="transfer-amount" className="mb-1 block text-[11px] font-medium text-slate-600">
                Amount (₹)
              </label>
              <input
                id="transfer-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={transferAmt}
                onChange={(e) => setTransferAmt(e.target.value)}
                placeholder="e.g. 2000"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold"
              />
            </div>

            <button
              type="submit"
              className="pressable min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white"
            >
              Move Funds
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
