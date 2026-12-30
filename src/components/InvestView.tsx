import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { computePortfolioSummary } from '../lib/calculator';
import { calculateCompoundProjection } from '../lib/compound';
import { formatCompactINR, formatDateShort, round2 } from '../lib/format';
import {
  DashboardMetrics,
  FinanceState,
  InvestmentAsset,
  InvestmentEntry,
  InvestmentFundingSource,
} from '../types/finance';
import { MoneyText } from './MoneyText';
import { PortfolioSection } from './PortfolioSection';

interface InvestViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  onToggleAssetTransfer: (assetId: string, targetAmount: number) => void;
  onUpdateInvestmentAssets: (assets: InvestmentAsset[]) => void;
  onOpenLogInvestment: (assetId?: string, funding?: InvestmentFundingSource) => void;
  onEditInvestment: (entry: InvestmentEntry) => void;
  onDeleteInvestment: (entryId: string) => void;
  onUpdateCumulativeInvested: (val: number) => void;
  onOpenBucketControls: (tab?: 'bank' | 'rule' | 'transfer') => void;
  onUpdateSettings: (patch: Partial<FinanceState['settings']>) => void;
}

const FUNDING_LABELS: Record<InvestmentFundingSource, string> = {
  investment_pool: 'Invest Pool',
  needs: 'Needs',
  enjoyment: 'Enjoyment',
  emergency: 'Emergency',
  external: 'Extra Cash',
};

export const InvestView: React.FC<InvestViewProps> = ({
  state,
  metrics,
  onToggleAssetTransfer,
  onUpdateInvestmentAssets,
  onOpenLogInvestment,
  onEditInvestment,
  onDeleteInvestment,
  onUpdateCumulativeInvested,
  onOpenBucketControls,
  onUpdateSettings,
}) => {
  const privacy = state.settings.privacyBlur;
  const [investTab, setInvestTab] = useState<'all' | 'portfolio' | 'buys' | 'projector'>('all');
  const [editingSplits, setEditingSplits] = useState(false);
  const [newAssetName, setNewAssetName] = useState('');
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<string | null>(null);

  // Compound Projector Controls
  const defaultPace = useMemo(() => {
    if (metrics.allocatedInvestmentTotal > 0) return Math.round(metrics.allocatedInvestmentTotal);
    return Math.round(state.emergency.monthlyNeedsBaseline * 0.5); // equivalent to 25% of 2x needs
  }, [metrics.allocatedInvestmentTotal, state.emergency.monthlyNeedsBaseline]);

  const [monthlySip, setMonthlySip] = useState<number>(defaultPace || 15000);
  const [preview40Boost, setPreview40Boost] = useState(false);
  const [cagr, setCagr] = useState<number>(metrics.blendedExpectedCagr || 12);
  const [years, setYears] = useState<5 | 10 | 20 | 30>(state.settings.defaultProjectionYears);
  const [stepUp, setStepUp] = useState<number>(state.settings.defaultStepUpPercent);

  useEffect(() => {
    if (metrics.allocatedInvestmentTotal > 0) {
      setMonthlySip(Math.round(metrics.allocatedInvestmentTotal));
    }
  }, [metrics.allocatedInvestmentTotal]);

  const effectiveMonthlySip = useMemo(() => {
    if (!preview40Boost) return monthlySip;
    // If current is 25% (or already 40%), show 40% equivalent
    return metrics.isEmergencyFunded ? monthlySip : Math.round(monthlySip * (40 / 25));
  }, [monthlySip, preview40Boost, metrics.isEmergencyFunded]);

  const portfolio = useMemo(() => computePortfolioSummary(state), [state]);
  const startingCorpus = portfolio.totalPortfolioInvested;

  const projectionPoints = useMemo(
    () =>
      calculateCompoundProjection({
        monthlyContribution: effectiveMonthlySip,
        annualReturnPercent: cagr,
        years,
        annualStepUpPercent: stepUp,
        startingCorpus,
      }),
    [effectiveMonthlySip, cagr, years, stepUp, startingCorpus]
  );

  const finalPoint = projectionPoints[projectionPoints.length - 1];

  const handlePercentChange = (assetId: string, nextVal: number) => {
    const safeVal = Math.max(0, Math.min(100, round2(nextVal)));
    onUpdateInvestmentAssets(
      state.investmentAssets.map((a) => (a.id === assetId ? { ...a, percent: safeVal } : a))
    );
  };

  const handleAssetPatch = (assetId: string, patch: Partial<InvestmentAsset>) => {
    onUpdateInvestmentAssets(
      state.investmentAssets.map((a) => (a.id === assetId ? { ...a, ...patch } : a))
    );
  };

  const handleDeleteAsset = (assetId: string) => {
    if (state.investmentAssets.length <= 1) return;
    onUpdateInvestmentAssets(state.investmentAssets.filter((a) => a.id !== assetId));
    setConfirmDeleteAssetId(null);
  };

  const handleAutoBalance = () => {
    const total = state.investmentAssets.reduce((s, a) => s + a.percent, 0);
    if (total <= 0) {
      const equal = round2(100 / state.investmentAssets.length);
      onUpdateInvestmentAssets(
        state.investmentAssets.map((a, idx) => ({
          ...a,
          percent:
            idx === state.investmentAssets.length - 1
              ? round2(100 - equal * (state.investmentAssets.length - 1))
              : equal,
        }))
      );
      return;
    }
    let running = 0;
    const normalized = state.investmentAssets.map((a, idx) => {
      const isLast = idx === state.investmentAssets.length - 1;
      const pct = isLast ? round2(100 - running) : round2((a.percent / total) * 100);
      running = round2(running + pct);
      return { ...a, percent: pct };
    });
    onUpdateInvestmentAssets(normalized);
  };

  const handleAddCustomAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim()) return;
    const palette = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777'];
    const newAsset: InvestmentAsset = {
      id: `asset_${Date.now()}`,
      name: newAssetName.trim(),
      shortName: newAssetName.trim().slice(0, 14),
      percent: 0,
      expectedCagr: 12,
      color: palette[state.investmentAssets.length % palette.length],
    };
    onUpdateInvestmentAssets([...state.investmentAssets, newAsset]);
    setNewAssetName('');
  };

  // Build crisp SVG paths for Area Chart
  const svgChart = useMemo(() => {
    const width = 340;
    const height = 148;
    const padX = 10;
    const padY = 14;
    const maxVal = Math.max(1, ...projectionPoints.map((p) => p.totalValue));
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const coords = projectionPoints.map((pt, idx) => {
      const x = padX + (idx / Math.max(1, projectionPoints.length - 1)) * innerW;
      const yVal = padY + innerH - (pt.totalValue / maxVal) * innerH;
      const yContrib = padY + innerH - (pt.totalContributed / maxVal) * innerH;
      return { x, yVal, yContrib };
    });

    const valueLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.yVal.toFixed(1)}`).join(' ');
    const contribLine = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.yContrib.toFixed(1)}`)
      .join(' ');
    const areaPath = `${valueLine} L${coords[coords.length - 1].x.toFixed(1)},${(padY + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padY + innerH).toFixed(1)} Z`;

    return { width, height, valueLine, contribLine, areaPath, last: coords[coords.length - 1] };
  }, [projectionPoints]);

  const showPortfolio = investTab === 'all' || investTab === 'portfolio';
  const showBuys = investTab === 'all' || investTab === 'buys';
  const showProjector = investTab === 'all' || investTab === 'projector';

  return (
    <div className="space-y-4">
      {/* Sub-view Switcher */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-white/90 p-1 ring-1 ring-slate-900/5">
        {(
          [
            ['all', 'All'],
            ['portfolio', 'Portfolio'],
            ['buys', 'Buys'],
            ['projector', 'Projector'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setInvestTab(key)}
            className={`pressable min-h-[34px] rounded-xl text-[11px] font-semibold ${
              investTab === key ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {showPortfolio && (
        <PortfolioSection
          portfolio={portfolio}
          assets={state.investmentAssets}
          privacy={privacy}
          onOpenLogInvestment={onOpenLogInvestment}
          onUpdateAssetValue={(assetId, manualValue) =>
            handleAssetPatch(assetId, {
              manualCurrentValue: manualValue,
              valueUpdatedAt: manualValue !== undefined ? new Date().toISOString() : undefined,
            })
          }
        />
      )}

      {/* Header Summary */}
      {showBuys && (
      <>
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                {metrics.activeRuleRatios.investment}% Target Pool
              </span>
              <button
                type="button"
                onClick={() => onOpenBucketControls('rule')}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
              >
                Edit Rule %
              </button>
            </div>
            <div className="display-balance mt-2 text-3xl font-bold text-slate-950">
              <MoneyText amount={metrics.allocatedInvestmentTotal} privacyBlur={privacy} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Base (<MoneyText amount={metrics.allocatedInvestmentBase} privacyBlur={privacy} />)
              {metrics.allocatedInvestmentOverflow > 0 && (
                <>
                  {' '}
                  +{' '}
                  <span className="font-semibold text-emerald-700">
                    <MoneyText amount={metrics.allocatedInvestmentOverflow} privacyBlur={privacy} /> overflow
                  </span>
                </>
              )}
              {metrics.bucketAdjustments.investment !== 0 && (
                <>
                  {' '}
                  · Manual {metrics.bucketAdjustments.investment > 0 ? '+' : ''}
                  <MoneyText amount={metrics.bucketAdjustments.investment} privacyBlur={privacy} />
                </>
              )}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 px-3 py-2 text-right">
            <div className="text-[11px] text-slate-500">Tracked Corpus</div>
            <div className="text-sm font-bold text-slate-900">
              <MoneyText amount={startingCorpus} compact privacyBlur={privacy} />
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="text-xs text-slate-600">
            Actual this cycle:{' '}
            <strong className="text-emerald-800">
              <MoneyText amount={metrics.totalActualInvestedCycle} privacyBlur={privacy} />
            </strong>
            {metrics.extraInvestedOutsidePool > 0 && (
              <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                +<MoneyText amount={metrics.extraInvestedOutsidePool} privacyBlur={privacy} /> extra
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenLogInvestment(undefined, 'external')}
            className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Log Buy / Extra
          </button>
        </div>
      </section>

      {/* Asset Sub-Splits & Monthly Transfer Checklist */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">
              Asset Sub-Splits &amp; Buys
            </h2>
            <p className="text-xs text-slate-500">
              Log exact ₹ buys (e.g. ₹2,000 ETF) or edit name, %, CAGR &amp; assets
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditingSplits((v) => !v)}
            className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {editingSplits ? 'Done' : 'Edit Assets'}
          </button>
        </div>

        {Math.abs(metrics.assetSplitSumPercent - 100) > 0.05 && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span>
              {metrics.assetSplitSumPercent <= 0
                ? 'All asset splits are 0% — targets are paused.'
                : `Splits total ${metrics.assetSplitSumPercent}% (normalized proportionally to 100% of Invest pool).`}
            </span>
            <button
              type="button"
              onClick={handleAutoBalance}
              className="pressable inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-amber-700 px-2.5 font-semibold text-white"
            >
              <RefreshCw className="h-3 w-3" /> Fix to 100%
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          {metrics.assetAllocations.map(({ asset, effectivePercent, targetAmount, completed, actualAmount, entryCount }) => (
            <div
              key={asset.id}
              className={`rounded-2xl border p-3 transition-colors ${
                completed
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-slate-200/80 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onToggleAssetTransfer(asset.id, targetAmount)}
                  className="pressable flex min-h-[44px] flex-1 items-center gap-2.5 text-left"
                >
                  {completed ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-slate-300" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {asset.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: asset.color }}
                      />
                      <span>
                        {asset.percent}%
                        {Math.abs(metrics.assetSplitSumPercent - 100) > 0.05 && asset.percent > 0
                          ? ` (eff. ${effectivePercent}%)`
                          : ''}
                      </span>
                      <span>·</span>
                      <span>~{asset.expectedCagr}% p.a.</span>
                    </div>
                  </div>
                </button>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-950">
                    <MoneyText amount={actualAmount > 0 ? actualAmount : targetAmount} privacyBlur={privacy} />
                  </div>
                  <div className="text-[10px] font-medium text-slate-500">
                    {entryCount > 0
                      ? `${entryCount} buy(s) · Target `
                      : completed
                        ? 'Marked · Target '
                        : 'Target '}
                    <MoneyText amount={targetAmount} privacyBlur={privacy} />
                  </div>
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenLogInvestment(asset.id, 'investment_pool')}
                  className="pressable inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800"
                >
                  <Plus className="h-3 w-3" /> Log Buy
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogInvestment(asset.id, 'external')}
                  className="pressable inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-800"
                >
                  + Extra Cash
                </button>
              </div>

              {editingSplits && (
                <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={asset.name}
                      aria-label={`${asset.name} name`}
                      onChange={(e) =>
                        handleAssetPatch(asset.id, {
                          name: e.target.value,
                          shortName: e.target.value.slice(0, 14) || asset.shortName,
                        })
                      }
                      className="col-span-2 min-h-[36px] rounded-xl border border-slate-200 px-2.5 text-xs font-medium"
                    />
                    <input
                      type="number"
                      min="0"
                      max="40"
                      step="0.5"
                      value={asset.expectedCagr}
                      aria-label={`${asset.name} expected CAGR`}
                      onChange={(e) =>
                        handleAssetPatch(asset.id, {
                          expectedCagr: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                        })
                      }
                      className="min-h-[36px] rounded-xl border border-slate-200 px-2 text-center text-xs font-semibold"
                    />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={asset.percent}
                      aria-label={`${asset.name} percentage`}
                      onChange={(e) => handlePercentChange(asset.id, Number(e.target.value))}
                      className="flex-1 accent-emerald-700"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={asset.percent}
                      aria-label={`${asset.name} percent value`}
                      onChange={(e) => handlePercentChange(asset.id, Number(e.target.value))}
                      className="min-h-[36px] w-16 rounded-xl border border-slate-200 px-2 text-center text-xs font-semibold"
                    />
                    {state.investmentAssets.length > 1 &&
                      (confirmDeleteAssetId === asset.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteAsset(asset.id)}
                          className="min-h-[36px] rounded-xl bg-rose-600 px-2.5 text-[11px] font-semibold text-white"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete asset ${asset.name}`}
                          onClick={() => setConfirmDeleteAssetId(asset.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {editingSplits && (
          <form onSubmit={handleAddCustomAsset} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newAssetName}
              onChange={(e) => setNewAssetName(e.target.value)}
              placeholder="Add asset (e.g. REITs, US Stocks, ETF)"
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              className="pressable inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </form>
        )}
      </section>

      {/* Itemized Investment Buys (This Cycle) */}
      {(state.investmentEntries ?? []).length > 0 && (
        <section className="frosted-card rounded-3xl p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-950">
              Investment Activity ({(state.investmentEntries ?? []).length})
            </h2>
            <span className="text-xs font-bold text-emerald-800">
              <MoneyText amount={metrics.totalActualInvestedCycle} privacyBlur={privacy} />
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {[...(state.investmentEntries ?? [])]
              .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt.localeCompare(a.createdAt)))
              .map((entry) => (
                <div key={entry.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900">
                      {entry.assetNameSnapshot}
                      {entry.note ? ` — ${entry.note}` : ''}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{formatDateShort(entry.date)}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                        {FUNDING_LABELS[entry.fundingSource]}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-semibold text-emerald-800">
                      <MoneyText amount={entry.amount} privacyBlur={privacy} />
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit investment ${entry.assetNameSnapshot}`}
                      onClick={() => onEditInvestment(entry)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete investment ${entry.assetNameSnapshot}`}
                      onClick={() => onDeleteInvestment(entry.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      </>
      )}

      {/* Compound Growth Projector */}
      {showProjector && (
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-semibold text-slate-950">Compound Growth Projector</h2>
          </div>
          {!metrics.isEmergencyFunded && (
            <button
              type="button"
              onClick={() => setPreview40Boost((v) => !v)}
              className={`pressable min-h-[34px] rounded-full px-3 text-[11px] font-semibold ${
                preview40Boost
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {preview40Boost ? '40% Boost On' : 'Preview 40% Boost'}
            </button>
          )}
        </div>

        {/* Projected Wealth Headline */}
        <div className="rounded-2xl bg-slate-50 p-3.5">
          <div className="text-xs text-slate-500">
            Projected corpus in {years} years ({cagr}% CAGR, {stepUp}% annual step-up)
          </div>
          <div className="display-balance mt-1 text-3xl font-bold text-emerald-800">
            {privacy ? (
              <MoneyText amount={finalPoint.totalValue} compact privacyBlur />
            ) : (
              formatCompactINR(finalPoint.totalValue)
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
            <span>
              Invested:{' '}
              <strong className="text-slate-900">
                {privacy ? (
                  <MoneyText amount={finalPoint.totalContributed} compact privacyBlur />
                ) : (
                  formatCompactINR(finalPoint.totalContributed)
                )}
              </strong>
            </span>
            <span>
              Est. Gains:{' '}
              <strong className="text-emerald-700">
                {privacy ? (
                  <MoneyText amount={finalPoint.gains} compact privacyBlur />
                ) : (
                  formatCompactINR(finalPoint.gains)
                )}
              </strong>
            </span>
          </div>
        </div>

        {/* SVG Chart */}
        <div className="mt-3 overflow-hidden rounded-2xl bg-white p-2 ring-1 ring-slate-100">
          <svg
            viewBox={`0 0 ${svgChart.width} ${svgChart.height}`}
            className="h-36 w-full"
            role="img"
            aria-label={`Compound growth chart over ${years} years`}
          >
            <defs>
              <linearGradient id="corpusGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#047857" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#047857" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={svgChart.areaPath} fill="url(#corpusGrad)" />
            <path
              d={svgChart.contribLine}
              fill="none"
              stroke="#94A3B8"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
            <path d={svgChart.valueLine} fill="none" stroke="#047857" strokeWidth="2.5" />
            <circle cx={svgChart.last.x} cy={svgChart.last.yVal} r="4" fill="#047857" />
          </svg>
          <div className="flex justify-between px-2 text-[11px] text-slate-500">
            <span>Today</span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-slate-400" /> Contributed
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-emerald-700" /> Wealth
              </span>
            </span>
            <span>Year {years}</span>
          </div>
        </div>

        {/* Horizon + Sliders */}
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-4 gap-1.5">
            {([5, 10, 20, 30] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setYears(yr);
                  onUpdateSettings({ defaultProjectionYears: yr });
                }}
                className={`pressable min-h-[40px] rounded-xl text-xs font-semibold ${
                  years === yr
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {yr} Yrs
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Monthly Investment Pace</span>
              <span className="font-bold text-slate-900">
                <MoneyText amount={effectiveMonthlySip} privacyBlur={privacy} />/mo
              </span>
            </div>
            <input
              type="range"
              min="1000"
              max="200000"
              step="1000"
              value={monthlySip}
              aria-label="Monthly investment pace"
              onChange={(e) => setMonthlySip(Number(e.target.value))}
              className="w-full accent-emerald-700"
            />

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-slate-600">Expected Return (CAGR)</span>
              <span className="font-bold text-slate-900">{cagr}% p.a.</span>
            </div>
            <input
              type="range"
              min="6"
              max="22"
              step="0.5"
              value={cagr}
              aria-label="Expected annual return percentage"
              onChange={(e) => setCagr(Number(e.target.value))}
              className="w-full accent-emerald-700"
            />

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-slate-600">Annual Step-Up</span>
              <div className="flex gap-1.5">
                {[0, 5, 10].map((su) => (
                  <button
                    key={su}
                    type="button"
                    onClick={() => {
                      setStepUp(su);
                      onUpdateSettings({ defaultStepUpPercent: su });
                    }}
                    className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold ${
                      stepUp === su ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {su}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div>
                <label htmlFor="existing-corpus-input" className="mb-1 block text-[11px] text-slate-600">
                  Existing Portfolio (₹)
                </label>
                <input
                  id="existing-corpus-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={state.settings.existingPortfolioBalance}
                  onChange={(e) =>
                    onUpdateSettings({
                      existingPortfolioBalance: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-right text-xs font-semibold"
                />
              </div>
              <div>
                <label htmlFor="cumulative-invested-input" className="mb-1 block text-[11px] text-slate-600">
                  Cumulative Invested (₹)
                </label>
                <input
                  id="cumulative-invested-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={state.cumulativeInvestedTotal}
                  onChange={(e) =>
                    onUpdateCumulativeInvested(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-right text-xs font-semibold"
                />
              </div>
            </div>
          </div>
        </div>
      </section>
      )}
    </div>
  );
};
